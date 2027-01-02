import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import roster2027 from "../../data/afl_roster_2027.json";
import {
  CRAFT_TOKEN_COSTS,
  RARITY_META,
  RARITY_ORDER,
  claimClubMasterReward,
  claimSetChallengeReward,
  getClubSwatch,
  getCompletedClubsCount,
  openLuckyDipChoice,
  updatePinnedShowcase,
} from "../../lib/cardsService";
import {
  isCardsSfxMuted,
  playCraftSuccess,
  playErrorBuzz,
  playPinToggle,
  playRewardFanfare,
  playTabSwitch,
  subscribeCardsSfxMuted,
  toggleCardsSfxMuted,
} from "../../lib/cardsSoundEngine";
import { fireConfetti } from "../../lib/confetti";
import { hapticTap } from "../../lib/haptics";
import { GuernseyPattern } from "../ClubBadge";
import Best22SquadView from "./Best22SquadView";
import { CardInspectorModal } from "./CardInspectorModal";
import { Chase23GameView } from "./Chase23GameView";
import { CollectorInspectModal } from "./CollectorInspectModal";
import { CraftPlayerModal } from "./CraftPlayerModal";
import { DailyCardClashView } from "./DailyCardClashView";
import { DraftGauntletView } from "./DraftGauntletView";
import { LuckyDipModal } from "./LuckyDipModal";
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

// #4 — Dynamic Collector Rank tier based on 2027 album completion %
function getCollectorRank(pct = 0) {
  const p = Number(pct) || 0;
  if (p >= 90) return { id: "hof", icon: "👑", label: "Hall of Fame Curator" };
  if (p >= 60) return { id: "prem", icon: "🏆", label: "Premiership Curator" };
  if (p >= 30) return { id: "mgr", icon: "📋", label: "List Manager" };
  if (p >= 10) return { id: "scout", icon: "🔎", label: "Club Scout" };
  return { id: "rookie", icon: "🌱", label: "Rookie Collector" };
}

// #20 — Human-readable pack source labels for "Earned Since Last Visit" digest
function formatPackSourceLabel(source = "") {
  const s = String(source || "").toLowerCase();
  if (s.includes("weekly_podium")) return "Weekly Podium";
  if (s.includes("daily_podium")) return "Daily Podium";
  if (s.includes("podium")) return "Podium Finish";
  if (s.includes("clean_sweep") || s.includes("sweep")) return "12-for-12 Clean Sweep";
  if (s.includes("daily_play") || s.includes("daily")) return "3 Games Played";
  const lvMatch = s.match(/level[_-]?(\d+)/i);
  if (lvMatch) return `Level ${lvMatch[1]}`;
  if (s.includes("level")) return "Level Up";
  if (s.includes("achievement")) return "Achievement Tier";
  if (s.includes("loyalty")) return "Founding Collector";
  if (s.includes("token_shop") || s.includes("shop")) return "Token Shop";
  if (s.includes("seed")) return "Starter Pack";
  return "Arcade Reward";
}

function formatPackLabel(pack) {
  const sizeMap = { small: "Small", large: "Large", jumbo: "Jumbo" };
  const tierMap = {
    standard: "Standard",
    club: pack?.clubId ? `${pack.clubId} Club` : "Club",
    gold: "Gold",
    elite: "Elite",
  };
  return `${sizeMap[pack?.size] || "Standard"} ${tierMap[pack?.tier] || "Standard"}`;
}

/**
 * 2027 AFL "My Collection" Hub (full-page standalone mode at /my-collection).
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
  jumpClubRequest = null,
  onActiveClubChange,
  completedTodayCount = 0,
  currentLevel = 0,
  onSummaryChanged,
  onOpenPacks,
  onToast,
  onClose,
}) {
  const rosterPlayers = useMemo(() => roster2027.players || [], []);
  const rosterById = useMemo(
    () => new Map(rosterPlayers.map((p) => [p.id, p])),
    [rosterPlayers]
  );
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
    if (next !== activeTab) playTabSwitch();
    setInternalTab(next);
    onTabChange?.(next);
  };
  const [squadSubTab, setSquadSubTab] = useState("best22"); // best22 | clash | draft
  const [milestonesSubTab, setMilestonesSubTab] = useState("sets"); // sets | leaderboard | milestones
  const [lbMode, setLbMode] = useState("album"); // album | best22 | prestige | gameplay
  const [lbClubFilter, setLbClubFilter] = useState("ALL");
  const [inspectedCollector, setInspectedCollector] = useState(() => {
    if (typeof window === "undefined") return null;
    try {
      const q = new URLSearchParams(window.location.search).get("inspect");
      return q ? { playerId: q, tab: "showcase" } : null;
    } catch {
      return null;
    }
  });
  const [activeLuckyDip, setActiveLuckyDip] = useState(null);
  const [claimingClubMaster, setClaimingClubMaster] = useState("");
  const [claimingSetId, setClaimingSetId] = useState("");

  const handleClaimClubMaster = async (clubCode) => {
    if (!clubCode || claimingClubMaster) return;
    setClaimingClubMaster(clubCode);
    hapticTap(12);
    try {
      const res = await claimClubMasterReward(playerId, clubCode);
      playRewardFanfare();
      fireConfetti();
      await onSummaryChanged?.(res);
      onToast?.(
        `👑 ${getClubSwatch(clubCode).name} Master claimed! +${res.tokensAwarded}🪙 & 1 Large Gold Pack!`,
        "ok"
      );
    } catch (err) {
      playErrorBuzz();
      onToast?.(err?.message || "Could not claim Club Master reward.", "err");
    } finally {
      setClaimingClubMaster("");
    }
  };

  const handleClaimSetChallenge = async (setId) => {
    if (!setId || claimingSetId) return;
    setClaimingSetId(setId);
    hapticTap(12);
    try {
      const res = await claimSetChallengeReward(playerId, setId);
      playRewardFanfare();
      fireConfetti();
      await onSummaryChanged?.(res);
      onToast?.(
        `🎁 "${res.title}" reward claimed! +${res.tokensAwarded}🪙${res.bonusPack ? " & Bonus Pack!" : "!"}`,
        "ok"
      );
    } catch (err) {
      playErrorBuzz();
      onToast?.(err?.message || "Could not claim Set Challenge reward.", "err");
    } finally {
      setClaimingSetId("");
    }
  };

  const handleOpenQueuedLuckyDip = async (pack) => {
    if (!pack?.packId) return;
    hapticTap(10);
    try {
      const res = await openLuckyDipChoice(playerId, { packId: pack.packId });
      await onSummaryChanged?.(res);
      setActiveLuckyDip(res.pendingLuckyDip);
    } catch (err) {
      playErrorBuzz();
      onToast?.(err?.message || "Could not open Lucky Dip Choice Pack.", "err");
    }
  };

  const [viewMode, setViewMode] = useState("grid"); // grid | album | vault (#14)
  const [gridDensity, setGridDensity] = useState(() => {
    if (typeof window === "undefined") return "standard";
    try {
      const saved = window.localStorage.getItem("fda_collection_density");
      if (["compact", "standard", "large"].includes(saved)) return saved;
    } catch {
      // ignore
    }
    return "standard";
  });
  const [albumClubsExpanded, setAlbumClubsExpanded] = useState(false);
  const [clubSort, setClubSort] = useState("az"); // az | closest | missing
  const [albumSort, setAlbumSort] = useState("guernsey"); // guernsey | ovr
  const [selectedClub, setSelectedClub] = useState("ALL");
  const [rarityFilter, setRarityFilter] = useState("all");
  const [positionFilter, setPositionFilter] = useState("all"); // all | MID | FWD | DEF | RUC
  const [variantFilter, setVariantFilter] = useState("all"); // all | silver_foil | gold_holo
  const [ownedFilter, setOwnedFilter] = useState("all"); // all | owned | missing
  const [search, setSearch] = useState("");
  const [craftTarget, setCraftTarget] = useState(null);
  const [inspectTarget, setInspectTarget] = useState(null);
  const [showcasePickerOpen, setShowcasePickerOpen] = useState(false);
  const [pinningId, setPinningId] = useState("");
  const [scrolledPast, setScrolledPast] = useState(false); // #9 Sticky Mini-Bar
  const [celebratedMilestone, setCelebratedMilestone] = useState(null); // #20
  const lastJumpNonceRef = useRef(0);

  // Sync external "Jump to My Club" requests from slide-out drawer (#7)
  useEffect(() => {
    if (
      jumpClubRequest?.club &&
      jumpClubRequest.nonce &&
      jumpClubRequest.nonce !== lastJumpNonceRef.current
    ) {
      lastJumpNonceRef.current = jumpClubRequest.nonce;
      setSelectedClub(jumpClubRequest.club);
      setViewMode("grid");
    }
  }, [jumpClubRequest]);

  // #9 — Track page scroll to slide in compact Sticky Mini-Bar
  useEffect(() => {
    if (!fullPage || typeof window === "undefined") return undefined;
    const onScroll = () => {
      setScrolledPast(window.scrollY > 280);
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    onScroll();
    return () => window.removeEventListener("scroll", onScroll);
  }, [fullPage]);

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
  const unopenedPacks = useMemo(
    () => summary?.unopenedPacks || [],
    [summary]
  );
  const unopenedCount = unopenedPacks.length;
  const isFoundingUser =
    summary?.loyaltyGrantVersion === "cards_v1" ||
    Boolean(summary?.badges?.includes("founding_collector"));

  // #19 — Optional Web Audio SFX mute toggle synced across My Collection
  const [sfxMuted, setSfxMuted] = useState(() => isCardsSfxMuted());
  useEffect(() => subscribeCardsSfxMuted(setSfxMuted), []);

  // #20 — "Earned Since Last Visit" Pack Digest
  const seenPacksKey = playerId ? `fda_cards_seen_packs_v1_${playerId}` : "";
  const [digestDismissNonce, setDigestDismissNonce] = useState(0);

  const seenPackIds = useMemo(() => {
    void digestDismissNonce;
    if (!seenPacksKey || typeof window === "undefined") return new Set();
    try {
      const raw = window.localStorage.getItem(seenPacksKey);
      const arr = raw ? JSON.parse(raw) : [];
      return new Set(Array.isArray(arr) ? arr : []);
    } catch {
      return new Set();
    }
  }, [seenPacksKey, digestDismissNonce]);

  const packDigestItems = useMemo(() => {
    if (!unopenedPacks.length) return [];
    const unseen = unopenedPacks.filter(
      (p) => p?.packId && !seenPackIds.has(p.packId)
    );
    if (!unseen.length) return [];
    const grouped = new Map();
    for (const p of unseen) {
      const label = formatPackLabel(p);
      const sourceLabel = formatPackSourceLabel(p.source);
      const key = `${label}__${sourceLabel}`;
      const existing = grouped.get(key);
      if (existing) {
        existing.count += 1;
      } else {
        grouped.set(key, { key, label, sourceLabel, count: 1 });
      }
    }
    return Array.from(grouped.values());
  }, [unopenedPacks, seenPackIds]);

  const dismissPackDigest = () => {
    const next = new Set(seenPackIds);
    for (const p of unopenedPacks) {
      if (p?.packId) next.add(p.packId);
    }
    if (seenPacksKey && typeof window !== "undefined") {
      try {
        window.localStorage.setItem(
          seenPacksKey,
          JSON.stringify(Array.from(next).slice(-200))
        );
      } catch {
        // ignore
      }
    }
    setDigestDismissNonce((n) => n + 1);
  };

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

  // #2 — Notify parent of active club so ambient backdrop glow updates dynamically
  useEffect(() => {
    onActiveClubChange?.(effectiveClub === "ALL" ? defaultClub || "" : effectiveClub);
  }, [effectiveClub, defaultClub, onActiveClubChange]);

  // #4 — Dynamic Collector Rank
  const collectorRank = useMemo(
    () => getCollectorRank(completion.completionPct || 0),
    [completion.completionPct]
  );

  // #11 — Silver Foil & Gold Holo counts + pinned showcase card objects
  const { silverCount, goldCount } = useMemo(() => {
    let s = 0;
    let g = 0;
    for (const entry of Object.values(collection)) {
      if (!entry || entry.totalPulled < 1) continue;
      if (entry.variant === "gold_holo") g += 1;
      else if (entry.variant === "silver_foil") s += 1;
    }
    return { silverCount: s, goldCount: g };
  }, [collection]);

  const pinnedIds = useMemo(
    () => (Array.isArray(summary?.pinnedShowcase) ? summary.pinnedShowcase : []),
    [summary]
  );

  const pinnedCards = useMemo(
    () =>
      pinnedIds
        .map((id) => {
          const c = rosterById.get(id);
          const e = collection[id];
          return c && e ? { card: c, entry: e } : null;
        })
        .filter(Boolean),
    [pinnedIds, rosterById, collection]
  );

  // #12 — Recent Pulls Activity Strip (last 10 owned cards by firstPulledAt)
  const recentPulls = useMemo(() => {
    const list = [];
    for (const [cid, entry] of Object.entries(collection)) {
      if (!entry || entry.totalPulled < 1) continue;
      const card = rosterById.get(cid);
      if (!card) continue;
      const ts = entry.firstPulledAt ? Date.parse(entry.firstPulledAt) : 0;
      list.push({ card, entry, ts: Number.isNaN(ts) ? 0 : ts });
    }
    list.sort(
      (a, b) =>
        b.ts - a.ts ||
        (RARITY_RANK[b.card.rarity] || 0) - (RARITY_RANK[a.card.rarity] || 0)
    );
    return list.slice(0, 10);
  }, [collection, rosterById]);

  // #13 — Favourite Club Quick-Access Spotlight
  const favouriteClubSpotlight = useMemo(() => {
    const code = String(defaultClub || "").trim().toUpperCase();
    if (!code || !clubs.includes(code)) return null;
    const cStat = completion.byClub?.[code] || { owned: 0, total: 0, pct: 0 };
    const lockedLegs = rosterPlayers.filter(
      (p) =>
        p.club === code &&
        p.rarity === "legendary" &&
        !(collection[p.id] && collection[p.id].totalPulled >= 1)
    ).length;
    return {
      code,
      swatch: getClubSwatch(code),
      owned: cStat.owned,
      total: cStat.total,
      pct: cStat.pct,
      lockedLegs,
    };
  }, [defaultClub, clubs, completion.byClub, rosterPlayers, collection]);

  // #14 — Trophy Case / Rare Vault shelves (Gold Holo, Legendaries, Epics, Silver Foil)
  const vaultShelves = useMemo(() => {
    const goldHolos = [];
    const legendaries = [];
    const epics = [];
    const silverFoils = [];
    for (const card of rosterPlayers) {
      const entry = collection[card.id];
      if (!entry || entry.totalPulled < 1) continue;
      if (entry.variant === "gold_holo") goldHolos.push({ card, entry });
      else if (card.rarity === "legendary") legendaries.push({ card, entry });
      else if (card.rarity === "epic") epics.push({ card, entry });
      else if (entry.variant === "silver_foil") silverFoils.push({ card, entry });
    }
    const byOvr = (a, b) => (b.card.ovr || 0) - (a.card.ovr || 0);
    return [
      { id: "gold", title: "🌟 Gold Holo Shelf", items: goldHolos.sort(byOvr) },
      { id: "leg", title: "👑 Legendary Vault", items: legendaries.sort(byOvr) },
      { id: "epic", title: "⚡ Epic Showcase", items: epics.sort(byOvr) },
      { id: "silver", title: "✨ Silver Foil Shelf", items: silverFoils.sort(byOvr) },
    ].filter((s) => s.items.length > 0);
  }, [rosterPlayers, collection]);

  // #16 — Persist grid density preference
  const changeGridDensity = (next) => {
    hapticTap(4);
    setGridDensity(next);
    try {
      window.localStorage.setItem("fda_collection_density", next);
    } catch {
      // ignore
    }
  };

  // #17 — Active filter chips & 1-tap reset
  const activeFilterChips = useMemo(() => {
    const chips = [];
    if (ownedFilter !== "all") {
      chips.push({
        id: "owned",
        label: ownedFilter === "owned" ? "Owned Only" : "Missing Only",
        clear: () => setOwnedFilter("all"),
      });
    }
    if (positionFilter !== "all") {
      chips.push({
        id: "pos",
        label: `Pos: ${positionFilter}`,
        clear: () => setPositionFilter("all"),
      });
    }
    if (rarityFilter !== "all") {
      chips.push({
        id: "rarity",
        label: RARITY_META[rarityFilter]?.label || rarityFilter,
        clear: () => setRarityFilter("all"),
      });
    }
    if (variantFilter !== "all") {
      chips.push({
        id: "variant",
        label: variantFilter === "gold_holo" ? "🌟 Gold Holo" : "✨ Silver Foil",
        clear: () => setVariantFilter("all"),
      });
    }
    if (search.trim()) {
      chips.push({
        id: "search",
        label: `"${search.trim()}"`,
        clear: () => setSearch(""),
      });
    }
    return chips;
  }, [ownedFilter, positionFilter, rarityFilter, variantFilter, search]);

  const resetAllFilters = () => {
    hapticTap(5);
    setOwnedFilter("all");
    setPositionFilter("all");
    setRarityFilter("all");
    setVariantFilter("all");
    setSearch("");
  };

  // #18 — In-place 1-tap Pin / Unpin to Showcase directly on owned cards
  const handleTogglePinCard = async (card) => {
    if (!card || pinningId) return;
    const isAlreadyPinned = pinnedIds.includes(card.id);
    if (!isAlreadyPinned && pinnedIds.length >= 3) {
      onToast?.("Showcase full (3/3) — unpin a card first to swap.");
      return;
    }
    setPinningId(card.id);
    hapticTap(8);
    try {
      const nextIds = isAlreadyPinned
        ? pinnedIds.filter((id) => id !== card.id)
        : [...pinnedIds, card.id].slice(0, 3);
      const res = await updatePinnedShowcase(playerId, nextIds);
      await onSummaryChanged?.(res);
      onToast?.(
        isAlreadyPinned
          ? `Unpinned ${card.name} from Showcase`
          : `⭐ Pinned ${card.name} to Showcase (${nextIds.length}/3)`
      );
    } catch (err) {
      onToast?.(err?.message || "Could not update Showcase.");
    } finally {
      setPinningId("");
    }
  };

  // #20 — Check for newly unlocked Milestones after a pack rip or craft
  const checkMilestoneUnlock = () => {
    if (!playerId || typeof window === "undefined") return;
    const key = `fda_cards_milestones_${playerId}`;
    let prevDone = [];
    try {
      prevDone = JSON.parse(window.localStorage.getItem(key) || "[]");
    } catch {
      prevDone = [];
    }
    const prevSet = new Set(Array.isArray(prevDone) ? prevDone : []);
    const nowDone = collectorMilestones.filter((m) => m.value >= m.target);
    const newlyUnlocked = nowDone.find((m) => !prevSet.has(m.id));
    try {
      window.localStorage.setItem(key, JSON.stringify(nowDone.map((m) => m.id)));
    } catch {
      // ignore
    }
    if (newlyUnlocked && prevSet.size > 0) {
      setCelebratedMilestone(newlyUnlocked);
      fireConfetti();
    }
  };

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
      {/* #9 — Compact Sticky Mini-Bar on Scroll */}
      {fullPage && scrolledPast && (
        <div className="collection-scroll-minibar">
          <div className="collection-scroll-minibar-left">
            {selectedClubBanner ? (
              <>
                <span
                  className="binder-club-dot"
                  style={{ background: selectedClubBanner.swatch.primary }}
                />
                <strong>{selectedClubBanner.swatch.name}</strong>
                <span>
                  {selectedClubBanner.owned}/{selectedClubBanner.total}
                </span>
              </>
            ) : (
              <>
                <strong>My Collection</strong>
                <span>
                  {completion.ownedUnique}/{completion.totalRoster} (
                  {completion.completionPct}%)
                </span>
              </>
            )}
          </div>
          <div className="collection-scroll-minibar-right">
            <span className="cards-token-pill is-mini">
              🪙 {draftTokens.toLocaleString()}
            </span>
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => {
                hapticTap(5);
                window.scrollTo({ top: 0, behavior: "smooth" });
              }}
            >
              ↑ Top
            </button>
          </div>
        </div>
      )}

      {/* #20 — Milestone Celebration Banner */}
      {celebratedMilestone && (
        <div className="collection-milestone-toast" role="status">
          <span>
            🎉 <strong>Milestone Unlocked:</strong> {celebratedMilestone.icon}{" "}
            {celebratedMilestone.title}!
          </span>
          <div style={{ display: "flex", gap: 6 }}>
            <button
              type="button"
              className="btn btn-p btn-sm"
              onClick={() => {
                setCelebratedMilestone(null);
                setActiveTab("milestones");
              }}
            >
              View Milestones →
            </button>
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => setCelebratedMilestone(null)}
              aria-label="Dismiss milestone banner"
            >
              &times;
            </button>
          </div>
        </div>
      )}

      <div className={fullPage ? "collection-page-head" : "cards-modal-head"}>
        <div>
          <div className="collection-head-pills">
            {/* #15 — Season Selector Pill */}
            <span className="collection-season-pill">
              <span className="collection-season-dot" aria-hidden="true" />
              Season {summary?.season || "2027"} · Series 1
            </span>
            {/* #4 — Dynamic Collector Rank Crest */}
            <span className={`collection-rank-pill is-${collectorRank.id}`}>
              {collectorRank.icon} {collectorRank.label}
            </span>
          </div>
          <h1 className="collection-display-title">
            {activeTab === "binder"
              ? "My Collection · 18-Club Binder"
              : activeTab === "squad"
                ? "My Collection · Mini Games"
                : activeTab === "packs"
                  ? "My Collection · Packs"
                  : activeTab === "shop"
                    ? "My Collection · Token Shop"
                    : activeTab === "milestones"
                      ? "My Collection · Milestones"
                      : "My Collection"}
            <span className="collection-beta-badge is-lg">BETA</span>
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
            className="btn btn-sm cards-sfx-btn"
            onClick={() => {
              hapticTap(4);
              toggleCardsSfxMuted();
            }}
            title={sfxMuted ? "Unmute sound effects" : "Mute sound effects"}
            aria-pressed={!sfxMuted}
            aria-label={sfxMuted ? "Sound effects muted" : "Sound effects on"}
          >
            {sfxMuted ? "🔇" : "🔊"}
          </button>
          <button
            type="button"
            className="btn btn-sm"
            onClick={() => {
              hapticTap(6);
              setShowcasePickerOpen(true);
            }}
            title="Pin up to 3 favourite cards to your profile showcase"
          >
            ⭐ Showcase ({pinnedIds.length}/3)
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

      {/* Prominent 6-Tile Sub-Menu Navigation (6 cols desktop / 3x2 mobile, no horizontal scroll) */}
      <div
        className={`cards-hub-tabs ${fullPage ? "is-fullpage is-tile-grid is-six-tabs" : ""}`}
        role="tablist"
        aria-label="My Collection sections"
      >
        {fullPage && (
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === "home"}
            className={`cards-hub-tab is-tile ${
              activeTab === "home" ? "is-active" : ""
            }`}
            onClick={() => {
              hapticTap(5);
              setActiveTab("home");
            }}
          >
            <span className="cards-hub-tab-ico" aria-hidden="true">🏠</span>
            <span className="cards-hub-tab-lbl">Home</span>
            <span className="cards-hub-tab-badge">
              {completion.completionPct}%
            </span>
          </button>
        )}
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
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === "squad"}
          className={`cards-hub-tab ${fullPage ? "is-tile" : ""} ${
            activeTab === "squad" ? "is-active" : ""
          }`}
          onClick={() => {
            hapticTap(5);
            setActiveTab("squad");
          }}
        >
          <span className="cards-hub-tab-ico" aria-hidden="true">🎮</span>
          <span className="cards-hub-tab-lbl">Play</span>
          {!summary?.dailyClashToday ? (
            <span className="cards-hub-tab-badge is-hot">Live</span>
          ) : (
            <span className="cards-hub-tab-badge">4 Modes</span>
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
          <span className="cards-hub-tab-lbl">
            {fullPage ? "Goals" : "Milestones"}
          </span>
          <span className="cards-hub-tab-badge">
            {collectorMilestones.filter((m) => m.value >= m.target).length}/
            {collectorMilestones.length}
          </span>
        </button>
      </div>

      {/* #20 — "Earned Since Last Visit" Pack Digest Strip */}
      {packDigestItems.length > 0 && activeTab !== "packs" && (
        <div className="pack-digest-strip" role="status" aria-live="polite">
          <div className="pack-digest-main">
            <span className="pack-digest-title">🎁 Earned Since Last Visit</span>
            <div className="pack-digest-chips">
              {packDigestItems.map((item) => (
                <span key={item.key} className="pack-digest-chip">
                  <strong>+{item.count} {item.label}</strong>
                  <span>({item.sourceLabel})</span>
                </span>
              ))}
            </div>
          </div>
          <div className="pack-digest-actions">
            <button
              type="button"
              className="btn btn-sm btn-p"
              onClick={() => {
                hapticTap(8);
                dismissPackDigest();
                if (fullPage) {
                  setActiveTab("packs");
                } else {
                  onOpenPacks?.();
                }
              }}
            >
              Open Now →
            </button>
            <button
              type="button"
              className="pack-digest-close"
              onClick={dismissPackDigest}
              aria-label="Dismiss pack digest"
              title="Dismiss"
            >
              &times;
            </button>
          </div>
        </div>
      )}

      <div
        key={activeTab}
        className={`${fullPage ? "collection-page-body" : "cards-modal-body"} collection-tab-animate`}
      >
        {activeTab === "home" && fullPage ? (
          <div className="mc-home-wrap">
            {/* 1. Sleek Collection Overview Hero */}
            <div className="mc-home-hero">
              <div className="mc-home-hero-top">
                <div className="mc-home-ring-block">
                  <svg
                    className="collection-ov-ring"
                    viewBox="0 0 64 64"
                    width="68"
                    height="68"
                    aria-hidden="true"
                  >
                    <circle
                      cx="32"
                      cy="32"
                      r="26"
                      fill="none"
                      stroke="rgba(148,163,184,0.22)"
                      strokeWidth="6"
                    />
                    <circle
                      cx="32"
                      cy="32"
                      r="26"
                      fill="none"
                      stroke="#2563eb"
                      strokeWidth="6"
                      strokeLinecap="round"
                      strokeDasharray={`${Math.round(
                        (Math.min(100, completion.completionPct || 0) / 100) * 163.36
                      )} 163.36`}
                      transform="rotate(-90 32 32)"
                    />
                  </svg>
                  <div>
                    <div className="mc-home-big-stat">
                      {completion.ownedUnique}
                      <span>/{completion.totalRoster}</span>
                    </div>
                    <div className="mc-home-sub-stat">
                      <strong>{completion.completionPct}%</strong> ·{" "}
                      {getCompletedClubsCount(completion.byClub)}/18 Clubs · ✨{silverCount} · 🌟
                      {goldCount}
                    </div>
                  </div>
                </div>

                <div className="mc-home-hero-ctas">
                  {unopenedCount > 0 ? (
                    <button
                      type="button"
                      className="btn btn-sm btn-p"
                      onClick={() => {
                        hapticTap(7);
                        setActiveTab("packs");
                      }}
                    >
                      🃏 Open {unopenedCount} {unopenedCount === 1 ? "Pack" : "Packs"}
                    </button>
                  ) : (
                    onBackToArcade && (
                      <button
                        type="button"
                        className="btn btn-sm btn-p"
                        onClick={() => {
                          hapticTap(7);
                          onBackToArcade();
                        }}
                      >
                        🎮 Play Arcade for Packs
                      </button>
                    )
                  )}
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={() => {
                      hapticTap(6);
                      setSquadSubTab("clash");
                      setActiveTab("squad");
                    }}
                  >
                    ⚔️ {summary?.dailyClashToday ? "View Clash" : "Play Daily Clash"}
                  </button>
                </div>
              </div>
            </div>

            {/* Empty-Queue CTA: send back to Daily Arcade to earn packs */}
            {unopenedCount === 0 && onBackToArcade && (
              <div className="pack-digest-strip">
                <div className="pack-digest-main">
                  <span className="pack-digest-title">
                    🎮 Out of Packs? Earn More in Today&apos;s Arcade!
                  </span>
                  <span className="sub" style={{ fontSize: 12 }}>
                    Play 3 games for a Small Standard pack, or hit a 12-for-12
                    Clean Sweep for a Large Standard pack.
                  </span>
                </div>
                <div className="pack-digest-actions">
                  <button
                    type="button"
                    className="btn btn-sm btn-p"
                    onClick={() => {
                      hapticTap(8);
                      onBackToArcade();
                    }}
                  >
                    🎮 Play Today&apos;s Games →
                  </button>
                </div>
              </div>
            )}

            {/* 2. Jump to Favourite Club Spotlight (e.g. St Kilda) */}
            {favouriteClubSpotlight && (
              <button
                type="button"
                className="mc-home-fav-card"
                style={{
                  "--fav-c1": favouriteClubSpotlight.swatch.primary,
                  "--fav-c2": favouriteClubSpotlight.swatch.accent,
                }}
                onClick={() => {
                  hapticTap(8);
                  setSelectedClub(favouriteClubSpotlight.code);
                  setViewMode("grid");
                  setActiveTab("binder");
                }}
              >
                <svg
                  viewBox="0 0 24 24"
                  preserveAspectRatio="none"
                  className="mc-home-fav-bg"
                  aria-hidden="true"
                >
                  <GuernseyPattern code={favouriteClubSpotlight.code} />
                </svg>
                <div className="mc-home-fav-scrim" aria-hidden="true" />
                <div className="mc-home-fav-content">
                  <div>
                    <div className="mc-home-fav-kicker">❤️ YOUR CLUB</div>
                    <div className="mc-home-fav-title">
                      Jump to {favouriteClubSpotlight.swatch.name}
                    </div>
                    <div className="mc-home-fav-meta">
                      {favouriteClubSpotlight.owned}/
                      {favouriteClubSpotlight.total} cards owned (
                      {favouriteClubSpotlight.pct}%)
                      {favouriteClubSpotlight.lockedLegs > 0
                        ? ` · ${favouriteClubSpotlight.lockedLegs} Legendary left`
                        : " · All Legendaries owned!"}
                    </div>
                  </div>
                  <span className="mc-home-fav-cta">Open Club →</span>
                </div>
              </button>
            )}

            {/* 3. Quick Links to All Sub-Sections */}
            <div className="mc-home-section-head">
              <strong>Explore My Collection</strong>
            </div>
            <div className="mc-home-links-grid">
              <button
                type="button"
                className="mc-home-link-card"
                onClick={() => {
                  hapticTap(6);
                  setActiveTab("binder");
                }}
              >
                <span className="mc-home-link-ico" aria-hidden="true">📖</span>
                <div className="mc-home-link-body">
                  <strong>18-Club Binder</strong>
                  <span>
                    {completion.ownedUnique}/{completion.totalRoster} cards collected
                    {newCardIds.size > 0 ? ` · ${newCardIds.size} new` : ""}
                  </span>
                </div>
                <span className="mc-home-link-arrow">→</span>
              </button>

              <button
                type="button"
                className="mc-home-link-card"
                onClick={() => {
                  hapticTap(6);
                  setActiveTab("squad");
                }}
              >
                <span className="mc-home-link-ico" aria-hidden="true">🎮</span>
                <div className="mc-home-link-body">
                  <strong>Mini Games</strong>
                  <span>Best 22 · Daily Clash · Weekly Draft · Chase 23–0</span>
                </div>
                <span className="mc-home-link-arrow">→</span>
              </button>

              <button
                type="button"
                className={`mc-home-link-card ${
                  unopenedCount > 0 ? "is-hot" : ""
                }`}
                onClick={() => {
                  hapticTap(6);
                  setActiveTab("packs");
                }}
              >
                <span className="mc-home-link-ico" aria-hidden="true">🃏</span>
                <div className="mc-home-link-body">
                  <strong>Unopened Packs</strong>
                  <span>
                    {unopenedCount > 0
                      ? `${unopenedCount} pack${unopenedCount === 1 ? "" : "s"} ready to rip!`
                      : "Check queue & how to earn packs"}
                  </span>
                </div>
                <span className="mc-home-link-arrow">→</span>
              </button>

              <button
                type="button"
                className="mc-home-link-card"
                onClick={() => {
                  hapticTap(6);
                  setActiveTab("shop");
                }}
              >
                <span className="mc-home-link-ico" aria-hidden="true">🛒</span>
                <div className="mc-home-link-body">
                  <strong>Token Shop</strong>
                  <span>
                    🪙 {draftTokens.toLocaleString()} tokens · Buy Club Packs
                  </span>
                </div>
                <span className="mc-home-link-arrow">→</span>
              </button>

              <button
                type="button"
                className="mc-home-link-card"
                onClick={() => {
                  hapticTap(6);
                  setActiveTab("milestones");
                }}
              >
                <span className="mc-home-link-ico" aria-hidden="true">🏆</span>
                <div className="mc-home-link-body">
                  <strong>Milestones &amp; Goals</strong>
                  <span>
                    {collectorMilestones.filter((m) => m.value >= m.target).length}/
                    {collectorMilestones.length} collector goals completed
                  </span>
                </div>
                <span className="mc-home-link-arrow">→</span>
              </button>
            </div>

            {/* 4. 3-Card Profile Showcase */}
            <div className="mc-home-showcase-card">
              <div className="collection-ov-showcase-head">
                <strong>⭐ Profile Showcase ({pinnedCards.length}/3)</strong>
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={() => {
                    hapticTap(5);
                    setShowcasePickerOpen(true);
                  }}
                >
                  Edit Showcase
                </button>
              </div>
              {pinnedCards.length > 0 ? (
                <div className="mc-home-showcase-grid">
                  {pinnedCards.map(({ card, entry }) => (
                    <PlayerCardTile
                      key={card.id}
                      card={card}
                      entry={entry}
                      owned
                      onInspectClick={(c) => {
                        hapticTap(5);
                        setInspectTarget(c);
                      }}
                    />
                  ))}
                </div>
              ) : (
                <div className="sub" style={{ fontSize: 12.5, padding: "8px 0" }}>
                  Pin up to 3 favourite cards to display on your public profile and
                  here on your Collection Home.
                </div>
              )}
            </div>

            {/* 5. Recent Pulls Strip */}
            {recentPulls.length > 0 && (
              <div className="collection-recent-wrap">
                <div className="collection-recent-head">
                  <span>⚡ Recent Pulls</span>
                  <span className="sub" style={{ fontSize: 11 }}>
                    Tap any card to inspect
                  </span>
                </div>
                <div className="collection-recent-strip">
                  {recentPulls.map(({ card, entry }) => {
                    const sw = getClubSwatch(card.club);
                    const rMeta = RARITY_META[card.rarity] || RARITY_META.common;
                    return (
                      <button
                        key={card.id}
                        type="button"
                        className={`collection-recent-chip rarity-${card.rarity}`}
                        style={{ borderColor: rMeta.border }}
                        onClick={() => {
                          hapticTap(5);
                          setInspectTarget(card);
                        }}
                      >
                        <span
                          className="binder-club-dot"
                          style={{ background: sw.primary }}
                        />
                        <span className="collection-recent-name">
                          {card.name}
                        </span>
                        <strong className="collection-recent-ovr">
                          {card.ovr}
                        </strong>
                        {entry.variant === "gold_holo" ? (
                          <span>🌟</span>
                        ) : entry.variant === "silver_foil" ? (
                          <span>✨</span>
                        ) : card.rarity === "legendary" ? (
                          <span>👑</span>
                        ) : null}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        ) : activeTab === "squad" ? (
          <div>
            <div className="mg-mode-grid" role="tablist" aria-label="Mini Games Modes">
              <button
                type="button"
                role="tab"
                aria-selected={squadSubTab === "best22"}
                className={`mg-mode-card ${squadSubTab === "best22" ? "is-active" : ""}`}
                onClick={() => {
                  if (squadSubTab !== "best22") playTabSwitch();
                  setSquadSubTab("best22");
                }}
              >
                <div className="mg-mode-top">
                  <span className="mg-mode-ico">🏟️</span>
                  <span
                    className={`mg-mode-status ${
                      summary?.best22SimToday ? "is-done" : "is-ready"
                    }`}
                  >
                    {summary?.best22SimToday ? "✓ Played" : "● Sim Ready"}
                  </span>
                </div>
                <strong className="mg-mode-title">Best 22 Oval</strong>
                <span className="mg-mode-sub">Daily Historical Sim</span>
              </button>

              <button
                type="button"
                role="tab"
                aria-selected={squadSubTab === "clash"}
                className={`mg-mode-card ${squadSubTab === "clash" ? "is-active" : ""}`}
                onClick={() => {
                  if (squadSubTab !== "clash") playTabSwitch();
                  setSquadSubTab("clash");
                }}
              >
                <div className="mg-mode-top">
                  <span className="mg-mode-ico">⚔️</span>
                  <span
                    className={`mg-mode-status ${
                      summary?.dailyClashToday ? "is-done" : "is-ready"
                    }`}
                  >
                    {summary?.dailyClashToday ? "✓ Done" : "● Ready Today"}
                  </span>
                </div>
                <strong className="mg-mode-title">5-Card Clash</strong>
                <span className="mg-mode-sub">Daily 1v1 Duels</span>
              </button>

              <button
                type="button"
                role="tab"
                aria-selected={squadSubTab === "draft"}
                className={`mg-mode-card ${squadSubTab === "draft" ? "is-active" : ""}`}
                onClick={() => {
                  if (squadSubTab !== "draft") playTabSwitch();
                  setSquadSubTab("draft");
                }}
              >
                <div className="mg-mode-top">
                  <span className="mg-mode-ico">📋</span>
                  <span
                    className={`mg-mode-status ${
                      summary?.draftGauntletThisWeek ? "is-done" : "is-ready"
                    }`}
                  >
                    {summary?.draftGauntletThisWeek ? "✓ Done · ∞" : "● Weekly Live"}
                  </span>
                </div>
                <strong className="mg-mode-title">Weekly Draft</strong>
                <span className="mg-mode-sub">8-Club Knockout</span>
              </button>

              <button
                type="button"
                role="tab"
                aria-selected={squadSubTab === "chase23"}
                className={`mg-mode-card ${squadSubTab === "chase23" ? "is-active" : ""}`}
                onClick={() => {
                  if (squadSubTab !== "chase23") playTabSwitch();
                  setSquadSubTab("chase23");
                }}
              >
                <div className="mg-mode-top">
                  <span className="mg-mode-ico">🏆</span>
                  <span className="mg-mode-status is-free">∞ Free Play</span>
                </div>
                <strong className="mg-mode-title">Chase 23–0</strong>
                <span className="mg-mode-sub">23-Rd Season Draft</span>
              </button>
            </div>

            {squadSubTab === "clash" ? (
              <DailyCardClashView
                playerId={playerId}
                summary={summary}
                onClashComplete={async () => {
                  await onSummaryChanged?.();
                }}
                onOpenPacks={() => setActiveTab("packs")}
                onToast={onToast}
              />
            ) : squadSubTab === "draft" ? (
              <DraftGauntletView
                playerId={playerId}
                onComplete={async () => {
                  await onSummaryChanged?.();
                }}
                onOpenPacks={() => setActiveTab("packs")}
                onToast={onToast}
              />
            ) : squadSubTab === "chase23" ? (
              <Chase23GameView
                playerId={playerId}
                rosterPlayers={rosterPlayers}
                collection={collection}
                communityLeaderboard={summary?.chase23Leaderboard || []}
                onRunRecorded={async () => {
                  await onSummaryChanged?.();
                }}
                onToast={onToast}
              />
            ) : (
              <Best22SquadView
                key={playerId || "guest"}
                playerId={playerId}
                rosterPlayers={rosterPlayers}
                collection={collection}
                onSimComplete={async () => {
                  await onSummaryChanged?.();
                }}
                onOpenBest22Ladder={() => {
                  setMilestonesSubTab("leaderboard");
                  setLbMode("best22");
                  setActiveTab("milestones");
                }}
                onOpenPacks={() => setActiveTab("packs")}
                onToast={onToast}
              />
            )}
          </div>
        ) : activeTab === "packs" && fullPage ? (
          <PackOpeningTheatreModal
            playerId={playerId}
            summary={summary}
            completedTodayCount={completedTodayCount}
            currentLevel={currentLevel}
            embedded
            onPackOpened={async () => {
              await onSummaryChanged?.();
              checkMilestoneUnlock();
            }}
            onOpenLuckyDip={handleOpenQueuedLuckyDip}
            onOpenBinder={() => setActiveTab("binder")}
            onPlayDailyGames={onBackToArcade}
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
            onOpenLuckyDip={(pending) => setActiveLuckyDip(pending)}
            onToast={onToast}
          />
        ) : activeTab === "milestones" ? (
          <div>
            <div className="collection-subtab-bar">
              <button
                type="button"
                className={`collection-subtab-pill ${milestonesSubTab === "sets" ? "is-active" : ""}`}
                onClick={() => {
                  if (milestonesSubTab !== "sets") playTabSwitch();
                  setMilestonesSubTab("sets");
                }}
              >
                📚 Mini-Binder Sets
                {(summary?.setChallenges || []).some((s) => s.claimable) && (
                  <span className="collection-subtab-dot" aria-label="Reward ready" />
                )}
              </button>
              <button
                type="button"
                className={`collection-subtab-pill ${milestonesSubTab === "leaderboard" ? "is-active" : ""}`}
                onClick={() => {
                  if (milestonesSubTab !== "leaderboard") playTabSwitch();
                  setMilestonesSubTab("leaderboard");
                }}
              >
                🏆 Collector Leaderboard
              </button>
              <button
                type="button"
                className={`collection-subtab-pill ${milestonesSubTab === "milestones" ? "is-active" : ""}`}
                onClick={() => {
                  if (milestonesSubTab !== "milestones") playTabSwitch();
                  setMilestonesSubTab("milestones");
                }}
              >
                🏅 Milestones
              </button>
            </div>

            {milestonesSubTab === "sets" ? (
              /* #9 — Position & Line Set Challenges ("Mini-Binders") */
              <div className="milestones-grid">
                {(summary?.setChallenges || []).map((s) => {
                  const pct = Math.min(
                    100,
                    Math.round((s.current / Math.max(1, s.target)) * 100)
                  );
                  return (
                    <div
                      key={s.id}
                      className={`milestone-card ${s.claimed ? "is-done" : s.claimable ? "is-claimable" : ""}`}
                    >
                      <div className="milestone-top">
                        <span>
                          {s.icon} <strong>{s.title}</strong>
                        </span>
                        <span style={{ fontSize: 12, fontWeight: 900 }}>
                          {s.claimed
                            ? "✅ Claimed"
                            : `${s.current}/${s.target}`}
                        </span>
                      </div>
                      <div className="sub" style={{ fontSize: 12, marginTop: 3 }}>
                        {s.description}
                      </div>
                      <div className="set-reward-line">
                        🎁 Reward: <strong>{s.rewardLabel}</strong>
                      </div>
                      <div className="binder-progress-bar" style={{ marginTop: 6 }}>
                        <div
                          className="binder-progress-fill"
                          style={{
                            width: `${pct}%`,
                            background: s.completed
                              ? "linear-gradient(90deg, #16a34a, #22c55e)"
                              : undefined,
                          }}
                        />
                      </div>
                      {s.claimable && (
                        <button
                          type="button"
                          className="btn btn-p btn-sm"
                          style={{ width: "100%", marginTop: 8 }}
                          disabled={claimingSetId === s.id}
                          onClick={() => handleClaimSetChallenge(s.id)}
                        >
                          {claimingSetId === s.id
                            ? "Claiming…"
                            : "🎁 Claim Set Reward"}
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            ) : milestonesSubTab === "leaderboard" ? (
              /* All 4 Collector Leaderboards + Club Filter + 1-Tap Inspect */
              <div className="collector-lb-wrap">
                <div className="collector-lb-top-bar">
                  <div className="seg" style={{ flex: 1 }}>
                    <button
                      type="button"
                      style={{ flex: 1 }}
                      className={lbMode === "album" ? "active" : ""}
                      onClick={() => {
                        hapticTap(5);
                        setLbMode("album");
                      }}
                    >
                      📚 Album %
                    </button>
                    <button
                      type="button"
                      style={{ flex: 1 }}
                      className={lbMode === "best22" ? "active" : ""}
                      onClick={() => {
                        hapticTap(5);
                        setLbMode("best22");
                      }}
                    >
                      🏟️ Best 22
                    </button>
                    <button
                      type="button"
                      style={{ flex: 1 }}
                      className={lbMode === "prestige" ? "active" : ""}
                      onClick={() => {
                        hapticTap(5);
                        setLbMode("prestige");
                      }}
                    >
                      ✨ Prestige
                    </button>
                    <button
                      type="button"
                      style={{ flex: 1 }}
                      className={lbMode === "gameplay" ? "active" : ""}
                      onClick={() => {
                        hapticTap(5);
                        setLbMode("gameplay");
                      }}
                    >
                      ⚔️ Clash &amp; Sim
                    </button>
                  </div>

                  {lbMode === "album" && (
                    <select
                      className="inp"
                      aria-label="Filter Album leaderboard by AFL club"
                      value={lbClubFilter}
                      onChange={(e) => {
                        hapticTap(5);
                        setLbClubFilter(e.target.value);
                      }}
                      style={{ width: "auto", fontSize: 12, padding: "5px 10px" }}
                    >
                      <option value="ALL">All 18 Clubs</option>
                      {Object.keys(completion.byClub || {})
                        .sort()
                        .map((code) => (
                          <option key={code} value={code}>
                            {getClubSwatch(code).name} ({code})
                          </option>
                        ))}
                    </select>
                  )}
                </div>

                <div className="sub" style={{ fontSize: 11.5, marginBottom: 8 }}>
                  Tap any collector to inspect their Showcase, Best 22 &amp; missing-card comparison.
                </div>

                {lbMode === "best22" ? (
                  (summary?.best22Leaderboard || []).length === 0 ? (
                    <div className="sub" style={{ textAlign: "center", padding: "24px 0" }}>
                      Own at least 18 cards and save your Best 22 to appear on the Community Ladder!
                    </div>
                  ) : (
                    <div className="collector-lb-list">
                      {(summary?.best22Leaderboard || []).map((row, idx) => {
                        const isMe =
                          String(row.playerId || "").toLowerCase() ===
                          String(playerId || "").toLowerCase();
                        const sw = row.club ? getClubSwatch(row.club) : null;
                        const medal =
                          idx === 0 ? "🥇" : idx === 1 ? "🥈" : idx === 2 ? "🥉" : `#${idx + 1}`;
                        const totalSims =
                          (row.simWins || 0) + (row.simDraws || 0) + (row.simLosses || 0);
                        return (
                          <button
                            key={row.playerId}
                            type="button"
                            className={`collector-lb-row is-clickable ${isMe ? "is-me" : ""}`}
                            onClick={() => {
                              hapticTap(6);
                              setInspectedCollector({
                                playerId: row.playerId,
                                tab: "best22",
                              });
                            }}
                          >
                            <span className="collector-lb-rank">{medal}</span>
                            <span className="collector-lb-identity">
                              {sw && (
                                <span
                                  className="binder-club-dot"
                                  style={{ background: sw.primary }}
                                />
                              )}
                              <div style={{ minWidth: 0, textAlign: "left" }}>
                                <strong>
                                  {row.nickname}
                                  {isMe ? " (You)" : ""}
                                </strong>
                                {row.topStar && (
                                  <div className="sub" style={{ fontSize: 10.5 }}>
                                    ⭐ {row.topStar.name} ({row.topStar.ovr})
                                    {totalSims > 0
                                      ? ` · Sim ${row.simWins}W-${row.simLosses}L${row.simDraws ? `-${row.simDraws}D` : ""}`
                                      : ""}
                                  </div>
                                )}
                              </div>
                            </span>
                            <span className="collector-lb-stats">
                              <strong title="Effective Team OVR (includes position fit, line links, C/VC & foil)">
                                {row.effectiveAvgOvr ?? row.powerRating} OVR
                              </strong>
                              {Number(row.baseAvgOvr) > 0 && (
                                <span className="collector-lb-foils" title="Base Avg OVR before chemistry">
                                  Base {row.baseAvgOvr}
                                </span>
                              )}
                              {row.foilCount > 0 && (
                                <span className="collector-lb-legs" title="Silver Foil & Gold Holo cards in Best 22">
                                  ✨{row.foilCount}
                                </span>
                              )}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  )
                ) : lbMode === "prestige" ? (
                  (() => {
                    const rows = [...(summary?.collectorLeaderboard || [])].sort(
                      (a, b) =>
                        (b.prestigeScore || 0) - (a.prestigeScore || 0) ||
                        (b.holoCount || 0) - (a.holoCount || 0) ||
                        (b.legendaryCount || 0) - (a.legendaryCount || 0)
                    );
                    return rows.length === 0 ? (
                      <div className="sub" style={{ textAlign: "center", padding: "24px 0" }}>
                        Prestige rankings appear as players pull Foils, Holos &amp; Legendaries.
                      </div>
                    ) : (
                      <div className="collector-lb-list">
                        {rows.map((row, idx) => {
                          const isMe =
                            String(row.playerId || "").toLowerCase() ===
                            String(playerId || "").toLowerCase();
                          const sw = row.club ? getClubSwatch(row.club) : null;
                          const medal =
                            idx === 0 ? "🥇" : idx === 1 ? "🥈" : idx === 2 ? "🥉" : `#${idx + 1}`;
                          return (
                            <button
                              key={row.playerId}
                              type="button"
                              className={`collector-lb-row is-clickable ${isMe ? "is-me" : ""}`}
                              onClick={() => {
                                hapticTap(6);
                                setInspectedCollector({
                                  playerId: row.playerId,
                                  tab: "showcase",
                                });
                              }}
                            >
                              <span className="collector-lb-rank">{medal}</span>
                              <span className="collector-lb-identity">
                                {sw && (
                                  <span
                                    className="binder-club-dot"
                                    style={{ background: sw.primary }}
                                  />
                                )}
                                <strong>
                                  {row.nickname}
                                  {isMe ? " (You)" : ""}
                                </strong>
                              </span>
                              <span className="collector-lb-stats">
                                <strong>{(row.prestigeScore || 0).toLocaleString()} pts</strong>
                                <span className="collector-lb-foils" title="Gold Holos & Silver Foils">
                                  🌟{row.holoCount || 0} · ✨{row.foilCount || 0}
                                </span>
                                <span className="collector-lb-legs" title="Legendaries">
                                  👑{row.legendaryCount || 0}L
                                </span>
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    );
                  })()
                ) : lbMode === "gameplay" ? (
                  (() => {
                    const rows = [...(summary?.collectorLeaderboard || [])]
                      .filter((r) => (r.gameplayPoints || 0) > 0 || (r.clashDays || 0) > 0)
                      .sort(
                        (a, b) =>
                          (b.gameplayPoints || 0) - (a.gameplayPoints || 0) ||
                          (b.clashWins || 0) - (a.clashWins || 0) ||
                          (b.simWins || 0) - (a.simWins || 0)
                      );
                    return rows.length === 0 ? (
                      <div className="sub" style={{ textAlign: "center", padding: "24px 0" }}>
                        Play Daily 5-Card Clash or Best 22 Matchday Sim to climb the Gameplay Ladder!
                      </div>
                    ) : (
                      <div className="collector-lb-list">
                        {rows.map((row, idx) => {
                          const isMe =
                            String(row.playerId || "").toLowerCase() ===
                            String(playerId || "").toLowerCase();
                          const sw = row.club ? getClubSwatch(row.club) : null;
                          const medal =
                            idx === 0 ? "🥇" : idx === 1 ? "🥈" : idx === 2 ? "🥉" : `#${idx + 1}`;
                          return (
                            <button
                              key={row.playerId}
                              type="button"
                              className={`collector-lb-row is-clickable ${isMe ? "is-me" : ""}`}
                              onClick={() => {
                                hapticTap(6);
                                setInspectedCollector({
                                  playerId: row.playerId,
                                  tab: "best22",
                                });
                              }}
                            >
                              <span className="collector-lb-rank">{medal}</span>
                              <span className="collector-lb-identity">
                                {sw && (
                                  <span
                                    className="binder-club-dot"
                                    style={{ background: sw.primary }}
                                  />
                                )}
                                <strong>
                                  {row.nickname}
                                  {isMe ? " (You)" : ""}
                                </strong>
                              </span>
                              <span className="collector-lb-stats">
                                <strong>{row.gameplayPoints || 0} pts</strong>
                                <span className="collector-lb-foils" title="Daily Clash Round Wins">
                                  ⚔️ {row.clashWins || 0}W
                                </span>
                                <span className="collector-lb-legs" title="Best 22 Sim Wins">
                                  🏟️ {row.simWins || 0}W
                                </span>
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    );
                  })()
                ) : (
                  (() => {
                    const clubTotal =
                      lbClubFilter !== "ALL"
                        ? completion.byClub?.[lbClubFilter]?.total || 1
                        : 0;
                    const rows = [...(summary?.collectorLeaderboard || [])].sort(
                      (a, b) => {
                        if (lbClubFilter !== "ALL") {
                          const aC = a.clubOwned?.[lbClubFilter] || 0;
                          const bC = b.clubOwned?.[lbClubFilter] || 0;
                          return (
                            bC - aC ||
                            b.uniqueOwned - a.uniqueOwned ||
                            a.nickname.localeCompare(b.nickname)
                          );
                        }
                        return (
                          b.uniqueOwned - a.uniqueOwned ||
                          (b.collectorScore || 0) - (a.collectorScore || 0)
                        );
                      }
                    );
                    return rows.length === 0 ? (
                      <div className="sub" style={{ textAlign: "center", padding: "24px 0" }}>
                        Collector rankings will appear as players build their 2027 Binders.
                      </div>
                    ) : (
                      <div className="collector-lb-list">
                        {rows.map((row, idx) => {
                          const isMe =
                            String(row.playerId || "").toLowerCase() ===
                            String(playerId || "").toLowerCase();
                          const sw = row.club ? getClubSwatch(row.club) : null;
                          const medal =
                            idx === 0 ? "🥇" : idx === 1 ? "🥈" : idx === 2 ? "🥉" : `#${idx + 1}`;
                          const ownedNum =
                            lbClubFilter !== "ALL"
                              ? row.clubOwned?.[lbClubFilter] || 0
                              : row.uniqueOwned;
                          const totalNum =
                            lbClubFilter !== "ALL" ? clubTotal : row.totalRoster;
                          const pctNum =
                            totalNum > 0
                              ? Number(((ownedNum / totalNum) * 100).toFixed(1))
                              : 0;
                          return (
                            <button
                              key={row.playerId}
                              type="button"
                              className={`collector-lb-row is-clickable ${isMe ? "is-me" : ""}`}
                              onClick={() => {
                                hapticTap(6);
                                setInspectedCollector({
                                  playerId: row.playerId,
                                  tab: lbClubFilter !== "ALL" ? "clubs" : "showcase",
                                });
                              }}
                            >
                              <span className="collector-lb-rank">{medal}</span>
                              <span className="collector-lb-identity">
                                {sw && (
                                  <span
                                    className="binder-club-dot"
                                    style={{ background: sw.primary }}
                                  />
                                )}
                                <strong>
                                  {row.nickname}
                                  {isMe ? " (You)" : ""}
                                </strong>
                                {row.isFoundingCollector && (
                                  <span className="collector-lb-badge" title="Founding Collector">
                                    🏅
                                  </span>
                                )}
                                {row.clubsCompleted > 0 && (
                                  <span className="collector-lb-badge" title={`${row.clubsCompleted} Club(s) Mastered`}>
                                    👑{row.clubsCompleted}
                                  </span>
                                )}
                              </span>
                              <span className="collector-lb-stats">
                                <strong>
                                  {ownedNum}/{totalNum}
                                </strong>{" "}
                                <span className="sub">({pctNum}%)</span>
                                {lbClubFilter === "ALL" &&
                                  (row.foilCount > 0 || row.holoCount > 0) && (
                                    <span className="collector-lb-foils">
                                      ✨{row.foilCount + row.holoCount}
                                    </span>
                                  )}
                                {lbClubFilter === "ALL" && row.legendaryCount > 0 && (
                                  <span className="collector-lb-legs">
                                    👑{row.legendaryCount}L
                                  </span>
                                )}
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    );
                  })()
                )}
              </div>
            ) : (
              /* Collector Milestones View */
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
            )}
          </div>
        ) : (
              <>
                {/* Compact Favourite Club Quick-Jump in Binder when viewing ALL */}
                {!fullPage &&
                  favouriteClubSpotlight &&
                  effectiveClub !== favouriteClubSpotlight.code &&
                  viewMode !== "vault" && (
                    <button
                      type="button"
                      className="collection-fav-spotlight"
                      style={{
                        "--fav-c1": favouriteClubSpotlight.swatch.primary,
                      }}
                      onClick={() => {
                        hapticTap(6);
                        setSelectedClub(favouriteClubSpotlight.code);
                      }}
                    >
                      <span className="collection-fav-left">
                        <span
                          className="binder-club-dot"
                          style={{
                            background: favouriteClubSpotlight.swatch.primary,
                            width: 11,
                            height: 11,
                          }}
                        />
                        <span>
                          <strong>
                            ❤️ Jump to {favouriteClubSpotlight.swatch.name}
                          </strong>{" "}
                          · {favouriteClubSpotlight.owned}/
                          {favouriteClubSpotlight.total} owned (
                          {favouriteClubSpotlight.pct}%)
                        </span>
                      </span>
                      <span style={{ fontWeight: 800 }}>View Club →</span>
                    </button>
                  )}

                {/* Overall Completion Header + View Mode (#14 Vault) + Grid Density (#16) */}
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
                        Tap owned cards to inspect · ☆ to pin · Locked cards to Craft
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
                        <button
                          type="button"
                          className={viewMode === "vault" ? "active" : ""}
                          onClick={() => {
                            hapticTap(4);
                            setViewMode("vault");
                          }}
                        >
                          🏆 Vault
                        </button>
                      </div>

                      {/* #16 — Grid Density Toggle */}
                      {viewMode !== "vault" && (
                        <div className="seg" role="group" aria-label="Card grid density">
                          {[
                            { id: "compact", label: "S" },
                            { id: "standard", label: "M" },
                            { id: "large", label: "L" },
                          ].map((d) => (
                            <button
                              key={d.id}
                              type="button"
                              className={gridDensity === d.id ? "active" : ""}
                              onClick={() => changeGridDensity(d.id)}
                              title={`${d.id} card size`}
                            >
                              {d.label}
                            </button>
                          ))}
                        </div>
                      )}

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
                            <>
                              <span className="club-master-ribbon">
                                🏆 CLUB MASTER
                              </span>
                              {!summary?.clubMasters?.[selectedClubBanner.code] ? (
                                <button
                                  type="button"
                                  className="btn btn-p btn-sm"
                                  disabled={claimingClubMaster === selectedClubBanner.code}
                                  onClick={() => handleClaimClubMaster(selectedClubBanner.code)}
                                >
                                  {claimingClubMaster === selectedClubBanner.code
                                    ? "Claiming…"
                                    : "🎁 Claim Master Reward (+100🪙 & Large Gold Pack)"}
                                </button>
                              ) : (
                                <span
                                  className="club-master-ribbon"
                                  style={{ background: "rgba(22, 163, 74, 0.85)" }}
                                >
                                  ✅ Reward Claimed
                                </span>
                              )}
                            </>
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

                  {/* Instant Player / #Guernsey Search Bar */}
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

                {/* #17 — Active Filter Summary Pills + 1-Tap Reset All */}
                {viewMode !== "vault" && activeFilterChips.length > 0 && (
                  <div className="binder-active-filters">
                    <span className="sub" style={{ fontSize: 11.5, fontWeight: 700 }}>
                      Showing {filteredPlayers.length} of{" "}
                      {effectiveClub === "ALL"
                        ? rosterPlayers.length
                        : selectedClubBanner?.total || rosterPlayers.length}
                    </span>
                    {activeFilterChips.map((chip) => (
                      <button
                        key={chip.id}
                        type="button"
                        className="binder-filter-chip"
                        onClick={() => {
                          hapticTap(4);
                          chip.clear();
                        }}
                      >
                        <span>{chip.label}</span>
                        <span aria-hidden="true">&times;</span>
                      </button>
                    ))}
                    <button
                      type="button"
                      className="binder-filter-reset"
                      onClick={resetAllFilters}
                    >
                      Reset All
                    </button>
                  </div>
                )}

                {/* #8 — Sticky 18-Club Quick-Jump Dot Scrubber Rail */}
                {fullPage && viewMode !== "vault" && (
                  <div
                    className="collection-club-dock"
                    role="navigation"
                    aria-label="Quick jump to AFL club"
                  >
                    <button
                      type="button"
                      className={`collection-dock-pill ${
                        effectiveClub === "ALL" ? "is-active" : ""
                      }`}
                      onClick={() => {
                        hapticTap(4);
                        setViewMode("grid");
                        setSelectedClub("ALL");
                      }}
                    >
                      ALL
                    </button>
                    {clubs.map((code) => {
                      const sw = getClubSwatch(code);
                      return (
                        <button
                          key={code}
                          type="button"
                          className={`collection-dock-pill ${
                            effectiveClub === code ? "is-active" : ""
                          }`}
                          onClick={() => {
                            hapticTap(4);
                            setSelectedClub(code);
                          }}
                          title={sw.name}
                        >
                          <span
                            className="collection-dock-dot"
                            style={{ background: sw.primary }}
                          />
                          <span>{code}</span>
                        </button>
                      );
                    })}
                  </div>
                )}

                {/* #14 — Trophy Case / Rare Vault View OR Standard Binder Grid */}
                {viewMode === "vault" ? (
                  vaultShelves.length === 0 ? (
                    <div className="collection-vault-empty">
                      <div style={{ fontSize: 32 }}>🏆</div>
                      <strong>Your Rare Vault is waiting</strong>
                      <p className="sub" style={{ fontSize: 12.5, margin: "4px 0 0" }}>
                        Pull Epics, Legendaries, Silver Foils, or Gold Holos to
                        display them on your illuminated Trophy Case shelves.
                      </p>
                    </div>
                  ) : (
                    <div className="collection-vault-shelves">
                      {vaultShelves.map((shelf) => (
                        <section key={shelf.id} className="collection-vault-shelf">
                          <div className="collection-vault-shelf-head">
                            <strong>{shelf.title}</strong>
                            <span>{shelf.items.length} cards</span>
                          </div>
                          <div className={`binder-grid is-density-${gridDensity}`}>
                            {shelf.items.map(({ card, entry }) => (
                              <PlayerCardTile
                                key={card.id}
                                card={card}
                                owned
                                variant={entry.variant || "base"}
                                totalPulled={entry.totalPulled || 1}
                                spareCount={entry.spareCount || 0}
                                isFounding={Boolean(entry?.founding)}
                                isPinned={pinnedIds.includes(card.id)}
                                onTogglePin={handleTogglePinCard}
                                onInspectClick={(target) => {
                                  hapticTap(6);
                                  setInspectTarget(target);
                                }}
                              />
                            ))}
                          </div>
                        </section>
                      ))}
                    </div>
                  )
                ) : filteredPlayers.length === 0 ? (
                  <div
                    className="sub"
                    style={{ textAlign: "center", padding: "28px 0" }}
                  >
                    No players match your current filter.{" "}
                    {activeFilterChips.length > 0 && (
                      <button
                        type="button"
                        className="binder-filter-reset"
                        style={{ marginLeft: 6 }}
                        onClick={resetAllFilters}
                      >
                        Reset Filters
                      </button>
                    )}
                  </div>
                ) : (
                  <div className={`binder-grid is-density-${gridDensity}`}>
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
                          isFounding={Boolean(entry?.founding)}
                          isRecentlyPulled={isOwned && newCardIds.has(card.id)}
                          isPinned={isOwned && pinnedIds.includes(card.id)}
                          onTogglePin={isOwned ? handleTogglePinCard : null}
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
          isFounding={Boolean(collection[inspectTarget.id]?.founding)}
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
            playCraftSuccess();
            await onSummaryChanged?.(res);
            checkMilestoneUnlock();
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
            playPinToggle(Boolean(res?.pinnedShowcase?.length));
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

      {activeLuckyDip && (
        <LuckyDipModal
          playerId={playerId}
          pendingLuckyDip={activeLuckyDip}
          onPicked={async () => {
            await onSummaryChanged?.();
            checkMilestoneUnlock();
          }}
          onClose={() => setActiveLuckyDip(null)}
          onToast={onToast}
        />
      )}
      {inspectedCollector?.playerId && (
        <CollectorInspectModal
          viewerPlayerId={playerId}
          viewerCollection={collection}
          targetPlayerId={inspectedCollector.playerId}
          initialTab={inspectedCollector.tab || "showcase"}
          onToast={onToast}
          onClose={() => setInspectedCollector(null)}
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
