import { useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import roster2027 from "../../data/afl_roster_2027.json";
import {
  CRAFT_TOKEN_COSTS,
  RARITY_META,
  RARITY_ORDER,
  getClubSwatch,
  getCompletedClubsCount,
} from "../../lib/cardsService";
import { hapticTap } from "../../lib/haptics";
import { GuernseyPattern } from "../ClubBadge";
import { CardInspectorModal } from "./CardInspectorModal";
import { CraftPlayerModal } from "./CraftPlayerModal";
import { PackOpeningTheatreModal } from "./PackOpeningTheatreModal";
import { PlayerCardTile } from "./PlayerCardTile";
import { ShowcasePickerModal } from "./ShowcasePickerModal";
import { TokenShopView } from "./TokenShopView";
import "./cards.css";

const RARITY_RANK = Object.fromEntries(RARITY_ORDER.map((r, i) => [r, i]));

function parseGuernseySort(g) {
  const n = Number(String(g || "").replace(/^#/, ""));
  return Number.isFinite(n) && n > 0 ? n : 999;
}

/**
 * 2027 AFL "My Collection" Hub (supports both full-page standalone mode at /my-collection
 * and modal fallback):
 *   - 📖 18-Club Binder (Grid & Page-Flip Album mode, Club Master trophy,
 *     Prestige/Variant filter, Position chips, Search, owned Card Inspector, tap-to-craft)
 *   - 🃏 Packs (inline Pack Queue & Pack-Opening Theatre)
 *   - 🛒 Club Pack Token Shop (POST /api/cards/buy-club)
 *   - 🏆 Collector Milestones
 */
export function ClubBinderModal({
  playerId,
  summary,
  defaultClub = "",
  initialTab = "binder",
  controlledTab = null,
  onTabChange,
  fullPage = false,
  onBackToArcade,
  completedTodayCount = 0,
  currentLevel = 0,
  onSummaryChanged,
  onOpenPacks,
  onToast,
  onClose,
}) {
  const rosterPlayers = useMemo(() => roster2027.players || [], []);
  const clubs = useMemo(() => {
    const set = new Set(rosterPlayers.map((p) => p.club));
    return Array.from(set).sort();
  }, [rosterPlayers]);

  const [internalTab, setInternalTab] = useState(
    initialTab === "vault" ? "binder" : initialTab
  ); // binder | packs | shop | milestones
  const activeTab =
    controlledTab && controlledTab !== "vault" ? controlledTab : internalTab;
  const setActiveTab = (next) => {
    setInternalTab(next);
    onTabChange?.(next);
  };
  const [viewMode, setViewMode] = useState("grid"); // grid | album (#11)
  const [albumClubsExpanded, setAlbumClubsExpanded] = useState(false);
  const [clubSort, setClubSort] = useState("az"); // az | closest | missing (#14)
  const [albumSort, setAlbumSort] = useState("guernsey"); // guernsey | ovr (#11)
  const [selectedClub, setSelectedClub] = useState("ALL");
  const [rarityFilter, setRarityFilter] = useState("all");
  const [positionFilter, setPositionFilter] = useState("all"); // all | MID | FWD | DEF | RUC (#12)
  const [variantFilter, setVariantFilter] = useState("all"); // all | silver_foil | gold_holo (#13)
  const [ownedFilter, setOwnedFilter] = useState("all"); // all | owned | missing
  const [search, setSearch] = useState("");
  const [craftTarget, setCraftTarget] = useState(null);
  const [inspectTarget, setInspectTarget] = useState(null);
  const [showcasePickerOpen, setShowcasePickerOpen] = useState(false);

  // #20 — Track cards pulled since the user last viewed the Binder
  const seenStorageKey = playerId ? `fda_cards_binder_seen_${playerId}` : "";
  const [seenBeforeMs] = useState(() => {
    if (!seenStorageKey || typeof window === "undefined") return 0;
    try {
      const saved = window.localStorage.getItem(seenStorageKey);
      if (saved) {
        const ms = Date.parse(saved);
        if (!Number.isNaN(ms)) return ms;
      }
    } catch {
      // ignore storage errors
    }
    // First-ever Binder visit: treat cards pulled in the last 24h as NEW
    return Date.now() - 24 * 60 * 60 * 1000;
  });

  useEffect(() => {
    return () => {
      if (!seenStorageKey || typeof window === "undefined") return;
      try {
        window.localStorage.setItem(seenStorageKey, new Date().toISOString());
      } catch {
        // ignore storage errors
      }
    };
  }, [seenStorageKey]);

  useEffect(() => {
    if (fullPage) return undefined;
    const onKey = (e) => {
      if (
        e.key === "Escape" &&
        !craftTarget &&
        !inspectTarget &&
        !showcasePickerOpen
      ) {
        onClose?.();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [fullPage, craftTarget, inspectTarget, showcasePickerOpen, onClose]);

  const collection = useMemo(() => summary?.collection || {}, [summary]);
  const newCardIds = useMemo(() => {
    const ids = new Set();
    if (!seenBeforeMs) return ids;
    for (const [cid, entry] of Object.entries(collection)) {
      if (!entry || entry.totalPulled < 1 || !entry.firstPulledAt) continue;
      const pulledMs = Date.parse(entry.firstPulledAt);
      if (!Number.isNaN(pulledMs) && pulledMs > seenBeforeMs) {
        ids.add(cid);
      }
    }
    return ids;
  }, [collection, seenBeforeMs]);

  const completion = useMemo(
    () =>
      summary?.completion || {
        ownedUnique: 0,
        totalRoster: rosterPlayers.length,
        completionPct: 0,
        totalSpareCount: 0,
        byRarity: {},
        byClub: {},
      },
    [summary, rosterPlayers.length]
  );

  const draftTokens = summary?.draftTokens ?? 0;
  const unopenedCount = summary?.unopenedPacks?.length || 0;
  const isFoundingUser =
    summary?.loyaltyGrantVersion === "cards_v1" ||
    Boolean(summary?.badges?.includes("founding_collector"));

  // #14 — Sort 18 clubs by A-Z, Closest to 100%, or Most Missing
  const sortedClubs = useMemo(() => {
    const list = [...clubs];
    if (clubSort === "closest") {
      list.sort((a, b) => {
        const sa = completion.byClub?.[a] || { pct: 0, owned: 0, total: 1 };
        const sb = completion.byClub?.[b] || { pct: 0, owned: 0, total: 1 };
        // Put incomplete clubs closest to 100% first, then 100% completed clubs
        const aDone = sa.owned >= sa.total && sa.total > 0 ? 1 : 0;
        const bDone = sb.owned >= sb.total && sb.total > 0 ? 1 : 0;
        if (aDone !== bDone) return aDone - bDone;
        return (sb.pct || 0) - (sa.pct || 0) || a.localeCompare(b);
      });
    } else if (clubSort === "missing") {
      list.sort((a, b) => {
        const sa = completion.byClub?.[a] || { owned: 0, total: 0 };
        const sb = completion.byClub?.[b] || { owned: 0, total: 0 };
        const missA = Math.max(0, sa.total - sa.owned);
        const missB = Math.max(0, sb.total - sb.owned);
        return missB - missA || a.localeCompare(b);
      });
    }
    return list;
  }, [clubs, clubSort, completion.byClub]);

  const effectiveClub =
    viewMode === "album" && selectedClub === "ALL"
      ? sortedClubs[0] || "COL"
      : selectedClub;

  const albumClubIndex = sortedClubs.indexOf(effectiveClub);

  const stepAlbumClub = (delta) => {
    if (!sortedClubs.length) return;
    hapticTap(6);
    const cur = albumClubIndex >= 0 ? albumClubIndex : 0;
    const next = (cur + delta + sortedClubs.length) % sortedClubs.length;
    setSelectedClub(sortedClubs[next]);
  };

  const filteredPlayers = useMemo(() => {
    const rawQ = search.trim().toLowerCase();
    const numQ = rawQ.replace(/^#/, "");
    return rosterPlayers
      .filter((p) => {
        if (effectiveClub !== "ALL" && p.club !== effectiveClub) return false;
        if (rarityFilter !== "all" && p.rarity !== rarityFilter) return false;
        if (
          positionFilter !== "all" &&
          String(p.pos || "").toUpperCase() !== positionFilter
        ) {
          return false;
        }
        const entry = collection[p.id];
        const isOwned = Boolean(entry && entry.totalPulled >= 1);
        if (ownedFilter === "owned" && !isOwned) return false;
        if (ownedFilter === "missing" && isOwned) return false;
        if (variantFilter !== "all") {
          if (!isOwned || entry.variant !== variantFilter) return false;
        }
        if (rawQ) {
          const swName = (getClubSwatch(p.club)?.name || "").toLowerCase();
          const guernseyStr = String(p.guernsey ?? "").toLowerCase();
          const matchesName = p.name.toLowerCase().includes(rawQ);
          const matchesClub =
            p.club.toLowerCase().includes(rawQ) || swName.includes(rawQ);
          const matchesNum =
            numQ.length > 0 &&
            /^\d+$/.test(numQ) &&
            guernseyStr === numQ;
          if (!matchesName && !matchesClub && !matchesNum) {
            return false;
          }
        }
        return true;
      })
      .sort((a, b) => {
        if (viewMode === "album" && albumSort === "guernsey") {
          return (
            parseGuernseySort(a.guernsey) - parseGuernseySort(b.guernsey) ||
            (b.ovr || 0) - (a.ovr || 0)
          );
        }
        const ownedA = collection[a.id]?.totalPulled >= 1 ? 1 : 0;
        const ownedB = collection[b.id]?.totalPulled >= 1 ? 1 : 0;
        if (ownedB !== ownedA) return ownedB - ownedA;
        const rDiff =
          (RARITY_RANK[b.rarity] || 0) - (RARITY_RANK[a.rarity] || 0);
        if (rDiff !== 0) return rDiff;
        return (b.ovr || 0) - (a.ovr || 0) || a.name.localeCompare(b.name);
      });
  }, [
    rosterPlayers,
    effectiveClub,
    rarityFilter,
    positionFilter,
    collection,
    ownedFilter,
    variantFilter,
    search,
    viewMode,
    albumSort,
  ]);

  // #14 — Owned cards list for Prev/Next stepping inside Zoomed Card Inspector
  const ownedFilteredPlayers = useMemo(
    () =>
      filteredPlayers.filter(
        (p) => collection[p.id] && collection[p.id].totalPulled >= 1
      ),
    [filteredPlayers, collection]
  );

  const inspectIndex = inspectTarget
    ? ownedFilteredPlayers.findIndex((p) => p.id === inspectTarget.id)
    : -1;

  const stepInspectCard = (delta) => {
    if (ownedFilteredPlayers.length <= 1 || inspectIndex < 0) return;
    const nextIdx =
      (inspectIndex + delta + ownedFilteredPlayers.length) %
      ownedFilteredPlayers.length;
    setInspectTarget(ownedFilteredPlayers[nextIdx]);
  };

  const selectedClubBanner = useMemo(() => {
    if (effectiveClub === "ALL") return null;
    const clubPlayers = rosterPlayers.filter((p) => p.club === effectiveClub);
    const byRarity = {};
    for (const r of RARITY_ORDER) byRarity[r] = { owned: 0, total: 0 };
    const lockedLegendaries = [];
    let owned = 0;

    for (const p of clubPlayers) {
      if (byRarity[p.rarity]) byRarity[p.rarity].total += 1;
      const isOwned = Boolean(
        collection[p.id] && collection[p.id].totalPulled >= 1
      );
      if (isOwned) {
        owned += 1;
        if (byRarity[p.rarity]) byRarity[p.rarity].owned += 1;
      } else if (p.rarity === "legendary") {
        lockedLegendaries.push(p);
      }
    }
    const total = clubPlayers.length;
    return {
      code: effectiveClub,
      swatch: getClubSwatch(effectiveClub),
      owned,
      total,
      isComplete: total > 0 && owned >= total,
      pct: total > 0 ? Number(((owned / total) * 100).toFixed(1)) : 0,
      byRarity,
      lockedLegendaries,
    };
  }, [effectiveClub, rosterPlayers, collection]);

  // #20 — Collector Milestones data
  const collectorMilestones = useMemo(() => {
    let silverFoilCount = 0;
    let goldHoloCount = 0;
    for (const entry of Object.values(collection)) {
      if (!entry || entry.totalPulled < 1) continue;
      if (entry.variant === "silver_foil") silverFoilCount += 1;
      if (entry.variant === "gold_holo") goldHoloCount += 1;
    }
    const completedClubs = getCompletedClubsCount(completion.byClub);
    const ownedUnique = completion.ownedUnique || 0;
    const totalRoster = completion.totalRoster || rosterPlayers.length || 897;

    return [
      {
        id: "c100",
        icon: "🃏",
        title: "Century Collector",
        desc: "Collect 100 unique 2027 AFL players",
        value: ownedUnique,
        target: 100,
      },
      {
        id: "c250",
        icon: "📘",
        title: "Quarter-Season Album",
        desc: "Collect 250 unique 2027 AFL players",
        value: ownedUnique,
        target: 250,
      },
      {
        id: "c500",
        icon: "🔥",
        title: "Half-League Specialist",
        desc: "Collect 500 unique 2027 AFL players",
        value: ownedUnique,
        target: 500,
      },
      {
        id: "full",
        icon: "💎",
        title: "2027 Full Album Master",
        desc: `Complete all ${totalRoster} players in the 2027 list`,
        value: ownedUnique,
        target: totalRoster,
      },
      {
        id: "foil",
        icon: "✨",
        title: "First Silver Foil",
        desc: "Pull any player 3+ times to unlock Silver Foil",
        value: silverFoilCount + goldHoloCount,
        target: 1,
      },
      {
        id: "holo",
        icon: "🌟",
        title: "First Gold Holo",
        desc: "Pull any player 6+ times to unlock Gold Holo",
        value: goldHoloCount,
        target: 1,
      },
      {
        id: "club1",
        icon: "🏆",
        title: "First Club Master",
        desc: "Reach 100% completion on any AFL club",
        value: completedClubs,
        target: 1,
      },
      {
        id: "club18",
        icon: "👑",
        title: "18-Club Dynasty",
        desc: "Reach 100% completion across all 18 AFL clubs",
        value: completedClubs,
        target: 18,
      },
    ];
  }, [collection, completion, rosterPlayers.length]);

  const hubContent = (
    <div
      className={
        fullPage
          ? "collection-page-shell"
          : "mod mod-mob-sheet cards-modal-wide"
      }
      role={fullPage ? "region" : "dialog"}
      aria-modal={fullPage ? undefined : "true"}
      aria-label="My Collection — 2027 AFL Player Cards"
    >
      <div className={fullPage ? "collection-page-head" : "cards-modal-head"}>
        <div>
          {fullPage && onBackToArcade && (
            <button
              type="button"
              className="collection-back-link"
              onClick={() => {
                hapticTap(5);
                onBackToArcade();
              }}
            >
              &larr; Back to Daily Games
            </button>
          )}
          <div className="arc-kicker">
            MY COLLECTION · SEASON {summary?.season || "2027"}
          </div>
          <h1
            style={{
              margin: "2px 0 0",
              fontSize: fullPage ? 24 : 19,
              fontWeight: 900,
              lineHeight: 1.15,
            }}
          >
            {activeTab === "packs"
              ? "My Collection · Packs"
              : activeTab === "shop"
                ? "My Collection · Token Shop"
                : activeTab === "milestones"
                  ? "My Collection · Milestones"
                  : "My Collection"}
          </h1>
        </div>
        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: 8,
            flexWrap: "wrap",
            justifyContent: "flex-end",
          }}
        >
          <span
            className="cards-token-pill"
            title="Live Draft Token balance"
            aria-label={`${draftTokens} Draft Tokens`}
          >
            🪙 {draftTokens.toLocaleString()}
          </span>
          <button
            type="button"
            className="btn btn-sm"
            onClick={() => {
              hapticTap(6);
              setShowcasePickerOpen(true);
            }}
            title="Pin up to 3 favourite cards to your profile showcase"
          >
            ⭐ Showcase ({(summary?.pinnedShowcase || []).length}/3)
          </button>
          {!fullPage && onOpenPacks && (
            <button
              type="button"
              className={`btn btn-sm ${unopenedCount > 0 ? "btn-p" : ""}`}
              onClick={() => {
                hapticTap(6);
                onOpenPacks();
              }}
            >
              🃏 Packs{unopenedCount > 0 ? ` (${unopenedCount})` : ""}
            </button>
          )}
          {!fullPage && (
            <button
              type="button"
              className="btn btn-sm"
              onClick={onClose}
              aria-label="Close"
            >
              &times;
            </button>
          )}
        </div>
      </div>

      {/* Prominent 4-Column Sub-Menu Navigation (no horizontal scroll on mobile) */}
      <div
        className={`cards-hub-tabs ${fullPage ? "is-fullpage is-tile-grid" : ""}`}
        role="tablist"
        aria-label="My Collection sections"
      >
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === "binder"}
          className={`cards-hub-tab ${fullPage ? "is-tile" : ""} ${
            activeTab === "binder" ? "is-active" : ""
          }`}
          onClick={() => {
            hapticTap(5);
            setActiveTab("binder");
          }}
        >
          <span className="cards-hub-tab-ico" aria-hidden="true">📖</span>
          <span className="cards-hub-tab-lbl">
            {fullPage ? "Binder" : "18-Club Binder"}
          </span>
          <span className="cards-hub-tab-badge">
            {completion.ownedUnique}/{completion.totalRoster}
          </span>
          {newCardIds.size > 0 && (
            <span
              className="cards-new-dot-corner"
              title={`${newCardIds.size} new card${newCardIds.size === 1 ? "" : "s"} pulled since last visit`}
              aria-label={`${newCardIds.size} new cards`}
            />
          )}
        </button>
        {fullPage && (
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === "packs"}
            className={`cards-hub-tab is-tile ${
              activeTab === "packs" ? "is-active" : ""
            }`}
            onClick={() => {
              hapticTap(5);
              setActiveTab("packs");
            }}
          >
            <span className="cards-hub-tab-ico" aria-hidden="true">🃏</span>
            <span className="cards-hub-tab-lbl">Packs</span>
            <span
              className={`cards-hub-tab-badge ${
                unopenedCount > 0 ? "is-packs-hot" : ""
              }`}
            >
              {unopenedCount > 0 ? `${unopenedCount} Ready` : "Queue"}
            </span>
          </button>
        )}
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === "shop"}
          className={`cards-hub-tab ${fullPage ? "is-tile" : ""} ${
            activeTab === "shop" ? "is-active" : ""
          }`}
          onClick={() => {
            hapticTap(5);
            setActiveTab("shop");
          }}
        >
          <span className="cards-hub-tab-ico" aria-hidden="true">🛒</span>
          <span className="cards-hub-tab-lbl">
            {fullPage ? "Shop" : "Token Shop"}
          </span>
          {fullPage && (
            <span className="cards-hub-tab-badge">
              🪙 {draftTokens.toLocaleString()}
            </span>
          )}
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === "milestones"}
          className={`cards-hub-tab ${fullPage ? "is-tile" : ""} ${
            activeTab === "milestones" ? "is-active" : ""
          }`}
          onClick={() => {
            hapticTap(5);
            setActiveTab("milestones");
          }}
        >
          <span className="cards-hub-tab-ico" aria-hidden="true">🏆</span>
          <span className="cards-hub-tab-lbl">Milestones</span>
          <span className="cards-hub-tab-badge">
            {collectorMilestones.filter((m) => m.value >= m.target).length}/
            {collectorMilestones.length}
          </span>
        </button>
      </div>

      <div className={fullPage ? "collection-page-body" : "cards-modal-body"}>
        {activeTab === "packs" && fullPage ? (
          <PackOpeningTheatreModal
            playerId={playerId}
            summary={summary}
            completedTodayCount={completedTodayCount}
            currentLevel={currentLevel}
            embedded
            onPackOpened={() => {
              onSummaryChanged?.();
            }}
            onOpenBinder={() => setActiveTab("binder")}
          />
        ) : activeTab === "shop" ? (
          <TokenShopView
            playerId={playerId}
            summary={summary}
            clubs={clubs}
            defaultClub={defaultClub}
            onPurchased={onSummaryChanged}
            onOpenPacks={
              fullPage ? () => setActiveTab("packs") : onOpenPacks
            }
            onToast={onToast}
          />
        ) : activeTab === "milestones" ? (
              /* #20 — Collector Milestones View */
              <div className="milestones-grid">
                {collectorMilestones.map((m) => {
                  const pct = Math.min(
                    100,
                    Math.round((m.value / Math.max(1, m.target)) * 100)
                  );
                  const done = m.value >= m.target;
                  return (
                    <div
                      key={m.id}
                      className={`milestone-card ${done ? "is-done" : ""}`}
                    >
                      <div className="milestone-top">
                        <span>
                          {m.icon} <strong>{m.title}</strong>
                        </span>
                        <span style={{ fontSize: 12, fontWeight: 900 }}>
                          {done
                            ? "✅ Done"
                            : `${Math.min(m.value, m.target)}/${m.target}`}
                        </span>
                      </div>
                      <div className="sub" style={{ fontSize: 12, marginTop: 3 }}>
                        {m.desc}
                      </div>
                      <div className="binder-progress-bar" style={{ marginTop: 8 }}>
                        <div
                          className="binder-progress-fill"
                          style={{
                            width: `${pct}%`,
                            background: done
                              ? "linear-gradient(90deg, #16a34a, #22c55e)"
                              : undefined,
                          }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            ) : (
              <>
                {/* Overall Completion Header + Grid / Album Mode Toggle (#11) */}
                <div style={{ marginBottom: 12 }}>
                  <div
                    style={{
                      display: "flex",
                      flexWrap: "wrap",
                      alignItems: "center",
                      justifyContent: "space-between",
                      gap: 8,
                    }}
                  >
                    <div>
                      <strong style={{ fontSize: 15 }}>
                        Overall Collection: {completion.ownedUnique} /{" "}
                        {completion.totalRoster} ({completion.completionPct}%)
                      </strong>
                      <div className="sub" style={{ fontSize: 11.5 }}>
                        Tap owned cards to inspect · Tap locked cards to Direct Craft
                        {isFoundingUser ? " · 🏅 Founding Collector" : ""}
                      </div>
                    </div>

                    <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                      <div className="seg" role="group" aria-label="Binder view mode">
                        <button
                          type="button"
                          className={viewMode === "grid" ? "active" : ""}
                          onClick={() => {
                            hapticTap(4);
                            setViewMode("grid");
                          }}
                        >
                          ⊞ Grid
                        </button>
                        <button
                          type="button"
                          className={viewMode === "album" ? "active" : ""}
                          onClick={() => {
                            hapticTap(4);
                            setViewMode("album");
                            if (selectedClub === "ALL" && sortedClubs[0]) {
                              setSelectedClub(sortedClubs[0]);
                            }
                          }}
                        >
                          📖 Album
                        </button>
                      </div>

                      {/* #14 — Club Sort Control */}
                      <select
                        className="inp"
                        style={{
                          width: "auto",
                          padding: "4px 8px",
                          fontSize: 11.5,
                        }}
                        value={clubSort}
                        onChange={(e) => setClubSort(e.target.value)}
                        aria-label="Sort clubs"
                      >
                        <option value="az">Clubs: A–Z</option>
                        <option value="closest">Clubs: Closest to 100%</option>
                        <option value="missing">Clubs: Most Missing</option>
                      </select>
                    </div>
                  </div>
                  <div className="binder-progress-bar">
                    <div
                      className="binder-progress-fill"
                      style={{
                        width: `${Math.min(100, completion.completionPct || 0)}%`,
                      }}
                    />
                  </div>
                </div>

                {/* #11 — Album Page-Flip Bar */}
                {viewMode === "album" && selectedClubBanner && (
                  <div className="album-nav-bar">
                    <button
                      type="button"
                      className="btn btn-sm"
                      onClick={() => stepAlbumClub(-1)}
                    >
                      ← Prev Club
                    </button>
                    <div style={{ textAlign: "center" }}>
                      <strong style={{ fontSize: 13.5 }}>
                        Page {albumClubIndex + 1} of {sortedClubs.length} ·{" "}
                        {selectedClubBanner.swatch.name}
                      </strong>
                      <div style={{ marginTop: 4 }}>
                        <div className="seg" style={{ display: "inline-flex" }}>
                          <button
                            type="button"
                            className={albumSort === "guernsey" ? "active" : ""}
                            onClick={() => setAlbumSort("guernsey")}
                          >
                            # Guernsey
                          </button>
                          <button
                            type="button"
                            className={albumSort === "ovr" ? "active" : ""}
                            onClick={() => setAlbumSort("ovr")}
                          >
                            OVR
                          </button>
                        </div>
                      </div>
                    </div>
                    <button
                      type="button"
                      className="btn btn-sm"
                      onClick={() => stepAlbumClub(1)}
                    >
                      Next Club →
                    </button>
                  </div>
                )}

                {/* Collapsible Club Selector Toggle in Album View */}
                {viewMode === "album" && selectedClubBanner && (
                  <button
                    type="button"
                    className="album-clubs-toggle"
                    aria-expanded={albumClubsExpanded}
                    onClick={() => {
                      hapticTap(4);
                      setAlbumClubsExpanded((v) => !v);
                    }}
                  >
                    <span className="album-clubs-toggle-left">
                      <span
                        className="binder-club-dot"
                        style={{ background: selectedClubBanner.swatch.primary }}
                      />
                      <span>
                        {albumClubsExpanded ? "Hide Clubs" : "Jump to Club"}
                      </span>
                      <span className="album-clubs-toggle-meta">
                        · {selectedClubBanner.swatch.name} (
                        {selectedClubBanner.owned}/{selectedClubBanner.total})
                      </span>
                    </span>
                    <span aria-hidden="true">
                      {albumClubsExpanded ? "▴" : "▾"}
                    </span>
                  </button>
                )}

                {/* 18-Club Selector Tabs (with #12 Club Master trophy & #14 sorting) */}
                {(viewMode === "grid" || albumClubsExpanded) && (
                  <div
                    className="binder-club-tabs"
                    role="tablist"
                    aria-label="AFL Clubs"
                  >
                    {viewMode === "grid" && (
                      <button
                        type="button"
                        role="tab"
                        aria-selected={effectiveClub === "ALL"}
                        className={`binder-club-tab ${
                          effectiveClub === "ALL" ? "is-active" : ""
                        }`}
                        onClick={() => {
                          hapticTap(4);
                          setSelectedClub("ALL");
                        }}
                      >
                        <div className="binder-club-tab-top">
                          <span>ALL 18</span>
                          <span>
                            {completion.ownedUnique}/{completion.totalRoster}
                          </span>
                        </div>
                        <div className="binder-club-mini-bar">
                          <div
                            className="binder-club-mini-fill"
                            style={{
                              width: `${Math.min(100, completion.completionPct || 0)}%`,
                              background: "#2563eb",
                            }}
                          />
                        </div>
                      </button>
                    )}

                    {sortedClubs.map((code) => {
                      const sw = getClubSwatch(code);
                      const cStat = completion.byClub?.[code] || {
                        owned: 0,
                        total: 0,
                        pct: 0,
                      };
                      const isComplete = cStat.total > 0 && cStat.owned >= cStat.total;
                      return (
                        <button
                          key={code}
                          type="button"
                          role="tab"
                          aria-selected={effectiveClub === code}
                          className={`binder-club-tab ${
                            effectiveClub === code ? "is-active" : ""
                          } ${isComplete ? "is-complete" : ""}`}
                          onClick={() => {
                            hapticTap(4);
                            setSelectedClub(code);
                            if (viewMode === "album") {
                              setAlbumClubsExpanded(false);
                            }
                          }}
                          title={`${sw.name}: ${cStat.owned} of ${cStat.total} (${cStat.pct}%)${
                            isComplete ? " · 🏆 Club Master!" : ""
                          }`}
                        >
                          <div className="binder-club-tab-top">
                            <span
                              style={{
                                display: "inline-flex",
                                alignItems: "center",
                                gap: 4,
                              }}
                            >
                              <span
                                className="binder-club-dot"
                                style={{ background: sw.primary }}
                              />
                              {code}
                              {isComplete && <span aria-label="Club Master">🏆</span>}
                            </span>
                            <span>
                              {cStat.owned}/{cStat.total}
                            </span>
                          </div>
                          <div className="binder-club-mini-bar">
                            <div
                              className="binder-club-mini-fill"
                              style={{
                                width: `${Math.min(100, cStat.pct || 0)}%`,
                                background: isComplete ? "#f59e0b" : sw.primary,
                              }}
                            />
                          </div>
                        </button>
                      );
                    })}
                  </div>
                )}

                {/* Club-Themed Guernsey Binder Banner (with #12 Club Master Ribbon) */}
                {selectedClubBanner && (
                  <div className="club-binder-banner">
                    <svg
                      viewBox="0 0 24 24"
                      preserveAspectRatio="none"
                      className="club-binder-banner-bg"
                      aria-hidden="true"
                    >
                      <GuernseyPattern code={selectedClubBanner.code} />
                    </svg>
                    <div className="club-binder-banner-scrim" aria-hidden="true" />
                    <div className="club-binder-banner-in">
                      <div
                        style={{
                          display: "flex",
                          flexWrap: "wrap",
                          alignItems: "center",
                          justifyContent: "space-between",
                          gap: 8,
                        }}
                      >
                        <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                          <strong style={{ fontSize: 16 }}>
                            {selectedClubBanner.swatch.name} ({selectedClubBanner.code})
                          </strong>
                          {selectedClubBanner.isComplete && (
                            <span className="club-master-ribbon">
                              🏆 CLUB MASTER
                            </span>
                          )}
                        </div>
                        <span style={{ fontSize: 13, fontWeight: 800 }}>
                          {selectedClubBanner.owned} / {selectedClubBanner.total}{" "}
                          Owned ({selectedClubBanner.pct}%)
                        </span>
                      </div>

                      <div
                        style={{
                          display: "flex",
                          flexWrap: "wrap",
                          gap: 8,
                          fontSize: 11.5,
                          opacity: 0.92,
                        }}
                      >
                        {[...RARITY_ORDER].reverse().map((r) => {
                          const stat = selectedClubBanner.byRarity[r];
                          if (!stat || stat.total === 0) return null;
                          return (
                            <span key={`cb-${r}`}>
                              <strong>{RARITY_META[r].label}:</strong> {stat.owned}/{stat.total}
                            </span>
                          );
                        })}
                      </div>

                      {selectedClubBanner.lockedLegendaries.length > 0 && (
                        <div
                          style={{
                            display: "flex",
                            flexWrap: "wrap",
                            alignItems: "center",
                            gap: 6,
                            marginTop: 2,
                          }}
                        >
                          <span style={{ fontSize: 11, fontWeight: 800, opacity: 0.85 }}>
                            🔒 Locked Legendaries:
                          </span>
                          {selectedClubBanner.lockedLegendaries.map((leg) => (
                            <button
                              key={leg.id}
                              type="button"
                              className="club-locked-leg-chip"
                              onClick={() => {
                                hapticTap(6);
                                setCraftTarget(leg);
                              }}
                              title={`Tap to Direct Craft ${leg.name} (${CRAFT_TOKEN_COSTS.legendary.toLocaleString()}🪙)`}
                            >
                              👑 {leg.name} ({leg.ovr})
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>
                )}

                {/* Filters (#11 Search, #12 Position Chips, #13 Variant Filter) */}
                <div className="binder-filters">
                  <div className="seg">
                    {[
                      { id: "all", label: "All" },
                      { id: "owned", label: "Owned" },
                      { id: "missing", label: "Missing" },
                    ].map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        className={ownedFilter === opt.id ? "active" : ""}
                        onClick={() => {
                          hapticTap(4);
                          setOwnedFilter(opt.id);
                        }}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>

                  {/* #12 — Position Filter Chips */}
                  <div className="seg" role="group" aria-label="Filter by position">
                    {["all", "MID", "FWD", "DEF", "RUC"].map((pos) => (
                      <button
                        key={pos}
                        type="button"
                        className={positionFilter === pos ? "active" : ""}
                        onClick={() => {
                          hapticTap(4);
                          setPositionFilter(pos);
                        }}
                      >
                        {pos === "all" ? "ALL POS" : pos}
                      </button>
                    ))}
                  </div>

                  <select
                    className="inp"
                    style={{
                      width: "auto",
                      minWidth: 118,
                      padding: "6px 10px",
                      fontSize: 12.5,
                    }}
                    value={rarityFilter}
                    onChange={(e) => setRarityFilter(e.target.value)}
                    aria-label="Filter by rarity"
                  >
                    <option value="all">All Rarities</option>
                    {[...RARITY_ORDER].reverse().map((r) => (
                      <option key={r} value={r}>
                        {RARITY_META[r].label}
                      </option>
                    ))}
                  </select>

                  <select
                    className="inp"
                    style={{
                      width: "auto",
                      minWidth: 126,
                      padding: "6px 10px",
                      fontSize: 12.5,
                    }}
                    value={variantFilter}
                    onChange={(e) => setVariantFilter(e.target.value)}
                    aria-label="Filter by prestige variant"
                  >
                    <option value="all">All Variants</option>
                    <option value="silver_foil">✨ Silver Foil</option>
                    <option value="gold_holo">🌟 Gold Holo</option>
                  </select>

                  {/* #11 — Instant Player / #Guernsey Search Bar */}
                  <div className="binder-search-wrap">
                    <span className="binder-search-ico" aria-hidden="true">🔍</span>
                    <input
                      type="text"
                      className="inp binder-search-inp"
                      placeholder="Search player or #guernsey..."
                      value={search}
                      onChange={(e) => setSearch(e.target.value)}
                      aria-label="Search player name, club, or guernsey number"
                    />
                    {search && (
                      <button
                        type="button"
                        className="binder-search-clear"
                        onClick={() => setSearch("")}
                        aria-label="Clear search"
                      >
                        &times;
                      </button>
                    )}
                  </div>
                </div>

                {/* Player Card Grid */}
                {filteredPlayers.length === 0 ? (
                  <div
                    className="sub"
                    style={{ textAlign: "center", padding: "28px 0" }}
                  >
                    No players match your current filter.
                  </div>
                ) : (
                  <div className="binder-grid">
                    {filteredPlayers.map((card) => {
                      const entry = collection[card.id];
                      const isOwned = Boolean(entry && entry.totalPulled >= 1);
                      return (
                        <PlayerCardTile
                          key={card.id}
                          card={card}
                          owned={isOwned}
                          variant={entry?.variant || "base"}
                          totalPulled={entry?.totalPulled || 0}
                          spareCount={entry?.spareCount || 0}
                          isFounding={isFoundingUser}
                          isRecentlyPulled={isOwned && newCardIds.has(card.id)}
                          craftCost={CRAFT_TOKEN_COSTS[card.rarity] || 75}
                          onInspectClick={
                            isOwned
                              ? (target) => {
                                  hapticTap(6);
                                  setInspectTarget(target);
                                }
                              : null
                          }
                          onCraftClick={
                            !isOwned
                              ? (target) => {
                                  hapticTap(6);
                                  setCraftTarget(target);
                                }
                              : null
                          }
                        />
                      );
                    })}
                  </div>
                )}
              </>
            )}
      </div>
    </div>
  );

  const subModals = (
    <>
      {inspectTarget && collection[inspectTarget.id] && (
        <CardInspectorModal
          key={inspectTarget.id}
          playerId={playerId}
          card={inspectTarget}
          entry={collection[inspectTarget.id]}
          pinnedShowcase={summary?.pinnedShowcase || []}
          isFounding={isFoundingUser}
          communityOwnership={summary?.communityOwnership || null}
          onPrev={() => stepInspectCard(-1)}
          onNext={() => stepInspectCard(1)}
          currentIndex={inspectIndex}
          totalCount={ownedFilteredPlayers.length}
          onShowcaseUpdated={onSummaryChanged}
          onToast={onToast}
          onClose={() => setInspectTarget(null)}
        />
      )}

      {craftTarget && (
        <CraftPlayerModal
          playerId={playerId}
          card={craftTarget}
          draftTokens={draftTokens}
          communityOwnership={summary?.communityOwnership || null}
          onCrafted={async (res) => {
            await onSummaryChanged?.(res);
            onToast?.(
              `🔨 Crafted ${craftTarget.name} (-${res.tokensSpent.toLocaleString()}🪙)!`
            );
          }}
          onClose={() => setCraftTarget(null)}
        />
      )}

      {showcasePickerOpen && (
        <ShowcasePickerModal
          playerId={playerId}
          summary={summary}
          onSaved={async (res) => {
            await onSummaryChanged?.(res);
            onToast?.(
              res?.pinnedShowcase?.length
                ? `⭐ Updated Profile Showcase (${res.pinnedShowcase.length}/3 cards pinned)`
                : "Cleared Profile Showcase"
            );
          }}
          onClose={() => setShowcasePickerOpen(false)}
        />
      )}
    </>
  );

  if (fullPage) {
    return (
      <>
        {hubContent}
        {subModals}
      </>
    );
  }

  return createPortal(
    <>
      <div
        className="bd bd-mob-sheet"
        onClick={(e) => {
          if (
            e.target === e.currentTarget &&
            !craftTarget &&
            !inspectTarget &&
            !showcasePickerOpen
          ) {
            onClose?.();
          }
        }}
      >
        {hubContent}
      </div>
      {subModals}
    </>,
    document.body
  );
}
