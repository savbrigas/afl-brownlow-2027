import crypto from "node:crypto";
import { isCardsEnabledForUser } from "./_cardsFeatureGate.js";
import {
  CURRENT_CARDS_SEASON,
  PACK_SIZES,
  PACK_TIERS,
  normalizeCardProfile,
} from "./_cardsSchema.js";
import { loadCardProfile, saveCardProfileAtomic } from "./_cardsStore.js";
import { loadRosterIndex } from "./_packEngine.js";
import { getServerSupabase } from "./_pushHelper.js";

/**
 * Stage 4 — Progression Pack Grants & Founding Collector Loyalty Engine.
 *
 * All progression hooks are strictly gated behind the Stage 1 test-user
 * feature flag (`CARDS_FEATURE_ENABLED` + `CARDS_TEST_USER_IDS`). For live
 * (non-test) users, `grantPack` and `syncProgressionPacksForUser` return
 * silently without throwing so live score/XP saves are never interrupted.
 *
 * Generic packs (`standard` / `gold` / `elite`) are preferred over
 * favourite-club-specific packs; if a club pack is ever requested with a
 * missing or invalid `clubId`, it cleanly falls back to `standard` of the
 * same size.
 */

export const LOYALTY_GRANT_VERSION = "cards_v1";
export const FOUNDING_COLLECTOR_BADGE = "founding_collector";
export const DAILY_PLAY_MIN_GAMES = 3;
export const CLEAN_SWEEP_MIN_GAMES = 12;
export const TROPHY_HUNTER_TOKENS = 75;

function createProgressionError(message, status = 400, code = "PROGRESSION_ERROR") {
  const err = new Error(message);
  err.status = status;
  err.code = code;
  return err;
}

/**
 * Exact AEST/AEDT (Australia/Melbourne) YYYY-MM-DD day-key matching daily puzzles.
 */
export function getMelbourneDateKey(date = new Date()) {
  const dt = date instanceof Date ? date : new Date(date);
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Australia/Melbourne",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(dt);
}

/**
 * Cumulative XP curve matching src/lib/arcadeProgression.js.
 */
export function xpRequiredForLevel(level) {
  const L = Math.max(0, Math.floor(Number(level) || 0));
  if (L <= 0) return 0;
  const base = 25 * L * (L + 1);
  if (L <= 5) return base;
  const extra = Math.round(Math.pow(L - 5, 2.45) * 18);
  return Math.round((base + extra) / 25) * 25;
}

export function levelFromXp(totalXp = 0) {
  const xp = Math.max(0, Math.round(Number(totalXp) || 0));
  let level = 0;
  while (level < 200 && xp >= xpRequiredForLevel(level + 1)) {
    level += 1;
  }
  return level;
}

function getValidClubSet(roster = loadRosterIndex()) {
  const clubs = new Set();
  for (const p of roster?.players || []) {
    if (p?.club) clubs.add(String(p.club).trim().toUpperCase());
  }
  return clubs;
}

/**
 * Builds a normalized UnopenedPackEntry with a unique UUID packId.
 * Falls back any club pack with a missing/invalid clubId to `standard` of the same size.
 */
export function resolvePackSpec(
  { tier = "standard", size = "small", clubId = "", source = "progression" } = {},
  { roster = loadRosterIndex(), now = new Date() } = {}
) {
  const cleanSize = String(size || "small").trim().toLowerCase();
  const safeSize = PACK_SIZES.includes(cleanSize) ? cleanSize : "small";

  const cleanTier = String(tier || "standard").trim().toLowerCase();
  let safeTier = PACK_TIERS.includes(cleanTier) ? cleanTier : "standard";

  const cleanClub = String(clubId || "").trim().toUpperCase();
  let resolvedClubId = "";

  if (safeTier === "club") {
    const validClubs = getValidClubSet(roster);
    if (cleanClub && validClubs.has(cleanClub)) {
      resolvedClubId = cleanClub;
    } else {
      // Missing or invalid favouriteClub/clubId falls back cleanly to standard
      safeTier = "standard";
    }
  }

  const entry = {
    packId: `pack_${crypto.randomUUID()}`,
    tier: safeTier,
    size: safeSize,
    grantedAt: (now instanceof Date ? now : new Date(now)).toISOString(),
    source: String(source || "progression").trim() || "progression",
  };
  if (resolvedClubId) {
    entry.clubId = resolvedClubId;
  }
  return entry;
}

/**
 * Level-up pack reward checking divisibility from highest to lowest:
 *   % 25 === 0 -> jumbo elite
 *   % 10 === 0 -> jumbo gold (generic pack instead of fav-club)
 *   % 5  === 0 -> large gold
 *   Otherwise  -> small standard
 */
export function getLevelUpPackReward(level) {
  const lv = Math.floor(Number(level) || 0);
  if (lv <= 0) return null;
  if (lv % 25 === 0) return { tier: "elite", size: "jumbo" };
  if (lv % 10 === 0) return { tier: "gold", size: "jumbo" };
  if (lv % 5 === 0) return { tier: "gold", size: "large" };
  return { tier: "standard", size: "small" };
}

/**
 * Daily & Weekly Overall Podium pack rewards (per Word doc reward table).
 */
export function getPodiumPackReward(scope, rank) {
  const sc = String(scope || "").trim().toLowerCase();
  const rk = Math.floor(Number(rank) || 0);
  if (rk < 1 || rk > 3) return null;

  if (sc === "daily") {
    if (rk === 1) return { tier: "gold", size: "large" };
    return { tier: "gold", size: "small" };
  }
  if (sc === "weekly") {
    if (rk === 1) return { tier: "elite", size: "jumbo" };
    return { tier: "gold", size: "jumbo" };
  }
  return null;
}

/**
 * Achievement Tier 3-5 one-time pack rewards (per Word doc reward table).
 */
export function getAchievementTierPackReward(tier) {
  const t = Math.floor(Number(tier) || 0);
  if (t === 3) return { tier: "gold", size: "large" };
  if (t === 4) return { tier: "gold", size: "jumbo" };
  if (t === 5) return { tier: "elite", size: "jumbo" };
  return null;
}

/**
 * Pure, idempotent progression evaluator that checks `profile.grantLedger`
 * before granting any packs so repeated or concurrent calls never double-grant.
 */
export function applyProgressionGrantsOnProfile(
  rawProfile,
  event = {},
  { roster = loadRosterIndex(), now = new Date() } = {}
) {
  const profile = normalizeCardProfile(rawProfile);
  const ledger = {
    dailyPlay: { ...profile.grantLedger.dailyPlay },
    cleanSweep: { ...profile.grantLedger.cleanSweep },
    highestGrantedLevel: profile.grantLedger.highestGrantedLevel,
    podiums: { ...profile.grantLedger.podiums },
    achievementTiers: { ...profile.grantLedger.achievementTiers },
  };

  const dateKey =
    typeof event.dateKey === "string" && /^\d{4}-\d{2}-\d{2}$/.test(event.dateKey.trim())
      ? event.dateKey.trim()
      : getMelbourneDateKey(now);

  const grantedPacks = [];
  let ledgerChanged = false;

  const pushPack = (spec) => {
    const pack = resolvePackSpec(spec, { roster, now });
    grantedPacks.push(pack);
    return pack;
  };

  // 1. Daily Play (3+ games completed in a Melbourne day -> small standard, max 1/day)
  const gamesCompletedToday = Math.max(
    0,
    Math.floor(Number(event.gamesCompletedToday) || 0)
  );
  if (gamesCompletedToday >= DAILY_PLAY_MIN_GAMES && !ledger.dailyPlay[dateKey]) {
    ledger.dailyPlay[dateKey] = true;
    ledgerChanged = true;
    pushPack({
      tier: "standard",
      size: "small",
      source: `daily_play:${dateKey}`,
    });
  }

  // 2. 12-for-12 Clean Sweep (-> large standard, max 1/day)
  const isCleanSweep =
    Boolean(event.cleanSweepToday) || gamesCompletedToday >= CLEAN_SWEEP_MIN_GAMES;
  if (isCleanSweep && !ledger.cleanSweep[dateKey]) {
    ledger.cleanSweep[dateKey] = true;
    ledgerChanged = true;
    pushPack({
      tier: "standard",
      size: "large",
      source: `clean_sweep:${dateKey}`,
    });
  }

  // 3. Level-Up Loop (every level crossed from oldLevel + 1 to newLevel)
  const hasExplicitOldLevel =
    event.oldLevel !== undefined && event.oldLevel !== null && event.oldLevel !== "";
  const newLevel = Math.max(
    0,
    Math.floor(Number(event.newLevel ?? event.level ?? 0) || 0)
  );

  if (newLevel > 0) {
    if (hasExplicitOldLevel) {
      const oldLevel = Math.max(0, Math.floor(Number(event.oldLevel) || 0));
      const startFrom = Math.max(oldLevel, ledger.highestGrantedLevel);
      if (newLevel > startFrom) {
        for (let lv = startFrom + 1; lv <= newLevel; lv += 1) {
          const reward = getLevelUpPackReward(lv);
          if (reward) {
            pushPack({
              tier: reward.tier,
              size: reward.size,
              source: `level_up:${lv}`,
            });
          }
        }
        ledger.highestGrantedLevel = newLevel;
        ledgerChanged = true;
      } else if (newLevel > ledger.highestGrantedLevel) {
        ledger.highestGrantedLevel = newLevel;
        ledgerChanged = true;
      }
    } else if (ledger.highestGrantedLevel === 0 && event.initializeBaseline) {
      // First sync for a pre-existing account without explicit oldLevel:
      // record baseline level without retroactively granting pre-launch levels
      // (covered by Founding Collector loyalty).
      ledger.highestGrantedLevel = newLevel;
      ledgerChanged = true;
    } else if (newLevel > ledger.highestGrantedLevel) {
      for (let lv = ledger.highestGrantedLevel + 1; lv <= newLevel; lv += 1) {
        const reward = getLevelUpPackReward(lv);
        if (reward) {
          pushPack({
            tier: reward.tier,
            size: reward.size,
            source: `level_up:${lv}`,
          });
        }
      }
      ledger.highestGrantedLevel = newLevel;
      ledgerChanged = true;
    }
  }

  // 4. Daily & Weekly Overall Podiums (1st/2nd/3rd) — strictly retrospective
  // Only grant podium packs once the calendar day or Mon–Sun week has finished (< todayKey).
  const todayCutoff =
    typeof event.todayKey === "string" && /^\d{4}-\d{2}-\d{2}$/.test(event.todayKey.trim())
      ? event.todayKey.trim()
      : dateKey;
  const podiums = Array.isArray(event.podiums) ? event.podiums : [];
  for (const pod of podiums) {
    if (!pod || typeof pod !== "object") continue;
    const scope = String(pod.scope || "").trim().toLowerCase();
    const periodKey = String(pod.periodKey || "").trim();
    const rank = Math.floor(Number(pod.rank) || 0);
    if (!periodKey || (scope !== "daily" && scope !== "weekly")) continue;

    if (scope === "daily") {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(periodKey) || periodKey >= todayCutoff) {
        continue;
      }
    } else if (scope === "weekly") {
      if (/^\d{4}-\d{2}-\d{2}$/.test(periodKey)) {
        const wkEnd = addDaysKey(periodKey, 6);
        if (!wkEnd || wkEnd >= todayCutoff) {
          continue;
        }
      }
    }

    const ledgerKey = `${scope}:${periodKey}`;
    if (ledger.podiums[ledgerKey]) continue;

    const reward = getPodiumPackReward(scope, rank);
    if (!reward) continue;

    ledger.podiums[ledgerKey] = true;
    ledgerChanged = true;
    pushPack({
      tier: reward.tier,
      size: reward.size,
      source: `${scope}_podium_${rank}:${periodKey}`,
    });
  }

  // 5. Achievement Tiers 3-5 (one-time per achievement tier)
  const achievements = Array.isArray(event.achievements) ? event.achievements : [];
  for (const ach of achievements) {
    if (!ach || typeof ach !== "object") continue;
    const achId = String(ach.id || "").trim();
    if (!achId) continue;

    const unlockedTiers = Math.min(
      5,
      Math.max(0, Math.floor(Number(ach.unlockedTiers ?? ach.tier ?? 0) || 0))
    );
    for (let t = 3; t <= unlockedTiers; t += 1) {
      const ledgerKey = `${achId}:t${t}`;
      if (ledger.achievementTiers[ledgerKey]) continue;
      const reward = getAchievementTierPackReward(t);
      if (!reward) continue;
      ledger.achievementTiers[ledgerKey] = true;
      ledgerChanged = true;
      pushPack({
        tier: reward.tier,
        size: reward.size,
        source: `achievement:${achId}:t${t}`,
      });
    }
  }

  const nextProfile = {
    ...profile,
    unopenedPacks: [...profile.unopenedPacks, ...grantedPacks],
    grantLedger: ledger,
  };

  return {
    nextProfile,
    grantedPacks,
    changed: grantedPacks.length > 0 || ledgerChanged,
    dateKey,
  };
}

/**
 * Atomic pack grant helper for progression hooks.
 *
 * LIVE-PLAYER SAFETY: Checks the Stage 1 feature gate first. If the user is not
 * an allowlisted test user (or CARDS_FEATURE_ENABLED is false), silently returns
 * `{ ok: true, skipped: true, granted: false, pack: null }` and NEVER throws 403.
 */
export async function grantPack(
  userId,
  { tier = "standard", size = "small", clubId = "", source = "progression" } = {},
  {
    season = CURRENT_CARDS_SEASON,
    env = process.env,
    supabase = null,
    roster = loadRosterIndex(),
    maxRetries = 3,
  } = {}
) {
  const pid = String(userId || "").trim();
  if (!pid || !isCardsEnabledForUser(pid, env)) {
    return {
      ok: true,
      skipped: true,
      granted: false,
      pack: null,
    };
  }

  const db = supabase || getServerSupabase();
  const pack = resolvePackSpec({ tier, size, clubId, source }, { roster });

  for (let attempt = 0; attempt < maxRetries; attempt += 1) {
    const { rawUpdatedAt, profile } = await loadCardProfile(db, pid, season);
    const nextProfile = {
      ...profile,
      unopenedPacks: [...profile.unopenedPacks, pack],
    };

    const saved = await saveCardProfileAtomic(db, nextProfile, rawUpdatedAt);
    if (saved.ok) {
      return {
        ok: true,
        skipped: false,
        granted: true,
        pack,
        unopenedPacksCount: nextProfile.unopenedPacks.length,
      };
    }
    if (!saved.conflict) break;
  }

  throw createProgressionError(
    "Concurrent update conflict while granting pack.",
    409,
    "PACK_GRANT_CONFLICT"
  );
}

/**
 * Founding Collector Loyalty bundle table (using generic standard / gold / elite packs).
 */
export function getLoyaltyTierBundle(level) {
  const lv = Math.max(1, Math.floor(Number(level) || 1));
  if (lv <= 1) {
    return {
      tierBand: "Lv 1",
      packs: [
        { tier: "standard", size: "small" },
        { tier: "standard", size: "small" },
      ],
      tokens: 0,
    };
  }
  if (lv <= 9) {
    return {
      tierBand: "Lv 2–9",
      packs: [
        { tier: "standard", size: "large" },
        { tier: "standard", size: "small" },
      ],
      tokens: 30,
    };
  }
  if (lv <= 24) {
    return {
      tierBand: "Lv 10–24",
      packs: [
        { tier: "standard", size: "large" },
        { tier: "standard", size: "large" },
        { tier: "gold", size: "small" },
      ],
      tokens: 75,
    };
  }
  if (lv <= 49) {
    return {
      tierBand: "Lv 25–49",
      packs: [
        { tier: "standard", size: "jumbo" },
        { tier: "gold", size: "large" },
        { tier: "elite", size: "small" },
      ],
      tokens: 150,
    };
  }
  return {
    tierBand: "Lv 50+",
    packs: [
      { tier: "gold", size: "jumbo" },
      { tier: "gold", size: "jumbo" },
      { tier: "elite", size: "large" },
    ],
    tokens: 250,
  };
}

function evaluateTrophyHunter(achievementsRaw) {
  const list = Array.isArray(achievementsRaw) ? achievementsRaw : [];
  let earnedCount = 0;
  let hasTier3Plus = false;

  for (const item of list) {
    if (!item) continue;
    if (typeof item === "string") {
      if (item.trim()) earnedCount += 1;
      continue;
    }
    if (typeof item === "object") {
      const tiers = Math.max(
        0,
        Math.floor(Number(item.unlockedTiers ?? item.tier ?? 0) || 0)
      );
      if (tiers > 0 || item.unlocked === true) {
        earnedCount += 1;
      }
      if (tiers >= 3) {
        hasTier3Plus = true;
      }
    }
  }

  return earnedCount >= 5 || hasTier3Plus;
}

/**
 * Pure Founding Collector Loyalty claim calculation & validation.
 *
 * Enforces:
 * - loyaltyGrantVersion !== "cards_v1" (409 on duplicate claim)
 * - preLaunchXp > 0 (400 for brand-new/zero-XP accounts)
 * - Missing legacy fields (podiums, cleanSweeps, achievements) safely default to 0 / []
 * - Generic packs (standard / gold / elite) with clean fallback for any club pack
 * - Capped milestone kickers (max 1 each) + "founding_collector" profile badge
 */
export function claimLoyaltyOnProfile(
  rawProfile,
  history = {},
  { roster = loadRosterIndex(), now = new Date() } = {}
) {
  const profile = normalizeCardProfile(rawProfile);

  if (profile.loyaltyGrantVersion === LOYALTY_GRANT_VERSION) {
    throw createProgressionError(
      "Founding Collector loyalty bundle has already been claimed.",
      409,
      "LOYALTY_ALREADY_CLAIMED"
    );
  }

  const preLaunchXp = Math.max(0, Number(history?.preLaunchXp) || 0);
  if (preLaunchXp <= 0) {
    throw createProgressionError(
      "Account must have pre-launch XP greater than 0 to claim the Founding Collector bundle.",
      400,
      "NO_PRELAUNCH_XP"
    );
  }

  const derivedLevel = levelFromXp(preLaunchXp);
  const explicitLevel = Math.floor(Number(history?.level) || 0);
  const level = Math.max(1, explicitLevel > 0 ? explicitLevel : derivedLevel || 1);

  const podiums = Math.max(0, Math.floor(Number(history?.podiums) || 0));
  const cleanSweeps = Math.max(0, Math.floor(Number(history?.cleanSweeps) || 0));
  const achievements = Array.isArray(history?.achievements)
    ? history.achievements
    : [];

  const bundle = getLoyaltyTierBundle(level);
  const grantedPacks = bundle.packs.map((spec) =>
    resolvePackSpec(
      {
        tier: spec.tier,
        size: spec.size,
        source: `loyalty_${LOYALTY_GRANT_VERSION}`,
      },
      { roster, now }
    )
  );

  let tokensGranted = bundle.tokens;
  const kickers = {
    podiumVeteran: false,
    cleanSweep: false,
    trophyHunter: false,
  };

  if (podiums >= 1) {
    kickers.podiumVeteran = true;
    grantedPacks.push(
      resolvePackSpec(
        {
          tier: "gold",
          size: "small",
          source: `loyalty_${LOYALTY_GRANT_VERSION}:podium_veteran`,
        },
        { roster, now }
      )
    );
  }

  if (cleanSweeps >= 1) {
    kickers.cleanSweep = true;
    grantedPacks.push(
      resolvePackSpec(
        {
          tier: "gold",
          size: "small",
          source: `loyalty_${LOYALTY_GRANT_VERSION}:clean_sweep`,
        },
        { roster, now }
      )
    );
  }

  if (evaluateTrophyHunter(achievements)) {
    kickers.trophyHunter = true;
    tokensGranted += TROPHY_HUNTER_TOKENS;
  }

  const nextBadges = Array.from(
    new Set([...profile.badges, FOUNDING_COLLECTOR_BADGE])
  );

  const nextProfile = {
    ...profile,
    draftTokens: profile.draftTokens + tokensGranted,
    loyaltyGrantVersion: LOYALTY_GRANT_VERSION,
    unopenedPacks: [...profile.unopenedPacks, ...grantedPacks],
    badges: nextBadges,
    grantLedger: {
      ...profile.grantLedger,
      highestGrantedLevel: Math.max(
        profile.grantLedger.highestGrantedLevel,
        level
      ),
    },
  };

  return {
    nextProfile,
    loyaltyGrantVersion: LOYALTY_GRANT_VERSION,
    tierBand: bundle.tierBand,
    level,
    preLaunchXp,
    grantedPacks,
    tokensGranted,
    draftTokens: nextProfile.draftTokens,
    kickers,
    badge: FOUNDING_COLLECTOR_BADGE,
    badges: nextProfile.badges,
  };
}

/**
 * Lightweight server-side reader for `app_settings.theme.arcadeRows` so
 * `/api/loyalty/claim` and `/api/progression/sync-packs` can derive real
 * Melbourne-day play counts, clean sweeps, podiums, and XP when callers omit
 * explicit progression fields.
 */
function addDaysKey(dateKey, delta) {
  const parts = String(dateKey || "").split("-").map(Number);
  if (parts.length !== 3) return "";
  const dt = new Date(Date.UTC(parts[0], parts[1] - 1, parts[2] + delta));
  return dt.toISOString().slice(0, 10);
}

function getWeekStartKey(dateKey) {
  const parts = String(dateKey || "").split("-").map(Number);
  if (parts.length !== 3) return "";
  const dt = new Date(Date.UTC(parts[0], parts[1] - 1, parts[2]));
  const dow = dt.getUTCDay();
  const monOffset = (dow + 6) % 7;
  return addDaysKey(dateKey, -monOffset);
}

function getPodiumRankFromMap(scoreMap, playerId) {
  if (!scoreMap || scoreMap.size === 0) return 0;
  const myVal = scoreMap.get(playerId) || 0;
  if (myVal <= 0) return 0;
  let higher = 0;
  scoreMap.forEach((val) => {
    if (val > myVal) higher += 1;
  });
  const rank = higher + 1;
  return rank <= 3 ? rank : 0;
}

export async function deriveUserArcadeStatsFromSupabase(
  supabase,
  playerId,
  todayKey = getMelbourneDateKey()
) {
  const { data, error } = await supabase
    .from("app_settings")
    .select("theme")
    .eq("id", "global")
    .maybeSingle();

  if (error || !data?.theme) {
    return deriveUserArcadeStatsFromTheme(null, playerId, todayKey);
  }
  return deriveUserArcadeStatsFromTheme(data.theme, playerId, todayKey);
}

export function deriveUserArcadeStatsFromTheme(
  theme,
  playerId,
  todayKey = getMelbourneDateKey()
) {
  const pid = String(playerId || "").trim();
  if (!theme?.arcadeRows || typeof theme.arcadeRows !== "object") {
    return {
      todayKey,
      gamesCompletedToday: 0,
      cleanSweepToday: false,
      totalXp: 0,
      level: 0,
      cleanSweeps: 0,
      podiumsCount: 0,
      podiumEvents: [],
    };
  }

  const rows = Object.values(theme.arcadeRows).filter(
    (r) => r && r.player_id && r.date_key && r.game_id
  );

  // Deduplicate by player_id|date_key|game_id
  const dedup = new Map();
  for (const r of rows) {
    dedup.set(`${r.player_id}|${r.date_key}|${r.game_id}`, r);
  }

  const todayGames = new Set();
  const myGamesByDay = new Map();
  const overallDayMap = new Map();
  const weekPlayersMap = new Map(); // weekStart -> Map<playerId, Map<dateKey, pts>>

  let matchScoreXp = 0;
  let winBonusXp = 0;
  let perfectBonusXp = 0;

  dedup.forEach((r) => {
    const sc = Math.max(0, Number(r.score) || 0);
    const dk = String(r.date_key);

    if (!overallDayMap.has(dk)) overallDayMap.set(dk, new Map());
    const dMap = overallDayMap.get(dk);
    dMap.set(r.player_id, (dMap.get(r.player_id) || 0) + sc);

    const wkStart = getWeekStartKey(dk);
    if (wkStart) {
      if (!weekPlayersMap.has(wkStart)) weekPlayersMap.set(wkStart, new Map());
      const wkMap = weekPlayersMap.get(wkStart);
      if (!wkMap.has(r.player_id)) wkMap.set(r.player_id, new Map());
      const pDay = wkMap.get(r.player_id);
      pDay.set(dk, (pDay.get(dk) || 0) + sc);
    }

    if (r.player_id === pid) {
      if (dk === todayKey) todayGames.add(r.game_id);
      if (!myGamesByDay.has(dk)) myGamesByDay.set(dk, new Set());
      myGamesByDay.get(dk).add(r.game_id);

      matchScoreXp += sc;
      if (r.won) winBonusXp += 15;
      if (sc >= 100) perfectBonusXp += 25;
    }
  });

  let cleanSweeps = 0;
  myGamesByDay.forEach((gSet) => {
    if (gSet.size >= CLEAN_SWEEP_MIN_GAMES) cleanSweeps += 1;
  });

  const podiumEvents = [];
  overallDayMap.forEach((dMap, dk) => {
    if (dk >= todayKey) return;
    const rank = getPodiumRankFromMap(dMap, pid);
    if (rank >= 1 && rank <= 3) {
      podiumEvents.push({ scope: "daily", periodKey: dk, rank });
    }
  });

  weekPlayersMap.forEach((wkMap, wkStart) => {
    const wkEnd = addDaysKey(wkStart, 6);
    if (!wkEnd || wkEnd >= todayKey) return;
    const scoreMap = new Map();
    wkMap.forEach((pDayMap, userId) => {
      const top5 = Array.from(pDayMap.values())
        .sort((a, b) => b - a)
        .slice(0, 5)
        .reduce((acc, v) => acc + v, 0);
      if (top5 > 0) scoreMap.set(userId, top5);
    });
    const rank = getPodiumRankFromMap(scoreMap, pid);
    if (rank >= 1 && rank <= 3) {
      podiumEvents.push({ scope: "weekly", periodKey: wkStart, rank });
    }
  });

  const cleanSweepXp = cleanSweeps * 150;
  const totalXp = matchScoreXp + winBonusXp + perfectBonusXp + cleanSweepXp;
  const level = levelFromXp(totalXp);

  return {
    todayKey,
    gamesCompletedToday: todayGames.size,
    cleanSweepToday: todayGames.size >= CLEAN_SWEEP_MIN_GAMES,
    totalXp,
    level,
    cleanSweeps,
    podiumsCount: podiumEvents.length,
    podiumEvents,
  };
}
