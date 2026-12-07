import { CONFIG } from "../data/config";
import { FIXTURES, ROUNDS } from "../data/fixtures";
import { calcStandings } from "./consensus";
import { calcProjectedPace } from "./insights";

const TOTAL_ROUNDS = ROUNDS.length || 24;

/**
 * Deterministic pseudo-random generator (Mulberry32) so model fair odds
 * stay stable between re-renders for the same predictions dataset.
 */
function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Standard normal sample via Box-Muller transform.
 */
function randNormal(rng) {
  const u1 = Math.max(1e-7, rng());
  const u2 = rng();
  return Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2);
}

/**
 * Convert probability (0..1) into fair decimal odds (clamped to realistic range).
 */
export function probToFairOdds(prob) {
  const p = Math.min(0.96, Math.max(0.01, prob));
  const raw = 1 / p;
  if (raw >= 50) return Math.round(raw);
  if (raw >= 10) return Math.round(raw * 10) / 10;
  return Math.round(raw * 100) / 100;
}

/**
 * Edge % comparing bookmaker (Sportsbet) odds vs model fair odds.
 * Positive = value bet! e.g. Sportsbet $4.50 vs Model $3.50 -> +28.6% edge.
 */
export function calcValueEdgePct(bookOdds, modelFairOdds) {
  const b = Number(bookOdds);
  const m = Number(modelFairOdds);
  if (!Number.isFinite(b) || b <= 1 || !Number.isFinite(m) || m <= 1) {
    return null;
  }
  return Math.round(((b / m) - 1) * 1000) / 10;
}

/**
 * Quarter-Kelly suggested stake ($) for disciplined Brownlow bankroll management.
 * Returns 0 if no positive edge, capped at 10% of bankroll for safety.
 */
export function calcQuarterKellyStake(prob, bookOdds, bankroll = 200) {
  const p = Number(prob);
  const b = Number(bookOdds) - 1;
  const br = Math.max(0, Number(bankroll) || 0);
  if (!Number.isFinite(p) || !Number.isFinite(b) || b <= 0 || br <= 0) return 0;
  const fullKelly = (p * (b + 1) - 1) / b;
  if (fullKelly <= 0) return 0;
  const qk = Math.min(0.1, fullKelly * 0.25);
  return Math.round(qk * br * 2) / 2; // round to nearest $0.50
}

/**
 * Compute per-player season vote uncertainty (std dev) from:
 * 1) Remaining unplayed rounds (more remaining rounds -> higher variance)
 * 2) Disagreement across human predictors (wider spread across Gunners/Rags/Niko/Jarrod -> higher uncertainty)
 */
function buildPlayerDistributions(predictions, standings, ineligible = {}) {
  const list = standings?.list || [];
  const lastR = standings?.lastR || 0;
  if (!list.length || !lastR) return [];

  const remainingRounds = Math.max(0, TOTAL_ROUNDS - lastR);

  // Per-predictor totals to gauge mate disagreement per player
  const mateTotals = {};
  CONFIG.USERS.forEach((u) => {
    const s = calcStandings(predictions, u, 1, 24);
    if (s.scoredGames > 0) {
      mateTotals[u] = {};
      s.list.forEach((r) => {
        mateTotals[u][r.p] = r.tot;
      });
    }
  });
  const activeMates = Object.keys(mateTotals);

  return list.map((rec) => {
    const pace = calcProjectedPace(rec.tot, lastR);
    // Umpire noise for already-played rounds (~0.32 votes std per played round for active pollers)
    // plus projection variance for remaining rounds
    const basePlayedStd = Math.sqrt(Math.max(1, lastR)) * 0.62;
    const futureStd = Math.sqrt(remainingRounds) * 1.15;

    let mateSpreadStd = 0;
    if (activeMates.length >= 2) {
      const vals = activeMates.map((u) => mateTotals[u][rec.p] || 0);
      const mean = vals.reduce((a, b) => a + b, 0) / vals.length;
      const variance =
        vals.reduce((a, v) => a + (v - mean) ** 2, 0) / vals.length;
      mateSpreadStd = Math.sqrt(variance) * 0.45;
    }

    const std = Math.max(1.8, Math.sqrt(basePlayedStd ** 2 + futureStd ** 2 + mateSpreadStd ** 2));

    return {
      p: rec.p,
      c: rec.c,
      tot: rec.tot,
      pace,
      std,
      ineligible: Boolean(ineligible?.[rec.p]),
    };
  });
}

/**
 * Run a fast deterministic Monte Carlo simulation (1,500 trials) of the 2027 Brownlow Medal
 * to estimate model probabilities & fair odds for:
 *  - Winner, Top 2, Top 3, Top 5, Top 10 (eligible players only)
 *  - Club Top Vote Getter (all players per club)
 *  - Head-to-Head & Over/Under helper functions
 */
export function buildOddsModel(predictions, basis = "Consensus", ineligible = {}) {
  const standings = calcStandings(predictions, basis, 1, 24);
  const dists = buildPlayerDistributions(predictions, standings, ineligible);

  if (!dists.length) {
    return {
      ready: false,
      lastR: 0,
      players: {},
      ranked: [],
      byClub: {},
    };
  }

  // Only simulate top 65 overall + top 3 per club for instant <15ms runtime
  const clubSeen = {};
  const simPool = [];
  const inPool = new Set();

  dists.forEach((d, idx) => {
    const cCount = clubSeen[d.c] || 0;
    if (idx < 65 || cCount < 3) {
      simPool.push(d);
      inPool.add(d.p);
      clubSeen[d.c] = cCount + 1;
    }
  });

  const TRIALS = 1500;
  const seed =
    standings.scoredGames * 7919 +
    Math.round((dists[0]?.tot || 0) * 100) +
    Object.keys(ineligible || {}).length * 31;
  const rng = mulberry32(seed || 2027);

  const counts = {};
  simPool.forEach((d) => {
    counts[d.p] = {
      win: 0,
      top2: 0,
      top3: 0,
      top5: 0,
      top10: 0,
      clubTop: 0,
    };
  });

  const clubBuckets = {};
  simPool.forEach((d) => {
    if (!clubBuckets[d.c]) clubBuckets[d.c] = [];
    clubBuckets[d.c].push(d);
  });

  for (let t = 0; t < TRIALS; t += 1) {
    const scores = new Map();
    const eligibleScores = [];

    for (let i = 0; i < simPool.length; i += 1) {
      const d = simPool[i];
      const simVotes = Math.max(0, d.pace + randNormal(rng) * d.std);
      scores.set(d.p, simVotes);
      if (!d.ineligible) {
        eligibleScores.push({ p: d.p, v: simVotes });
      }
    }

    eligibleScores.sort((a, b) => b.v - a.v);
    for (let k = 0; k < Math.min(10, eligibleScores.length); k += 1) {
      const rec = counts[eligibleScores[k].p];
      if (k === 0) rec.win += 1;
      if (k < 2) rec.top2 += 1;
      if (k < 3) rec.top3 += 1;
      if (k < 5) rec.top5 += 1;
      rec.top10 += 1;
    }

    // Club leaders
    Object.values(clubBuckets).forEach((arr) => {
      let bestP = arr[0].p;
      let bestV = -1;
      for (let i = 0; i < arr.length; i += 1) {
        const v = scores.get(arr[i].p) || 0;
        if (v > bestV) {
          bestV = v;
          bestP = arr[i].p;
        }
      }
      counts[bestP].clubTop += 1;
    });
  }

  const players = {};
  dists.forEach((d) => {
    const c = counts[d.p] || {
      win: 0,
      top2: 0,
      top3: 0,
      top5: 0,
      top10: 0,
      clubTop: 0,
    };
    const pWin = d.ineligible ? 0 : c.win / TRIALS;
    const pTop2 = d.ineligible ? 0 : c.top2 / TRIALS;
    const pTop3 = d.ineligible ? 0 : c.top3 / TRIALS;
    const pTop5 = d.ineligible ? 0 : c.top5 / TRIALS;
    const pTop10 = d.ineligible ? 0 : c.top10 / TRIALS;
    const pClubTop = c.clubTop / TRIALS;

    players[d.p] = {
      ...d,
      probs: {
        winner: pWin,
        top_2: pTop2,
        top_3: pTop3,
        top_5: pTop5,
        top_10: pTop10,
        club_top: pClubTop,
      },
      fairOdds: {
        winner: d.ineligible ? null : probToFairOdds(pWin),
        top_2: d.ineligible ? null : probToFairOdds(pTop2),
        top_3: d.ineligible ? null : probToFairOdds(pTop3),
        top_5: d.ineligible ? null : probToFairOdds(pTop5),
        top_10: d.ineligible ? null : probToFairOdds(pTop10),
        club_top: probToFairOdds(pClubTop),
      },
    };
  });

  const ranked = dists.map((d) => players[d.p]);
  const byClub = {};
  Object.keys(CONFIG.CLUBS).forEach((c) => {
    byClub[c] = ranked.filter((r) => r.c === c);
  });

  return {
    ready: true,
    lastR: standings.lastR,
    totalFixtures: FIXTURES.length,
    scoredGames: standings.scoredGames,
    players,
    ranked,
    byClub,
  };
}

/**
 * Normal CDF approximation (Abramowitz & Stegun) for fast analytical H2H & Over/Under probabilities.
 */
function normalCdf(z) {
  const t = 1 / (1 + 0.2316419 * Math.abs(z));
  const d = 0.3989422804014327 * Math.exp((-z * z) / 2);
  const p =
    d *
    t *
    (0.31938153 +
      t * (-0.356563782 + t * (1.781477937 + t * (-1.821255978 + t * 1.330274429))));
  return z > 0 ? 1 - p : p;
}

/**
 * Model probability & fair odds for a specific Bet Builder leg.
 */
export function calcLegModelOdds(leg, model) {
  if (!model?.ready || !leg) return null;

  const finishKeys = ["winner", "top_2", "top_3", "top_5", "top_10", "club_top"];
  if (finishKeys.includes(leg.type)) {
    const rec = model.players[leg.player];
    if (!rec) return { prob: 0.02, fairOdds: 50 };
    const prob = rec.probs[leg.type] ?? 0.02;
    const fairOdds = rec.fairOdds[leg.type] ?? probToFairOdds(prob);
    return { prob, fairOdds };
  }

  if (leg.type === "h2h") {
    const pWin = leg.pick === "B" ? leg.playerB : leg.playerA;
    const pOpp = leg.pick === "B" ? leg.playerA : leg.playerB;
    const a = model.players[pWin] || { pace: 0, std: 3.5 };
    const b = model.players[pOpp] || { pace: 0, std: 3.5 };
    const diffMean = a.pace - b.pace;
    const diffStd = Math.sqrt(a.std ** 2 + b.std ** 2);
    const prob = Math.min(0.95, Math.max(0.05, normalCdf(diffMean / Math.max(1, diffStd))));
    return { prob, fairOdds: probToFairOdds(prob) };
  }

  if (leg.type === "over_under") {
    const rec = model.players[leg.player] || { pace: 0, std: 3.5 };
    const line = Number(leg.line);
    if (!Number.isFinite(line)) return null;
    const z = (rec.pace - line) / Math.max(1.5, rec.std);
    const pOver = Math.min(0.95, Math.max(0.05, normalCdf(z)));
    const prob = leg.direction === "under" ? 1 - pOver : pOver;
    return { prob, fairOdds: probToFairOdds(prob) };
  }

  return null;
}
