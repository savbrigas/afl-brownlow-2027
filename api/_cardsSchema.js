/**
 * Compact User Collection & Pack Queue Schema Helpers (Season-Versioned).
 *
 * Shared across Stages 2–6 so pack opening, Duplicate Vault, Draft Token shop,
 * progression grants, and profile showcases all read/write the exact same shape.
 *
 * @typedef {"common" | "uncommon" | "rare" | "epic" | "legendary"} CardRarity
 * @typedef {"base" | "silver_foil" | "gold_holo"} CardVariant
 * @typedef {"standard" | "club" | "gold" | "elite"} PackTier
 * @typedef {"small" | "large" | "jumbo"} PackSize
 *
 * @typedef {Object} CardCollectionEntry
 * @property {number} totalPulled - Lifetime pulls of this player (drives Foil/Holo upgrades)
 * @property {number} spareCount  - Current unscrapped duplicates in the Duplicate Vault
 * @property {CardVariant} variant
 * @property {string} firstPulledAt - ISO-8601 timestamp
 *
 * @typedef {Object} UnopenedPackEntry
 * @property {string} packId
 * @property {PackTier} tier
 * @property {PackSize} size
 * @property {string} [clubId] - Optional 3-letter AFL club code for Club Packs (or "selector")
 * @property {string} grantedAt - ISO-8601 timestamp
 * @property {string} source - e.g. "daily_play", "clean_sweep", "level_up", "loyalty_v1", "token_shop"
 *
 * @typedef {Object} PityCounters
 * @property {number} packsSinceEpic
 * @property {number} packsSinceLegendary
 *
 * @typedef {Object} UserCardCollectionProfile
 * @property {string} playerId
 * @property {string} season
 * @property {number} draftTokens
 * @property {boolean} autoScrapDuplicates
 * @property {string | null} loyaltyGrantVersion
 * @property {string[]} pinnedShowcase
 * @property {PityCounters} pity
 * @property {UnopenedPackEntry[]} unopenedPacks
 * @property {Record<string, CardCollectionEntry>} collection
 * @property {string} [updatedAt]
 */

export const CURRENT_CARDS_SEASON = "2027";
export const MAX_PINNED_SHOWCASE = 3;

export const CARD_RARITIES = Object.freeze([
  "common",
  "uncommon",
  "rare",
  "epic",
  "legendary",
]);

export const CARD_VARIANTS = Object.freeze([
  "base",
  "silver_foil",
  "gold_holo",
]);

export const PACK_TIERS = Object.freeze([
  "standard",
  "club",
  "gold",
  "elite",
  "lucky_dip",
]);

export const PACK_SIZES = Object.freeze(["small", "large", "jumbo"]);

export function variantForTotalPulled(totalPulled) {
  const n = Math.max(0, Number(totalPulled) || 0);
  if (n >= 6) return "gold_holo";
  if (n >= 3) return "silver_foil";
  return "base";
}

/**
 * @param {string} playerId
 * @param {string} [season]
 * @returns {UserCardCollectionProfile}
 */
export function createDefaultCardProfile(
  playerId = "",
  season = CURRENT_CARDS_SEASON
) {
  return {
    playerId: String(playerId || "").trim(),
    season: String(season || CURRENT_CARDS_SEASON),
    draftTokens: 0,
    autoScrapDuplicates: true,
    loyaltyGrantVersion: null,
    pinnedShowcase: [],
    pity: {
      packsSinceEpic: 0,
      packsSinceLegendary: 0,
    },
    unopenedPacks: [],
    collection: {},
    badges: [],
    grantLedger: {
      dailyPlay: {},
      cleanSweep: {},
      highestGrantedLevel: 0,
      podiums: {},
      achievementTiers: {},
      clubMasters: {},
      setChallenges: {},
      dailyClash: {},
    },
    pendingLuckyDip: null,
  };
}

function normalizeGrantLedger(rawLedger) {
  const src = rawLedger && typeof rawLedger === "object" ? rawLedger : {};
  const cleanBoolMap = (obj) => {
    const out = {};
    if (obj && typeof obj === "object") {
      for (const [k, v] of Object.entries(obj)) {
        if (k && v) out[String(k)] = true;
      }
    }
    return out;
  };
  const cleanClashMap = (obj) => {
    const out = {};
    if (obj && typeof obj === "object") {
      for (const [k, v] of Object.entries(obj)) {
        if (k && v && typeof v === "object") {
          out[String(k)] = {
            wins: Math.max(0, Math.floor(Number(v.wins) || 0)),
            losses: Math.max(0, Math.floor(Number(v.losses) || 0)),
            draws: Math.max(0, Math.floor(Number(v.draws) || 0)),
            tokensEarned: Math.max(0, Math.floor(Number(v.tokensEarned) || 0)),
            playedAt: String(v.playedAt || ""),
          };
        }
      }
    }
    return out;
  };
  const cleanWeeklyLedger = (obj) => {
    const out = {};
    if (obj && typeof obj === "object") {
      for (const [k, v] of Object.entries(obj)) {
        if (k && v && typeof v === "object") {
          out[String(k)] = {
            ...v,
            tokensEarned: Math.max(0, Math.floor(Number(v.tokensEarned) || 0)),
            playedAt: String(v.playedAt || ""),
          };
        }
      }
    }
    return out;
  };
  return {
    dailyPlay: cleanBoolMap(src.dailyPlay),
    cleanSweep: cleanBoolMap(src.cleanSweep),
    highestGrantedLevel: Math.max(
      0,
      Math.floor(Number(src.highestGrantedLevel) || 0)
    ),
    podiums: cleanBoolMap(src.podiums),
    achievementTiers: cleanBoolMap(src.achievementTiers),
    clubMasters: cleanBoolMap(src.clubMasters),
    setChallenges: cleanBoolMap(src.setChallenges),
    dailyClash: cleanClashMap(src.dailyClash),
    best22Sim: cleanWeeklyLedger(src.best22Sim),
    draftGauntlet: cleanWeeklyLedger(src.draftGauntlet),
  };
}

/**
 * Normalizes any raw/partial profile object into a clean UserCardCollectionProfile.
 * @param {Partial<UserCardCollectionProfile> | null | undefined} raw
 * @param {string} [fallbackPlayerId]
 * @param {string} [fallbackSeason]
 * @returns {UserCardCollectionProfile}
 */
export function normalizeCardProfile(
  raw,
  fallbackPlayerId = "",
  fallbackSeason = CURRENT_CARDS_SEASON
) {
  const base = createDefaultCardProfile(
    raw?.playerId || fallbackPlayerId,
    raw?.season || fallbackSeason
  );
  if (!raw || typeof raw !== "object") return base;

  const pinned = Array.isArray(raw.pinnedShowcase)
    ? Array.from(
        new Set(
          raw.pinnedShowcase
            .map((id) => String(id || "").trim())
            .filter(Boolean)
        )
      ).slice(0, MAX_PINNED_SHOWCASE)
    : [];

  const rawPity = raw.pity && typeof raw.pity === "object" ? raw.pity : {};
  const pity = {
    packsSinceEpic: Math.max(
      0,
      Math.floor(
        Number(rawPity.packsSinceEpic ?? rawPity.cardsSinceEpic) || 0
      )
    ),
    packsSinceLegendary: Math.max(
      0,
      Math.floor(
        Number(rawPity.packsSinceLegendary ?? rawPity.cardsSinceLegendary) || 0
      )
    ),
  };

  const unopenedPacks = Array.isArray(raw.unopenedPacks)
    ? raw.unopenedPacks
        .filter((p) => p && typeof p === "object" && p.packId)
        .map((p) => {
          const entry = {
            packId: String(p.packId),
            tier: PACK_TIERS.includes(p.tier) ? p.tier : "standard",
            size: PACK_SIZES.includes(p.size) ? p.size : "small",
            grantedAt: String(p.grantedAt || new Date().toISOString()),
            source: String(p.source || "unknown"),
          };
          if (p.clubId) entry.clubId = String(p.clubId);
          return entry;
        })
    : [];

  const collection = {};
  if (raw.collection && typeof raw.collection === "object") {
    for (const [cardId, item] of Object.entries(raw.collection)) {
      if (!cardId || !item || typeof item !== "object") continue;
      const totalPulled = Math.max(1, Math.floor(Number(item.totalPulled) || 1));
      const spareCount = Math.max(
        0,
        Math.min(totalPulled - 1, Math.floor(Number(item.spareCount) || 0))
      );
      const variant = CARD_VARIANTS.includes(item.variant)
        ? item.variant
        : variantForTotalPulled(totalPulled);
      collection[cardId] = {
        totalPulled,
        spareCount,
        variant,
        firstPulledAt: String(item.firstPulledAt || new Date().toISOString()),
        ...(item.founding ? { founding: true } : {}),
      };
    }
  }

  const badges = Array.isArray(raw.badges)
    ? Array.from(
        new Set(raw.badges.map((b) => String(b || "").trim()).filter(Boolean))
      )
    : [];

  const grantLedger = normalizeGrantLedger(raw.grantLedger);
  const seedPreLaunchHistory =
    raw.seedPreLaunchHistory && typeof raw.seedPreLaunchHistory === "object"
      ? raw.seedPreLaunchHistory
      : null;

  const rawLucky =
    raw.pendingLuckyDip && typeof raw.pendingLuckyDip === "object"
      ? raw.pendingLuckyDip
      : null;
  const pendingLuckyDip =
    rawLucky && Array.isArray(rawLucky.candidates) && rawLucky.candidates.length > 0
      ? {
          packId: String(rawLucky.packId || ""),
          source: String(rawLucky.source || "lucky_dip"),
          rarity: String(rawLucky.rarity || "rare"),
          candidates: rawLucky.candidates
            .map((id) => String(id || "").trim())
            .filter(Boolean)
            .slice(0, 3),
          createdAt: String(rawLucky.createdAt || new Date().toISOString()),
        }
      : null;

  const rawB22 =
    raw.best22 && typeof raw.best22 === "object" ? raw.best22 : null;
  const cleanSlotMap = {};
  if (rawB22?.slotMap && typeof rawB22.slotMap === "object") {
    for (const [slotId, pid] of Object.entries(rawB22.slotMap)) {
      const k = String(slotId || "").trim();
      const v = String(pid || "").trim();
      if (k && v) cleanSlotMap[k] = v;
    }
  }
  const best22 =
    rawB22 && Array.isArray(rawB22.squadIds) && rawB22.squadIds.length > 0
      ? {
          squadIds: Array.from(
            new Set(
              rawB22.squadIds
                .map((id) => String(id || "").trim())
                .filter(Boolean)
            )
          ).slice(0, 22),
          ...(Object.keys(cleanSlotMap).length > 0 ? { slotMap: cleanSlotMap } : {}),
          ...(Number.isFinite(Number(rawB22.effectiveAvgOvr)) &&
          Number(rawB22.effectiveAvgOvr) > 0
            ? {
                effectiveAvgOvr:
                  Math.round(Number(rawB22.effectiveAvgOvr) * 10) / 10,
              }
            : {}),
          ...(rawB22.captainId
            ? { captainId: String(rawB22.captainId).trim() }
            : {}),
          ...(rawB22.viceCaptainId
            ? { viceCaptainId: String(rawB22.viceCaptainId).trim() }
            : {}),
          updatedAt: String(rawB22.updatedAt || new Date().toISOString()),
        }
      : null;

  const rawChase =
    raw.chase23Best && typeof raw.chase23Best === "object"
      ? raw.chase23Best
      : null;
  const chase23Best =
    rawChase && (Number(rawChase.runs) > 0 || Number(rawChase.bestWins) > 0)
      ? {
          bestWins: Math.max(0, Math.min(23, Math.floor(Number(rawChase.bestWins) || 0))),
          bestPct: Math.max(
            0,
            Math.min(999.9, Math.round((Number(rawChase.bestPct) || 0) * 10) / 10)
          ),
          flags: Math.max(0, Math.floor(Number(rawChase.flags) || 0)),
          undefeated: Math.max(0, Math.floor(Number(rawChase.undefeated) || 0)),
          runs: Math.max(1, Math.floor(Number(rawChase.runs) || 1)),
          bestEffOvr: Math.max(
            0,
            Math.min(99, Math.round((Number(rawChase.bestEffOvr) || 0) * 10) / 10)
          ),
          poolMode: rawChase.poolMode === "owned" ? "owned" : "all",
          ...(rawChase.brownlowSummary
            ? { brownlowSummary: String(rawChase.brownlowSummary).slice(0, 60) }
            : {}),
          ...(rawChase.colemanSummary
            ? { colemanSummary: String(rawChase.colemanSummary).slice(0, 60) }
            : {}),
          updatedAt: String(rawChase.updatedAt || new Date().toISOString()),
        }
      : null;

  return {
    playerId: base.playerId,
    season: base.season,
    draftTokens: Math.max(0, Math.floor(Number(raw.draftTokens) || 0)),
    autoScrapDuplicates:
      raw.autoScrapDuplicates == null ? true : Boolean(raw.autoScrapDuplicates),
    loyaltyGrantVersion:
      raw.loyaltyGrantVersion != null && String(raw.loyaltyGrantVersion).trim()
        ? String(raw.loyaltyGrantVersion).trim()
        : null,
    pinnedShowcase: pinned,
    pity,
    unopenedPacks,
    collection,
    badges,
    grantLedger,
    pendingLuckyDip,
    ...(best22 ? { best22 } : {}),
    ...(chase23Best ? { chase23Best } : {}),
    ...(seedPreLaunchHistory ? { seedPreLaunchHistory } : {}),
    ...(raw.updatedAt ? { updatedAt: String(raw.updatedAt) } : {}),
  };
}

/**
 * Maps a Supabase public.arcade_card_collections row (snake_case) to UserCardCollectionProfile.
 */
export function rowToCardProfile(
  row,
  fallbackPlayerId = "",
  fallbackSeason = CURRENT_CARDS_SEASON
) {
  if (!row || typeof row !== "object") {
    return createDefaultCardProfile(fallbackPlayerId, fallbackSeason);
  }
  const meta =
    row.progression_meta && typeof row.progression_meta === "object"
      ? row.progression_meta
      : {};
  return normalizeCardProfile(
    {
      playerId: row.player_id || fallbackPlayerId,
      season: row.season || fallbackSeason,
      draftTokens: row.draft_tokens,
      autoScrapDuplicates: row.auto_scrap_duplicates,
      loyaltyGrantVersion: row.loyalty_grant_version,
      pinnedShowcase: row.pinned_showcase,
      pity: row.pity,
      unopenedPacks: row.unopened_packs,
      collection: row.collection,
      badges: meta.badges,
      grantLedger: meta.grantLedger,
      pendingLuckyDip: meta.pendingLuckyDip || null,
      best22: meta.best22 || null,
      chase23Best: meta.chase23Best || null,
      seedPreLaunchHistory: meta.seedPreLaunchHistory,
      updatedAt: row.updated_at,
    },
    fallbackPlayerId,
    fallbackSeason
  );
}

/**
 * Maps a UserCardCollectionProfile (camelCase) to a Supabase public.arcade_card_collections row.
 */
export function cardProfileToRow(profile) {
  const norm = normalizeCardProfile(profile);
  const progressionMeta = {
    badges: norm.badges,
    grantLedger: norm.grantLedger,
    ...(norm.pendingLuckyDip ? { pendingLuckyDip: norm.pendingLuckyDip } : {}),
    ...(norm.best22 ? { best22: norm.best22 } : {}),
    ...(norm.chase23Best ? { chase23Best: norm.chase23Best } : {}),
    ...(norm.seedPreLaunchHistory
      ? { seedPreLaunchHistory: norm.seedPreLaunchHistory }
      : {}),
  };
  return {
    player_id: norm.playerId,
    season: norm.season,
    draft_tokens: norm.draftTokens,
    auto_scrap_duplicates: norm.autoScrapDuplicates,
    loyalty_grant_version: norm.loyaltyGrantVersion,
    pinned_showcase: norm.pinnedShowcase,
    pity: norm.pity,
    unopened_packs: norm.unopenedPacks,
    collection: norm.collection,
    progression_meta: progressionMeta,
    updated_at: new Date().toISOString(),
  };
}
