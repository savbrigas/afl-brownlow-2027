#!/usr/bin/env node
/**
 * Build script for src/data/afl_roster_2027.json
 *
 * Reuses existing 2027 AFL playing lists & stats datasets in the repo as the
 * single source of truth (zero hand-written player names):
 *   - src/data/players.js             (PLAYERS_BY_TEAM: official 2027 club lists)
 *   - src/data/arcadeFootydleData.js  (guernsey, pos, games, goals, age, prevClubs)
 *   - src/data/arcadeStatTargetData.js (2026 club column to detect 2026->2027 club movers)
 *   - src/data/breakoutBaseline.js    (2025–2026 form: g2526, avgBL2526, vpg2526, avgDi, avgCl, avgGl)
 *   - src/data/playerCareerBL.js      (career Brownlow profile: avgBL, peakBL, eliteCnt, strongCnt)
 *
 * Guernsey rules for 2027:
 *   - New draftees / recruits without a confirmed number -> "TBC"
 *   - Players who changed clubs between 2026 and 2027   -> "TBC" (until official 2027 numbers are set)
 *
 * Computes realistic, position-adjusted OVR ratings (55–94 max; 95–99 reserved for
 * future promo/special cards) and maps them into the 5 rarity tiers:
 *   - Common    (55–69): ~50%
 *   - Uncommon  (70–77): ~25%
 *   - Rare      (78–84): ~15%
 *   - Epic      (85–91): ~7%
 *   - Legendary (92–94): ~3% (pure league-wide talent, no per-club cap)
 */

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { PLAYERS_BY_TEAM } from "../src/data/players.js";
import { FOOTYDLE_PLAYERS } from "../src/data/arcadeFootydleData.js";
import { ST_PLAYERS } from "../src/data/arcadeStatTargetData.js";
import { BREAKOUT_BASELINE } from "../src/data/breakoutBaseline.js";
import { PLAYER_CAREER_BL } from "../src/data/playerCareerBL.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");
const OUTPUT_PATH = path.join(ROOT, "src", "data", "afl_roster_2027.json");

const SEASON = "2027";
const MAX_BASE_OVR = 94;
const MIN_BASE_OVR = 55;

const OFFICIAL_18_CLUBS = new Set([
  "ADE",
  "BRL",
  "CAR",
  "COL",
  "ESS",
  "FRE",
  "GCS",
  "GEE",
  "GWS",
  "HAW",
  "MEL",
  "NTH",
  "PTA",
  "RIC",
  "STK",
  "SYD",
  "WBD",
  "WCE",
]);

function slugPart(str) {
  return String(str || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "");
}

function makeBaseCardId(name) {
  const parts = String(name || "")
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (parts.length <= 1) return `afl_${SEASON}_${slugPart(name)}`;
  const first = slugPart(parts[0]);
  const last = slugPart(parts.slice(1).join("_"));
  return `afl_${SEASON}_${last}_${first}`;
}

function clamp(val, min, max) {
  return Math.max(min, Math.min(max, val));
}

function percentileMap(items, getVal) {
  const sorted = [...items].sort((a, b) => getVal(a) - getVal(b));
  const map = new Map();
  const n = Math.max(1, sorted.length - 1);
  sorted.forEach((item, idx) => {
    map.set(item, idx / n);
  });
  return map;
}

/**
 * Build scored player records starting from the official 2027 playing lists
 * (PLAYERS_BY_TEAM across all 18 AFL clubs).
 */
function buildScoredPlayers() {
  const footydleMap = new Map(FOOTYDLE_PLAYERS.map((p) => [p[0], p]));
  const club2026Map = new Map();
  for (const row of ST_PLAYERS) {
    if (typeof row[11] === "string" && row[11]) {
      club2026Map.set(row[0], row[11]);
    }
  }

  const raw = [];
  for (const [club, list] of Object.entries(PLAYERS_BY_TEAM)) {
    if (!OFFICIAL_18_CLUBS.has(club)) continue;
    for (const name of list) {
      const f = footydleMap.get(name) || null;
      const base = BREAKOUT_BASELINE[name] || null;
      const career = PLAYER_CAREER_BL[name] || null;
      const prev2026Club = club2026Map.get(name) || "";

      const rawJumper = f ? Number(f[3]) || 0 : 0;
      const prevClubs = f && Array.isArray(f[2]) ? f[2] : [];
      const changedClubFor2027 = Boolean(prev2026Club && prev2026Club !== club);
      // Also flag players with previous clubs who didn't log a 2026 game at this club
      // if their number isn't established yet
      const isNewOrMoved =
        rawJumper <= 0 ||
        changedClubFor2027 ||
        (!prev2026Club && prevClubs.length > 0 && (!f || (Number(f[5]) || 0) === 0));

      const guernsey = isNewOrMoved ? "TBC" : rawJumper;
      const pos = (f && f[8]) || "MID";
      const age = f ? Number(f[4]) || 20 : 19;
      const careerGames = f ? Number(f[5]) || 0 : 0;
      const careerGoals = f ? Number(f[6]) || 0 : 0;
      const debutYear = f ? Number(f[7]) || 2027 : 2027;

      const g2526 = base ? Number(base[0]) || 0 : 0;
      const avgBL2526 = base ? Number(base[1]) || 0 : 0;
      const vpg2526 = base ? Number(base[2]) || 0 : 0;
      const avgDi2526 = base ? Number(base[5]) || 0 : 0;
      const avgGl2526 = base ? Number(base[7]) || 0 : 0;

      const careerBLAvg = career ? Number(career[1]) || 0 : 0;
      const careerPeakBL = career ? Number(career[2]) || 0 : 0;
      const eliteCnt = career ? Number(career[3]) || 0 : 0;
      const strongCnt = career ? Number(career[4]) || 0 : 0;

      // Blend recent 2025-2026 rating with career rating weighted by recent games
      const recWeight = clamp(g2526 / 22, 0, 1);
      const effectiveBL =
        g2526 > 0
          ? avgBL2526 * (0.65 * recWeight + 0.15) +
            (careerBLAvg || avgBL2526) * (0.85 - 0.65 * recWeight)
          : careerBLAvg * 0.78;

      let posSignal = effectiveBL;
      if (pos === "FWD") {
        posSignal =
          effectiveBL * 0.62 +
          avgGl2526 * 12.5 +
          Math.min(careerGoals, 450) * 0.03 +
          vpg2526 * 18;
      } else if (pos === "DEF") {
        posSignal =
          effectiveBL * 0.72 +
          avgDi2526 * 0.65 +
          Math.min(careerGames, 250) * 0.065 +
          vpg2526 * 22;
      } else if (pos === "RUCK") {
        posSignal =
          effectiveBL * 0.78 +
          vpg2526 * 20 +
          Math.min(careerGames, 220) * 0.04;
      } else {
        posSignal = effectiveBL * 0.72 + vpg2526 * 20 + avgDi2526 * 0.35;
      }

      const expFactor =
        0.55 +
        0.25 * clamp(g2526 / 30, 0, 1) +
        0.2 * clamp(careerGames / 120, 0, 1);

      raw.push({
        name,
        club,
        guernsey,
        changedClubFor2027,
        pos,
        age,
        careerGames,
        careerGoals,
        debutYear,
        g2526,
        avgBL2526,
        vpg2526,
        careerBLAvg,
        careerPeakBL,
        eliteCnt,
        strongCnt,
        effectiveBL,
        posSignal: posSignal * expFactor,
      });
    }
  }

  // Within-position percentile so DEF/FWD/RUCK/MID all have fair top-end representation
  const byPos = new Map();
  for (const pl of raw) {
    if (!byPos.has(pl.pos)) byPos.set(pl.pos, []);
    byPos.get(pl.pos).push(pl);
  }

  const posPctMap = new Map();
  for (const [, group] of byPos.entries()) {
    const pMap = percentileMap(group, (x) => x.posSignal);
    for (const [pl, pct] of pMap.entries()) {
      posPctMap.set(pl, pct);
    }
  }

  const globalBLPct = percentileMap(
    raw,
    (x) => x.effectiveBL * (0.6 + 0.4 * clamp(x.g2526 / 25, 0, 1))
  );

  for (const pl of raw) {
    const pPct = posPctMap.get(pl) ?? 0;
    const gPct = globalBLPct.get(pl) ?? 0;
    const starSignal =
      clamp(pl.vpg2526 / 1.5, 0, 1.15) * 0.55 +
      clamp(pl.eliteCnt / 22, 0, 1) * 0.3 +
      clamp(pl.strongCnt / 90, 0, 1) * 0.15;
    const availSignal =
      clamp(pl.g2526 / 40, 0, 1) * 0.65 +
      clamp(pl.careerGames / 180, 0, 1) * 0.35;
    const rookiePenalty =
      pl.careerGames === 0 ? -0.18 : pl.careerGames < 10 ? -0.08 : 0;

    pl.composite =
      pPct * 0.45 +
      gPct * 0.3 +
      starSignal * 0.15 +
      availSignal * 0.1 +
      rookiePenalty;
  }

  return raw.sort(
    (a, b) =>
      b.composite - a.composite ||
      b.vpg2526 - a.vpg2526 ||
      b.careerGames - a.careerGames ||
      a.name.localeCompare(b.name)
  );
}

function assignTiersAndOvr(sortedPlayers) {
  const total = sortedPlayers.length;
  const targetLeg = Math.round(total * 0.028); // ~25 (~2.8% -> ~3%, pure league-wide talent)
  const targetEpic = Math.round(total * 0.07); // ~7%
  const targetRare = Math.round(total * 0.15); // ~15%
  const targetUncommon = Math.round(total * 0.25); // ~25%

  const legendaryList = sortedPlayers.slice(0, targetLeg);
  const epicList = sortedPlayers.slice(targetLeg, targetLeg + targetEpic);
  const rareList = sortedPlayers.slice(
    targetLeg + targetEpic,
    targetLeg + targetEpic + targetRare
  );
  const uncommonList = sortedPlayers.slice(
    targetLeg + targetEpic + targetRare,
    targetLeg + targetEpic + targetRare + targetUncommon
  );
  const commonList = sortedPlayers.slice(
    targetLeg + targetEpic + targetRare + targetUncommon
  );

  const assignRange = (list, rarity, minOvr, maxOvr) => {
    const n = list.length;
    if (n === 0) return;
    const hi = list[0].composite;
    const lo = list[n - 1].composite;
    const span = hi - lo;

    list.forEach((pl, idx) => {
      let t;
      if (span > 1e-6) {
        const scoreT = (pl.composite - lo) / span;
        const rankT = n > 1 ? 1 - idx / (n - 1) : 1;
        t = scoreT * 0.65 + rankT * 0.35;
      } else {
        t = n > 1 ? 1 - idx / (n - 1) : 1;
      }
      const ovr = clamp(
        Math.round(minOvr + t * (maxOvr - minOvr)),
        MIN_BASE_OVR,
        MAX_BASE_OVR
      );
      pl.rarity = rarity;
      pl.ovr = ovr;
    });
  };

  assignRange(legendaryList, "legendary", 92, MAX_BASE_OVR); // 92–94 (Max 94!)
  assignRange(epicList, "epic", 85, 91);
  assignRange(rareList, "rare", 78, 84);
  assignRange(uncommonList, "uncommon", 70, 77);
  assignRange(commonList, "common", MIN_BASE_OVR, 69);

  return sortedPlayers;
}

function buildRoster() {
  const scored = buildScoredPlayers();
  const rated = assignTiersAndOvr(scored);

  const idCounts = new Map();
  for (const pl of rated) {
    const baseId = makeBaseCardId(pl.name);
    idCounts.set(baseId, (idCounts.get(baseId) || 0) + 1);
  }

  const usedIds = new Set();
  const players = rated.map((pl) => {
    const baseId = makeBaseCardId(pl.name);
    let id =
      idCounts.get(baseId) > 1
        ? `${baseId}_${pl.club.toLowerCase()}`
        : baseId;
    let suffix = 2;
    while (usedIds.has(id)) {
      id = `${baseId}_${pl.club.toLowerCase()}_${suffix}`;
      suffix += 1;
    }
    usedIds.add(id);

    return {
      id,
      name: pl.name,
      club: pl.club,
      guernsey: pl.guernsey,
      pos: pl.pos,
      ovr: pl.ovr,
      rarity: pl.rarity,
    };
  });

  players.sort(
    (a, b) =>
      a.club.localeCompare(b.club) ||
      b.ovr - a.ovr ||
      a.name.localeCompare(b.name)
  );

  const byRarity = { common: 0, uncommon: 0, rare: 0, epic: 0, legendary: 0 };
  const byClub = {};
  const legByClub = {};
  let tbcCount = 0;
  for (const p of players) {
    byRarity[p.rarity] = (byRarity[p.rarity] || 0) + 1;
    byClub[p.club] = (byClub[p.club] || 0) + 1;
    if (p.guernsey === "TBC") tbcCount += 1;
    if (p.rarity === "legendary") {
      legByClub[p.club] = (legByClub[p.club] || 0) + 1;
    }
  }

  const output = {
    season: SEASON,
    version: `${SEASON}.1`,
    maxBaseOvr: MAX_BASE_OVR,
    totalPlayers: players.length,
    clubCount: Object.keys(byClub).length,
    tbcGuernseyCount: tbcCount,
    rarityCounts: byRarity,
    players,
  };

  fs.writeFileSync(OUTPUT_PATH, `${JSON.stringify(output, null, 2)}\n`, "utf8");

  console.log(
    `Generated ${OUTPUT_PATH} (${players.length} players across ${output.clubCount} clubs, ${tbcCount} TBC guernseys)`
  );
  for (const r of ["legendary", "epic", "rare", "uncommon", "common"]) {
    const cnt = byRarity[r];
    const pct = ((cnt / players.length) * 100).toFixed(1);
    console.log(`  ${r.padEnd(10)}: ${String(cnt).padStart(3)} (${pct}%)`);
  }
  const legs = players
    .filter((p) => p.rarity === "legendary")
    .sort((a, b) => b.ovr - a.ovr || a.name.localeCompare(b.name));
  console.log("\n2027 Legendaries (92–94, no per-club cap):");
  for (const p of legs) {
    const gStr = p.guernsey === "TBC" ? "TBC" : `#${String(p.guernsey).padStart(2)}`;
    console.log(
      `  ${String(p.ovr).padStart(2)} OVR | ${p.club} ${gStr.padStart(3)} | ${p.pos.padEnd(4)} | ${p.name} (${p.id})`
    );
  }
  console.log("\nLegendaries per club:", legByClub);
}

buildRoster();
