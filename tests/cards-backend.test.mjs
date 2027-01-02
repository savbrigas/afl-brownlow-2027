import { describe, it } from "node:test";
import assert from "node:assert/strict";

import {
  CURRENT_CARDS_SEASON,
  createDefaultCardProfile,
  variantForTotalPulled,
} from "../api/_cardsSchema.js";
import {
  RARITY_ORDER,
  SCRAP_TOKEN_VALUES,
  PITY_EPIC_THRESHOLD,
  PITY_LEGENDARY_THRESHOLD,
  loadRosterIndex,
  openPackOnProfile,
} from "../api/_packEngine.js";
import {
  CLUB_PACK_TOKEN_COSTS,
  CRAFT_TOKEN_COSTS,
  scrapDuplicatesOnProfile,
  buyClubPackOnProfile,
  craftCardOnProfile,
  updateShowcaseOnProfile,
} from "../api/_cardsEconomy.js";
import {
  LOYALTY_GRANT_VERSION,
  FOUNDING_COLLECTOR_BADGE,
  getMelbourneDateKey,
  resolvePackSpec,
  getLevelUpPackReward,
  applyProgressionGrantsOnProfile,
  grantPack,
  claimLoyaltyOnProfile,
} from "../api/_cardsProgression.js";
import { saveCardProfileAtomic } from "../api/_cardsStore.js";
import cardsHandler, { resolveCardsAction } from "../api/cards.js";

const roster = loadRosterIndex();

function makeMockRes() {
  const res = {
    statusCode: 0,
    body: null,
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(payload) {
      this.body = payload;
      return this;
    },
  };
  return res;
}

function makePack(overrides = {}) {
  return {
    packId: overrides.packId || "pack_test_1",
    tier: overrides.tier || "standard",
    size: overrides.size || "small",
    ...(overrides.clubId ? { clubId: overrides.clubId } : {}),
    grantedAt: "2026-12-29T00:00:00.000Z",
    source: overrides.source || "unit_test",
  };
}

function rarityRank(r) {
  return RARITY_ORDER.indexOf(r);
}

describe("Stage 1 — 2027 Roster & Feature Gate / Live-Player Safety", () => {
  it("loads afl_roster_2027.json with 18 AFL clubs and OVR capped at 94", () => {
    assert.equal(roster.season, CURRENT_CARDS_SEASON);
    assert.equal(roster.clubs.size, 18);
    assert.ok(roster.players.length >= 800, "Expected full 2027 AFL roster");
    const maxOvr = Math.max(...roster.players.map((p) => p.ovr));
    assert.ok(maxOvr <= 94, `Expected max OVR <= 94, got ${maxOvr}`);
  });

  it("blocks non-test users with 403 on all gated /api/cards/* endpoints", async () => {
    const prevEnabled = process.env.CARDS_FEATURE_ENABLED;
    const prevTestIds = process.env.CARDS_TEST_USER_IDS;
    const prevPublic = process.env.CARDS_PUBLIC_ROLLOUT;
    process.env.CARDS_FEATURE_ENABLED = "true";
    process.env.CARDS_TEST_USER_IDS = "crew:Gunners";
    process.env.CARDS_PUBLIC_ROLLOUT = "false";

    try {
      const gatedActions = [
        "packs/open",
        "packs/buy-club",
        "collection/scrap",
        "collection/craft",
        "collection/showcase",
        "loyalty/claim",
      ];
      for (const action of gatedActions) {
        const res = makeMockRes();
        await cardsHandler(
          {
            method: "POST",
            query: { action },
            headers: { "x-arcade-player-id": "pub:live-player-999" },
            body: {},
          },
          res
        );
        assert.equal(res.statusCode, 403, `Expected 403 for ${action}`);
        assert.equal(res.body.code, "CARDS_FEATURE_DISABLED");
      }
    } finally {
      process.env.CARDS_FEATURE_ENABLED = prevEnabled ?? "";
      process.env.CARDS_TEST_USER_IDS = prevTestIds ?? "";
      process.env.CARDS_PUBLIC_ROLLOUT = prevPublic ?? "";
    }
  });

  it("silently no-ops grantPack and progression/sync-packs for non-test users without throwing", async () => {
    const resGrant = await grantPack(
      "pub:live-player-999",
      { tier: "standard", size: "small", source: "daily_play" },
      {
        env: {
          CARDS_FEATURE_ENABLED: "true",
          CARDS_TEST_USER_IDS: "crew:Gunners",
          CARDS_PUBLIC_ROLLOUT: "false",
        },
      }
    );
    assert.equal(resGrant.ok, true);
    assert.equal(resGrant.skipped, true);
    assert.equal(resGrant.granted, false);
    assert.equal(resGrant.pack, null);

    const prevPublic = process.env.CARDS_PUBLIC_ROLLOUT;
    process.env.CARDS_PUBLIC_ROLLOUT = "false";
    try {
      const resHttp = makeMockRes();
      await cardsHandler(
        {
          method: "POST",
          query: { action: "progression/sync-packs" },
          headers: { "x-arcade-player-id": "pub:live-player-999" },
          body: {},
        },
        resHttp
      );
      assert.equal(resHttp.statusCode, 200);
      assert.equal(resHttp.body.ok, true);
      assert.equal(resHttp.body.skipped, true);
    } finally {
      process.env.CARDS_PUBLIC_ROLLOUT = prevPublic ?? "";
    }
  });

  it("resolves consolidated /api/cards router actions and rejects invalid methods/actions", async () => {
    assert.equal(resolveCardsAction({ query: { action: "packs/open" } }), "packs/open");
    assert.equal(
      resolveCardsAction({ query: { action: ["collection", "craft"] } }),
      "collection/craft"
    );
    assert.equal(resolveCardsAction({ url: "/api/cards/loyalty/claim?v=1" }), "loyalty/claim");

    const r405 = makeMockRes();
    await cardsHandler({ method: "GET", query: { action: "packs/open" } }, r405);
    assert.equal(r405.statusCode, 405);

    const r404 = makeMockRes();
    await cardsHandler({ method: "POST", query: { action: "invalid/route" }, body: {} }, r404);
    assert.equal(r404.statusCode, 404);
    assert.equal(r404.body.code, "UNKNOWN_CARDS_ACTION");
  });
});

describe("Stage 2 — Pack Opening Engine, Guarantees, Club Packs & Pity Timer", () => {
  it("enforces exact card counts (3/6/10) and guaranteed final slots across all tiers and sizes", () => {
    // Force worst-case RNG (0.0001 -> always picks lowest eligible rarity)
    const minRng = () => 0.0001;

    const matrix = [
      { tier: "standard", size: "small", count: 3, guarantees: {} },
      { tier: "club", size: "small", count: 3, clubId: "COL", guarantees: {} },
      { tier: "gold", size: "small", count: 3, guarantees: { 2: "rare" } },
      { tier: "elite", size: "small", count: 3, guarantees: { 2: "epic" } },
      { tier: "standard", size: "large", count: 6, guarantees: { 5: "uncommon" } },
      { tier: "club", size: "large", count: 6, clubId: "CAR", guarantees: { 5: "uncommon" } },
      { tier: "gold", size: "large", count: 6, guarantees: { 5: "rare" } },
      { tier: "elite", size: "large", count: 6, guarantees: { 5: "epic" } },
      { tier: "standard", size: "jumbo", count: 10, guarantees: { 8: "rare", 9: "rare" } },
      { tier: "club", size: "jumbo", count: 10, clubId: "SYD", guarantees: { 8: "rare", 9: "rare" } },
      { tier: "gold", size: "jumbo", count: 10, guarantees: { 8: "rare", 9: "epic" } },
      { tier: "elite", size: "jumbo", count: 10, guarantees: { 8: "epic", 9: "epic" } },
    ];

    for (const tc of matrix) {
      const pack = makePack({
        packId: `p_${tc.tier}_${tc.size}`,
        tier: tc.tier,
        size: tc.size,
        clubId: tc.clubId,
      });
      const profile = {
        ...createDefaultCardProfile("crew:Gunners"),
        unopenedPacks: [pack],
      };

      const out = openPackOnProfile(profile, pack, { rng: minRng, rosterIndex: roster });
      assert.equal(out.cards.length, tc.count, `Card count mismatch for ${tc.tier}/${tc.size}`);

      for (const [idxStr, minRarity] of Object.entries(tc.guarantees)) {
        const card = out.cards[Number(idxStr)];
        assert.ok(
          rarityRank(card.rarity) >= rarityRank(minRarity),
          `Expected slot #${Number(idxStr) + 1} of ${tc.tier}/${tc.size} >= ${minRarity}, got ${card.rarity}`
        );
      }
    }

    // Also verify Elite Jumbo #10 grants Legendary when RNG rolls inside the 20% window (>= 0.80)
    const eliteJumbo = makePack({ packId: "p_ej_leg", tier: "elite", size: "jumbo" });
    const ejProfile = {
      ...createDefaultCardProfile("crew:Gunners"),
      unopenedPacks: [eliteJumbo],
    };
    const ejOut = openPackOnProfile(ejProfile, eliteJumbo, {
      rng: () => 0.95,
      rosterIndex: roster,
    });
    assert.equal(ejOut.cards[9].rarity, "legendary");
  });

  it("returns 100% players from the specified clubId for Club Packs", () => {
    for (const clubId of Array.from(roster.clubs).slice(0, 4)) {
      const pack = makePack({ packId: `club_${clubId}`, tier: "club", size: "jumbo", clubId });
      const profile = {
        ...createDefaultCardProfile("crew:Gunners"),
        unopenedPacks: [pack],
      };
      const out = openPackOnProfile(profile, pack, { rosterIndex: roster });
      assert.equal(out.cards.length, 10);
      for (const c of out.cards) {
        assert.equal(c.club, clubId, `Expected club ${clubId}, got ${c.club} (${c.name})`);
      }
    }
  });

  it("consumes packId atomically and rejects opening the same packId twice", async () => {
    const pack = makePack({ packId: "pack_once_only", tier: "standard", size: "small" });
    const profile = {
      ...createDefaultCardProfile("crew:Gunners"),
      unopenedPacks: [pack],
    };

    const first = openPackOnProfile(profile, pack, { rosterIndex: roster });
    assert.equal(first.nextProfile.unopenedPacks.length, 0);

    // Second open on updated profile must fail because packId was consumed
    assert.equal(
      first.nextProfile.unopenedPacks.some((p) => p.packId === pack.packId),
      false
    );

    // Verify optimistic-concurrency conflict guard in saveCardProfileAtomic
    const mockSupabaseConflict = {
      from() {
        return {
          update() { return this; },
          eq() { return this; },
          gte() { return this; },
          is() { return this; },
          async select() {
            // 0 rows updated => concurrent modification / already consumed
            return { data: [], error: null };
          },
        };
      },
    };
    const saveRes = await saveCardProfileAtomic(
      mockSupabaseConflict,
      first.nextProfile,
      "2026-12-29T00:00:00.000Z"
    );
    assert.equal(saveRes.ok, false);
    assert.equal(saveRes.conflict, true);
  });

  it("increments pity by 1 per pack, forces Epic+ at 25 packs (resetting packsSinceEpic), and Legendary at 85 packs (resetting both)", () => {
    const minRng = () => 0.0001; // would always roll Common without pity

    // Opening a 6-card pack with no Epic+ increments both counters by +1 (not +6)
    const dryPack = makePack({ packId: "p_dry", tier: "standard", size: "large" });
    const dryProfile = {
      ...createDefaultCardProfile("crew:Gunners"),
      pity: { packsSinceEpic: 3, packsSinceLegendary: 10 },
      unopenedPacks: [dryPack],
    };
    const dryOut = openPackOnProfile(dryProfile, dryPack, {
      rng: minRng,
      rosterIndex: roster,
    });
    assert.equal(dryOut.nextProfile.pity.packsSinceEpic, 4);
    assert.equal(dryOut.nextProfile.pity.packsSinceLegendary, 11);

    // Epic pity on pack #25 (packsSinceEpic === 24 -> triggers on final slot, resets to 0)
    const epicPack = makePack({ packId: "p_epic_pity", tier: "standard", size: "small" });
    const nearEpicProfile = {
      ...createDefaultCardProfile("crew:Gunners"),
      pity: { packsSinceEpic: PITY_EPIC_THRESHOLD - 1, packsSinceLegendary: 24 },
      unopenedPacks: [epicPack],
    };
    const epicOut = openPackOnProfile(nearEpicProfile, epicPack, {
      rng: minRng,
      rosterIndex: roster,
    });
    const lastEpicCard = epicOut.cards[epicOut.cards.length - 1];
    assert.ok(
      rarityRank(lastEpicCard.rarity) >= rarityRank("epic"),
      `Expected Epic+ on final slot of 25th pack, got ${lastEpicCard.rarity}`
    );
    assert.equal(lastEpicCard.pityTriggered, "epic");
    assert.equal(epicOut.nextProfile.pity.packsSinceEpic, 0);
    assert.equal(epicOut.nextProfile.pity.packsSinceLegendary, 25);

    // Legendary pity on pack #85 (packsSinceLegendary === 84 -> triggers on final slot, resets BOTH to 0)
    const legPack = makePack({ packId: "p_leg_pity", tier: "standard", size: "small" });
    const nearLegProfile = {
      ...createDefaultCardProfile("crew:Gunners"),
      pity: { packsSinceEpic: 14, packsSinceLegendary: PITY_LEGENDARY_THRESHOLD - 1 },
      unopenedPacks: [legPack],
    };
    const legOut = openPackOnProfile(nearLegProfile, legPack, {
      rng: minRng,
      rosterIndex: roster,
    });
    const lastLegCard = legOut.cards[legOut.cards.length - 1];
    assert.equal(lastLegCard.rarity, "legendary");
    assert.equal(lastLegCard.pityTriggered, "legendary");
    assert.equal(legOut.nextProfile.pity.packsSinceEpic, 0);
    assert.equal(legOut.nextProfile.pity.packsSinceLegendary, 0);
  });
});

describe("Stage 3 — Duplicates, Prestige, Vault, Shop, Crafting & Showcase", () => {
  it("upgrades variant to silver_foil at 3+ and gold_holo at 6+, and manual scrap preserves both", () => {
    assert.equal(variantForTotalPulled(1), "base");
    assert.equal(variantForTotalPulled(2), "base");
    assert.equal(variantForTotalPulled(3), "silver_foil");
    assert.equal(variantForTotalPulled(5), "silver_foil");
    assert.equal(variantForTotalPulled(6), "gold_holo");

    const sampleCommon = roster.byRarity.common[0];
    const sampleRare = roster.byRarity.rare[0];

    const profile = {
      ...createDefaultCardProfile("crew:Gunners"),
      collection: {
        [sampleCommon.id]: {
          totalPulled: 3,
          spareCount: 2,
          variant: "silver_foil",
          firstPulledAt: "2026-12-29T00:00:00.000Z",
        },
        [sampleRare.id]: {
          totalPulled: 6,
          spareCount: 5,
          variant: "gold_holo",
          firstPulledAt: "2026-12-29T00:00:00.000Z",
        },
      },
    };

    const scraped = scrapDuplicatesOnProfile(profile, { mode: "all" }, { rosterIndex: roster });
    const expectedTokens = 2 * SCRAP_TOKEN_VALUES.common + 5 * SCRAP_TOKEN_VALUES.rare;
    assert.equal(scraped.tokensEarned, expectedTokens);
    assert.equal(scraped.nextProfile.collection[sampleCommon.id].spareCount, 0);
    assert.equal(scraped.nextProfile.collection[sampleCommon.id].totalPulled, 3);
    assert.equal(scraped.nextProfile.collection[sampleCommon.id].variant, "silver_foil");
    assert.equal(scraped.nextProfile.collection[sampleRare.id].spareCount, 0);
    assert.equal(scraped.nextProfile.collection[sampleRare.id].totalPulled, 6);
    assert.equal(scraped.nextProfile.collection[sampleRare.id].variant, "gold_holo");

    // Scrapping an empty vault cleanly returns tokensEarned: 0
    const emptyScrap = scrapDuplicatesOnProfile(
      scraped.nextProfile,
      { mode: "all" },
      { rosterIndex: roster }
    );
    assert.equal(emptyScrap.tokensEarned, 0);
    assert.equal(emptyScrap.scrappedSpares, 0);
  });

  it("credits exact Draft Tokens (5/15/40/120/300) immediately when autoScrapDuplicates is enabled", () => {
    for (const rarity of RARITY_ORDER) {
      const card = roster.byRarity[rarity][0];
      const miniRoster = {
        ...roster,
        byRarity: {
          common: [card],
          uncommon: [card],
          rare: [card],
          epic: [card],
          legendary: [card],
        },
      };
      const pack = makePack({ packId: `auto_${rarity}`, tier: "standard", size: "small" });
      const profile = {
        ...createDefaultCardProfile("crew:Gunners"),
        autoScrapDuplicates: true,
        unopenedPacks: [pack],
        collection: {
          [card.id]: {
            totalPulled: 1,
            spareCount: 0,
            variant: "base",
            firstPulledAt: "2026-12-29T00:00:00.000Z",
          },
        },
      };

      const out = openPackOnProfile(profile, pack, { rosterIndex: miniRoster });
      // All 3 cards in the pack are duplicates of `card`
      assert.equal(out.summary.autoScrappedTokensTotal, 3 * SCRAP_TOKEN_VALUES[rarity]);
      assert.equal(out.nextProfile.draftTokens, 3 * SCRAP_TOKEN_VALUES[rarity]);
      assert.equal(out.nextProfile.collection[card.id].spareCount, 0);
      assert.equal(out.nextProfile.collection[card.id].totalPulled, 4);
      assert.equal(out.nextProfile.collection[card.id].variant, "silver_foil");
    }
  });

  it("validates buy-club and craft (tokens, invalid IDs, already owned) and leaves pity untouched on craft", () => {
    const baseProfile = {
      ...createDefaultCardProfile("crew:Gunners"),
      draftTokens: 100,
      pity: { packsSinceEpic: 17, packsSinceLegendary: 63 },
    };

    // buy-club validations
    assert.throws(
      () => buyClubPackOnProfile(baseProfile, { size: "large", clubId: "COL" }, { rosterIndex: roster }),
      (e) => e.status === 400 && e.code === "INSUFFICIENT_TOKENS"
    );
    assert.throws(
      () => buyClubPackOnProfile(baseProfile, { size: "small", clubId: "FAKE" }, { rosterIndex: roster }),
      (e) => e.status === 400 && e.code === "INVALID_CLUB_ID"
    );
    assert.throws(
      () => buyClubPackOnProfile(baseProfile, { size: "mega", clubId: "COL" }, { rosterIndex: roster }),
      (e) => e.status === 400 && e.code === "INVALID_PACK_SIZE"
    );

    assert.deepEqual(CLUB_PACK_TOKEN_COSTS, { small: 100, large: 200, jumbo: 420 });

    const bought = buyClubPackOnProfile(
      baseProfile,
      { size: "small", clubId: "COL" },
      { rosterIndex: roster }
    );
    assert.equal(bought.tokensSpent, 100);
    assert.equal(bought.draftTokens, 0);
    assert.equal(bought.pack.tier, "club");
    assert.equal(bought.pack.clubId, "COL");

    // craft validations
    const legCard = roster.byRarity.legendary[0];
    const commonCard = roster.byRarity.common[0];

    assert.throws(
      () => craftCardOnProfile(baseProfile, { cardId: "afl_2027_nonexistent" }, { rosterIndex: roster }),
      (e) => e.status === 404 && e.code === "CARD_NOT_FOUND"
    );
    assert.throws(
      () => craftCardOnProfile(baseProfile, { cardId: legCard.id }, { rosterIndex: roster }),
      (e) => e.status === 400 && e.code === "INSUFFICIENT_TOKENS"
    );

    assert.deepEqual(CRAFT_TOKEN_COSTS, {
      common: 75,
      uncommon: 180,
      rare: 450,
      epic: 1100,
      legendary: 2400,
    });

    const crafted = craftCardOnProfile(baseProfile, { cardId: commonCard.id }, { rosterIndex: roster });
    assert.equal(crafted.tokensSpent, 75);
    assert.equal(crafted.draftTokens, 25);
    // Pity counters MUST remain untouched by direct crafting
    assert.deepEqual(crafted.nextProfile.pity, { packsSinceEpic: 17, packsSinceLegendary: 63 });

    // Crafting an already-owned player must fail with 409
    assert.throws(
      () => craftCardOnProfile(crafted.nextProfile, { cardId: commonCard.id }, { rosterIndex: roster }),
      (e) => e.status === 409 && e.code === "ALREADY_OWNED"
    );
  });

  it("enforces showcase rules: allows [], rejects >3, unowned, and deduplicates duplicate playerIds", () => {
    const [c1, c2, c3, c4] = roster.players.slice(0, 4);
    const ownedEntry = {
      totalPulled: 1,
      spareCount: 0,
      variant: "base",
      firstPulledAt: "2026-12-29T00:00:00.000Z",
    };
    const profile = {
      ...createDefaultCardProfile("crew:Gunners"),
      collection: {
        [c1.id]: ownedEntry,
        [c2.id]: ownedEntry,
        [c3.id]: ownedEntry,
      },
    };

    // Allows []
    const cleared = updateShowcaseOnProfile(profile, { playerIds: [] });
    assert.deepEqual(cleared.pinnedShowcase, []);

    // Allows 3 owned unique IDs
    const valid3 = updateShowcaseOnProfile(profile, { playerIds: [c1.id, c2.id, c3.id] });
    assert.deepEqual(valid3.pinnedShowcase, [c1.id, c2.id, c3.id]);

    // Rejects length > 3
    assert.throws(
      () => updateShowcaseOnProfile(profile, { playerIds: [c1.id, c2.id, c3.id, c4.id] }),
      (e) => e.status === 400 && e.code === "SHOWCASE_LIMIT_EXCEEDED"
    );

    // Rejects unowned player
    assert.throws(
      () => updateShowcaseOnProfile(profile, { playerIds: [c1.id, c4.id] }),
      (e) => e.status === 400 && e.code === "CARD_NOT_OWNED"
    );

    // Deduplicates duplicate playerIds cleanly
    const deduped = updateShowcaseOnProfile(profile, { playerIds: [c1.id, c1.id, c2.id] });
    assert.deepEqual(deduped.pinnedShowcase, [c1.id, c2.id]);
  });
});

describe("Stage 4 — Progression Hooks, Daily Caps & Founding Collector Loyalty", () => {
  it("awards every crossed level on multi-level jumps with correct divisibility precedence", () => {
    assert.deepEqual(getLevelUpPackReward(50), { tier: "elite", size: "jumbo" });
    assert.deepEqual(getLevelUpPackReward(25), { tier: "elite", size: "jumbo" });
    assert.deepEqual(getLevelUpPackReward(10), { tier: "gold", size: "jumbo" });
    assert.deepEqual(getLevelUpPackReward(5), { tier: "gold", size: "large" });
    assert.deepEqual(getLevelUpPackReward(9), { tier: "standard", size: "small" });

    // Multi-level jump Lv 9 -> Lv 11 crosses Lv 10 (jumbo gold) and Lv 11 (small standard)
    const jump = applyProgressionGrantsOnProfile(createDefaultCardProfile("crew:Gunners"), {
      oldLevel: 9,
      newLevel: 11,
    });
    assert.equal(jump.grantedPacks.length, 2);
    assert.equal(jump.grantedPacks[0].tier, "gold");
    assert.equal(jump.grantedPacks[0].size, "jumbo");
    assert.equal(jump.grantedPacks[1].tier, "standard");
    assert.equal(jump.grantedPacks[1].size, "small");

    // Replaying the same jump grants nothing
    const replay = applyProgressionGrantsOnProfile(jump.nextProfile, {
      oldLevel: 9,
      newLevel: 11,
    });
    assert.equal(replay.grantedPacks.length, 0);
  });

  it("enforces Daily Play and 12-for-12 Clean Sweep max 1/day per Melbourne YYYY-MM-DD key", () => {
    const melbKey = getMelbourneDateKey(new Date("2026-12-29T02:00:00.000Z"));
    assert.equal(melbKey, "2026-12-29");

    const p0 = createDefaultCardProfile("crew:Gunners");
    const first = applyProgressionGrantsOnProfile(p0, {
      dateKey: melbKey,
      gamesCompletedToday: 3,
    });
    assert.equal(first.grantedPacks.length, 1);
    assert.equal(first.grantedPacks[0].tier, "standard");
    assert.equal(first.grantedPacks[0].size, "small");

    // Same day repeat -> 0
    const repeat = applyProgressionGrantsOnProfile(first.nextProfile, {
      dateKey: melbKey,
      gamesCompletedToday: 6,
    });
    assert.equal(repeat.grantedPacks.length, 0);

    // Same day 12-for-12 -> 1 large standard
    const sweep = applyProgressionGrantsOnProfile(repeat.nextProfile, {
      dateKey: melbKey,
      gamesCompletedToday: 12,
    });
    assert.equal(sweep.grantedPacks.length, 1);
    assert.equal(sweep.grantedPacks[0].size, "large");

    // Same day repeat 12-for-12 -> 0
    const sweepRepeat = applyProgressionGrantsOnProfile(sweep.nextProfile, {
      dateKey: melbKey,
      gamesCompletedToday: 12,
    });
    assert.equal(sweepRepeat.grantedPacks.length, 0);

    // Next Melbourne day -> grants fresh Daily Play pack
    const nextDay = applyProgressionGrantsOnProfile(sweepRepeat.nextProfile, {
      dateKey: "2026-12-30",
      gamesCompletedToday: 3,
    });
    assert.equal(nextDay.grantedPacks.length, 1);
  });

  it("awards daily and weekly podium packs strictly retrospectively (never for ongoing day/week)", () => {
    const base = createDefaultCardProfile("crew:Gunners");
    const today = "2026-12-30"; // Wednesday of Mon 2026-12-28 .. Sun 2027-01-03

    // Ongoing day (2026-12-30) and ongoing week (2026-12-28 -> ends 2027-01-03) must NOT grant packs
    const ongoing = applyProgressionGrantsOnProfile(base, {
      dateKey: today,
      todayKey: today,
      podiums: [
        { scope: "daily", periodKey: "2026-12-30", rank: 1 },
        { scope: "weekly", periodKey: "2026-12-28", rank: 1 },
      ],
    });
    assert.equal(ongoing.grantedPacks.length, 0);

    // Completed day (2026-12-29) and completed prior week (2026-12-21 -> ended 2026-12-27) DO grant packs
    const completed = applyProgressionGrantsOnProfile(ongoing.nextProfile, {
      dateKey: today,
      todayKey: today,
      podiums: [
        { scope: "daily", periodKey: "2026-12-29", rank: 1 },
        { scope: "weekly", periodKey: "2026-12-21", rank: 2 },
      ],
    });
    assert.equal(completed.grantedPacks.length, 2);

    // Re-syncing the same completed podiums is strictly idempotent
    const repeat = applyProgressionGrantsOnProfile(completed.nextProfile, {
      dateKey: today,
      todayKey: today,
      podiums: [
        { scope: "daily", periodKey: "2026-12-29", rank: 1 },
        { scope: "weekly", periodKey: "2026-12-21", rank: 2 },
      ],
    });
    assert.equal(repeat.grantedPacks.length, 0);
  });

  it("falls back club pack with invalid/missing clubId cleanly to standard of same size", () => {
    const fb = resolvePackSpec({ tier: "club", size: "jumbo", clubId: "", source: "test" });
    assert.equal(fb.tier, "standard");
    assert.equal(fb.size, "jumbo");
    assert.equal(fb.clubId, undefined);
  });

  it("enforces loyalty-claim preLaunchXp > 0, generic packs, kickers, badge, and strict idempotency", () => {
    // Rejects preLaunchXp === 0
    assert.throws(
      () => claimLoyaltyOnProfile(createDefaultCardProfile("crew:Gunners"), { preLaunchXp: 0 }),
      (e) => e.status === 400 && e.code === "NO_PRELAUNCH_XP"
    );

    // Grants generic packs + kickers + badge cleanly
    const claimed = claimLoyaltyOnProfile(createDefaultCardProfile("crew:Gunners"), {
      preLaunchXp: 50000,
      level: 50,
      podiums: 4,
      cleanSweeps: 2,
      achievements: [{ id: "crowns", unlockedTiers: 4 }],
    });
    assert.equal(claimed.loyaltyGrantVersion, LOYALTY_GRANT_VERSION);
    assert.equal(claimed.tierBand, "Lv 50+");
    assert.equal(claimed.grantedPacks.length, 5);
    assert.equal(claimed.grantedPacks.every((p) => p.tier !== "club"), true);
    assert.equal(claimed.tokensGranted, 325); // 250 bundle + 75 Trophy Hunter
    assert.deepEqual(claimed.kickers, {
      podiumVeteran: true,
      cleanSweep: true,
      trophyHunter: true,
    });
    assert.ok(claimed.badges.includes(FOUNDING_COLLECTOR_BADGE));

    // Strictly idempotent: second claim fails with 409
    assert.throws(
      () => claimLoyaltyOnProfile(claimed.nextProfile, { preLaunchXp: 50000, level: 50 }),
      (e) => e.status === 409 && e.code === "LOYALTY_ALREADY_CLAIMED"
    );
  });
});

describe("Stage 6 — Collection Summary & Test-User Seeding", () => {
  it("blocks non-test users with 403 on GET /api/cards/summary", async () => {
    const prevEnabled = process.env.CARDS_FEATURE_ENABLED;
    const prevTestIds = process.env.CARDS_TEST_USER_IDS;
    const prevPublic = process.env.CARDS_PUBLIC_ROLLOUT;
    process.env.CARDS_FEATURE_ENABLED = "true";
    process.env.CARDS_TEST_USER_IDS = "crew:Gunners";
    process.env.CARDS_PUBLIC_ROLLOUT = "false";

    try {
      const res = makeMockRes();
      await cardsHandler(
        {
          method: "GET",
          query: { action: "summary" },
          headers: { "x-arcade-player-id": "pub:live-player-999" },
        },
        res
      );
      assert.equal(res.statusCode, 403);
      assert.equal(res.body.code, "CARDS_FEATURE_DISABLED");
    } finally {
      process.env.CARDS_FEATURE_ENABLED = prevEnabled ?? "";
      process.env.CARDS_TEST_USER_IDS = prevTestIds ?? "";
      process.env.CARDS_PUBLIC_ROLLOUT = prevPublic ?? "";
    }
  });

  it("computes accurate overall, rarity, spareCount, and 18-club completion stats in summary", async () => {
    const { buildCollectionSummary } = await import("../api/_cardsEconomy.js");
    const c1 = roster.byRarity.common[0];
    const c2 = roster.byRarity.legendary[0];

    const profile = {
      ...createDefaultCardProfile("crew:Gunners"),
      draftTokens: 250,
      pinnedShowcase: [c2.id],
      collection: {
        [c1.id]: {
          totalPulled: 4,
          spareCount: 3,
          variant: "silver_foil",
          firstPulledAt: "2026-12-29T00:00:00.000Z",
        },
        [c2.id]: {
          totalPulled: 1,
          spareCount: 0,
          variant: "base",
          firstPulledAt: "2026-12-29T00:00:00.000Z",
        },
      },
    };

    const summary = buildCollectionSummary(profile, { rosterIndex: roster });
    assert.equal(summary.season, CURRENT_CARDS_SEASON);
    assert.equal(summary.draftTokens, 250);
    assert.equal(summary.completion.ownedUnique, 2);
    assert.equal(summary.completion.totalRoster, roster.players.length);
    assert.equal(summary.completion.totalSpareCount, 3);
    assert.equal(summary.completion.totalScrapValue, 3 * SCRAP_TOKEN_VALUES.common);
    assert.equal(summary.completion.byRarity.common.owned, 1);
    assert.equal(summary.completion.byRarity.legendary.owned, 1);
    assert.equal(Object.keys(summary.completion.byClub).length, 18);
    assert.equal(summary.collection[c1.id].variant, "silver_foil");
  });

  it("builds valid Stage 6 seeded test profile with Lv 14 history, 250 tokens, and 5 starter packs", async () => {
    const { buildSeededTestProfile } = await import("../scripts/seed-card-test-user.mjs");
    const seeded = buildSeededTestProfile({
      userId: "crew:Gunners",
      clubId: "COL",
      roster,
    });
    assert.equal(seeded.season, CURRENT_CARDS_SEASON);
    assert.equal(seeded.draftTokens, 250);
    assert.equal(seeded.autoScrapDuplicates, true);
    assert.equal(seeded.loyaltyGrantVersion, null);
    assert.equal(seeded.seedPreLaunchHistory.level, 14);
    assert.equal(seeded.seedPreLaunchHistory.podiums, 1);
    assert.equal(seeded.seedPreLaunchHistory.cleanSweeps, 1);
    assert.equal(seeded.unopenedPacks.length, 5);
    const packTypes = seeded.unopenedPacks.map((p) => `${p.size}_${p.tier}`);
    assert.deepEqual(packTypes, [
      "small_standard",
      "large_standard",
      "jumbo_gold",
      "small_elite",
      "small_club",
    ]);
    assert.equal(seeded.unopenedPacks[4].clubId, "COL");
  });
});

describe("Stage 7 — Daily Clash (#4), Club Master (#8), Set Challenges (#9), Lucky Dip (#17)", () => {
  it("claims Club Master reward only when 100% of a club is owned and rejects double-claim", async () => {
    const { claimClubMasterOnProfile } = await import("../api/_cardsModes.js");
    const clubCode = "STK";
    const clubCards = roster.byClub[clubCode];
    const profile = createDefaultCardProfile("crew:Gunners");

    // Incomplete club must reject
    assert.throws(
      () => claimClubMasterOnProfile(profile, { clubId: clubCode, rosterIndex: roster }),
      /Complete all/
    );

    // Fill 100% of club
    for (const c of clubCards) {
      profile.collection[c.id] = {
        totalPulled: 1,
        spareCount: 0,
        variant: "base",
        firstPulledAt: "2026-12-31T00:00:00.000Z",
      };
    }

    const res = claimClubMasterOnProfile(profile, {
      clubId: clubCode,
      rosterIndex: roster,
    });
    assert.equal(res.tokensAwarded, 100);
    assert.equal(res.bonusPack.tier, "gold");
    assert.equal(res.bonusPack.size, "large");
    assert.equal(res.nextProfile.grantLedger.clubMasters[clubCode], true);

    // Second claim must reject
    assert.throws(
      () => claimClubMasterOnProfile(res.nextProfile, { clubId: clubCode, rosterIndex: roster }),
      /already been claimed/
    );
  });

  it("evaluates and claims Mini-Binder Set Challenges atomically", async () => {
    const { evaluateSetChallenges, claimSetChallengeOnProfile } = await import(
      "../api/_cardsModes.js"
    );
    const profile = createDefaultCardProfile("crew:Gunners");
    // Own 1 player from all 18 clubs
    for (const list of Object.values(roster.byClub)) {
      const c = list[0];
      profile.collection[c.id] = {
        totalPulled: 1,
        spareCount: 0,
        variant: "base",
        firstPulledAt: "2026-12-31T00:00:00.000Z",
      };
    }
    const sets = evaluateSetChallenges(profile, roster);
    const tour = sets.find((s) => s.id === "set_all_18_clubs");
    assert.equal(tour.completed, true);
    assert.equal(tour.claimable, true);

    const claimed = claimSetChallengeOnProfile(profile, {
      setId: "set_all_18_clubs",
      rosterIndex: roster,
    });
    assert.equal(claimed.tokensAwarded, 75);
    assert.equal(claimed.bonusPack.tier, "lucky_dip");

    assert.throws(
      () =>
        claimSetChallengeOnProfile(claimed.nextProfile, {
          setId: "set_all_18_clubs",
          rosterIndex: roster,
        }),
      /already been claimed/
    );
  });

  it("runs Daily 5-Card Clash once per day and credits Draft Tokens", async () => {
    const { playDailyClashOnProfile } = await import("../api/_cardsModes.js");
    const profile = createDefaultCardProfile("crew:Gunners");
    const top5 = roster.players.slice(0, 5);
    for (const c of top5) {
      profile.collection[c.id] = {
        totalPulled: 3,
        spareCount: 0,
        variant: "silver_foil",
        firstPulledAt: "2026-12-31T00:00:00.000Z",
      };
    }
    const res = playDailyClashOnProfile(profile, {
      cardIds: top5.map((c) => c.id),
      dateKey: "2026-12-31",
      rosterIndex: roster,
    });
    assert.equal(res.rounds.length, 5);
    assert.ok(res.tokensEarned >= 10);
    assert.equal(res.nextProfile.draftTokens, res.tokensEarned);

    // Same day second attempt rejected
    assert.throws(
      () =>
        playDailyClashOnProfile(res.nextProfile, {
          cardIds: top5.map((c) => c.id),
          dateKey: "2026-12-31",
          rosterIndex: roster,
        }),
      /already completed/
    );
  });

  it("opens Lucky Dip 1-of-3 Choice Pack and claims the selected player", async () => {
    const { openLuckyDipOnProfile, pickLuckyDipOnProfile } = await import(
      "../api/_cardsModes.js"
    );
    const profile = createDefaultCardProfile("crew:Gunners");
    profile.draftTokens = 200;

    const opened = openLuckyDipOnProfile(profile, {
      buyWithTokens: true,
      rosterIndex: roster,
    });
    assert.equal(opened.tokensSpent, 150);
    assert.equal(opened.candidates.length, 3);
    assert.equal(opened.nextProfile.draftTokens, 50);

    const chosenId = opened.candidates[1].id;
    const picked = pickLuckyDipOnProfile(opened.nextProfile, {
      cardId: chosenId,
      rosterIndex: roster,
    });
    assert.equal(picked.pickedCard.id, chosenId);
    assert.equal(picked.pickedCard.isNew, true);
    assert.equal(picked.nextProfile.pendingLuckyDip, null);
    assert.equal(picked.nextProfile.collection[chosenId].totalPulled, 1);
  });

  it("simulates Best 22 Daily Historical Matchday (2000-2025 clubs) with 4 quarters, rewards, and 1/day cap", async () => {
    const { getBest22SimPreview, playBest22SimOnProfile } = await import(
      "../api/_cardsModes.js"
    );
    const profile = createDefaultCardProfile("crew:Gunners");
    const top22 = roster.players.slice(0, 22);
    for (const c of top22) {
      profile.collection[c.id] = {
        totalPulled: 1,
        spareCount: 0,
        variant: "base",
        firstPulledAt: "2027-01-01T00:00:00Z",
      };
    }

    const preview = getBest22SimPreview(profile, {
      dateKey: "2027-01-04",
      rosterIndex: roster,
    });
    assert.equal(preview.playedToday, false);
    assert.ok(preview.opponent.club);
    assert.ok(preview.opponent.year >= 2000 && preview.opponent.year <= 2026);
    assert.ok(preview.opponent.title);
    assert.equal(preview.opponent.topStars.length, 6);

    const sim = playBest22SimOnProfile(profile, {
      squadIds: top22.map((c) => c.id),
      dateKey: "2027-01-04",
      rosterIndex: roster,
    });
    assert.equal(sim.result.quarters.length, 4);
    assert.equal(sim.result.bog.length, 3);
    assert.equal(sim.result.opponentTitle, preview.opponent.title);
    assert.ok(sim.result.tokensEarned >= 10 && sim.result.tokensEarned <= 15);
    if (sim.result.outcome === "win") {
      assert.equal(sim.bonusPack?.tier, "standard");
      assert.equal(sim.bonusPack?.size, "small");
    }

    // Cannot replay on the same day
    assert.throws(
      () =>
        playBest22SimOnProfile(sim.nextProfile, {
          squadIds: top22.map((c) => c.id),
          dateKey: "2027-01-04",
          rosterIndex: roster,
        }),
      /already played/
    );

    // Next day unlocks a fresh daily historical opponent
    const nextDayPreview = getBest22SimPreview(sim.nextProfile, {
      dateKey: "2027-01-05",
      rosterIndex: roster,
    });
    assert.equal(nextDayPreview.playedToday, false);
    assert.ok(nextDayPreview.opponent.year >= 2000);
  });

  it("runs Weekly Tournament Draft v2 (5 rounds vs 7 rival clubs, DEF/MID/RUC/FWD/UTL, 10x rewards, Fun Replay)", async () => {
    const { getDraftGauntletBoard, playDraftGauntletOnProfile } = await import(
      "../api/_cardsModes.js"
    );
    const profile = createDefaultCardProfile("crew:Gunners");
    // Simulate legacy v1 ledger entry to confirm v2 resets progress cleanly
    profile.grantLedger.draftGauntlet = { "2027-01-04": { wins: 2 } };

    const board = getDraftGauntletBoard(profile, {
      weekKey: "2027-01-04",
      rosterIndex: roster,
    });
    assert.equal(board.playedThisWeek, false);
    assert.equal(board.rounds.length, 5);
    assert.equal(board.rounds[0].options.length, 6);
    assert.equal(board.rivals.length, 7);
    assert.equal(board.rounds[0].rivalPicks.length, 7);

    const slots = ["DEF", "MID", "RUC", "FWD", "UTL"];
    const assignments = board.rounds.map((r, idx) => ({
      slot: slots[idx],
      cardId: r.options[0].id,
      roundIndex: idx,
    }));

    const run = playDraftGauntletOnProfile(profile, {
      assignments,
      weekKey: "2027-01-04",
      rosterIndex: roster,
    });
    assert.equal(run.result.matches.length, 3);
    assert.equal(run.result.drafted.length, 5);
    assert.equal(run.result.matches[0].quarters.length, 4);
    assert.equal(run.result.matches[0].oppLineup.length, 5);
    assert.equal(run.result.matches[0].userLineup.length, 5);
    assert.ok([50, 100, 150].includes(run.result.tokensEarned));
    if (run.result.isChampion) {
      assert.equal(run.result.tokensEarned, 150);
      assert.equal(run.bonusPack?.tier, "standard");
      assert.equal(run.bonusPack?.size, "small");
    }

    // Official weekly run cannot be played twice
    assert.throws(
      () =>
        playDraftGauntletOnProfile(run.nextProfile, {
          assignments,
          weekKey: "2027-01-04",
          rosterIndex: roster,
        }),
      /already completed/
    );

    // Fun Replay (practice: true) works unlimited times and grants 0 tokens & 0 packs
    const pBoard = getDraftGauntletBoard(run.nextProfile, {
      weekKey: "2027-01-04",
      practice: true,
      practiceSeed: "fun-test-seed-1",
      rosterIndex: roster,
    });
    const pAssignments = pBoard.rounds.map((r, idx) => ({
      slot: slots[idx],
      cardId: r.options[0].id,
      roundIndex: idx,
    }));
    const funRun = playDraftGauntletOnProfile(run.nextProfile, {
      assignments: pAssignments,
      weekKey: "2027-01-04",
      practice: true,
      practiceSeed: pBoard.practiceSeed,
      rosterIndex: roster,
    });
    assert.equal(funRun.result.practice, true);
    assert.equal(funRun.result.tokensEarned, 0);
    assert.equal(funRun.bonusPack, null);
    assert.equal(funRun.draftTokens, run.nextProfile.draftTokens);
  });

  it("applies per-player OVR chemistry (Best 22 graduated penalties max -20, club +3, state +1; Draft 5 +1/0/-2)", async () => {
    const {
      BEST22_ALL_SLOTS,
      calcBest22PosDelta,
      evaluateBest22Ratings,
      evaluateDraft5Ratings,
    } = await import("../api/_cardsChemistry.js");

    const fbSlot = BEST22_ALL_SLOTS.find((s) => s.id === "fb");
    const bpSlot = BEST22_ALL_SLOTS.find((s) => s.id === "bp1");
    const cSlot = BEST22_ALL_SLOTS.find((s) => s.id === "c");
    const ffSlot = BEST22_ALL_SLOTS.find((s) => s.id === "ff");
    const rucSlot = BEST22_ALL_SLOTS.find((s) => s.id === "ruc");
    const intSlot = BEST22_ALL_SLOTS.find((s) => s.id === "int1");

    const keyDef = { id: "d1", name: "Key Def", club: "CAR", pos: "DEF", ovr: 85, variant: "base" };
    assert.equal(calcBest22PosDelta(keyDef, fbSlot, "K"), 0);
    assert.equal(calcBest22PosDelta(keyDef, bpSlot, "K"), -3);
    assert.equal(calcBest22PosDelta(keyDef, cSlot, "K"), -10);
    assert.equal(calcBest22PosDelta(keyDef, ffSlot, "K"), -20);
    assert.equal(calcBest22PosDelta(keyDef, intSlot, "K"), 0);

    const smallMid = { id: "m1", name: "Small Mid", club: "CAR", pos: "MID", ovr: 88, variant: "base" };
    assert.equal(calcBest22PosDelta(smallMid, rucSlot, "M"), -20);

    // Same-club line boost capped at +3 and same-state boost capped at +1
    const res = evaluateBest22Ratings(
      {
        bp1: { id: "d1", name: "A", club: "CAR", pos: "DEF", ovr: 80, variant: "base" },
        fb: { id: "d2", name: "B", club: "CAR", pos: "DEF", ovr: 82, variant: "base" },
        bp2: { id: "d3", name: "C", club: "CAR", pos: "DEF", ovr: 81, variant: "base" },
        chb: { id: "d4", name: "D", club: "CAR", pos: "DEF", ovr: 84, variant: "silver_foil" },
      },
      { captainId: "d4", viceCaptainId: "d2" }
    );
    assert.equal(res.bySlot.fb.clubDelta, 3); // 3 on same line (+2) + adjacent line (+1) = max +3
    assert.equal(res.bySlot.fb.stateDelta, 1); // same state (VIC) max +1
    assert.equal(res.bySlot.fb.leaderDelta, 1); // VC +1
    assert.equal(res.bySlot.chb.leaderDelta, 2); // C +2
    assert.equal(res.bySlot.chb.foilDelta, 2); // Silver Foil +2

    // Draft 5 chemistry (+1 right pos, 0 UTL, -2 wrong pos, +1..+3 club, +1 state)
    const d5 = evaluateDraft5Ratings([
      { slot: "DEF", player: { id: "p1", name: "P1", club: "CAR", pos: "DEF", ovr: 80 } },
      { slot: "MID", player: { id: "p2", name: "P2", club: "CAR", pos: "FWD", ovr: 80 } },
      { slot: "UTL", player: { id: "p3", name: "P3", club: "ADE", pos: "RUCK", ovr: 80 } },
    ]);
    assert.equal(d5.players[0].posDelta, 1);
    assert.equal(d5.players[0].clubDelta, 1);
    assert.equal(d5.players[0].stateDelta, 1);
    assert.equal(d5.players[0].effectiveOvr, 83);
    assert.equal(d5.players[1].posDelta, -2);
    assert.equal(d5.players[2].posDelta, 0);
  });

  it("records Chase 23-0 runs with zero rewards and builds sorted Community Mini-Leaderboard", async () => {
    const { recordChase23RunOnProfile } = await import("../api/_cardsModes.js");
    const { buildChase23LeaderboardFromTheme } = await import("../api/_cardsStore.js");
    const { cardProfileToRow } = await import("../api/_cardsSchema.js");

    const p1 = createDefaultCardProfile("crew:Gunners");
    const r1 = recordChase23RunOnProfile(p1, {
      wins: 21,
      pct: 138.4,
      wonFlag: true,
      effOvr: 87.2,
      poolMode: "all",
      brownlowSummary: "M. Bontempelli (29v 🏅)",
      colemanSummary: "C. Curnow (71G 🎯)",
    });
    assert.equal(r1.nextProfile.draftTokens, p1.draftTokens);
    assert.equal(r1.nextProfile.unopenedPacks.length, p1.unopenedPacks.length);
    assert.equal(r1.chase23Best.bestWins, 21);
    assert.equal(r1.chase23Best.flags, 1);

    const p2 = createDefaultCardProfile("crew:Jarrod");
    const r2 = recordChase23RunOnProfile(p2, {
      wins: 23,
      pct: 162.5,
      wonFlag: true,
      effOvr: 90.4,
      poolMode: "all",
    });
    assert.equal(r2.chase23Best.undefeated, 1);

    const theme = {
      arcadeAccounts: {
        "crew:Gunners": { playerId: "crew:Gunners", nickname: "Gunners", club: "STK" },
        "crew:Jarrod": { playerId: "crew:Jarrod", nickname: "Jarrod", club: "COL" },
      },
      arcadeCardCollections: {
        "crew:Gunners|2027": cardProfileToRow(r1.nextProfile),
        "crew:Jarrod|2027": cardProfileToRow(r2.nextProfile),
      },
    };

    const lb = buildChase23LeaderboardFromTheme(theme, "2027");
    assert.equal(lb.length, 2);
    assert.equal(lb[0].nickname, "Jarrod");
    assert.equal(lb[0].bestWins, 23);
    assert.equal(lb[1].nickname, "Gunners");
    assert.equal(lb[1].bestWins, 21);
    assert.equal(lb[1].brownlowSummary, "M. Bontempelli (29v 🏅)");
  });
});



