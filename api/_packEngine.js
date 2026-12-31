import crypto from "node:crypto";
import fs from "node:fs";
import {
  CURRENT_CARDS_SEASON,
  normalizeCardProfile,
  variantForTotalPulled,
} from "./_cardsSchema.js";

/**
 * Server-side Pack Opening Engine (Stage 2).
 *
 * Pure, side-effect-free RNG / guarantee / pity / duplicate-vault logic backed by
 * the static 2027 AFL roster (src/data/afl_roster_2027.json).
 */

export const RARITY_ORDER = Object.freeze([
  "common",
  "uncommon",
  "rare",
  "epic",
  "legendary",
]);

export const PACK_CARD_COUNTS = Object.freeze({
  small: 3,
  large: 6,
  jumbo: 10,
});

/**
 * Base per-card rarity weightings (sum to 100 for each tier).
 */
export const TIER_ODDS = Object.freeze({
  standard: Object.freeze({
    common: 64.0,
    uncommon: 25.0,
    rare: 9.0,
    epic: 1.7,
    legendary: 0.3,
  }),
  club: Object.freeze({
    common: 56.0,
    uncommon: 28.0,
    rare: 12.0,
    epic: 3.3,
    legendary: 0.7,
  }),
  gold: Object.freeze({
    common: 42.0,
    uncommon: 32.0,
    rare: 18.0,
    epic: 6.5,
    legendary: 1.5,
  }),
  elite: Object.freeze({
    common: 22.0,
    uncommon: 26.0,
    rare: 30.0,
    epic: 16.0,
    legendary: 6.0,
  }),
});

export const SCRAP_TOKEN_VALUES = Object.freeze({
  common: 5,
  uncommon: 15,
  rare: 40,
  epic: 120,
  legendary: 300,
});

export const PITY_EPIC_THRESHOLD = 25;
export const PITY_LEGENDARY_THRESHOLD = 85;
export const ELITE_JUMBO_FINAL_LEGENDARY_CHANCE = 0.2;

let cachedRosterIndex = null;

export function loadRosterIndex() {
  if (cachedRosterIndex) return cachedRosterIndex;
  const rosterUrl = new URL("../src/data/afl_roster_2027.json", import.meta.url);
  const raw = JSON.parse(fs.readFileSync(rosterUrl, "utf8"));
  const players = Array.isArray(raw?.players) ? raw.players : [];

  const byId = {};
  const byRarity = {
    common: [],
    uncommon: [],
    rare: [],
    epic: [],
    legendary: [],
  };
  const byClub = {};
  const byClubAndRarity = {};
  const clubs = new Set();

  for (const card of players) {
    if (!card || !card.id) continue;
    byId[card.id] = card;
    clubs.add(card.club);
    if (!byClub[card.club]) byClub[card.club] = [];
    byClub[card.club].push(card);
    if (byRarity[card.rarity]) {
      byRarity[card.rarity].push(card);
    }
    if (!byClubAndRarity[card.club]) {
      byClubAndRarity[card.club] = {
        common: [],
        uncommon: [],
        rare: [],
        epic: [],
        legendary: [],
      };
    }
    if (byClubAndRarity[card.club][card.rarity]) {
      byClubAndRarity[card.club][card.rarity].push(card);
    }
  }

  cachedRosterIndex = {
    season: String(raw?.season || CURRENT_CARDS_SEASON),
    version: String(raw?.version || "2027.1"),
    players,
    totalPlayers: players.length,
    byId,
    byRarity,
    byClub,
    byClubAndRarity,
    clubs,
  };
  return cachedRosterIndex;
}

/**
 * Cryptographically strong float in [0, 1) for production server-side rolls.
 */
export function cryptoRandomFloat() {
  // 53 bits of precision in [0, 1)
  const buf = crypto.randomBytes(7);
  const hi = buf.readUInt32BE(0) & 0x1fffff; // 21 bits
  const lo = buf.readUInt32BE(3); // 32 bits
  const int53 = hi * 4294967296 + lo;
  return int53 / 9007199254740992;
}

/**
 * Returns the slot guarantee rule for a 0-based slotIndex in a pack of (tier, size).
 * Guaranteed slots are always placed on the final card(s).
 *
 * Returns null | { minRarity: CardRarity, exactWeights?: Record<CardRarity, number> }
 */
export function getSlotGuarantee(tier, size, slotIndex) {
  const total = PACK_CARD_COUNTS[size] || 3;
  const pos1 = slotIndex + 1; // 1-indexed card number (1..3, 1..6, 1..10)

  if (size === "small") {
    if (pos1 === total) {
      if (tier === "gold") return { minRarity: "rare" };
      if (tier === "elite") return { minRarity: "epic" };
    }
    return null;
  }

  if (size === "large") {
    if (pos1 === total) {
      if (tier === "standard" || tier === "club") {
        return { minRarity: "uncommon" };
      }
      if (tier === "gold") return { minRarity: "rare" };
      if (tier === "elite") return { minRarity: "epic" };
    }
    return null;
  }

  if (size === "jumbo") {
    if (pos1 === total - 1) {
      // Card #9
      if (tier === "standard" || tier === "club" || tier === "gold") {
        return { minRarity: "rare" };
      }
      if (tier === "elite") return { minRarity: "epic" };
    }
    if (pos1 === total) {
      // Card #10
      if (tier === "standard" || tier === "club") {
        return { minRarity: "rare" };
      }
      if (tier === "gold") return { minRarity: "epic" };
      if (tier === "elite") {
        return {
          minRarity: "epic",
          exactWeights: {
            epic: 1 - ELITE_JUMBO_FINAL_LEGENDARY_CHANCE,
            legendary: ELITE_JUMBO_FINAL_LEGENDARY_CHANCE,
          },
        };
      }
    }
  }

  return null;
}

function rollWeightedRarity(weightMap, rng) {
  const entries = RARITY_ORDER.filter((r) => (weightMap[r] || 0) > 0).map(
    (r) => [r, Number(weightMap[r]) || 0]
  );
  const totalWeight = entries.reduce((sum, [, w]) => sum + w, 0);
  if (totalWeight <= 0) return "common";
  const roll = rng() * totalWeight;
  let acc = 0;
  for (const [rarity, w] of entries) {
    acc += w;
    if (roll < acc) return rarity;
  }
  return entries[entries.length - 1][0];
}

function filterWeightsByMinRarity(baseWeights, minRarity) {
  const minIdx = RARITY_ORDER.indexOf(minRarity);
  if (minIdx <= 0) return baseWeights;
  const filtered = {};
  for (let i = minIdx; i < RARITY_ORDER.length; i += 1) {
    const r = RARITY_ORDER[i];
    filtered[r] = baseWeights[r] || 0;
  }
  return filtered;
}

/**
 * Picks a card from the pool matching `desiredRarity`.
 * For Club Packs where a club may have 0 cards in a high tier (e.g. 0 Legendaries),
 * falls back downward to the highest available rarity within that exact club so
 * 100% of Club Pack cards always belong to the selected club.
 */
function drawCardFromPool(poolByRarity, desiredRarity, rng) {
  const startIdx = RARITY_ORDER.indexOf(desiredRarity);
  // First try desiredRarity, then step downward within the same pool
  for (let i = startIdx; i >= 0; i -= 1) {
    const r = RARITY_ORDER[i];
    const bucket = poolByRarity[r];
    if (bucket && bucket.length > 0) {
      const pickIdx = Math.min(
        bucket.length - 1,
        Math.floor(rng() * bucket.length)
      );
      return { card: bucket[pickIdx], actualRarity: r };
    }
  }
  // Defensive upward fallback if a lower bucket were ever empty
  for (let i = startIdx + 1; i < RARITY_ORDER.length; i += 1) {
    const r = RARITY_ORDER[i];
    const bucket = poolByRarity[r];
    if (bucket && bucket.length > 0) {
      const pickIdx = Math.min(
        bucket.length - 1,
        Math.floor(rng() * bucket.length)
      );
      return { card: bucket[pickIdx], actualRarity: r };
    }
  }
  return { card: null, actualRarity: desiredRarity };
}

/**
 * Pure function that opens a single pack against a user's card profile,
 * updating collection, pity counters, draftTokens, and unopenedPacks.
 *
 * @param {import("./_cardsSchema.js").UserCardCollectionProfile} inputProfile
 * @param {import("./_cardsSchema.js").UnopenedPackEntry} pack
 * @param {Object} [options]
 * @param {string} [options.selectedClubId] - Club code when opening a selector club pack
 * @param {() => number} [options.rng] - Injectable RNG returning [0, 1) for tests
 * @param {string} [options.nowIso] - Injectable ISO timestamp for tests
 * @param {ReturnType<typeof loadRosterIndex>} [options.rosterIndex]
 */
export function openPackOnProfile(inputProfile, pack, options = {}) {
  const roster = options.rosterIndex || loadRosterIndex();
  const rng = options.rng || cryptoRandomFloat;
  const nowIso = options.nowIso || new Date().toISOString();

  const profile = normalizeCardProfile(inputProfile);
  const tier = TIER_ODDS[pack.tier] ? pack.tier : "standard";
  const size = PACK_CARD_COUNTS[pack.size] ? pack.size : "small";
  const cardCount = PACK_CARD_COUNTS[size];

  // Resolve club pool for club packs
  let resolvedClubId = null;
  let poolByRarity = roster.byRarity;
  if (tier === "club") {
    const candidateClub = String(
      pack.clubId && pack.clubId !== "selector"
        ? pack.clubId
        : options.selectedClubId || ""
    )
      .trim()
      .toUpperCase();

    if (!candidateClub || !roster.byClubAndRarity[candidateClub]) {
      const err = new Error(
        "A valid 3-letter AFL clubId is required to open this Club Pack."
      );
      err.code = "INVALID_CLUB_ID";
      err.status = 400;
      throw err;
    }
    resolvedClubId = candidateClub;
    poolByRarity = roster.byClubAndRarity[candidateClub];
  }

  const baseWeights = TIER_ODDS[tier];
  const pity = {
    packsSinceEpic: profile.pity.packsSinceEpic,
    packsSinceLegendary: profile.pity.packsSinceLegendary,
  };
  const nextPacksSinceEpic = pity.packsSinceEpic + 1;
  const nextPacksSinceLegendary = pity.packsSinceLegendary + 1;

  // Clone collection map shallowly per touched card
  const collection = { ...profile.collection };
  let draftTokens = profile.draftTokens;
  const autoScrap = Boolean(profile.autoScrapDuplicates);

  const revealedCards = [];
  let newCount = 0;
  let duplicateCount = 0;
  let autoScrappedTokensTotal = 0;
  let pulledEpicOrHigherInPack = false;
  let pulledLegendaryInPack = false;
  let epicPityTriggered = false;
  let legendaryPityTriggered = false;

  for (let i = 0; i < cardCount; i += 1) {
    const isFinalSlot = i === cardCount - 1;
    const guarantee = getSlotGuarantee(tier, size, i);
    let desiredRarity;
    let pityTag = null;

    // 1. Apply pack-based pity overrides on the final slot if no hit yet in this pack
    // (Legendary at 85 packs without one; Epic+ at 25 packs without one)
    if (
      isFinalSlot &&
      nextPacksSinceLegendary >= PITY_LEGENDARY_THRESHOLD &&
      !pulledLegendaryInPack
    ) {
      desiredRarity = "legendary";
      pityTag = "legendary_pity";
    } else if (
      isFinalSlot &&
      nextPacksSinceEpic >= PITY_EPIC_THRESHOLD &&
      !pulledEpicOrHigherInPack
    ) {
      const epicPlusWeights =
        guarantee?.exactWeights || filterWeightsByMinRarity(baseWeights, "epic");
      desiredRarity = rollWeightedRarity(epicPlusWeights, rng);
      pityTag = "epic_pity";
    } else if (guarantee?.exactWeights) {
      desiredRarity = rollWeightedRarity(guarantee.exactWeights, rng);
    } else if (guarantee?.minRarity) {
      const minWeights = filterWeightsByMinRarity(
        baseWeights,
        guarantee.minRarity
      );
      desiredRarity = rollWeightedRarity(minWeights, rng);
    } else {
      desiredRarity = rollWeightedRarity(baseWeights, rng);
    }

    // 2. Draw an actual player from the resolved pool (league or club)
    const { card, actualRarity } = drawCardFromPool(
      poolByRarity,
      desiredRarity,
      rng
    );
    if (!card) {
      const err = new Error("Unable to draw card from roster pool.");
      err.code = "EMPTY_ROSTER_POOL";
      err.status = 500;
      throw err;
    }

    // 3. Track whether this pack produced an Epic+ or Legendary pull
    if (actualRarity === "legendary") {
      pulledLegendaryInPack = true;
      pulledEpicOrHigherInPack = true;
      if (pityTag === "legendary_pity") legendaryPityTriggered = true;
      if (pityTag === "epic_pity") epicPityTriggered = true;
    } else if (actualRarity === "epic") {
      pulledEpicOrHigherInPack = true;
      if (pityTag === "epic_pity") epicPityTriggered = true;
    }

    // 4. Update collection, prestige variant, and Duplicate Vault / Auto-Scrap
    const isFoundingPack = String(pack?.source || "").startsWith("loyalty_");
    const existing = collection[card.id];
    let isNew = false;
    let isDuplicate = false;
    let upgradedVariant = null;
    let autoScrappedTokens = 0;
    let totalPulled = 1;
    let spareCount = 0;
    let variant = "base";
    const cardFounding = Boolean(existing?.founding || isFoundingPack);

    if (!existing) {
      isNew = true;
      newCount += 1;
      collection[card.id] = {
        totalPulled: 1,
        spareCount: 0,
        variant: "base",
        firstPulledAt: nowIso,
        ...(isFoundingPack ? { founding: true } : {}),
      };
    } else {
      isDuplicate = true;
      duplicateCount += 1;
      totalPulled = existing.totalPulled + 1;
      variant = variantForTotalPulled(totalPulled);
      if (variant !== existing.variant) {
        upgradedVariant = variant;
      }
      if (autoScrap) {
        autoScrappedTokens = SCRAP_TOKEN_VALUES[card.rarity || actualRarity] || 5;
        draftTokens += autoScrappedTokens;
        autoScrappedTokensTotal += autoScrappedTokens;
        spareCount = existing.spareCount;
      } else {
        spareCount = existing.spareCount + 1;
      }
      collection[card.id] = {
        totalPulled,
        spareCount,
        variant,
        firstPulledAt: existing.firstPulledAt || nowIso,
        ...(cardFounding ? { founding: true } : {}),
      };
    }

    revealedCards.push({
      slot: i + 1,
      ...card,
      isNew,
      isDuplicate,
      founding: isFoundingPack,
      variant,
      upgradedVariant,
      autoScrappedTokens,
      totalPulled,
      spareCount,
      guaranteedSlot: Boolean(guarantee),
      pityTriggered:
        actualRarity === "legendary" && pityTag === "legendary_pity"
          ? "legendary"
          : (actualRarity === "epic" || actualRarity === "legendary") &&
              pityTag === "epic_pity"
            ? "epic"
            : null,
    });
  }

  // 5. Update pack-based pity counters once for the completed pack
  // (Note: if Legendary pity fired on a club with 0 Legendaries, actualRarity fell
  // back to "epic", so packsSinceLegendary stays >= 85 until a Legendary is pulled.)
  if (pulledLegendaryInPack) {
    pity.packsSinceEpic = 0;
    pity.packsSinceLegendary = 0;
  } else if (pulledEpicOrHigherInPack) {
    pity.packsSinceEpic = 0;
    pity.packsSinceLegendary = nextPacksSinceLegendary;
  } else {
    pity.packsSinceEpic = nextPacksSinceEpic;
    pity.packsSinceLegendary = nextPacksSinceLegendary;
  }

  // Remove the opened pack from unopenedPacks (first exact match by packId)
  const remainingPacks = [];
  let removed = false;
  for (const p of profile.unopenedPacks) {
    if (!removed && p.packId === pack.packId) {
      removed = true;
      continue;
    }
    remainingPacks.push(p);
  }

  const nextProfile = {
    ...profile,
    draftTokens,
    pity,
    unopenedPacks: remainingPacks,
    collection,
  };

  return {
    nextProfile,
    openedPack: {
      ...pack,
      tier,
      size,
      ...(resolvedClubId ? { clubId: resolvedClubId } : {}),
      openedAt: nowIso,
    },
    cards: revealedCards,
    summary: {
      cardCount,
      newCount,
      duplicateCount,
      autoScrappedTokensTotal,
      pityTriggered: {
        epic: epicPityTriggered,
        legendary: legendaryPityTriggered,
      },
    },
  };
}
