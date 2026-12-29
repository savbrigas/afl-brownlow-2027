#!/usr/bin/env node
/**
 * Stage 5 — 1,000-Pack & 19-Week Economy Simulation CLI
 *
 * Validates our Stage 1–4 Player Cards & Pack Opening backend against
 * src/data/afl_roster_2027.json and the target economy balance:
 *   Part 1: 1,000 random packs across tiers/sizes (empirical odds & pity trigger rates).
 *   Part 2: 19 weeks (~4.5 months) of a Super Diligent Daily player (~85 cards/week)
 *           using Draft Tokens on Club Packs + Direct Crafting for missing cards.
 *
 * Usage:
 *   node scripts/simulate-card-economy.mjs
 *   node scripts/simulate-card-economy.mjs --seed=2027
 */

import { createDefaultCardProfile } from "../api/_cardsSchema.js";
import {
  RARITY_ORDER,
  TIER_ODDS,
  loadRosterIndex,
  openPackOnProfile,
  getSlotGuarantee,
} from "../api/_packEngine.js";
import {
  CLUB_PACK_TOKEN_COSTS,
  CRAFT_TOKEN_COSTS,
  buyClubPackOnProfile,
  craftCardOnProfile,
} from "../api/_cardsEconomy.js";
import { applyProgressionGrantsOnProfile } from "../api/_cardsProgression.js";

// Deterministic PRNG (Mulberry32) so simulation output is reproducible
function createSeededRng(seed = 202705) {
  let a = seed >>> 0;
  return function rng() {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function pct(n, d) {
  if (!d) return "0.00%";
  return `${((n / d) * 100).toFixed(2)}%`;
}

function pad(str, width, align = "left") {
  const s = String(str);
  if (s.length >= width) return s;
  const gap = " ".repeat(width - s.length);
  return align === "right" ? gap + s : s + gap;
}

const seedArg = process.argv.find((a) => a.startsWith("--seed="));
const SEED = seedArg ? Number(seedArg.split("=")[1]) || 202705 : 202705;
const rng = createSeededRng(SEED);
const roster = loadRosterIndex();
const allClubs = Array.from(roster.clubs).sort();

console.log("========================================================================");
console.log("  FOOTY DAILY ARCADE — 2027 PLAYER CARDS ECONOMY SIMULATION (STAGE 5)   ");
console.log("========================================================================");
console.log(
  `Roster: ${roster.players.length} players | ${allClubs.length} clubs | Season ${roster.season} | Seed ${SEED}`
);
console.log(
  `Roster Breakdown: ${RARITY_ORDER.map((r) => `${r}=${roster.byRarity[r].length}`).join(", ")}`
);
console.log("");

// ---------------------------------------------------------------------------
// PART 1: 1,000-Pack Monte Carlo Verification (250 per tier across sizes)
// ---------------------------------------------------------------------------
const TIERS = ["standard", "club", "gold", "elite"];
const SIZES = ["small", "large", "jumbo"];

const tierStats = {};
for (const tier of TIERS) {
  tierStats[tier] = {
    packs: 0,
    totalCards: 0,
    baseSlots: 0,
    baseCounts: { common: 0, uncommon: 0, rare: 0, epic: 0, legendary: 0 },
    allCounts: { common: 0, uncommon: 0, rare: 0, epic: 0, legendary: 0 },
    epicPityTriggers: 0,
    legendaryPityTriggers: 0,
    guaranteeViolations: 0,
  };
}

let simProfile = createDefaultCardProfile("sim:monte_carlo");
for (let i = 0; i < 1000; i += 1) {
  const tier = TIERS[i % TIERS.length];
  const size = SIZES[Math.floor(i / TIERS.length) % SIZES.length];
  const clubId = tier === "club" ? allClubs[i % allClubs.length] : undefined;
  const pack = {
    packId: `mc_${i}`,
    tier,
    size,
    ...(clubId ? { clubId } : {}),
    grantedAt: "2026-12-29T00:00:00.000Z",
    source: "monte_carlo",
  };
  simProfile.unopenedPacks.push(pack);

  const out = openPackOnProfile(simProfile, pack, { rng, rosterIndex: roster });
  simProfile = out.nextProfile;

  const st = tierStats[tier];
  st.packs += 1;
  st.totalCards += out.cards.length;

  out.cards.forEach((card, idx) => {
    st.allCounts[card.rarity] += 1;
    if (card.pityTriggered === "epic") st.epicPityTriggers += 1;
    if (card.pityTriggered === "legendary") st.legendaryPityTriggers += 1;

    const g = getSlotGuarantee(tier, size, idx);
    if (g?.minRarity) {
      if (RARITY_ORDER.indexOf(card.rarity) < RARITY_ORDER.indexOf(g.minRarity)) {
        st.guaranteeViolations += 1;
      }
    } else if (!card.pityTriggered) {
      st.baseSlots += 1;
      st.baseCounts[card.rarity] += 1;
    }
  });
}

console.log("PART 1 — 1,000-PACK EMPIRICAL ODDS & PITY CHECK (250 packs/tier)");
console.log("------------------------------------------------------------------------");
console.log(
  [
    pad("Tier", 10),
    pad("Cards", 7, "right"),
    pad("Common", 14, "right"),
    pad("Uncommon", 14, "right"),
    pad("Rare", 13, "right"),
    pad("Epic", 12, "right"),
    pad("Legendary", 13, "right"),
  ].join(" ")
);

let totalPityEpic = 0;
let totalPityLeg = 0;
let totalGuaranteeViolations = 0;
for (const tier of TIERS) {
  const st = tierStats[tier];
  totalPityEpic += st.epicPityTriggers;
  totalPityLeg += st.legendaryPityTriggers;
  totalGuaranteeViolations += st.guaranteeViolations;
  const target = TIER_ODDS[tier];
  console.log(
    [
      pad(tier, 10),
      pad(st.totalCards, 7, "right"),
      pad(`${pct(st.baseCounts.common, st.baseSlots)} (${target.common}%)`, 14, "right"),
      pad(`${pct(st.baseCounts.uncommon, st.baseSlots)} (${target.uncommon}%)`, 14, "right"),
      pad(`${pct(st.baseCounts.rare, st.baseSlots)} (${target.rare}%)`, 13, "right"),
      pad(`${pct(st.baseCounts.epic, st.baseSlots)} (${target.epic}%)`, 12, "right"),
      pad(`${pct(st.baseCounts.legendary, st.baseSlots)} (${target.legendary}%)`, 13, "right"),
    ].join(" ")
  );
}
console.log(
  `Pity Triggers across 1,000 packs: Epic=${totalPityEpic}, Legendary=${totalPityLeg} | Guarantee Violations=${totalGuaranteeViolations}`
);
console.log("");

// ---------------------------------------------------------------------------
// PART 2: 19-Week (~4.5 Month) Super Diligent Daily Player Simulation
// ---------------------------------------------------------------------------
const WEEKS = 19;
let player = {
  ...createDefaultCardProfile("sim:diligent_player"),
  autoScrapDuplicates: true,
};

let totalProgressionPacks = 0;
let totalProgressionCards = 0;
let totalClubShopPacks = 0;
let totalClubShopCards = 0;
let totalTokensEarned = 0;
let totalTokensSpentOnPacks = 0;
let totalTokensSpentOnCraft = 0;
let currentLevel = 0;

// Level progression curve for a Super Diligent Daily player (~12 games/day):
// Early levels fly by, tapering naturally to ~Lv 32 by Week 19
const WEEKLY_LEVEL_TARGETS = [
  5, 8, 11, 13, 15, 17, 19, 21, 22, 24, 25, 26, 27, 28, 29, 30, 31, 32, 33,
];

const snapshots = [];

function openAllUnopenedPacks(isClubShop = false) {
  while (player.unopenedPacks.length > 0) {
    const nextPack = player.unopenedPacks[0];
    const out = openPackOnProfile(player, nextPack, { rng, rosterIndex: roster });
    player = out.nextProfile;
    totalTokensEarned += out.summary.autoScrappedTokensTotal || 0;
    if (isClubShop) {
      totalClubShopPacks += 1;
      totalClubShopCards += out.cards.length;
    } else {
      totalProgressionPacks += 1;
      totalProgressionCards += out.cards.length;
    }
  }
}

function addDays(baseIso, days) {
  const dt = new Date(baseIso);
  dt.setUTCDate(dt.getUTCDate() + days);
  return dt.toISOString().slice(0, 10);
}

for (let week = 1; week <= WEEKS; week += 1) {
  const weekStartDay = (week - 1) * 7;

  // 1. Daily Play + 12-for-12 Clean Sweep every day of the week (7x small + 7x large = 63 cards/wk)
  for (let d = 0; d < 7; d += 1) {
    const dateKey = addDays("2027-03-01T00:00:00.000Z", weekStartDay + d);
    const ev = applyProgressionGrantsOnProfile(
      player,
      {
        dateKey,
        gamesCompletedToday: 12,
        cleanSweepToday: true,
      },
      { rosterIndex: roster }
    );
    player = ev.nextProfile;
  }

  // 2. Level-ups crossed this week
  const targetLv = WEEKLY_LEVEL_TARGETS[week - 1];
  if (targetLv > currentLevel) {
    const lvEv = applyProgressionGrantsOnProfile(
      player,
      { oldLevel: currentLevel, newLevel: targetLv },
      { rosterIndex: roster }
    );
    player = lvEv.nextProfile;
    currentLevel = targetLv;
  }

  // 3. Podiums (~2 daily podiums/wk + 1 weekly podium every 2 weeks)
  const podiums = [
    { scope: "daily", periodKey: addDays("2027-03-01T00:00:00.000Z", weekStartDay + 2), rank: 1 },
    { scope: "daily", periodKey: addDays("2027-03-01T00:00:00.000Z", weekStartDay + 5), rank: 2 },
  ];
  if (week % 2 === 0) {
    podiums.push({
      scope: "weekly",
      periodKey: addDays("2027-03-01T00:00:00.000Z", weekStartDay),
      rank: week % 4 === 0 ? 1 : 2,
    });
  }

  // 4. Achievement Tier 3-5 unlocks spread across the season
  const achievements = [];
  if (week === 4) achievements.push({ id: "ironman", unlockedTiers: 3 });
  if (week === 7) achievements.push({ id: "scoring", unlockedTiers: 3 });
  if (week === 10) achievements.push({ id: "crowns", unlockedTiers: 3 });
  if (week === 13) achievements.push({ id: "ironman", unlockedTiers: 4 });
  if (week === 16) achievements.push({ id: "mastery", unlockedTiers: 4 });
  if (week === 18) achievements.push({ id: "crowns", unlockedTiers: 5 });

  const podEv = applyProgressionGrantsOnProfile(
    player,
    { podiums, achievements },
    { rosterIndex: roster }
  );
  player = podEv.nextProfile;

  // Open all earned progression packs
  openAllUnopenedPacks(false);

  // Spend surplus Draft Tokens on targeted Jumbo Club Packs during Weeks 1–14
  // (up to 2/week while clubs still have > 8 missing cards), then bank tokens
  // in Weeks 15–19 for Direct Crafting cleanup.
  if (week <= 14) {
    let boughtThisWeek = 0;
    while (player.draftTokens >= CLUB_PACK_TOKEN_COSTS.jumbo && boughtThisWeek < 2) {
      let bestClub = allClubs[0];
      let maxMissing = -1;
      for (const club of allClubs) {
        const clubPlayers = roster.players.filter((p) => p.club === club);
        const missing = clubPlayers.filter((p) => !player.collection[p.id]).length;
        if (missing > maxMissing) {
          maxMissing = missing;
          bestClub = club;
        }
      }
      if (maxMissing <= 8) break;

      const bought = buyClubPackOnProfile(
        player,
        { size: "jumbo", clubId: bestClub },
        { rosterIndex: roster }
      );
      player = bought.nextProfile;
      totalTokensSpentOnPacks += bought.tokensSpent;
      boughtThisWeek += 1;
      openAllUnopenedPacks(true);
    }
  }

  if ([4, 8, 12, 16, 19].includes(week)) {
    snapshots.push({
      week,
      totalCards: totalProgressionCards + totalClubShopCards,
      uniqueOwned: Object.keys(player.collection).length,
      tokensBanked: player.draftTokens,
    });
  }
}

const organicUniqueCount = Object.keys(player.collection).length;

// Direct Crafting pass at end of Week 19 (craft cheapest-first to maximize set completion)
const missingBeforeCraft = roster.players
  .filter((p) => !player.collection[p.id])
  .sort((a, b) => CRAFT_TOKEN_COSTS[a.rarity] - CRAFT_TOKEN_COSTS[b.rarity]);

let craftedCount = 0;
for (const card of missingBeforeCraft) {
  const cost = CRAFT_TOKEN_COSTS[card.rarity];
  if (player.draftTokens >= cost) {
    const crafted = craftCardOnProfile(player, { cardId: card.id }, { rosterIndex: roster });
    player = crafted.nextProfile;
    craftedCount += 1;
    totalTokensSpentOnCraft += crafted.tokensSpent;
  }
}

const finalUniqueCount = Object.keys(player.collection).length;
const remainingMissing = roster.players.filter((p) => !player.collection[p.id]);
const missingByRarity = { common: 0, uncommon: 0, rare: 0, epic: 0, legendary: 0 };
for (const m of remainingMissing) {
  missingByRarity[m.rarity] += 1;
}
const tokensNeededFor100Pct = remainingMissing.reduce(
  (acc, m) => acc + CRAFT_TOKEN_COSTS[m.rarity],
  0
);

console.log("PART 2 — 19-WEEK (~4.5 MONTH) SUPER DILIGENT DAILY PLAYER SIMULATION");
console.log("------------------------------------------------------------------------");
console.log("Milestone Progression (Pre-Crafting):");
for (const s of snapshots) {
  console.log(
    `  Week ${pad(s.week, 2, "right")}: ${pad(s.totalCards, 4, "right")} cards opened | ` +
      `${pad(s.uniqueOwned, 3, "right")}/${roster.players.length} unique (${pct(s.uniqueOwned, roster.players.length)}) | ` +
      `${s.tokensBanked} Draft Tokens banked`
  );
}
console.log("");
console.log("Final 19-Week Summary:");
console.log(`  Progression Packs Opened : ${totalProgressionPacks} (${totalProgressionCards} cards, ~${(totalProgressionCards / WEEKS).toFixed(1)} cards/wk)`);
console.log(`  Club Shop Packs Bought   : ${totalClubShopPacks} (${totalClubShopCards} cards, ${totalTokensSpentOnPacks} tokens spent)`);
console.log(`  Total Cards Opened       : ${totalProgressionCards + totalClubShopCards}`);
console.log(`  Organic Unique Pulled    : ${organicUniqueCount} / ${roster.players.length} (${pct(organicUniqueCount, roster.players.length)})`);
console.log(`  Total Draft Tokens Earned: ${totalTokensEarned}`);
console.log(`  Direct Crafted at Wk 19  : ${craftedCount} cards (${totalTokensSpentOnCraft} tokens spent, ${player.draftTokens} remaining)`);
console.log(`  Final Collection Owned   : ${finalUniqueCount} / ${roster.players.length} (${pct(finalUniqueCount, roster.players.length)})`);
console.log(
  `  Remaining Missing Cards  : ${remainingMissing.length} (${RARITY_ORDER.map((r) => `${r}=${missingByRarity[r]}`).join(", ")})`
);
console.log(`  Tokens Needed for 100%   : ${tokensNeededFor100Pct}`);

const completionRate = finalUniqueCount / roster.players.length;
const inTargetWindow = completionRate >= 0.9;
console.log(
  `  4–5 Month Target Status  : ${inTargetWindow ? "ON TARGET (~90-100% completion in 4.5 months)" : "BELOW TARGET — review token/pack tuning"}`
);
console.log("");

// ---------------------------------------------------------------------------
// PART 3: Club Pack Token Shop Arbitrage / Infinite-Loop Audit
// ---------------------------------------------------------------------------
console.log("PART 3 — CLUB PACK SHOP EV AUDIT (100% OWNED DUPLICATE SCRAP RETURN)");
console.log("------------------------------------------------------------------------");
const auditClub = allClubs[0];
for (const size of SIZES) {
  let evProfile = {
    ...createDefaultCardProfile("sim:ev_audit"),
    autoScrapDuplicates: true,
  };
  for (const c of roster.players.filter((x) => x.club === auditClub)) {
    evProfile.collection[c.id] = {
      totalPulled: 1,
      spareCount: 0,
      variant: "base",
      firstPulledAt: "2027-01-01T00:00:00.000Z",
    };
  }
  let returned = 0;
  const N = 300;
  for (let i = 0; i < N; i += 1) {
    const pack = {
      packId: `ev_${size}_${i}`,
      tier: "club",
      size,
      clubId: auditClub,
      grantedAt: "2027-01-01T00:00:00.000Z",
      source: "ev_audit",
    };
    evProfile.unopenedPacks.push(pack);
    const out = openPackOnProfile(evProfile, pack, { rng, rosterIndex: roster });
    evProfile = out.nextProfile;
    returned += out.summary.autoScrappedTokensTotal || 0;
  }
  const avgReturn = returned / N;
  const cost = CLUB_PACK_TOKEN_COSTS[size];
  const net = avgReturn - cost;
  const sinkPct = ((cost - avgReturn) / cost) * 100;
  const flag =
    net >= 0
      ? "⚠ POSITIVE-EV LOOP (EXPLOITABLE)"
      : `OK (${sinkPct.toFixed(1)}% net sink)`;
  console.log(
    `  ${pad(size, 6)} | Cost: ${pad(cost, 3, "right")} | Avg Dupe Return: ${pad(avgReturn.toFixed(1), 5, "right")} | Net: ${pad((net >= 0 ? "+" : "") + net.toFixed(1), 6, "right")} | ${flag}`
  );
}
console.log("========================================================================");
