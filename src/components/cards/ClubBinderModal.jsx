import { useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import roster2027 from "../../data/afl_roster_2027.json";
import {
  CRAFT_TOKEN_COSTS,
  RARITY_META,
  RARITY_ORDER,
  getClubSwatch,
} from "../../lib/cardsService";
import { hapticTap } from "../../lib/haptics";
import { GuernseyPattern } from "../ClubBadge";
import { CardInspectorModal } from "./CardInspectorModal";
import { CraftPlayerModal } from "./CraftPlayerModal";
import { DuplicateVaultView } from "./DuplicateVaultView";
import { PlayerCardTile } from "./PlayerCardTile";
import { ShowcasePickerModal } from "./ShowcasePickerModal";
import { TokenShopView } from "./TokenShopView";
import "./cards.css";

const RARITY_RANK = Object.fromEntries(RARITY_ORDER.map((r, i) => [r, i]));

/**
 * Phase 1 + Phase 2 + Phase 3 — 2027 AFL Cards Hub:
 *   - 📖 18-Club Binder (club guernsey banner, owned card inspector, tap-to-craft, showcase picker)
 *   - ♻️ Duplicate Vault (POST /api/cards/scrap)
 *   - 🛒 Club Pack Token Shop (POST /api/cards/buy-club)
 */
export function ClubBinderModal({
  playerId,
  summary,
  defaultClub = "",
  initialTab = "binder",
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

  const [activeTab, setActiveTab] = useState(initialTab); // binder | vault | shop
  const [selectedClub, setSelectedClub] = useState("ALL");
  const [rarityFilter, setRarityFilter] = useState("all");
  const [ownedFilter, setOwnedFilter] = useState("all"); // all | owned | missing
  const [search, setSearch] = useState("");
  const [craftTarget, setCraftTarget] = useState(null);
  const [inspectTarget, setInspectTarget] = useState(null);
  const [showcasePickerOpen, setShowcasePickerOpen] = useState(false);

  useEffect(() => {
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
  }, [craftTarget, inspectTarget, showcasePickerOpen, onClose]);

  const collection = useMemo(() => summary?.collection || {}, [summary]);
  const completion = summary?.completion || {
    ownedUnique: 0,
    totalRoster: rosterPlayers.length,
    completionPct: 0,
    totalSpareCount: 0,
    byRarity: {},
    byClub: {},
  };
  const draftTokens = summary?.draftTokens ?? 0;
  const unopenedCount = summary?.unopenedPacks?.length || 0;
  const totalSpares = completion.totalSpareCount ?? 0;

  const filteredPlayers = useMemo(() => {
    const q = search.trim().toLowerCase();
    return rosterPlayers
      .filter((p) => {
        if (selectedClub !== "ALL" && p.club !== selectedClub) return false;
        if (rarityFilter !== "all" && p.rarity !== rarityFilter) return false;
        const isOwned = Boolean(
          collection[p.id] && collection[p.id].totalPulled >= 1
        );
        if (ownedFilter === "owned" && !isOwned) return false;
        if (ownedFilter === "missing" && isOwned) return false;
        if (
          q &&
          !p.name.toLowerCase().includes(q) &&
          !p.club.toLowerCase().includes(q)
        ) {
          return false;
        }
        return true;
      })
      .sort((a, b) => {
        const ownedA = collection[a.id]?.totalPulled >= 1 ? 1 : 0;
        const ownedB = collection[b.id]?.totalPulled >= 1 ? 1 : 0;
        if (ownedB !== ownedA) return ownedB - ownedA;
        const rDiff =
          (RARITY_RANK[b.rarity] || 0) - (RARITY_RANK[a.rarity] || 0);
        if (rDiff !== 0) return rDiff;
        return (b.ovr || 0) - (a.ovr || 0) || a.name.localeCompare(b.name);
      });
  }, [rosterPlayers, collection, ownedFilter, rarityFilter, search, selectedClub]);

  const selectedClubBanner = useMemo(() => {
    if (selectedClub === "ALL") return null;
    const clubPlayers = rosterPlayers.filter((p) => p.club === selectedClub);
    const byRarity = {};
    for (const r of RARITY_ORDER) byRarity[r] = { owned: 0, total: 0 };
    const lockedLegendaries = [];
    let owned = 0;

    for (const p of clubPlayers) {
      if (byRarity[p.rarity]) byRarity[p.rarity].total += 1;
      const isOwned = Boolean(collection[p.id] && collection[p.id].totalPulled >= 1);
      if (isOwned) {
        owned += 1;
        if (byRarity[p.rarity]) byRarity[p.rarity].owned += 1;
      } else if (p.rarity === "legendary") {
        lockedLegendaries.push(p);
      }
    }
    const total = clubPlayers.length;
    return {
      code: selectedClub,
      swatch: getClubSwatch(selectedClub),
      owned,
      total,
      pct: total > 0 ? Number(((owned / total) * 100).toFixed(1)) : 0,
      byRarity,
      lockedLegendaries,
    };
  }, [selectedClub, rosterPlayers, collection]);

  return createPortal(
    <>
      <div
        className="bd bd-mob-sheet"
        onClick={(e) => {
          if (e.target === e.currentTarget && !craftTarget) onClose?.();
        }}
      >
        <div
          className="mod mod-mob-sheet cards-modal-wide"
          role="dialog"
          aria-modal="true"
          aria-label="2027 AFL Player Cards Hub"
        >
          <div className="cards-modal-head">
            <div>
              <div className="arc-kicker">
                SEASON {summary?.season || "2027"} PLAYER CARDS
              </div>
              <h2 style={{ margin: "2px 0 0", fontSize: 19, fontWeight: 900 }}>
                {activeTab === "vault"
                  ? "Duplicate Vault"
                  : activeTab === "shop"
                    ? "Club Pack Token Shop"
                    : "18-Club Player Binder"}
              </h2>
            </div>
            <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap", justifyContent: "flex-end" }}>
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
              {onOpenPacks && (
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
              <button
                type="button"
                className="btn btn-sm"
                onClick={onClose}
                aria-label="Close"
              >
                &times;
              </button>
            </div>
          </div>

          {/* Phase 2 Hub Navigation Tabs */}
          <div className="cards-hub-tabs" role="tablist" aria-label="Cards sections">
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === "binder"}
              className={`cards-hub-tab ${activeTab === "binder" ? "is-active" : ""}`}
              onClick={() => {
                hapticTap(5);
                setActiveTab("binder");
              }}
            >
              <span>📖 18-Club Binder</span>
              <span className="cards-hub-tab-badge">
                {completion.ownedUnique}/{completion.totalRoster}
              </span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === "vault"}
              className={`cards-hub-tab ${activeTab === "vault" ? "is-active" : ""}`}
              onClick={() => {
                hapticTap(5);
                setActiveTab("vault");
              }}
            >
              <span>♻️ Duplicate Vault</span>
              {totalSpares > 0 && (
                <span className="cards-hub-tab-badge">{totalSpares}</span>
              )}
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === "shop"}
              className={`cards-hub-tab ${activeTab === "shop" ? "is-active" : ""}`}
              onClick={() => {
                hapticTap(5);
                setActiveTab("shop");
              }}
            >
              <span>🛒 Token Shop</span>
            </button>
          </div>

          <div className="cards-modal-body">
            {activeTab === "vault" ? (
              <DuplicateVaultView
                playerId={playerId}
                summary={summary}
                rosterPlayers={rosterPlayers}
                onUpdated={onSummaryChanged}
                onToast={onToast}
              />
            ) : activeTab === "shop" ? (
              <TokenShopView
                playerId={playerId}
                summary={summary}
                clubs={clubs}
                defaultClub={defaultClub}
                onPurchased={onSummaryChanged}
                onOpenPacks={onOpenPacks}
                onToast={onToast}
              />
            ) : (
              <>
                {/* Overall Completion Header */}
                <div style={{ marginBottom: 14 }}>
                  <div
                    style={{
                      display: "flex",
                      flexWrap: "wrap",
                      alignItems: "baseline",
                      justifyContent: "space-between",
                      gap: 8,
                    }}
                  >
                    <strong style={{ fontSize: 15 }}>
                      Overall Collection: {completion.ownedUnique} /{" "}
                      {completion.totalRoster} ({completion.completionPct}%)
                    </strong>
                    <span className="sub" style={{ fontSize: 12 }}>
                      Tap any locked player to Direct Craft
                      {summary?.badges?.includes("founding_collector")
                        ? " · 🏅 Founding Collector"
                        : ""}
                    </span>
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

                {/* Rarity Breakdown Chips */}
                <div className="cards-stats-strip">
                  {[...RARITY_ORDER].reverse().map((r) => {
                    const rMeta = RARITY_META[r];
                    const stat = completion.byRarity?.[r] || {
                      owned: 0,
                      total: 0,
                    };
                    return (
                      <button
                        key={r}
                        type="button"
                        className="cards-stat-chip"
                        style={{
                          cursor: "pointer",
                          borderColor:
                            rarityFilter === r ? rMeta.color : undefined,
                        }}
                        onClick={() => {
                          hapticTap(4);
                          setRarityFilter((prev) => (prev === r ? "all" : r));
                        }}
                      >
                        <span
                          className="binder-club-dot"
                          style={{ background: rMeta.color }}
                        />
                        <span>{rMeta.label}:</span>
                        <strong>
                          {stat.owned}/{stat.total}
                        </strong>
                      </button>
                    );
                  })}
                </div>

                {/* 18-Club Selector Tabs */}
                <div
                  className="binder-club-tabs"
                  role="tablist"
                  aria-label="AFL Clubs"
                >
                  <button
                    type="button"
                    role="tab"
                    aria-selected={selectedClub === "ALL"}
                    className={`binder-club-tab ${
                      selectedClub === "ALL" ? "is-active" : ""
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

                  {clubs.map((code) => {
                    const sw = getClubSwatch(code);
                    const cStat = completion.byClub?.[code] || {
                      owned: 0,
                      total: 0,
                      pct: 0,
                    };
                    return (
                      <button
                        key={code}
                        type="button"
                        role="tab"
                        aria-selected={selectedClub === code}
                        className={`binder-club-tab ${
                          selectedClub === code ? "is-active" : ""
                        }`}
                        onClick={() => {
                          hapticTap(4);
                          setSelectedClub(code);
                        }}
                        title={`${sw.name}: ${cStat.owned} of ${cStat.total} (${cStat.pct}%)`}
                      >
                        <div className="binder-club-tab-top">
                          <span
                            style={{
                              display: "inline-flex",
                              alignItems: "center",
                              gap: 5,
                            }}
                          >
                            <span
                              className="binder-club-dot"
                              style={{ background: sw.primary }}
                            />
                            {code}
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
                              background: sw.primary,
                            }}
                          />
                        </div>
                      </button>
                    );
                  })}
                </div>

                {/* Club-Themed Guernsey Binder Banner */}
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
                          alignItems: "baseline",
                          justifyContent: "space-between",
                          gap: 8,
                        }}
                      >
                        <strong style={{ fontSize: 16 }}>
                          {selectedClubBanner.swatch.name} ({selectedClubBanner.code})
                        </strong>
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

                {/* Filters */}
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

                  <select
                    className="inp"
                    style={{
                      width: "auto",
                      minWidth: 130,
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

                  <input
                    type="search"
                    className="inp"
                    style={{
                      flex: 1,
                      minWidth: 160,
                      padding: "6px 10px",
                      fontSize: 12.5,
                    }}
                    placeholder="Search player name..."
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    aria-label="Search player name"
                  />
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
      </div>

      {inspectTarget && collection[inspectTarget.id] && (
        <CardInspectorModal
          playerId={playerId}
          card={inspectTarget}
          entry={collection[inspectTarget.id]}
          pinnedShowcase={summary?.pinnedShowcase || []}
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
    </>,
    document.body
  );
}
