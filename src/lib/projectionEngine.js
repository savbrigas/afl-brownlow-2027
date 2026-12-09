import { CONFIG, clubName } from "../data/config";
import { FIXTURES } from "../data/fixtures";
import { PLAYER_TO_CLUB } from "../data/players";
import { calcStandings } from "./consensus";
import { calcProjectedPace } from "./insights";

function clamp(val, min, max) {
  return Math.max(min, Math.min(max, val));
}

function round1(n) {
  return Math.round(n * 10) / 10;
}

function round2(n) {
  return Math.round(n * 100) / 100;
}

/**
 * Compute consensus-weighted player votes for a single match.
 */
function getMatchConsensusMap(pred, matchId) {
  const activeUsers = CONFIG.USERS.filter((u) => {
    const e = pred?.[u]?.[matchId];
    return e && e.ok && e.v3 && e.v2 && e.v1;
  });
  const aflEntry = pred?.[CONFIG.AFL]?.[matchId];
  const hasAfl = Boolean(
    aflEntry && aflEntry.ok && aflEntry.v3 && aflEntry.v2 && aflEntry.v1
  );
  if (!activeUsers.length && !hasAfl) return null;

  const userWeight = activeUsers.length
    ? hasAfl
      ? (1 - CONFIG.AFL_WEIGHT) / activeUsers.length
      : 1 / activeUsers.length
    : 0;
  const aflWeight = hasAfl ? (activeUsers.length ? CONFIG.AFL_WEIGHT : 1) : 0;

  const map = {};
  const add = (p, pts) => {
    if (!p) return;
    map[p] = (map[p] || 0) + pts;
  };
  activeUsers.forEach((u) => {
    const e = pred[u][matchId];
    add(e.v3, 3 * userWeight);
    add(e.v2, 2 * userWeight);
    add(e.v1, 1 * userWeight);
  });
  if (hasAfl) {
    add(aflEntry.v3, 3 * aflWeight);
    add(aflEntry.v2, 2 * aflWeight);
    add(aflEntry.v1, 1 * aflWeight);
  }
  return map;
}

/**
 * Seeded PRNG (mulberry32) so Monte Carlo Win/Top-3 probabilities are deterministic
 * and never flicker between renders.
 */
function makeRng(seed) {
  let t = seed >>> 0;
  return () => {
    t += 0x6d2b79f5;
    let r = Math.imul(t ^ (t >>> 15), 1 | t);
    r ^= r + Math.imul(r ^ (r >>> 7), 61 | r);
    return ((r ^ (r >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Multi-factor Brownlow Final Vote Projection Engine.
 *
 * Incorporates:
 * 1. Player baseline & recency-weighted form (season rate blended with last-5 trend + shrinkage).
 * 2. Team form multiplier (club's recent votes/game vs season votes/game out of 6).
 * 3. Similar-player opponent matchup model: looks at how similar-tier players from OTHER clubs
 *    (Club #1 Alpha, #2–#3 Secondary, or Depth) have polled against each of this player's
 *    remaining opponents, plus overall opponent concession rate & Home/Away edge.
 * 4. Optional `cutoffRound` allows backtesting projections from earlier rounds when full-season
 *    votes are loaded.
 */
export function buildProjectionModel(
  predictions,
  ineligible = {},
  cutoffRound = null,
  injuries = {}
) {
  const fullStandings = calcStandings(predictions, "Consensus", 1, 24);
  const actualLastR = fullStandings.lastR || 0;

  if (actualLastR < 1 || !fullStandings.list.length) {
    return {
      ready: false,
      actualLastR: 0,
      cutoffR: 0,
      remainingRoundsCount: 24,
      players: [],
      oppVulnerability: [],
      easiestRun: [],
      toughestRun: [],
      topUpgrades: [],
      actualFinalMap: {},
    };
  }

  const cutoffR =
    cutoffRound != null
      ? clamp(Math.round(cutoffRound), 1, actualLastR)
      : actualLastR;

  const standings = calcStandings(predictions, "Consensus", 1, cutoffR);
  const actualFinalMap = {};
  fullStandings.list.forEach((rec) => {
    actualFinalMap[rec.p] = rec.tot;
  });

  // 1. Classify every player's role tier within their club up to cutoffR
  const playersByClub = {};
  standings.list.forEach((rec) => {
    if (!playersByClub[rec.c]) playersByClub[rec.c] = [];
    playersByClub[rec.c].push(rec);
  });

  const playerTier = {}; // "alpha" | "secondary" | "depth"
  Object.values(playersByClub).forEach((clubList) => {
    const sorted = [...clubList].sort((a, b) => b.tot - a.tot);
    sorted.forEach((rec, idx) => {
      if (idx === 0) playerTier[rec.p] = "alpha";
      else if (idx <= 2) playerTier[rec.p] = "secondary";
      else playerTier[rec.p] = "depth";
    });
  });

  // 2. Scan played matches (r <= cutoffR) to compute:
  //    - Club season & recent (last 5 rounds) vote rates
  //    - Opponent concession rates overall & specifically against each archetype tier
  const recentWindowStart = Math.max(1, cutoffR - 4);
  const clubStats = {};
  const oppStats = {};
  const leagueTierTotals = {
    alpha: { votes: 0, opps: 0 },
    secondary: { votes: 0, opps: 0 },
    depth: { votes: 0, opps: 0 },
  };
  const homeAwayStats = {}; // player -> { hV, hG, aV, aG }

  Object.keys(CONFIG.CLUBS).forEach((c) => {
    clubStats[c] = {
      games: 0,
      votes: 0,
      recentGames: 0,
      recentVotes: 0,
    };
    oppStats[c] = {
      games: 0,
      concededVotes: 0,
      tier: {
        alpha: { votes: 0, games: 0, byClub: {} },
        secondary: { votes: 0, games: 0, byClub: {} },
        depth: { votes: 0, games: 0, byClub: {} },
      },
    };
  });

  FIXTURES.forEach((m) => {
    if (m.r > cutoffR) return;
    const pts = getMatchConsensusMap(predictions, m.id);
    if (!pts) return;

    const isRecent = m.r >= recentWindowStart;
    if (clubStats[m.h]) {
      clubStats[m.h].games += 1;
      if (isRecent) clubStats[m.h].recentGames += 1;
    }
    if (clubStats[m.a]) {
      clubStats[m.a].games += 1;
      if (isRecent) clubStats[m.a].recentGames += 1;
    }
    if (oppStats[m.h]) {
      oppStats[m.h].games += 1;
      oppStats[m.h].tier.alpha.games += 1;
      oppStats[m.h].tier.secondary.games += 1;
      oppStats[m.h].tier.depth.games += 1;
      leagueTierTotals.alpha.opps += 1;
      leagueTierTotals.secondary.opps += 1;
      leagueTierTotals.depth.opps += 1;
    }
    if (oppStats[m.a]) {
      oppStats[m.a].games += 1;
      oppStats[m.a].tier.alpha.games += 1;
      oppStats[m.a].tier.secondary.games += 1;
      oppStats[m.a].tier.depth.games += 1;
      leagueTierTotals.alpha.opps += 1;
      leagueTierTotals.secondary.opps += 1;
      leagueTierTotals.depth.opps += 1;
    }

    // Track per-match votes polled by home vs away & by player tier
    Object.entries(pts).forEach(([p, v]) => {
      if (v <= 0) return;
      const c = PLAYER_TO_CLUB[p];
      if (!c) return;
      const opp = c === m.h ? m.a : c === m.a ? m.h : null;
      if (!opp) return;

      if (clubStats[c]) {
        clubStats[c].votes += v;
        if (isRecent) clubStats[c].recentVotes += v;
      }

      const tier = playerTier[p] || "depth";
      if (oppStats[opp]) {
        oppStats[opp].concededVotes += v;
        oppStats[opp].tier[tier].votes += v;
        oppStats[opp].tier[tier].byClub[c] =
          (oppStats[opp].tier[tier].byClub[c] || 0) + v;
        leagueTierTotals[tier].votes += v;
      }

      if (!homeAwayStats[p]) {
        homeAwayStats[p] = { hV: 0, hG: 0, aV: 0, aG: 0 };
      }
      if (c === m.h) homeAwayStats[p].hV += v;
      else homeAwayStats[p].aV += v;
    });
  });

  // Track home/away games played by club up to cutoffR
  const clubHomeAwayGames = {};
  Object.keys(CONFIG.CLUBS).forEach((c) => {
    clubHomeAwayGames[c] = { hG: 0, aG: 0 };
  });
  FIXTURES.forEach((m) => {
    if (m.r > cutoffR) return;
    if (!getMatchConsensusMap(predictions, m.id)) return;
    if (clubHomeAwayGames[m.h]) clubHomeAwayGames[m.h].hG += 1;
    if (clubHomeAwayGames[m.a]) clubHomeAwayGames[m.a].aG += 1;
  });

  const leagueTierAvg = {
    alpha:
      leagueTierTotals.alpha.opps > 0
        ? leagueTierTotals.alpha.votes / leagueTierTotals.alpha.opps
        : 1.25,
    secondary:
      leagueTierTotals.secondary.opps > 0
        ? leagueTierTotals.secondary.votes / leagueTierTotals.secondary.opps
        : 1.1,
    depth:
      leagueTierTotals.depth.opps > 0
        ? leagueTierTotals.depth.votes / leagueTierTotals.depth.opps
        : 0.65,
  };

  // Precompute Club Team Form Multiplier
  const clubFormMap = {};
  Object.entries(clubStats).forEach(([club, st]) => {
    const seasonVpg = st.games > 0 ? st.votes / st.games : 3.0;
    const recentVpg =
      st.recentGames > 0 ? st.recentVotes / st.recentGames : seasonVpg;
    // Blend recent momentum vs club baseline + league baseline (3.0/6)
    const blendedTeamVpg = 0.55 * seasonVpg + 0.45 * recentVpg;
    // Relative tailwind/headwind compared to the club's own season pace & league average
    const momentumRatio =
      seasonVpg > 0.4 ? (0.65 * seasonVpg + 0.35 * recentVpg) / seasonVpg : 1.0;
    const strengthTilt = 0.85 + (blendedTeamVpg / 3.0) * 0.15;
    const teamFactor = clamp(momentumRatio * strengthTilt, 0.78, 1.24);

    clubFormMap[club] = {
      games: st.games,
      seasonVpg: round2(seasonVpg),
      recentVpg: round2(recentVpg),
      teamFactor: round2(teamFactor),
    };
  });

  // Precompute Remaining Schedule per club (r > cutoffR)
  const remainingByClub = {};
  Object.keys(CONFIG.CLUBS).forEach((c) => {
    remainingByClub[c] = [];
  });
  FIXTURES.forEach((m) => {
    if (m.r <= cutoffR) return;
    if (remainingByClub[m.h]) {
      remainingByClub[m.h].push({
        id: m.id,
        r: m.r,
        opp: m.a,
        isHome: true,
        venue: m.v || "",
      });
    }
    if (remainingByClub[m.a]) {
      remainingByClub[m.a].push({
        id: m.id,
        r: m.r,
        opp: m.h,
        isHome: false,
        venue: m.v || "",
      });
    }
  });

  // Helper: compute how similar-tier players from OTHER clubs performed against `opp`
  const getSimilarMatchupProfile = (opp, tier, excludeClub) => {
    const os = oppStats[opp];
    const baseTierAvg = Math.max(0.25, leagueTierAvg[tier] || 1.0);
    if (!os || os.games === 0) {
      return {
        simOppAvg: round2(baseTierAvg),
        oppConcededVpg: 3.0,
        matchupFactor: 1.0,
        sampleGames: 0,
      };
    }

    const tierRec = os.tier[tier];
    const selfClubVotes = tierRec.byClub[excludeClub] || 0;
    // Exclude this player's own club from the opponent sample when other clubs exist
    const otherVotes = Math.max(0, tierRec.votes - selfClubVotes);
    const otherGames =
      selfClubVotes > 0 && tierRec.games > 1
        ? tierRec.games - 1
        : tierRec.games;

    // Empirical Bayes smoothing (prior weight = 3 games at league average) so small samples don't explode
    const priorW = 3;
    const simOppAvg =
      (otherVotes + priorW * baseTierAvg) / (Math.max(0, otherGames) + priorW);
    const oppConcededVpg =
      (os.concededVotes + priorW * 3.0) / (os.games + priorW);

    // Combine similar-player archetype ratio (65%) + overall team concession ratio (35%)
    const simRatio = simOppAvg / baseTierAvg;
    const overallRatio = oppConcededVpg / 3.0;
    const matchupFactor = clamp(0.65 * simRatio + 0.35 * overallRatio, 0.68, 1.42);

    return {
      simOppAvg: round2(simOppAvg),
      oppConcededVpg: round2(oppConcededVpg),
      matchupFactor: round2(matchupFactor),
      sampleGames: otherGames,
    };
  };

  // 3. Build Opponent Vulnerability Board (how much each club concedes to opposing #1 Alphas)
  const oppVulnerability = Object.keys(CONFIG.CLUBS)
    .map((opp) => {
      const os = oppStats[opp];
      const games = os?.games || 0;
      const concededVpg = games > 0 ? round2(os.concededVotes / games) : 0;
      const alphaVpg =
        games > 0 ? round2(os.tier.alpha.votes / games) : 0;
      const secVpg =
        games > 0 ? round2(os.tier.secondary.votes / games) : 0;
      const mult = getSimilarMatchupProfile(opp, "alpha", "").matchupFactor;
      return {
        club: opp,
        name: clubName(opp),
        games,
        concededVpg,
        alphaVpg,
        secVpg,
        alphaMult: mult,
        tag:
          mult >= 1.12
            ? "Prime Target"
            : mult <= 0.88
            ? "Lockdown"
            : "Neutral",
        tone: mult >= 1.12 ? "ok" : mult <= 0.88 ? "err" : "no",
      };
    })
    .sort((a, b) => b.alphaVpg - a.alphaVpg || b.concededVpg - a.concededVpg);

  // 4. Extrapolate Final Totals for top 45 contenders
  const topCandidates = standings.list.slice(0, 45);
  const projectedPlayers = topCandidates.map((rec) => {
    const club = rec.c;
    const tier = playerTier[rec.p] || "depth";
    const cf = clubFormMap[club] || {
      games: cutoffR,
      seasonVpg: 3.0,
      recentVpg: 3.0,
      teamFactor: 1.0,
    };
    const gamesPlayed = Math.max(1, cf.games);
    const seasonVpg = rec.tot / gamesPlayed;

    // Last-5 recent form rate
    let recentVotes = 0;
    for (let r = recentWindowStart; r <= cutoffR; r += 1) {
      recentVotes += Number(rec.rnd[r]) || 0;
    }
    const recentG = Math.max(1, clubStats[club]?.recentGames || Math.min(5, cutoffR));
    const recentVpg = recentVotes / recentG;

    // Gentle shrinkage toward tier mean when gamesPlayed is small (< 6 rounds)
    const shrinkWeight = Math.min(1, gamesPlayed / 6);
    const tierPrior =
      tier === "alpha" ? 0.95 : tier === "secondary" ? 0.55 : 0.3;
    const rawBlended =
      cutoffR >= 5 ? 0.62 * seasonVpg + 0.38 * recentVpg : seasonVpg;
    const playerBaseVpg =
      shrinkWeight * rawBlended + (1 - shrinkWeight) * tierPrior;

    // Player-specific subtle Home/Away edge (heavily smoothed so it stays realistic ±8%)
    const ha = homeAwayStats[rec.p] || { hV: 0, aV: 0 };
    const cha = clubHomeAwayGames[club] || { hG: 1, aG: 1 };
    const hRate = (ha.hV + 2 * seasonVpg) / (cha.hG + 2);
    const aRate = (ha.aV + 2 * seasonVpg) / (cha.aG + 2);
    const homeEdge =
      seasonVpg > 0.2 ? clamp(hRate / seasonVpg, 0.9, 1.12) : 1.04;
    const awayEdge =
      seasonVpg > 0.2 ? clamp(aRate / seasonVpg, 0.88, 1.08) : 0.96;

    // Project every remaining fixture match-by-match (accounting for tracked injuries)
    const injRec = injuries?.[rec.p] || null;
    const injGamesOut = Math.max(0, Number(injRec?.gamesOut) || 0);
    const remGames = remainingByClub[club] || [];
    const remainingSchedule = remGames.map((fix, idx) => {
      const mp = getSimilarMatchupProfile(fix.opp, tier, club);
      const haMult = fix.isHome ? homeEdge : awayEdge;
      const isOutInjured = idx < injGamesOut;
      const expV = isOutInjured
        ? 0
        : clamp(
            playerBaseVpg * cf.teamFactor * mp.matchupFactor * haMult,
            0,
            2.75
          );
      return {
        ...fix,
        oppName: clubName(fix.opp),
        expV: round2(expV),
        injuredOut: isOutInjured,
        matchupFactor: mp.matchupFactor,
        simOppAvg: mp.simOppAvg,
        oppConcededVpg: mp.oppConcededVpg,
        haMult: round2(haMult),
      };
    });

    const injuredOutCount = Math.min(injGamesOut, remainingSchedule.length);
    const activeRemainingCount = Math.max(
      0,
      remainingSchedule.length - injuredOutCount
    );
    const projRemaining = remainingSchedule.reduce((s, g) => s + g.expV, 0);
    const projFinal = round1(rec.tot + projRemaining);
    const naivePace = round1(calcProjectedPace(rec.tot, cutoffR));
    const vsPaceDelta = round1(projFinal - naivePace);

    const avgMatchupMult =
      remainingSchedule.length > 0
        ? round2(
            remainingSchedule.reduce((s, g) => s + g.matchupFactor, 0) /
              remainingSchedule.length
          )
        : 1.0;

    // Realistic 80% uncertainty band scales with sqrt(active remaining games) & player rate
    const sigma = Math.sqrt(
      remainingSchedule.reduce(
        (s, g) =>
          g.injuredOut
            ? s
            : s + Math.max(0.18, g.expV * (2.6 - Math.min(2.2, g.expV)) * 0.65),
        0
      )
    );
    const lowRange = round1(Math.max(rec.tot, projFinal - 1.25 * sigma));
    const highRange = round1(
      Math.min(rec.tot + activeRemainingCount * 3, projFinal + 1.25 * sigma)
    );

    let sosLabel = "Balanced";
    let sosTone = "no";
    if (remainingSchedule.length === 0) {
      sosLabel = "Final";
      sosTone = "info";
    } else if (avgMatchupMult >= 1.06) {
      sosLabel = "Easy Run";
      sosTone = "ok";
    } else if (avgMatchupMult <= 0.94) {
      sosLabel = "Tough Run";
      sosTone = "err";
    }

    return {
      p: rec.p,
      c: club,
      clubName: clubName(club),
      tier,
      tierLabel:
        tier === "alpha"
          ? "#1 Star"
          : tier === "secondary"
          ? "#2–3 Core"
          : "Role",
      ineligible: Boolean(ineligible?.[rec.p]),
      injuredOutCount,
      injuryNote: injRec?.note || "",
      currentVotes: round1(rec.tot),
      gamesPlayed,
      remainingCount: activeRemainingCount,
      projRemaining: round1(projRemaining),
      projFinal,
      lowRange,
      highRange,
      naivePace,
      vsPaceDelta,
      actualFinal:
        actualLastR > cutoffR && actualFinalMap[rec.p] != null
          ? round1(actualFinalMap[rec.p])
          : null,
      seasonVpg: round2(seasonVpg),
      recentVpg: round2(recentVpg),
      playerBaseVpg: round2(playerBaseVpg),
      teamSeasonVpg: cf.seasonVpg,
      teamRecentVpg: cf.recentVpg,
      teamFactor: cf.teamFactor,
      avgMatchupMult,
      sosLabel,
      sosTone,
      sigma: round2(sigma),
      remainingSchedule,
      winProb: 0,
      top3Prob: 0,
      top5Prob: 0,
    };
  });

  // Sort by projected final total
  projectedPlayers.sort(
    (a, b) => b.projFinal - a.projFinal || b.currentVotes - a.currentVotes
  );

  // 5. Fast deterministic Monte Carlo (600 trials) for Win%, Top-3%, Top-5%
  const SIMS = 600;
  const rng = makeRng(202700 + cutoffR * 31 + projectedPlayers.length * 7);
  const simPool = projectedPlayers.slice(0, 28);
  const winCounts = {};
  const top3Counts = {};
  const top5Counts = {};
  simPool.forEach((pl) => {
    winCounts[pl.p] = 0;
    top3Counts[pl.p] = 0;
    top5Counts[pl.p] = 0;
  });

  // Box-Muller normal sample
  const randNorm = () => {
    const u1 = Math.max(1e-7, rng());
    const u2 = rng();
    return Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2);
  };

  for (let s = 0; s < SIMS; s += 1) {
    const scored = simPool.map((pl) => {
      const noise = pl.sigma > 0 ? randNorm() * pl.sigma : 0;
      const simTot = clamp(
        pl.projFinal + noise,
        pl.currentVotes,
        pl.currentVotes + pl.remainingCount * 3
      );
      return { p: pl.p, ineligible: pl.ineligible, simTot };
    });
    const eligSorted = scored
      .filter((x) => !x.ineligible)
      .sort((a, b) => b.simTot - a.simTot);
    if (eligSorted[0]) winCounts[eligSorted[0].p] += 1;
    eligSorted.slice(0, 3).forEach((x) => {
      top3Counts[x.p] += 1;
    });
    eligSorted.slice(0, 5).forEach((x) => {
      top5Counts[x.p] += 1;
    });
  }

  projectedPlayers.forEach((pl) => {
    if (pl.ineligible) {
      pl.winProb = 0;
      pl.top3Prob = 0;
      pl.top5Prob = 0;
    } else if (winCounts[pl.p] != null) {
      pl.winProb = round1((winCounts[pl.p] / SIMS) * 100);
      pl.top3Prob = round1((top3Counts[pl.p] / SIMS) * 100);
      pl.top5Prob = round1((top5Counts[pl.p] / SIMS) * 100);
    }
  });

  // Summary highlights
  const contenders = projectedPlayers.slice(0, 22);
  const easiestRun = [...contenders]
    .filter((p) => p.remainingCount > 0)
    .sort((a, b) => b.avgMatchupMult - a.avgMatchupMult)
    .slice(0, 6);
  const toughestRun = [...contenders]
    .filter((p) => p.remainingCount > 0)
    .sort((a, b) => a.avgMatchupMult - b.avgMatchupMult)
    .slice(0, 6);
  const topUpgrades = [...contenders]
    .filter((p) => p.remainingCount > 0 && p.vsPaceDelta > 0)
    .sort((a, b) => b.vsPaceDelta - a.vsPaceDelta)
    .slice(0, 6);

  return {
    ready: true,
    actualLastR,
    cutoffR,
    isBacktest: cutoffR < actualLastR,
    remainingRoundsCount: Math.max(0, 24 - cutoffR),
    players: projectedPlayers,
    projectedWinner: projectedPlayers.find((p) => !p.ineligible) || projectedPlayers[0] || null,
    oppVulnerability,
    easiestRun,
    toughestRun,
    topUpgrades,
    actualFinalMap,
  };
}
