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
  small: 75,
  large: 140,
  jumbo: 230,
});

export const CRAFT_TOKEN_COSTS = Object.freeze({
  common: 30,
  uncommon: 75,
  rare: 200,
  epic: 500,
  legendary: 1100,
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
 *   small: 75 | large: 140 | jumbo: 230 Draft Tokens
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
 *   Common: 30 | Uncommon: 75 | Rare: 200 | Epic: 500 | Legendary: 1100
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
