import { CONFIG, clubName } from "../data/config";
import { FIXTURES } from "../data/fixtures";
import { getVenueContext } from "./venueIntel";

function clamp(v, lo, hi) {
  return Math.max(lo, Math.min(hi, v));
}

function round1(n) {
  return Math.round(n * 10) / 10;
}

const FIXTURE_BY_ID = {};
FIXTURES.forEach((m) => {
  FIXTURE_BY_ID[m.id] = m;
});

/**
 * Build match-level environment context for the FotMob-style 0–100 Brownlow Rating:
 *  - goalScarcityMult: boosts goals in low-scoring slogs (e.g. 55–48) & dampens junk-time shootouts
 *  - clutchMult: amplifies contested impact & goals in close games (<= 18 pts), dampens 55+ blowouts
 *  - paceMult: adjusts disposal value for wet/low-possession vs fast dry-deck matches
 *  - teamGoals / match top marks: enables team scoring-share and on-ground dominance bonuses
 */
export function buildMatchRatingContext(matchStat) {
  const players = Array.isArray(matchStat?.players) ? matchStat.players : [];
  const hClub = matchStat?.home_club || "";
  const aClub = matchStat?.away_club || "";
  const hPts = Number(matchStat?.home_pts) || 0;
  const aPts = Number(matchStat?.away_pts) || 0;
  const totalMatchPts = hPts + aPts;
  const hasScore = totalMatchPts > 0;
  const winnerClub = hPts > aPts ? hClub : aPts > hPts ? aClub : null;
  const margin = Math.abs(hPts - aPts);

  const goalScarcityMult = hasScore
    ? clamp(168 / Math.max(85, totalMatchPts), 0.78, 1.48)
    : 1.0;

  const clutchMult = !hasScore
    ? 1.0
    : margin <= 12
    ? 1.12
    : margin <= 24
    ? 1.06
    : margin >= 60
    ? 0.92
    : margin >= 42
    ? 0.96
    : 1.0;

  let totalDisposals = 0;
  const teamGoals = {};
  const diList = [];
  const glList = [];

  players.forEach((pl) => {
    const ki = Number(pl.ki) || 0;
    const hb = Number(pl.hb) || 0;
    const di = Number(pl.di) || ki + hb;
    const gl = Number(pl.gl) || 0;
    totalDisposals += di;
    if (pl.c) teamGoals[pl.c] = (teamGoals[pl.c] || 0) + gl;
    diList.push(di);
    glList.push(gl);
  });

  diList.sort((a, b) => b - a);
  glList.sort((a, b) => b - a);

  const activeCount = Math.max(1, players.length);
  const avgDiPerPlayer = totalDisposals / activeCount;
  const paceMult =
    players.length >= 20
      ? clamp(16.2 / Math.max(10.5, avgDiPerPlayer), 0.86, 1.24)
      : 1.0;

  return {
    hClub,
    aClub,
    hPts,
    aPts,
    totalMatchPts,
    hasScore,
    winnerClub,
    margin,
    goalScarcityMult,
    clutchMult,
    paceMult,
    teamGoals,
    topDi: diList[0] || 0,
    secondDi: diList[1] || 0,
    topGl: glList[0] || 0,
    secondGl: glList[1] || 0,
  };
}

export function getBrownlowRatingTier(rating) {
  if (rating >= 85) return "elite";
  if (rating >= 74) return "strong";
  if (rating >= 58) return "solid";
  if (rating >= 40) return "quiet";
  return "low";
}

export const ROLE_LABELS = {
  M: "Midfielder",
  K: "Key Forward",
  S: "Small/Med Fwd",
  R: "Ruck",
  D: "Defender",
};

/**
 * Lightweight single-game AFL role inference for 2027 synced box scores.
 */
export function inferSingleGameRole(pl) {
  if (!pl) return "M";
  const ho = Number(pl.ho) || 0;
  const cl = Number(pl.cl) || 0;
  const gl = Number(pl.gl) || 0;
  const di = Number(pl.di) || (Number(pl.ki) || 0) + (Number(pl.hb) || 0);
  const mk = Number(pl.mk) || 0;
  const if50 = Number(pl.if50) || 0;
  const reb = Number(pl.rb) || Number(pl.reb) || 0;

  if (ho >= 12) return "R";
  if (reb >= 4 && gl === 0 && cl <= 2) return "D";
  if (gl >= 3 && cl <= 2 && di < 22) return mk >= 5 ? "K" : "S";
  if (cl >= 3 || di >= 23) return "M";
  if (gl >= 2 && cl <= 1) return mk >= 5 ? "K" : "S";
  if (if50 <= 1 && gl === 0 && cl <= 1 && mk >= 4) return "D";
  if (gl >= 1 && if50 >= 2 && cl <= 1) return "S";
  return cl >= 2 ? "M" : "D";
}

/**
 * #4 Match Team BL Dominance & #1 vs #2 Separation calculator for MatchStatsModal.
 */
export function calcMatchTeamDominance(matchStat) {
  if (!matchStat || !Array.isArray(matchStat.players) || !matchStat.players.length) {
    return null;
  }
  const ctx = buildMatchRatingContext(matchStat);
  const hClub = matchStat.home_club || "";
  const aClub = matchStat.away_club || "";
  const scored = matchStat.players
    .filter((pl) => pl?.p)
    .map((pl) => ({
      p: pl.p,
      c: pl.c || hClub,
      bl: calcBrownlowRating100(pl, ctx),
    }))
    .sort((a, b) => b.bl.exact - a.bl.exact);

  if (!scored.length) return null;

  const teamAgg = (club) => {
    const vals = scored
      .filter((x) => x.c === club)
      .map((x) => x.bl.exact)
      .sort((a, b) => b - a);
    if (!vals.length) return { agg: 0, top5: 0, squad: 0, elite: 0, tier: "low" };
    const top5 = vals.slice(0, 5).reduce((s, v) => s + v, 0) / Math.min(5, vals.length);
    const top8 = vals.slice(0, 8).reduce((s, v) => s + v, 0) / Math.min(8, vals.length);
    const squad = vals.reduce((s, v) => s + v, 0) / vals.length;
    const agg = Math.round(top5 * 0.55 + top8 * 0.25 + squad * 0.2);
    const elite = vals.filter((v) => Math.round(v) >= 85).length;
    return {
      agg,
      top5: round1(top5),
      squad: round1(squad),
      elite,
      tier: getBrownlowRatingTier(agg),
    };
  };

  const home = teamAgg(hClub);
  const away = teamAgg(aClub);
  const top1 = scored[0] || null;
  const top2 = scored[1] || null;
  const top3 = scored[2] || null;
  const gap12 = top1 && top2 ? round1(top1.bl.exact - top2.bl.exact) : 0;

  let sepLabel = "Tight Toss-Up";
  let sepTone = "warn";
  if (gap12 >= 5.5) {
    sepLabel = "Runaway 3v BOG";
    sepTone = "ok";
  } else if (gap12 >= 2.5) {
    sepLabel = "Clear #1 Edge";
    sepTone = "info";
  }

  return {
    homeClub: hClub,
    awayClub: aClub,
    home,
    away,
    top1,
    top2,
    top3,
    gap12,
    sepLabel,
    sepTone,
  };
}

/**
 * FotMob-style 0–100 Brownlow Match Rating for a single player in a specific match.
 * 100 = near-perfect historic performance; typical 3-vote BOG lands around 85–91;
 * solid role game around 55–65; quiet/sub game below 40.
 */
export function calcBrownlowRating100(pl, ctx) {
  if (!pl) {
    return {
      rating: 0,
      exact: 0,
      tier: "low",
      breakdown: "No stats recorded",
    };
  }

  const ki = Number(pl.ki) || 0;
  const hb = Number(pl.hb) || 0;
  const di = Number(pl.di) || ki + hb;
  const tk = Number(pl.tk) || 0;
  const gl = Number(pl.gl) || 0;
  const bh = Number(pl.bh) || 0;
  const mk = Number(pl.mk) || 0;
  const cl = Number(pl.cl) || 0;
  const cp = Number(pl.cp) || 0;
  const ho = Number(pl.ho) || 0;
  const if50 = Number(pl.if50) || 0;
  const ga = Number(pl.ga) || 0;

  const hasAnyStat =
    di > 0 || tk > 0 || gl > 0 || bh > 0 || mk > 0 || cl > 0 || ho > 0;
  if (!hasAnyStat) {
    return {
      rating: 0,
      exact: 0,
      tier: "low",
      breakdown: "0 stats recorded",
    };
  }

  const goalMult = (ctx?.goalScarcityMult ?? 1) * (ctx?.clutchMult ?? 1);
  const paceMult = ctx?.paceMult ?? 1;
  const pressureMult =
    ctx?.hasScore && ctx.totalMatchPts < 140
      ? 1.12
      : ctx?.clutchMult > 1.05
      ? 1.06
      : 1.0;

  // 1. Ball-winning & kick quality
  const effectiveKi = ki <= 24 ? ki : 24 + (ki - 24) * 0.72;
  const effectiveHb = hb <= 20 ? hb : 20 + (hb - 20) * 0.65;
  const eyeCatchVol = di >= 28 ? Math.min(8.5, (di - 27) * 0.52) : 0;
  const possessionPts =
    (effectiveKi * 1.18 + effectiveHb * 0.76 + eyeCatchVol) * paceMult;

  // 2. Scoreboard impact
  const bagBonus =
    (gl >= 7 ? 15 : gl >= 6 ? 11.5 : gl >= 5 ? 8 : gl >= 4 ? 4.2 : 0) *
    (ctx?.goalScarcityMult ?? 1);
  const clubGoals = Math.max(1, ctx?.teamGoals?.[pl.c] || 0);
  const goalSharePts =
    gl >= 2 && clubGoals > 0
      ? Math.min(7.5, (gl / clubGoals) * 14.5 * (ctx?.goalScarcityMult ?? 1))
      : 0;
  const wastePenalty = Math.max(0, bh - gl - 2) * 0.75;
  const scoringPts = Math.max(
    0,
    gl * 5.5 * goalMult + bh * 0.42 + bagBonus + goalSharePts - wastePenalty
  );

  // 3. Inside / contested engine & defensive pressure
  const insidePts =
    cl * 2.05 * (ctx?.clutchMult ?? 1) +
    cp * 0.95 +
    tk * 1.55 * pressureMult;

  // 4. Aerial, forward-entry, playmaking & ruck dominance
  const ruckPts = Math.min(11, ho * 0.27);
  const linkPts =
    mk * 0.52 +
    if50 * 0.62 +
    ga * 1.35 * (ctx?.goalScarcityMult ?? 1) +
    ruckPts;

  // 5. On-ground standout separation
  let standoutPts = 0;
  if (di >= 24 && di === ctx?.topDi && di - (ctx?.secondDi || 0) >= 3) {
    standoutPts += Math.min(3.5, (di - ctx.secondDi) * 0.55);
  }
  if (gl >= 3 && gl === ctx?.topGl && gl - (ctx?.secondGl || 0) >= 2) {
    standoutPts += Math.min(3.5, (gl - ctx.secondGl) * 1.15);
  }

  const rawImpact =
    possessionPts + scoringPts + insidePts + linkPts + standoutPts;

  // 6. Game result & winning-team weighting
  const isWinner = Boolean(ctx?.winnerClub && pl.c === ctx.winnerClub);
  const isLoser = Boolean(ctx?.winnerClub && pl.c !== ctx.winnerClub);
  const involvementScale = clamp(rawImpact / 36, 0.2, 1.0);
  const margin = ctx?.margin || 0;

  let resultAdj = 0;
  if (isWinner) {
    const winBonus =
      margin <= 18
        ? 8.2
        : margin <= 42
        ? 7.2
        : Math.max(4.8, 7.2 - (margin - 42) * 0.04);
    resultAdj = winBonus * involvementScale;
  } else if (isLoser) {
    const lossPen = clamp(1.4 + margin * 0.085, 1.4, 6.8);
    resultAdj = -lossPen * involvementScale;
  }

  const effectiveScore = Math.max(0, rawImpact + resultAdj);

  const exact = clamp(
    100 * (1 - Math.exp(-Math.pow(effectiveScore / 52, 1.08))),
    0,
    100
  );
  const rating = Math.round(exact);
  const tier = getBrownlowRatingTier(rating);

  const parts = [];
  parts.push(`On-field ${round1(rawImpact)}`);
  if (gl > 0 && ctx?.hasScore) {
    if (ctx.goalScarcityMult >= 1.15) {
      parts.push(`Low-scoring goal boost ×${ctx.goalScarcityMult.toFixed(2)}`);
    } else if (ctx.goalScarcityMult <= 0.88) {
      parts.push(`High-scoring game ×${ctx.goalScarcityMult.toFixed(2)}`);
    }
  }
  if (ctx?.clutchMult >= 1.06) {
    parts.push(`Close-game clutch ×${ctx.clutchMult.toFixed(2)}`);
  }
  if (isWinner) parts.push(`Win +${round1(resultAdj)}`);
  else if (isLoser) parts.push(`Loss ${round1(resultAdj)}`);

  return {
    rating,
    exact: round1(exact),
    tier,
    breakdown: parts.join(" · "),
  };
}

function calcMatchConsensusVotesForPlayer(predictions, matchId) {
  const map = {};
  if (!predictions || !matchId) return { map, hasVotes: false };

  const activeUsers = CONFIG.USERS.filter((u) => {
    const e = predictions?.[u]?.[matchId];
    return e && e.ok && e.v3 && e.v2 && e.v1;
  });
  const aflEntry = predictions?.[CONFIG.AFL]?.[matchId];
  const hasAfl = Boolean(
    aflEntry && aflEntry.ok && aflEntry.v3 && aflEntry.v2 && aflEntry.v1
  );
  if (!activeUsers.length && !hasAfl) return { map, hasVotes: false };

  const userW = activeUsers.length
    ? hasAfl
      ? (1 - CONFIG.AFL_WEIGHT) / activeUsers.length
      : 1 / activeUsers.length
    : 0;
  const aflW = hasAfl ? (activeUsers.length ? CONFIG.AFL_WEIGHT : 1) : 0;

  const add = (p, pts, w) => {
    if (!p || w <= 0) return;
    map[p] = (map[p] || 0) + pts * w;
  };

  activeUsers.forEach((u) => {
    const e = predictions[u][matchId];
    add(e.v3, 3, userW);
    add(e.v2, 2, userW);
    add(e.v1, 1, userW);
  });
  if (hasAfl) {
    add(aflEntry.v3, 3, aflW);
    add(aflEntry.v2, 2, aflW);
    add(aflEntry.v1, 1, aflW);
  }

  return { map, hasVotes: true };
}

/**
 * Aggregate FotMob-style 0–100 Brownlow Match Ratings across all synced matches of the season:
 *  - Season Performances Leaderboard (every player-game ranked 0–100)
 *  - Per-Player Season Rating Profiles (avg, peak, elite count, match log)
 *  - Per-Club Aggregated Brownlow Ratings (club rating 0–100, avg player BL, top-5 stars BL, elite count)
 */
export function buildSeasonBrownlowRatings(matchStats = {}, predictions = {}) {
  const performances = [];
  const playerBuckets = {};
  const clubGameBuckets = {};
  const radarSources = ["Consensus", ...CONFIG.USERS];
  const radarBuckets = {};
  radarSources.forEach((src) => {
    radarBuckets[src] = {};
  });

  let syncedMatchesCount = 0;
  let summaryOnlyCount = 0;

  const entries = Object.entries(matchStats || {});
  entries.forEach(([matchId, ms]) => {
    if (!ms) return;
    const players = Array.isArray(ms.players) ? ms.players : [];
    if (players.length === 0) {
      if (ms._summaryOnly) summaryOnlyCount += 1;
      return;
    }

    syncedMatchesCount += 1;
    const fixture = FIXTURE_BY_ID[matchId] || {
      id: matchId,
      r: Number(ms.round) || 1,
      h: ms.home_club || "",
      a: ms.away_club || "",
      v: ms.venue || "",
    };
    const ctx = buildMatchRatingContext(ms);
    const venueCtx = getVenueContext(fixture);
    const { map: voteMap, hasVotes: matchHasVotes } =
      calcMatchConsensusVotesForPlayer(predictions, matchId);

    const perClubThisGame = {};
    const gamePerfs = [];

    players.forEach((pl) => {
      if (!pl?.p) return;
      const bl = calcBrownlowRating100(pl, ctx);
      const club = pl.c || fixture.h;
      const opp = club === fixture.h ? fixture.a : fixture.h;
      const isHome = club === fixture.h;
      const isWinner = ctx.winnerClub ? club === ctx.winnerClub : false;
      const isLoser = ctx.winnerClub ? club !== ctx.winnerClub : false;
      const ki = Number(pl.ki) || 0;
      const hb = Number(pl.hb) || 0;
      const di = Number(pl.di) || ki + hb;
      const tk = Number(pl.tk) || 0;
      const gl = Number(pl.gl) || 0;
      const bh = Number(pl.bh) || 0;
      const cl = Number(pl.cl) || 0;
      const mk = Number(pl.mk) || 0;
      const cp = Number(pl.cp) || 0;
      const role = inferSingleGameRole(pl);

      const consensusVotes = round1(voteMap[pl.p] || 0);
      const isSnub = matchHasVotes && bl.rating >= 78 && consensusVotes === 0;

      const perf = {
        id: `${matchId}_${pl.p}`,
        matchId,
        match: fixture,
        round: fixture.r,
        player: pl.p,
        club,
        opp,
        isHome,
        venue: ms.venue || fixture.v || "",
        venueCtx,
        isWinner,
        isLoser,
        margin: ctx.margin,
        totalMatchPts: ctx.totalMatchPts,
        scoreText:
          ctx.hasScore
            ? `${fixture.h} ${ctx.hPts}–${ctx.aPts} ${fixture.a}`
            : `${fixture.h} vs ${fixture.a}`,
        rating: bl.rating,
        ratingExact: bl.exact,
        tier: bl.tier,
        breakdown: bl.breakdown,
        role,
        roleLabel: ROLE_LABELS[role] || "Midfielder",
        di,
        ki,
        hb,
        tk,
        gl,
        bh,
        cl,
        mk,
        cp,
        matchHasVotes,
        consensusVotes,
        isSnub,
      };

      performances.push(perf);
      gamePerfs.push(perf);

      if (!playerBuckets[pl.p]) {
        playerBuckets[pl.p] = {
          player: pl.p,
          club,
          performances: [],
        };
      }
      playerBuckets[pl.p].club = club;
      playerBuckets[pl.p].performances.push(perf);

      if (!perClubThisGame[club]) perClubThisGame[club] = [];
      perClubThisGame[club].push(perf);
    });

    // Feed #2 Crew vs BL Model "Snub & Overrated" Radar for this match
    const sortedGame = [...gamePerfs].sort(
      (a, b) => b.ratingExact - a.ratingExact || b.di - a.di
    );
    const modelVoteMap = {};
    sortedGame.slice(0, 3).forEach((gp, idx) => {
      modelVoteMap[gp.player] = 3 - idx;
    });

    const recordRadar = (source, sourceVoteMap) => {
      sortedGame.forEach((gp) => {
        const modV = modelVoteMap[gp.player] || 0;
        const actV = sourceVoteMap[gp.player] || 0;
        const isSnubGame = gp.rating >= 78 && actV === 0;
        if (modV === 0 && actV === 0 && !isSnubGame) return;
        const b = radarBuckets[source];
        if (!b[gp.player]) {
          b[gp.player] = {
            player: gp.player,
            club: gp.club,
            games: 0,
            modelVotes: 0,
            actualVotes: 0,
            snubs78: 0,
            ratingSum: 0,
          };
        }
        b[gp.player].club = gp.club;
        b[gp.player].games += 1;
        b[gp.player].modelVotes += modV;
        b[gp.player].actualVotes += actV;
        b[gp.player].ratingSum += gp.ratingExact;
        if (isSnubGame) b[gp.player].snubs78 += 1;
      });
    };

    if (matchHasVotes) {
      recordRadar("Consensus", voteMap);
    }
    CONFIG.USERS.forEach((u) => {
      const e = predictions?.[u]?.[matchId];
      if (!e || !e.ok || !e.v3 || !e.v2 || !e.v1) return;
      recordRadar(u, { [e.v3]: 3, [e.v2]: 2, [e.v1]: 1 });
    });

    // Aggregate each club's match-level Brownlow performance
    Object.entries(perClubThisGame).forEach(([club, list]) => {
      const sorted = [...list].sort((a, b) => b.ratingExact - a.ratingExact);
      const activeList = sorted.filter((x) => x.rating > 0);
      const avgAll =
        activeList.length > 0
          ? activeList.reduce((s, x) => s + x.ratingExact, 0) / activeList.length
          : 0;
      const top5 = sorted.slice(0, 5);
      const top5Avg =
        top5.length > 0
          ? top5.reduce((s, x) => s + x.ratingExact, 0) / top5.length
          : 0;
      const top8 = sorted.slice(0, 8);
      const top8Avg =
        top8.length > 0
          ? top8.reduce((s, x) => s + x.ratingExact, 0) / top8.length
          : 0;

      // Club Aggregated Match BL Rating: blends star power (top 5, 55%), core (top 8, 25%) & full-22 depth (20%)
      const clubMatchRating = clamp(
        top5Avg * 0.55 + top8Avg * 0.25 + avgAll * 0.2,
        0,
        100
      );

      if (!clubGameBuckets[club]) {
        clubGameBuckets[club] = {
          club,
          games: [],
          allPerfs: [],
        };
      }
      clubGameBuckets[club].games.push({
        matchId,
        round: fixture.r,
        opp: club === fixture.h ? fixture.a : fixture.h,
        isWinner: ctx.winnerClub ? club === ctx.winnerClub : false,
        clubMatchRating: round1(clubMatchRating),
        avgAll: round1(avgAll),
        top5Avg: round1(top5Avg),
        bestPerf: sorted[0] || null,
      });
      clubGameBuckets[club].allPerfs.push(...activeList);
    });
  });

  // Sort all season performances highest-to-lowest
  performances.sort(
    (a, b) =>
      b.ratingExact - a.ratingExact ||
      b.consensusVotes - a.consensusVotes ||
      b.di - a.di ||
      b.gl - a.gl
  );

  // Build per-player profiles
  const byPlayer = {};
  const playerLeaderboard = Object.values(playerBuckets)
    .map((bucket) => {
      const perfsByRound = [...bucket.performances].sort(
        (a, b) => a.round - b.round
      );
      const perfsByBest = [...bucket.performances].sort(
        (a, b) => b.ratingExact - a.ratingExact
      );
      const games = perfsByRound.length;
      const sumExact = perfsByRound.reduce((s, x) => s + x.ratingExact, 0);
      const avgExact = games > 0 ? sumExact / games : 0;
      const avgRating = Math.round(avgExact);
      const peakMatch = perfsByBest[0] || null;
      const peakRating = peakMatch?.rating || 0;
      const lowRating =
        perfsByBest[perfsByBest.length - 1]?.rating ?? 0;
      const eliteCount = perfsByRound.filter((x) => x.rating >= 85).length;
      const strongCount = perfsByRound.filter((x) => x.rating >= 74).length;
      const totalConsensusVotes = round1(
        perfsByRound.reduce((s, x) => s + x.consensusVotes, 0)
      );
      const avgDi = round1(
        perfsByRound.reduce((s, x) => s + x.di, 0) / Math.max(1, games)
      );
      const totalGoals = perfsByRound.reduce((s, x) => s + x.gl, 0);
      // Most common role across synced games
      const roleCounts = {};
      perfsByRound.forEach((x) => {
        roleCounts[x.role] = (roleCounts[x.role] || 0) + 1;
      });
      const role =
        Object.entries(roleCounts).sort((a, b) => b[1] - a[1])[0]?.[0] || "M";

      const rec = {
        player: bucket.player,
        club: bucket.club,
        role,
        roleLabel: ROLE_LABELS[role] || "Midfielder",
        games,
        avgRating,
        avgExact: round1(avgExact),
        avgTier: getBrownlowRatingTier(avgRating),
        peakRating,
        peakTier: getBrownlowRatingTier(peakRating),
        peakMatch,
        lowRating,
        eliteCount,
        strongCount,
        totalConsensusVotes,
        avgDi,
        totalGoals,
        performances: perfsByRound,
        bestPerformances: perfsByBest,
      };
      byPlayer[bucket.player] = rec;
      return rec;
    })
    .sort(
      (a, b) =>
        b.avgExact - a.avgExact ||
        b.peakRating - a.peakRating ||
        b.games - a.games
    );

  // Build per-club aggregated Brownlow ratings
  const byClub = {};
  const clubLeaderboard = Object.values(clubGameBuckets)
    .map((bucket) => {
      const games = bucket.games.length;
      const aggExact =
        bucket.games.reduce((s, g) => s + g.clubMatchRating, 0) /
        Math.max(1, games);
      const avgPlayerExact =
        bucket.allPerfs.reduce((s, p) => s + p.ratingExact, 0) /
        Math.max(1, bucket.allPerfs.length);
      const top5Exact =
        bucket.games.reduce((s, g) => s + g.top5Avg, 0) / Math.max(1, games);
      const eliteCount = bucket.allPerfs.filter((p) => p.rating >= 85).length;
      const strongCount = bucket.allPerfs.filter((p) => p.rating >= 74).length;
      const wins = bucket.games.filter((g) => g.isWinner).length;
      const bestPerf =
        [...bucket.allPerfs].sort((a, b) => b.ratingExact - a.ratingExact)[0] ||
        null;

      const aggClubRating = Math.round(aggExact);
      const avgPlayerRating = Math.round(avgPlayerExact);
      const top5AvgRating = Math.round(top5Exact);

      const rec = {
        club: bucket.club,
        name: clubName(bucket.club),
        games,
        wins,
        aggClubRating,
        aggExact: round1(aggExact),
        aggTier: getBrownlowRatingTier(aggClubRating),
        avgPlayerRating,
        avgPlayerExact: round1(avgPlayerExact),
        avgPlayerTier: getBrownlowRatingTier(avgPlayerRating),
        top5AvgRating,
        top5Exact: round1(top5Exact),
        eliteCount,
        strongCount,
        bestPerf,
        gameLog: [...bucket.games].sort((a, b) => a.round - b.round),
      };
      byClub[bucket.club] = rec;
      return rec;
    })
    .sort(
      (a, b) =>
        b.aggExact - a.aggExact ||
        b.eliteCount - a.eliteCount ||
        b.avgPlayerExact - a.avgPlayerExact
    );

  // Build #2 Snub & Overrated Radar by source
  const snubRadar = {};
  radarSources.forEach((src) => {
    const rows = Object.values(radarBuckets[src]).map((r) => {
      const modelVotes = round1(r.modelVotes);
      const actualVotes = round1(r.actualVotes);
      const diff = round1(actualVotes - modelVotes); // negative = snubbed, positive = over-voted
      return {
        player: r.player,
        club: r.club,
        games: r.games,
        modelVotes,
        actualVotes,
        diff,
        snubs78: r.snubs78,
        avgBL: Math.round(r.ratingSum / Math.max(1, r.games)),
      };
    });
    const underVoted = rows
      .filter((r) => r.diff <= -0.5 || r.snubs78 > 0)
      .sort((a, b) => a.diff - b.diff || b.snubs78 - a.snubs78)
      .slice(0, 15);
    const overVoted = rows
      .filter((r) => r.diff >= 0.5)
      .sort((a, b) => b.diff - a.diff || b.actualVotes - a.actualVotes)
      .slice(0, 15);
    snubRadar[src] = { underVoted, overVoted, hasData: rows.length > 0 };
  });

  return {
    hasData: syncedMatchesCount > 0,
    syncedMatchesCount,
    summaryOnlyCount,
    performances,
    byPlayer,
    playerLeaderboard,
    byClub,
    clubLeaderboard,
    snubRadar,
  };
}
