/**
 * Client-side API & visual metadata helpers for the AFL Player Cards & Pack Opening System.
 *
 * All endpoints route through our single consolidated Vercel Serverless Function
 * (/api/cards/[...action]) so we stay within Vercel Hobby's 12-function limit.
 */

export const RARITY_ORDER = ["common", "uncommon", "rare", "epic", "legendary"];

export const RARITY_META = Object.freeze({
  common: {
    label: "Common",
    short: "COM",
    color: "#64748b",
    bg: "linear-gradient(145deg, #f8fafc 0%, #e2e8f0 100%)",
    border: "#94a3b8",
    glow: "rgba(148, 163, 184, 0.25)",
  },
  uncommon: {
    label: "Uncommon",
    short: "UNC",
    color: "#15803d",
    bg: "linear-gradient(145deg, #f0fdf4 0%, #bbf7d0 100%)",
    border: "#22c55e",
    glow: "rgba(34, 197, 94, 0.30)",
  },
  rare: {
    label: "Rare",
    short: "RARE",
    color: "#1d4ed8",
    bg: "linear-gradient(145deg, #eff6ff 0%, #bfdbfe 100%)",
    border: "#3b82f6",
    glow: "rgba(59, 130, 246, 0.35)",
  },
  epic: {
    label: "Epic",
    short: "EPIC",
    color: "#7e22ce",
    bg: "linear-gradient(145deg, #faf5ff 0%, #e9d5ff 100%)",
    border: "#a855f7",
    glow: "rgba(168, 85, 247, 0.45)",
  },
  legendary: {
    label: "Legendary",
    short: "LEG",
    color: "#b45309",
    bg: "linear-gradient(145deg, #fffbeb 0%, #fde68a 55%, #f59e0b 100%)",
    border: "#f59e0b",
    glow: "rgba(245, 158, 11, 0.55)",
  },
});

export const PACK_TIER_META = Object.freeze({
  standard: {
    label: "Standard Pack",
    short: "Standard",
    icon: "📦",
    accent: "#3b82f6",
    gradient: "linear-gradient(135deg, #1e3a8a 0%, #2563eb 100%)",
  },
  club: {
    label: "Club Pack",
    short: "Club",
    icon: "🛡️",
    accent: "#0ea5e9",
    gradient: "linear-gradient(135deg, #0f172a 0%, #0369a1 100%)",
  },
  gold: {
    label: "Gold Pack",
    short: "Gold",
    icon: "✨",
    accent: "#d97706",
    gradient: "linear-gradient(135deg, #78350f 0%, #d97706 60%, #fbbf24 100%)",
  },
  elite: {
    label: "Elite Pack",
    short: "Elite",
    icon: "👑",
    accent: "#9333ea",
    gradient: "linear-gradient(135deg, #3b0764 0%, #7e22ce 55%, #f59e0b 100%)",
  },
  lucky_dip: {
    label: "Lucky Dip Choice",
    short: "Lucky Dip",
    icon: "🎲",
    accent: "#10b981",
    gradient: "linear-gradient(135deg, #064e3b 0%, #059669 52%, #f59e0b 100%)",
  },
});

export const PACK_SIZE_META = Object.freeze({
  small: { label: "Small", cards: 3 },
  large: { label: "Large", cards: 6 },
  jumbo: { label: "Jumbo", cards: 10 },
});

export function getPackGuaranteeText(tier, size) {
  if (tier === "lucky_dip") {
    return "Pick 1 of 3 Rare+ players · favours unowned";
  }
  if (size === "small") {
    if (tier === "gold") return "3 cards · #3 Rare+ guaranteed";
    if (tier === "elite") return "3 cards · #3 Epic+ guaranteed";
    return "3 cards · Standard odds";
  }
  if (size === "large") {
    if (tier === "gold") return "6 cards · #6 Rare+ guaranteed";
    if (tier === "elite") return "6 cards · #6 Epic+ guaranteed";
    return "6 cards · #6 Uncommon+ guaranteed";
  }
  if (size === "jumbo") {
    if (tier === "gold") return "10 cards · #9 Rare+, #10 Epic+";
    if (tier === "elite") return "10 cards · #9–10 Epic+ (20% Leg on #10)";
    return "10 cards · #9–10 Rare+ guaranteed";
  }
  return "3 cards";
}

/**
 * IP-safe custom club colour pairs (primary + accent) for all 18 AFL clubs.
 * Zero official logos or copyrighted imagery.
 */
export const CLUB_SWATCHES = Object.freeze({
  ADE: { name: "Adelaide", primary: "#002B5C", accent: "#FFD200", stripe: "#E21937" },
  BRL: { name: "Brisbane", primary: "#7C003E", accent: "#FDBE57", stripe: "#0055A3" },
  BL: { name: "Brisbane", primary: "#7C003E", accent: "#FDBE57", stripe: "#0055A3" },
  CAR: { name: "Carlton", primary: "#031A29", accent: "#E2E8F0", stripe: "#38BDF8" },
  COL: { name: "Collingwood", primary: "#111827", accent: "#F8FAFC", stripe: "#D4AF37" },
  ESS: { name: "Essendon", primary: "#18181B", accent: "#CC2031", stripe: "#EF4444" },
  FRE: { name: "Fremantle", primary: "#2A1A54", accent: "#F8FAFC", stripe: "#A855F7" },
  GEE: { name: "Geelong", primary: "#1C3C63", accent: "#F8FAFC", stripe: "#60A5FA" },
  GCS: { name: "Gold Coast", primary: "#D93E39", accent: "#FACC15", stripe: "#1D4ED8" },
  GWS: { name: "GWS Giants", primary: "#F47920", accent: "#1F2937", stripe: "#FDBA74" },
  HAW: { name: "Hawthorn", primary: "#4D2004", accent: "#FBBF24", stripe: "#F59E0B" },
  MEL: { name: "Melbourne", primary: "#0F1131", accent: "#DC2626", stripe: "#EF4444" },
  NTH: { name: "North Melbourne", primary: "#013B9F", accent: "#F8FAFC", stripe: "#60A5FA" },
  PTA: { name: "Port Adelaide", primary: "#111827", accent: "#008AAB", stripe: "#E2E8F0" },
  PA: { name: "Port Adelaide", primary: "#111827", accent: "#008AAB", stripe: "#E2E8F0" },
  RIC: { name: "Richmond", primary: "#18181B", accent: "#FACC15", stripe: "#EAB308" },
  STK: { name: "St Kilda", primary: "#18181B", accent: "#ED0F05", stripe: "#F8FAFC" },
  SYD: { name: "Sydney", primary: "#E1251B", accent: "#F8FAFC", stripe: "#FCA5A5" },
  WCE: { name: "West Coast", primary: "#003087", accent: "#F2A900", stripe: "#FACC15" },
  WBD: { name: "Western Bulldogs", primary: "#014896", accent: "#E11D48", stripe: "#F8FAFC" },
  WB: { name: "Western Bulldogs", primary: "#014896", accent: "#E11D48", stripe: "#F8FAFC" },
});

export function getClubSwatch(code) {
  const key = String(code || "").trim().toUpperCase();
  return (
    CLUB_SWATCHES[key] || {
      name: key || "AFL",
      primary: "#1e293b",
      accent: "#cbd5e1",
      stripe: "#64748b",
    }
  );
}

let activeCardsNickname = "";

export function setCardsRequestNickname(nickname = "") {
  activeCardsNickname = String(nickname || "").trim();
}

function buildCardsHeaders(playerId, extra = {}) {
  const headers = {
    "x-arcade-player-id": String(playerId || "").trim(),
    ...extra,
  };
  if (activeCardsNickname) {
    headers["x-arcade-player-nickname"] = activeCardsNickname;
  }
  return headers;
}

const CARDS_SUMMARY_CACHE_PREFIX = "fda_cards_summary_cache_v1_";

export function readCachedCardsSummary(playerId) {
  const pid = String(playerId || "").trim();
  if (!pid || typeof window === "undefined" || !window.localStorage) return null;
  try {
    const raw = window.localStorage.getItem(`${CARDS_SUMMARY_CACHE_PREFIX}${pid}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object") return null;
    return parsed;
  } catch {
    return null;
  }
}

export function writeCachedCardsSummary(playerId, summary) {
  const pid = String(playerId || "").trim();
  if (!pid || typeof window === "undefined" || !window.localStorage) return;
  try {
    if (!summary) {
      window.localStorage.removeItem(`${CARDS_SUMMARY_CACHE_PREFIX}${pid}`);
      return;
    }
    const slim = {
      ok: true,
      season: summary.season || "2027",
      draftTokens: Number(summary.draftTokens) || 0,
      unopenedPacks: Array.isArray(summary.unopenedPacks)
        ? summary.unopenedPacks
        : [],
      loyaltyGrantVersion: summary.loyaltyGrantVersion ?? null,
      eligibleForLoyalty: Boolean(summary.eligibleForLoyalty),
      pinnedShowcase: Array.isArray(summary.pinnedShowcase)
        ? summary.pinnedShowcase
        : [],
      completion: summary.completion || null,
      badges: Array.isArray(summary.badges) ? summary.badges : [],
      _cachedAt: Date.now(),
    };
    window.localStorage.setItem(
      `${CARDS_SUMMARY_CACHE_PREFIX}${pid}`,
      JSON.stringify(slim)
    );
  } catch {
    // Ignore storage quota errors
  }
}

/**
 * Fetches GET /api/cards/summary.
 * Returns { enabled: false } cleanly on 403 CARDS_FEATURE_DISABLED so live
 * players outside the feature gate never see errors or Phase 1 UI.
 */
export async function fetchCardsSummary(playerId, nickname = "") {
  const pid = String(playerId || "").trim();
  if (!pid) return { enabled: false, summary: null };
  if (nickname) setCardsRequestNickname(nickname);

  try {
    const resp = await fetch("/api/cards/summary", {
      method: "GET",
      headers: buildCardsHeaders(pid),
    });
    if (resp.status === 403) {
      writeCachedCardsSummary(pid, null);
      return { enabled: false, disabled: true, summary: null };
    }
    const data = await resp.json().catch(() => null);
    if (!resp.ok || !data?.ok) {
      return { enabled: false, summary: null, error: data?.error || "Failed to load cards." };
    }
    writeCachedCardsSummary(pid, data);
    return { enabled: true, summary: data };
  } catch {
    return { enabled: false, summary: null };
  }
}

/**
 * Calls POST /api/cards/open for a queued packId.
 */
export async function openQueuedPack(playerId, packId, { clubId = "" } = {}) {
  const resp = await fetch("/api/cards/open", {
    method: "POST",
    headers: buildCardsHeaders(playerId, {
      "Content-Type": "application/json",
    }),
    body: JSON.stringify({
      packId,
      ...(clubId ? { clubId } : {}),
    }),
  });
  const data = await resp.json().catch(() => ({}));
  if (!resp.ok || !data?.ok) {
    const err = new Error(data?.error || "Could not open pack.");
    err.status = resp.status;
    err.code = data?.code || "OPEN_PACK_FAILED";
    throw err;
  }
  return data;
}

export const SCRAP_TOKEN_VALUES = Object.freeze({
  common: 5,
  uncommon: 15,
  rare: 40,
  epic: 120,
  legendary: 300,
});

export const CLUB_PACK_TOKEN_COSTS = Object.freeze({
  small: 100,
  large: 200,
  jumbo: 420,
});

export const LUCKY_DIP_TOKEN_COST = 150;

export const CRAFT_TOKEN_COSTS = Object.freeze({
  common: 75,
  uncommon: 180,
  rare: 450,
  epic: 1100,
  legendary: 2400,
});

async function postCardsAction(playerId, action, payload = {}, defaultErr = "Action failed.") {
  const resp = await fetch(`/api/cards/${action}`, {
    method: "POST",
    headers: buildCardsHeaders(playerId, {
      "Content-Type": "application/json",
    }),
    body: JSON.stringify(payload),
  });
  const data = await resp.json().catch(() => ({}));
  if (!resp.ok || !data?.ok) {
    const err = new Error(data?.error || defaultErr);
    err.status = resp.status;
    err.code = data?.code || "CARDS_ACTION_FAILED";
    throw err;
  }
  return data;
}

export function claimClubMasterReward(playerId, clubId) {
  return postCardsAction(
    playerId,
    "claim-club-master",
    { clubId },
    "Could not claim Club Master reward."
  );
}

export function claimSetChallengeReward(playerId, setId) {
  return postCardsAction(
    playerId,
    "claim-set-challenge",
    { setId },
    "Could not claim Set Challenge reward."
  );
}

export function playDailyCardClash(playerId, cardIds, dateKey = "", captainIndex = -1) {
  return postCardsAction(
    playerId,
    "daily-clash",
    {
      cardIds,
      ...(dateKey ? { dateKey } : {}),
      ...(Number.isInteger(captainIndex) && captainIndex >= 0 ? { captainIndex } : {}),
    },
    "Could not play Daily 5-Card Clash."
  );
}

export function fetchBest22SimPreview(playerId) {
  return postCardsAction(
    playerId,
    "best22-sim",
    { mode: "preview" },
    "Could not load Best 22 Weekly Matchday."
  );
}

export function playBest22Sim(
  playerId,
  { squadIds = [], slotMap = null, captainId = "", viceCaptainId = "" } = {}
) {
  return postCardsAction(
    playerId,
    "best22-sim",
    { squadIds, slotMap, captainId, viceCaptainId },
    "Could not simulate Best 22 Matchday."
  );
}

export function saveBest22Squad(
  playerId,
  { squadIds = [], slotMap = null, captainId = "", viceCaptainId = "" } = {}
) {
  return postCardsAction(
    playerId,
    "best22-save",
    { squadIds, slotMap, captainId, viceCaptainId },
    "Could not sync Best 22 to Community Ladder."
  );
}

export function inspectCollector(playerId, targetPlayerId) {
  return postCardsAction(
    playerId,
    "inspect-collector",
    { targetPlayerId },
    "Could not load collector profile."
  );
}

export function fetchDraftGauntletBoard(
  playerId,
  { practice = false, practiceSeed = "" } = {}
) {
  return postCardsAction(
    playerId,
    "draft-gauntlet",
    { mode: "preview", practice: Boolean(practice), ...(practiceSeed ? { practiceSeed } : {}) },
    "Could not load Weekly Draft Tournament."
  );
}

export function playDraftGauntlet(
  playerId,
  { assignments = null, pickIds = [], practice = false, practiceSeed = "", gameplan = "" } = {}
) {
  return postCardsAction(
    playerId,
    "draft-gauntlet",
    {
      ...(Array.isArray(assignments) ? { assignments } : {}),
      ...(Array.isArray(pickIds) && pickIds.length ? { pickIds } : {}),
      ...(gameplan ? { gameplan } : {}),
      practice: Boolean(practice),
      ...(practiceSeed ? { practiceSeed } : {}),
    },
    "Could not run Weekly Draft Tournament."
  );
}

export function submitChase23Run(
  playerId,
  {
    wins = 0,
    pct = 100,
    wonFlag = false,
    effOvr = 0,
    poolMode = "all",
    brownlowSummary = "",
    colemanSummary = "",
  } = {}
) {
  return postCardsAction(
    playerId,
    "chase23-submit",
    { wins, pct, wonFlag, effOvr, poolMode, brownlowSummary, colemanSummary },
    "Could not save Chase 23–0 run to leaderboard."
  );
}

export function openLuckyDipChoice(playerId, { packId = "", buyWithTokens = false } = {}) {
  return postCardsAction(
    playerId,
    "lucky-dip/open",
    { ...(packId ? { packId } : {}), ...(buyWithTokens ? { buyWithTokens: true } : {}) },
    "Could not open Lucky Dip Choice Pack."
  );
}

export function pickLuckyDipChoice(playerId, cardId) {
  return postCardsAction(
    playerId,
    "lucky-dip/pick",
    { cardId },
    "Could not claim Lucky Dip player."
  );
}

export const CLUB_PACK_ODDS = Object.freeze({
  common: 56,
  uncommon: 28,
  rare: 12,
  epic: 3.3,
  legendary: 0.7,
});

/**
 * Calls POST /api/cards/loyalty-claim to claim the Founding Collector bundle.
 */
export async function claimFoundingCollector(playerId, history = {}) {
  const payload = {};
  if (history.preLaunchXp > 0) payload.preLaunchXp = history.preLaunchXp;
  if (history.level > 0) payload.level = history.level;
  if (history.podiums !== undefined) payload.podiums = history.podiums;
  if (history.cleanSweeps !== undefined) payload.cleanSweeps = history.cleanSweeps;
  if (Array.isArray(history.achievements)) payload.achievements = history.achievements;
  if (history.favouriteClub) payload.favouriteClub = history.favouriteClub;

  const resp = await fetch("/api/cards/loyalty-claim", {
    method: "POST",
    headers: buildCardsHeaders(playerId, {
      "Content-Type": "application/json",
    }),
    body: JSON.stringify(payload),
  });
  const data = await resp.json().catch(() => ({}));
  if (!resp.ok || !data?.ok) {
    const err = new Error(data?.error || "Could not claim loyalty bundle.");
    err.status = resp.status;
    err.code = data?.code || "LOYALTY_CLAIM_FAILED";
    throw err;
  }
  return data;
}

/**
 * Calls POST /api/cards/scrap (mode: "all" | "by_rarity" | "toggle_auto_scrap").
 */
export async function scrapDuplicates(
  playerId,
  { mode, rarity, autoScrapDuplicates } = {}
) {
  const payload = { mode };
  if (rarity) payload.rarity = rarity;
  if (typeof autoScrapDuplicates === "boolean") {
    payload.autoScrapDuplicates = autoScrapDuplicates;
  }

  const resp = await fetch("/api/cards/scrap", {
    method: "POST",
    headers: buildCardsHeaders(playerId, {
      "Content-Type": "application/json",
    }),
    body: JSON.stringify(payload),
  });
  const data = await resp.json().catch(() => ({}));
  if (!resp.ok || !data?.ok) {
    const err = new Error(data?.error || "Could not update Duplicate Vault.");
    err.status = resp.status;
    err.code = data?.code || "SCRAP_FAILED";
    throw err;
  }
  return data;
}

/**
 * Calls POST /api/cards/buy-club ({ size, clubId }).
 */
export async function buyClubPack(playerId, { size, clubId } = {}) {
  const resp = await fetch("/api/cards/buy-club", {
    method: "POST",
    headers: buildCardsHeaders(playerId, {
      "Content-Type": "application/json",
    }),
    body: JSON.stringify({ size, clubId }),
  });
  const data = await resp.json().catch(() => ({}));
  if (!resp.ok || !data?.ok) {
    const err = new Error(data?.error || "Could not purchase Club Pack.");
    err.status = resp.status;
    err.code = data?.code || "BUY_CLUB_FAILED";
    throw err;
  }
  return data;
}

/**
 * Calls POST /api/cards/craft ({ playerId: cardId }).
 */
export async function craftPlayerCard(accountPlayerId, cardId) {
  const resp = await fetch("/api/cards/craft", {
    method: "POST",
    headers: buildCardsHeaders(accountPlayerId, {
      "Content-Type": "application/json",
    }),
    body: JSON.stringify({ playerId: cardId }),
  });
  const data = await resp.json().catch(() => ({}));
  if (!resp.ok || !data?.ok) {
    const err = new Error(data?.error || "Could not craft player card.");
    err.status = resp.status;
    err.code = data?.code || "CRAFT_FAILED";
    throw err;
  }
  return data;
}

/**
 * Calls POST /api/cards/showcase ({ playerIds: string[] }) to save up to 3 pinned cards.
 */
export async function updatePinnedShowcase(accountPlayerId, playerIds = []) {
  const resp = await fetch("/api/cards/showcase", {
    method: "POST",
    headers: buildCardsHeaders(accountPlayerId, {
      "Content-Type": "application/json",
    }),
    body: JSON.stringify({ playerIds }),
  });
  const data = await resp.json().catch(() => ({}));
  if (!resp.ok || !data?.ok) {
    const err = new Error(data?.error || "Could not update pinned showcase.");
    err.status = resp.status;
    err.code = data?.code || "SHOWCASE_FAILED";
    throw err;
  }
  return data;
}

export function getCompletedClubsCount(byClub = {}) {
  let count = 0;
  for (const stat of Object.values(byClub || {})) {
    if (stat && stat.total > 0 && stat.owned >= stat.total) {
      count += 1;
    }
  }
  return count;
}

export function getCollectionFlair(summary) {
  if (!summary) return null;
  const isFoundingCollector =
    summary.loyaltyGrantVersion === "cards_v1" ||
    Boolean(summary.badges?.includes("founding_collector"));
  const ownedUnique = summary.completion?.ownedUnique ?? 0;
  const totalRoster = summary.completion?.totalRoster ?? 897;
  const completionPct = summary.completion?.completionPct ?? 0;
  const completedClubs = getCompletedClubsCount(summary.completion?.byClub);

  if (!isFoundingCollector && ownedUnique <= 0) return null;

  let tierIcon = "🃏";
  let tierLabel = "2027 Collector";
  if (completedClubs >= 18 || completionPct >= 100) {
    tierIcon = "💎";
    tierLabel = "2027 Full Album Master";
  } else if (completionPct >= 50 || completedClubs >= 6) {
    tierIcon = "🌟";
    tierLabel = "2027 Gold Collector";
  } else if (isFoundingCollector) {
    tierIcon = "🏅";
    tierLabel = "Founding Collector";
  }

  return {
    isFoundingCollector,
    ownedUnique,
    totalRoster,
    completionPct,
    completedClubs,
    tierIcon,
    tierLabel,
  };
}

/**
 * Formats community ownership percentage for a single card ("X% of other users own this").
 */
export function formatCommunityOwnership(
  communityOwnership,
  cardId,
  isOwned = true
) {
  const otherCollectors = Number(communityOwnership?.otherCollectors) || 0;
  if (otherCollectors <= 0) {
    return {
      hasOthers: false,
      pct: null,
      otherCount: 0,
      otherCollectors: 0,
      label: isOwned
        ? "Only you own this so far"
        : "No other users own this yet",
      shortLabel: isOwned ? "Only you so far" : "0% of others",
    };
  }
  const otherCount = Math.max(
    0,
    Number(communityOwnership?.counts?.[cardId]) || 0
  );
  const rawPct = (otherCount / otherCollectors) * 100;
  const pct = Math.round(rawPct);
  const pctStr = otherCount > 0 && rawPct < 1 ? "<1%" : `${pct}%`;

  return {
    hasOthers: true,
    pct,
    otherCount,
    otherCollectors,
    label:
      otherCount === 0
        ? "0% of other users own this"
        : `${pctStr} of other users own this`,
    shortLabel: `${pctStr} of others`,
  };
}

