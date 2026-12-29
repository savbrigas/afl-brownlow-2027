#!/usr/bin/env node
/**
 * Stage 6 — Safe Test-User Seeding CLI (Season 2027)
 *
 * Seeds an allowlisted test account (from CARDS_TEST_USER_IDS) with a clean
 * 2027 Player Cards & Pack Opening smoke-test state:
 *   - preLaunchXp for Level 14, valid 2027 favourite AFL club, 1 historical podium,
 *     1 historical 12-for-12 clean sweep, and loyaltyGrantVersion: null
 *   - draftTokens: 250, autoScrapDuplicates: false
 *   - 5 starter unopenedPacks (unique UUID packIds):
 *       small standard, large standard, jumbo gold, small elite, small club
 *
 * SAFETY: Strictly aborts with an error if the target user is NOT in CARDS_TEST_USER_IDS.
 *
 * Usage:
 *   CARDS_FEATURE_ENABLED=true CARDS_TEST_USER_IDS="crew:Gunners" \
 *     node scripts/seed-card-test-user.mjs --user=crew:Gunners --club=COL --reset
 *
 * Flags:
 *   --user=<playerId>   Target test user ID (defaults to first entry in CARDS_TEST_USER_IDS)
 *   --club=<CLUB>       3-letter 2027 AFL club code (default: COL)
 *   --reset             Wipe & re-seed existing 2027 row cleanly
 *   --dry-run           Build & print the seeded profile without writing to Supabase
 */

import { getCardsFeatureConfig } from "../api/_cardsFeatureGate.js";
import {
  CURRENT_CARDS_SEASON,
  cardProfileToRow,
  createDefaultCardProfile,
} from "../api/_cardsSchema.js";
import { loadRosterIndex } from "../api/_packEngine.js";
import {
  resolvePackSpec,
  xpRequiredForLevel,
} from "../api/_cardsProgression.js";
import { getServerSupabase } from "../api/_pushHelper.js";

const TABLE = "arcade_card_collections";

function parseArgs(argv) {
  const args = {
    user: "",
    club: "COL",
    season: CURRENT_CARDS_SEASON,
    reset: false,
    dryRun: false,
  };
  for (const token of argv) {
    if (token === "--reset") args.reset = true;
    else if (token === "--dry-run") args.dryRun = true;
    else if (token.startsWith("--user=")) args.user = token.slice(7).trim();
    else if (token.startsWith("--club=")) args.club = token.slice(7).trim().toUpperCase();
    else if (token.startsWith("--season=")) args.season = token.slice(9).trim();
  }
  return args;
}

export function buildSeededTestProfile({
  userId,
  clubId = "COL",
  season = CURRENT_CARDS_SEASON,
  roster = loadRosterIndex(),
  now = new Date(),
} = {}) {
  const cleanClub = String(clubId || "").trim().toUpperCase();
  if (!roster.clubs.has(cleanClub)) {
    throw new Error(
      `Invalid 2027 AFL clubId "${cleanClub}". Valid clubs: ${Array.from(roster.clubs).sort().join(", ")}`
    );
  }

  const starterPacks = [
    resolvePackSpec({ tier: "standard", size: "small", source: "seed_stage6" }, { roster, now }),
    resolvePackSpec({ tier: "standard", size: "large", source: "seed_stage6" }, { roster, now }),
    resolvePackSpec({ tier: "gold", size: "jumbo", source: "seed_stage6" }, { roster, now }),
    resolvePackSpec({ tier: "elite", size: "small", source: "seed_stage6" }, { roster, now }),
    resolvePackSpec(
      { tier: "club", size: "small", clubId: cleanClub, source: "seed_stage6" },
      { roster, now }
    ),
  ];

  const base = createDefaultCardProfile(userId, season);
  return {
    ...base,
    draftTokens: 250,
    autoScrapDuplicates: false,
    loyaltyGrantVersion: null,
    pinnedShowcase: [],
    pity: {
      cardsSinceEpic: 0,
      cardsSinceLegendary: 0,
    },
    unopenedPacks: starterPacks,
    collection: {},
    badges: [],
    seedPreLaunchHistory: {
      preLaunchXp: xpRequiredForLevel(14),
      level: 14,
      favouriteClub: cleanClub,
      podiums: 1,
      cleanSweeps: 1,
      achievements: [],
    },
  };
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const cfg = getCardsFeatureConfig(process.env);

  if (cfg.testUserIds.size === 0) {
    console.error(
      "ABORT: CARDS_TEST_USER_IDS is empty. Set CARDS_TEST_USER_IDS (e.g. \"crew:Gunners\") before seeding."
    );
    process.exit(1);
  }

  const targetUser = args.user || Array.from(cfg.testUserIds)[0];
  if (!cfg.testUserIds.has(targetUser)) {
    console.error(
      `ABORT: "${targetUser}" is NOT in CARDS_TEST_USER_IDS (${Array.from(cfg.testUserIds).join(", ")}). Refusing to seed a non-test account.`
    );
    process.exit(1);
  }

  const roster = loadRosterIndex();
  const profile = buildSeededTestProfile({
    userId: targetUser,
    clubId: args.club,
    season: args.season,
    roster,
  });

  if (args.dryRun) {
    console.log("DRY RUN — Seeded profile preview (no DB writes performed):");
    console.log(JSON.stringify(profile, null, 2));
    return;
  }

  const supabase = getServerSupabase();

  const { data: existing, error: checkErr } = await supabase
    .from(TABLE)
    .select("player_id, season, updated_at")
    .eq("player_id", targetUser)
    .eq("season", args.season)
    .maybeSingle();

  if (checkErr) {
    console.error(`ABORT: Failed checking existing row: ${checkErr.message}`);
    process.exit(1);
  }

  if (existing && !args.reset) {
    console.error(
      `ABORT: Row already exists for (${targetUser}, season ${args.season}). Re-run with --reset to wipe and re-seed cleanly.`
    );
    process.exit(1);
  }

  if (existing && args.reset) {
    const { error: delErr } = await supabase
      .from(TABLE)
      .delete()
      .eq("player_id", targetUser)
      .eq("season", args.season);
    if (delErr) {
      console.error(`ABORT: Failed resetting existing row: ${delErr.message}`);
      process.exit(1);
    }
  }

  const row = cardProfileToRow(profile);
  const { error: insErr } = await supabase.from(TABLE).insert(row);
  if (insErr) {
    console.error(`ABORT: Failed inserting seeded row: ${insErr.message}`);
    process.exit(1);
  }

  console.log("========================================================================");
  console.log("  STAGE 6 TEST USER SEEDED CLEANLY");
  console.log("========================================================================");
  console.log(`  Player ID           : ${profile.playerId}`);
  console.log(`  Season              : ${profile.season}`);
  console.log(`  Favourite Club      : ${profile.seedPreLaunchHistory.favouriteClub}`);
  console.log(
    `  Seeded Pre-Launch   : Lv ${profile.seedPreLaunchHistory.level} (${profile.seedPreLaunchHistory.preLaunchXp} XP), ${profile.seedPreLaunchHistory.podiums} podium, ${profile.seedPreLaunchHistory.cleanSweeps} clean sweep`
  );
  console.log(`  Loyalty Version     : ${profile.loyaltyGrantVersion}`);
  console.log(`  Draft Tokens        : ${profile.draftTokens}`);
  console.log(`  Auto-Scrap Dupes    : ${profile.autoScrapDuplicates}`);
  console.log("  Starter Packs       :");
  for (const p of profile.unopenedPacks) {
    console.log(
      `    - ${p.packId}  (${p.size} ${p.tier}${p.clubId ? ` [${p.clubId}]` : ""})`
    );
  }
  console.log("========================================================================");
}

const isDirectRun =
  process.argv[1] &&
  import.meta.url.endsWith(process.argv[1].replace(/\\/g, "/"));

if (isDirectRun) {
  main().catch((err) => {
    console.error("Seed error:", err?.message || err);
    process.exit(1);
  });
}
