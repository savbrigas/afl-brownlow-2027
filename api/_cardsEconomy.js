import crypto from "node:crypto";
import { MAX_PINNED_SHOWCASE, normalizeCardProfile } from "./_cardsSchema.js";
import {
  RARITY_ORDER,
  SCRAP_TOKEN_VALUES,
  loadRosterIndex,
} from "./_packEngine.js";

/**
 * Pure business logic for Stage 3 Draft Token Economy endpoints:
 *   - Duplicate Vault scrapping & Auto-Scrap toggle
 *   - Club Pack Token Shop
 *   - Direct Missing-Player Crafting
 *   - Profile Top-3 Pinned Showcase
 */

export const CLUB_PACK_TOKEN_COSTS = Object.freeze({
  small: 100,
  large: 200,
  jumbo: 420,
});

export const CRAFT_TOKEN_COSTS = Object.freeze({
  common: 75,
  uncommon: 180,
  rare: 450,
  epic: 1100,
  legendary: 2400,
});

function makeHttpError(status, code, message) {
  const err = new Error(message);
  err.status = status;
  err.code = code;
  return err;
}

/**
 * Duplicate Vault actions:
 *   - mode: "all" | "by_rarity" | "toggle_auto_scrap"
 * Never reduces `totalPulled` or downgrades `variant`.
 */
export function scrapDuplicatesOnProfile(inputProfile, params = {}, options = {}) {
  const roster = options.rosterIndex || loadRosterIndex();
  const profile = normalizeCardProfile(inputProfile);
  const mode = String(params.mode || "").trim().toLowerCase();

  if (mode === "toggle_auto_scrap") {
    const nextAutoScrap =
      typeof params.autoScrapDuplicates === "boolean"
        ? params.autoScrapDuplicates
        : !profile.autoScrapDuplicates;

    const nextProfile = {
      ...profile,
      autoScrapDuplicates: nextAutoScrap,
    };

    return {
      nextProfile,
      mode,
      tokensEarned: 0,
      scrappedSpares: 0,
      scrappedCards: 0,
      draftTokens: nextProfile.draftTokens,
      autoScrapDuplicates: nextProfile.autoScrapDuplicates,
    };
  }

  if (mode !== "all" && mode !== "by_rarity") {
    throw makeHttpError(
      400,
      "INVALID_SCRAP_MODE",
      'mode must be "all", "by_rarity", or "toggle_auto_scrap".'
    );
  }

  let targetRarity = null;
  if (mode === "by_rarity") {
    targetRarity = String(params.rarity || "").trim().toLowerCase();
    if (!RARITY_ORDER.includes(targetRarity)) {
      throw makeHttpError(
        400,
        "INVALID_RARITY",
        `rarity must be one of: ${RARITY_ORDER.join(", ")}.`
      );
    }
  }

  const nextCollection = { ...profile.collection };
  let tokensEarned = 0;
  let scrappedSpares = 0;
  let scrappedCards = 0;

  for (const [cardId, entry] of Object.entries(profile.collection)) {
    if (!entry || entry.spareCount <= 0) continue;
    const rosterCard = roster.byId[cardId];
    const rarity = rosterCard?.rarity || "common";
    if (targetRarity && rarity !== targetRarity) continue;

    const tokenValue = SCRAP_TOKEN_VALUES[rarity] || 5;
    tokensEarned += entry.spareCount * tokenValue;
    scrappedSpares += entry.spareCount;
    scrappedCards += 1;

    // Preserve totalPulled and variant (never downgrade Foil/Holo!)
    nextCollection[cardId] = {
      ...entry,
      spareCount: 0,
    };
  }

  const nextProfile = {
    ...profile,
    draftTokens: profile.draftTokens + tokensEarned,
    collection: nextCollection,
  };

  return {
    nextProfile,
    mode,
    ...(targetRarity ? { rarity: targetRarity } : {}),
    tokensEarned,
    scrappedSpares,
    scrappedCards,
    draftTokens: nextProfile.draftTokens,
    autoScrapDuplicates: nextProfile.autoScrapDuplicates,
  };
}

/**
 * Club Pack Token Shop purchase:
 *   small: 100 | large: 200 | jumbo: 420 Draft Tokens
 */
export function buyClubPackOnProfile(inputProfile, params = {}, options = {}) {
  const roster = options.rosterIndex || loadRosterIndex();
  const nowIso = options.nowIso || new Date().toISOString();
  const idGen = options.generatePackId || (() => `pack_${crypto.randomUUID()}`);

  const profile = normalizeCardProfile(inputProfile);
  const size = String(params.size || "").trim().toLowerCase();
  const clubId = String(params.clubId || "").trim().toUpperCase();

  const cost = CLUB_PACK_TOKEN_COSTS[size];
  if (!cost) {
    throw makeHttpError(
      400,
      "INVALID_PACK_SIZE",
      'size must be "small", "large", or "jumbo".'
    );
  }

  if (!clubId || !roster.clubs.has(clubId)) {
    throw makeHttpError(
      400,
      "INVALID_CLUB_ID",
      "clubId must be one of the 18 official 2027 AFL club codes."
    );
  }

  if (profile.draftTokens < cost) {
    throw makeHttpError(
      400,
      "INSUFFICIENT_TOKENS",
      `Not enough Draft Tokens (need ${cost}, have ${profile.draftTokens}).`
    );
  }

  const newPack = {
    packId: String(idGen()),
    tier: "club",
    size,
    clubId,
    grantedAt: nowIso,
    source: "token_shop",
  };

  const nextProfile = {
    ...profile,
    draftTokens: profile.draftTokens - cost,
    unopenedPacks: [...profile.unopenedPacks, newPack],
  };

  return {
    nextProfile,
    pack: newPack,
    tokensSpent: cost,
    draftTokens: nextProfile.draftTokens,
    unopenedPacks: nextProfile.unopenedPacks,
  };
}

/**
 * Direct Missing-Player Crafting:
 *   Common: 75 | Uncommon: 180 | Rare: 450 | Epic: 1100 | Legendary: 2400
 */
export function craftCardOnProfile(inputProfile, params = {}, options = {}) {
  const roster = options.rosterIndex || loadRosterIndex();
  const nowIso = options.nowIso || new Date().toISOString();

  const profile = normalizeCardProfile(inputProfile);
  const cardId = String(params.cardId || params.playerId || "").trim();

  if (!cardId) {
    throw makeHttpError(400, "MISSING_PLAYER_ID", "playerId (card id) is required.");
  }

  const card = roster.byId[cardId];
  if (!card) {
    throw makeHttpError(
      404,
      "CARD_NOT_FOUND",
      `Player card "${cardId}" was not found in the 2027 AFL roster.`
    );
  }

  if (profile.collection[cardId]) {
    throw makeHttpError(
      409,
      "ALREADY_OWNED",
      `${card.name} is already owned in your collection.`
    );
  }

  const cost = CRAFT_TOKEN_COSTS[card.rarity];
  if (!cost) {
    throw makeHttpError(500, "INVALID_CARD_RARITY", "Card rarity has no craft cost.");
  }

  if (profile.draftTokens < cost) {
    throw makeHttpError(
      400,
      "INSUFFICIENT_TOKENS",
      `Not enough Draft Tokens to craft ${card.name} (${card.rarity}: need ${cost}, have ${profile.draftTokens}).`
    );
  }

  const entry = {
    totalPulled: 1,
    spareCount: 0,
    variant: "base",
    firstPulledAt: nowIso,
  };

  const nextProfile = {
    ...profile,
    draftTokens: profile.draftTokens - cost,
    collection: {
      ...profile.collection,
      [cardId]: entry,
    },
  };

  return {
    nextProfile,
    card,
    collectionEntry: entry,
    tokensSpent: cost,
    draftTokens: nextProfile.draftTokens,
  };
}

/**
 * Profile Top-3 Pinned Showcase:
 *   - Rejects arrays with length > 3
 *   - Allows [] to clear the showcase
 *   - Deduplicates repeated playerIds cleanly
 *   - Verifies every playerId is owned in collection with totalPulled >= 1
 */
export function updateShowcaseOnProfile(inputProfile, params = {}) {
  const profile = normalizeCardProfile(inputProfile);
  const rawIds = params.playerIds ?? params.pinnedShowcase;

  if (!Array.isArray(rawIds)) {
    throw makeHttpError(
      400,
      "INVALID_SHOWCASE",
      "playerIds must be an array of up to 3 owned card IDs."
    );
  }

  if (rawIds.length > MAX_PINNED_SHOWCASE) {
    throw makeHttpError(
      400,
      "SHOWCASE_LIMIT_EXCEEDED",
      `You can pin at most ${MAX_PINNED_SHOWCASE} cards to your showcase.`
    );
  }

  const cleaned = [];
  for (const item of rawIds) {
    if (typeof item !== "string" || !item.trim()) {
      throw makeHttpError(
        400,
        "INVALID_SHOWCASE_ITEM",
        "Every showcase entry must be a non-empty playerId string."
      );
    }
    cleaned.push(item.trim());
  }

  const unique = Array.from(new Set(cleaned));

  const unowned = unique.filter((id) => {
    const entry = profile.collection[id];
    return !entry || Number(entry.totalPulled) < 1;
  });
  if (unowned.length > 0) {
    throw makeHttpError(
      400,
      "CARD_NOT_OWNED",
      `Cannot pin unowned card(s): ${unowned.join(", ")}.`
    );
  }

  const nextProfile = {
    ...profile,
    pinnedShowcase: unique,
  };

  return {
    nextProfile,
    pinnedShowcase: nextProfile.pinnedShowcase,
  };
}

/**
 * Builds the full Stage 6 Collection Summary payload for GET /api/cards/summary:
 *   - Core profile fields (season, draftTokens, autoScrapDuplicates, loyaltyGrantVersion, pity, pinnedShowcase, unopenedPacks, badges)
 *   - Overall completion stats (unique owned / total 2027 roster, breakdown by rarity, total spareCount & scrap value)
 *   - Per-club completion counts across all 18 AFL clubs
 *   - Owned collection map (totalPulled, spareCount, variant, firstPulledAt)
 */
export function buildCollectionSummary(inputProfile, options = {}) {
  const roster = options.rosterIndex || loadRosterIndex();
  const profile = normalizeCardProfile(inputProfile);

  const byRarity = {};
  for (const r of RARITY_ORDER) {
    byRarity[r] = {
      owned: 0,
      total: (roster.byRarity[r] || []).length,
      spares: 0,
    };
  }

  const sortedClubs = Array.from(roster.clubs).sort();
  const byClub = {};
  for (const club of sortedClubs) {
    byClub[club] = { owned: 0, total: 0, pct: 0 };
  }

  let ownedUnique = 0;
  let totalSpareCount = 0;
  let totalScrapValue = 0;

  for (const card of roster.players) {
    if (byClub[card.club]) {
      byClub[card.club].total += 1;
    }
    const entry = profile.collection[card.id];
    if (entry && Number(entry.totalPulled) >= 1) {
      ownedUnique += 1;
      const spares = Math.max(0, Number(entry.spareCount) || 0);
      totalSpareCount += spares;
      totalScrapValue += spares * (SCRAP_TOKEN_VALUES[card.rarity] || 5);

      if (byRarity[card.rarity]) {
        byRarity[card.rarity].owned += 1;
        byRarity[card.rarity].spares += spares;
      }
      if (byClub[card.club]) {
        byClub[card.club].owned += 1;
      }
    }
  }

  for (const club of sortedClubs) {
    const rec = byClub[club];
    rec.pct = rec.total > 0 ? Number(((rec.owned / rec.total) * 100).toFixed(2)) : 0;
  }

  const totalRoster = roster.players.length;
  const completionPct =
    totalRoster > 0 ? Number(((ownedUnique / totalRoster) * 100).toFixed(2)) : 0;

  const seedHistory = profile.seedPreLaunchHistory || null;
  const eligibleForLoyalty =
    profile.loyaltyGrantVersion !== "cards_v1" &&
    Boolean(seedHistory && Number(seedHistory.preLaunchXp) > 0);

  return {
    season: profile.season,
    playerId: profile.playerId,
    draftTokens: profile.draftTokens,
    autoScrapDuplicates: profile.autoScrapDuplicates,
    loyaltyGrantVersion: profile.loyaltyGrantVersion,
    eligibleForLoyalty,
    ...(seedHistory ? { seedPreLaunchHistory: seedHistory } : {}),
    badges: profile.badges,
    pity: profile.pity,
    pinnedShowcase: profile.pinnedShowcase,
    unopenedPacks: profile.unopenedPacks,
    completion: {
      ownedUnique,
      totalRoster,
      completionPct,
      totalSpareCount,
      totalScrapValue,
      byRarity,
      byClub,
    },
    collection: profile.collection,
  };
}
