import { clubName } from "../data/config";
import { getPlayerHistoricalProfile } from "./playerHistoryEngine";

function clamp(v, lo, hi) {
  return Math.max(lo, Math.min(hi, v));
}

function round1(n) {
  return Math.round(n * 10) / 10;
}

/**
 * Brownlow-calibrated on-field impact score for a single match box score.
 * Weights goals, contested ball, clearances, kicks, and tackles higher than raw fantasy points.
 */
export function calcBrownlowMatchScore(pl) {
  if (!pl) return 0;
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

  // Rucks get credit for dominant hitout counts, capped so disposals/goals still rule
  const ruckBoost = Math.min(12, ho * 0.28);
  // Goal-kicking forward bonus when kicking bags (4+ goals gets umpire attention)
  const bagBonus = gl >= 6 ? 12 : gl >= 5 ? 8 : gl >= 4 ? 4 : 0;

  const score =
    ki * 1.18 +
    hb * 0.82 +
    (di >= 30 ? (di - 29) * 0.65 : 0) +
    gl * 5.2 +
    bh * 0.55 +
    bagBonus +
    tk * 1.55 +
    cl * 2.0 +
    cp * 0.95 +
    mk * 0.55 +
    if50 * 0.55 +
    ga * 1.1 +
    ruckBoost;

  return round1(score);
}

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

  // Average AFL combined score is ~168 pts. Low-scoring slogs boost goal value up to +48%;
  // high-scoring shootouts moderate goal value down to -22%.
  const goalScarcityMult = hasScore
    ? clamp(168 / Math.max(85, totalMatchPts), 0.78, 1.48)
    : 1.0;

  // Close games intensify every goal & clearance; 55+ pt blowouts discount late junk-time stats.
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
  // Average AFL match averages ~16.2 disposals per player across 44–46 players.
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

/**
 * FotMob-style 0–100 Brownlow Match Rating for a single player in a specific match.
 * 100 = near-perfect historic performance; typical 3-vote BOG lands around 83–92;
 * solid role game around 52–65; quiet/sub game below 40.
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
    ctx?.hasScore && ctx.totalMatchPts < 140 ? 1.12 : ctx?.clutchMult > 1.05 ? 1.06 : 1.0;

  // 1. Ball-winning & kick quality (adjusted for game pace; mild diminishing returns past 40D)
  const effectiveKi = ki <= 24 ? ki : 24 + (ki - 24) * 0.72;
  const effectiveHb = hb <= 20 ? hb : 20 + (hb - 20) * 0.65;
  const eyeCatchVol =
    di >= 28 ? Math.min(8.5, (di - 27) * 0.52) : 0;
  const possessionPts = (effectiveKi * 1.18 + effectiveHb * 0.76 + eyeCatchVol) * paceMult;

  // 2. Scoreboard impact (low-scoring scarcity + clutch margin + team goal share + inaccuracy penalty)
  const bagBonus =
    (gl >= 7 ? 15 : gl >= 6 ? 11.5 : gl >= 5 ? 8 : gl >= 4 ? 4.2 : 0) *
    (ctx?.goalScarcityMult ?? 1);
  const clubGoals = Math.max(1, ctx?.teamGoals?.[pl.c] || 0);
  const goalSharePts =
    gl >= 2 && clubGoals > 0
      ? Math.min(7.5, (gl / clubGoals) * 14.5 * (ctx?.goalScarcityMult ?? 1))
      : 0;
  // Wasteful kicking (e.g. 0.5 or 1.6) slightly hurts match impact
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

  // 5. On-ground standout separation (clearly ahead of #2 on the ground in D or G)
  let standoutPts = 0;
  if (di >= 24 && di === ctx?.topDi && di - (ctx?.secondDi || 0) >= 3) {
    standoutPts += Math.min(3.5, (di - ctx.secondDi) * 0.55);
  }
  if (gl >= 3 && gl === ctx?.topGl && gl - (ctx?.secondGl || 0) >= 2) {
    standoutPts += Math.min(3.5, (gl - ctx.secondGl) * 1.15);
  }

  const rawImpact = possessionPts + scoringPts + insidePts + linkPts + standoutPts;

  // 6. Game result & winning-team weighting (scaled by player involvement so passengers don't get free boost)
  const isWinner = Boolean(ctx?.winnerClub && pl.c === ctx.winnerClub);
  const isLoser = Boolean(ctx?.winnerClub && pl.c !== ctx.winnerClub);
  const involvementScale = clamp(rawImpact / 36, 0.2, 1.0);
  const margin = ctx?.margin || 0;

  let resultAdj = 0;
  if (isWinner) {
    // Winning side gives stronger Brownlow boost, peaking in close-to-solid wins
    const winBonus =
      margin <= 18
        ? 8.2
        : margin <= 42
        ? 7.2
        : Math.max(4.8, 7.2 - (margin - 42) * 0.04);
    resultAdj = winBonus * involvementScale;
  } else if (isLoser) {
    // Narrow loss barely penalises a star; heavy thrashing drags match rating down
    const lossPen = clamp(1.4 + margin * 0.085, 1.4, 6.8);
    resultAdj = -lossPen * involvementScale;
  }

  const effectiveScore = Math.max(0, rawImpact + resultAdj);

  // Smooth FotMob-calibrated asymptotic curve -> 0..100
  // Solid game ~55–65; strong 1–2v game ~74–82; typical 3v BOG ~85–91; monster ~95; all-time ~98–100.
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

/**
 * Enrich all players in a synced match_stats record with FotMob-style 0–100 Brownlow Match Rating
 * and rank them highest-to-lowest.
 */
export function rankMatchPlayers(matchStat) {
  if (!matchStat || !Array.isArray(matchStat.players)) return [];
  const ctx = buildMatchRatingContext(matchStat);

  return matchStat.players
    .map((pl) => {
      const baseScore = calcBrownlowMatchScore(pl);
      const isWinner = ctx.winnerClub ? pl.c === ctx.winnerClub : false;
      const isLoser = ctx.winnerClub ? pl.c !== ctx.winnerClub : false;
      const bl = calcBrownlowRating100(pl, ctx);
      return {
        ...pl,
        isWinner,
        isLoser,
        baseScore,
        brownlowRating: bl.rating,
        brownlowRatingExact: bl.exact,
        ratingTier: bl.tier,
        ratingBreakdown: bl.breakdown,
        sortScore: bl.exact,
      };
    })
    .sort(
      (a, b) =>
        b.brownlowRatingExact - a.brownlowRatingExact ||
        b.baseScore - a.baseScore ||
        b.di - a.di ||
        b.gl - a.gl
    );
}

/**
 * Evaluate a 2-player Brownlow vote toss-up for slot 3, 2, or 1 using:
 *  1. Match Box Score Impact (D, K, H, T, G.B, CL, CP, M)
 *  2. Winning Team Advantage (with historical Losing-Side Magnet adjustment)
 *  3. Historical Umpire Love Index (2026 Official vs Crew Calibration)
 *  4. Career Pedigree & 3-Vote BOG Conversion Rate
 *  5. Venue & Opponent ("Bunny Club" / Home vs Away) History
 */
export function evaluateTossUp({
  playerA,
  playerB,
  slot = 3,
  matchStat,
  currentLastR = 0,
}) {
  if (!playerA || !playerB || !matchStat) return null;

  const hClub = matchStat.home_club;
  const aClub = matchStat.away_club;
  const hPts = Number(matchStat.home_pts) || 0;
  const aPts = Number(matchStat.away_pts) || 0;
  const winnerClub = hPts > aPts ? hClub : aPts > hPts ? aClub : null;
  const margin = Math.abs(hPts - aPts);
  const venue = matchStat.venue || "";

  const histA = getPlayerHistoricalProfile(playerA.p, currentLastR);
  const histB = getPlayerHistoricalProfile(playerB.p, currentLastR);

  const scoreA = calcBrownlowMatchScore(playerA);
  const scoreB = calcBrownlowMatchScore(playerB);

  // Slot-dependent weights (3v weights winning team & 3v BOG ceiling more heavily than 1v)
  const wMatch = slot === 3 ? 50 : slot === 2 ? 55 : 58;
  const wTeam = slot === 3 ? 22 : slot === 2 ? 14 : 8;
  const wUmpire = 10;
  const wPedigree = slot === 3 ? 12 : slot === 2 ? 9 : 6;
  const wContext = slot === 3 ? 6 : slot === 2 ? 8 : 8;

  // 1. Match Box Score Pillar (-1..+1 where + favors A, - favors B)
  const matchDiff = scoreA - scoreB;
  const matchNorm = clamp(matchDiff / 22, -1, 1);
  const ptsMatchA = wMatch * (0.5 + matchNorm * 0.5);
  const ptsMatchB = wMatch * (0.5 - matchNorm * 0.5);

  // 2. Winning Team Advantage Pillar
  const aWon = winnerClub ? playerA.c === winnerClub : false;
  const bWon = winnerClub ? playerB.c === winnerClub : false;
  let teamEdge = 0; // + favors A, - favors B
  let teamDetail = "Both players are on the same team (no win/loss edge)";
  if (aWon !== bWon && winnerClub) {
    const baseTeamEdge = clamp(0.42 + margin / 65, 0.42, 1.0);
    const loserHist = aWon ? histB : histA;
    const loserIsMagnet = Boolean(loserHist?.winLoss?.isLosingMagnet);
    const adjustedEdge = loserIsMagnet ? baseTeamEdge * 0.58 : baseTeamEdge;
    teamEdge = aWon ? adjustedEdge : -adjustedEdge;
    const winP = aWon ? playerA : playerB;
    const loseP = aWon ? playerB : playerA;
    teamDetail = loserIsMagnet
      ? `${winP.p} won (+${margin} pts), though ${loseP.p} is a proven Losing-Side Magnet (${loserHist.winLoss.lossPct}% of votes in losses)`
      : `${winP.p} played on the winning side (+${margin} pts) — umpires strongly favour winners for ${slot}v`;
  } else if (!winnerClub) {
    teamDetail = "Match ended in a draw (no winning-team edge)";
  }
  const ptsTeamA = wTeam * (0.5 + teamEdge * 0.5);
  const ptsTeamB = wTeam * (0.5 - teamEdge * 0.5);

  // 3. Historical Umpire Love Index (2026 Calibration)
  const umpDiffA = histA?.umpireIndex?.diff || 0;
  const umpDiffB = histB?.umpireIndex?.diff || 0;
  const umpEdge = clamp((umpDiffA - umpDiffB) / 10, -1, 1);
  const ptsUmpA = wUmpire * (0.5 + umpEdge * 0.5);
  const ptsUmpB = wUmpire * (0.5 - umpEdge * 0.5);

  let umpDetail = "Similar umpire rating profile in 2026";
  if (Math.abs(umpDiffA - umpDiffB) >= 2.2) {
    const favP = umpDiffA > umpDiffB ? playerA : playerB;
    const favH = umpDiffA > umpDiffB ? histA : histB;
    const otherH = umpDiffA > umpDiffB ? histB : histA;
    const dFav = favH?.umpireIndex?.diff || 0;
    const dOth = otherH?.umpireIndex?.diff || 0;
    umpDetail = `Umpires favour ${favP.p} (${dFav > 0 ? "+" : ""}${dFav}v vs 2026 model compared to ${dOth > 0 ? "+" : ""}${dOth}v)`;
  }

  // 4. Career Polling Pedigree & 3v BOG Conversion Rate
  const pedScore = (h) => {
    if (!h?.hasHistory) return 0.25;
    const vpg = h.career.vpg || 0;
    const bogRate = (h.conversion?.bogPct || 35) / 100;
    const bogWeight = slot === 3 ? 0.55 : 0.28;
    return vpg * (1 - bogWeight) + bogRate * 1.4 * bogWeight;
  };
  const pedA = pedScore(histA);
  const pedB = pedScore(histB);
  const pedEdge = clamp((pedA - pedB) / 0.55, -1, 1);
  const ptsPedA = wPedigree * (0.5 + pedEdge * 0.5);
  const ptsPedB = wPedigree * (0.5 - pedEdge * 0.5);

  let pedDetail = "Similar career Brownlow polling pedigree";
  if (Math.abs(pedEdge) >= 0.16) {
    const hiP = pedA > pedB ? playerA : playerB;
    const hiH = pedA > pedB ? histA : histB;
    const loH = pedA > pedB ? histB : histA;
    const hiVpg = hiH?.career?.vpg ? `${hiH.career.vpg.toFixed(2)} v/g` : `${hiH?.career?.votes || 0}v career`;
    const hiBog = hiH?.conversion?.bogPct != null ? `${hiH.conversion.bogPct}% 3v rate` : "";
    const loBog = loH?.conversion?.bogPct != null ? `${loH.conversion.bogPct}%` : "0%";
    pedDetail = `${hiP.p} has stronger umpire pedigree (${hiVpg}${hiBog ? `, ${hiBog} vs ${loBog}` : ""})`;
  }

  // 5. Opponent ("Bunny Club") & Venue / Home-Away Context
  const contextScore = (pl, h) => {
    if (!h?.hasHistory) return { score: 0, note: "" };
    const opp = pl.c === hClub ? aClub : hClub;
    const isHome = pl.c === hClub;
    let s = 0;
    const notes = [];

    const favHit = h.favOpps?.find((o) => o.club === opp);
    if (favHit) {
      s += 0.55;
      notes.push(`loves playing ${clubName(opp)} (${favHit.votes}v in ${favHit.meetings}g)`);
    }
    const bogHit = h.bogeyOpps?.find((o) => o.club === opp);
    if (bogHit) {
      s -= 0.4;
      notes.push(`rarely polls vs ${clubName(opp)} (${bogHit.votes}v in ${bogHit.meetings}g)`);
    }
    const venueHit = venue
      ? h.venues?.find((v) => v.venue.toLowerCase() === venue.toLowerCase())
      : null;
    if (venueHit && venueHit.votes >= 12) {
      s += 0.3;
      notes.push(`strong at ${venueHit.venue} (${venueHit.votes}v)`);
    }
    if (h.homeAway) {
      if (isHome && h.homeAway.homePct >= 65) s += 0.2;
      if (!isHome && h.homeAway.awayPct >= 60) s += 0.2;
    }
    return { score: clamp(s, -1, 1), note: notes[0] || "" };
  };

  const ctxA = contextScore(playerA, histA);
  const ctxB = contextScore(playerB, histB);
  const ctxEdge = clamp(ctxA.score - ctxB.score, -1, 1);
  const ptsCtxA = wContext * (0.5 + ctxEdge * 0.5);
  const ptsCtxB = wContext * (0.5 - ctxEdge * 0.5);

  let ctxDetail = "Neutral venue & opponent history";
  if (Math.abs(ctxEdge) >= 0.25) {
    const hiP = ctxEdge > 0 ? playerA : playerB;
    const hiCtx = ctxEdge > 0 ? ctxA : ctxB;
    const loP = ctxEdge > 0 ? playerB : playerA;
    const loCtx = ctxEdge > 0 ? ctxB : ctxA;
    ctxDetail = hiCtx.note
      ? `${hiP.p} ${hiCtx.note}`
      : `${loP.p} ${loCtx.note}`;
  }

  const totalA = ptsMatchA + ptsTeamA + ptsUmpA + ptsPedA + ptsCtxA;
  const totalB = ptsMatchB + ptsTeamB + ptsUmpB + ptsPedB + ptsCtxB;
  const totalAll = Math.max(1, totalA + totalB);

  // Convert score margin to realistic probability (50%..92%)
  const diffPct = (totalA - totalB) / totalAll;
  const rawProbA = 1 / (1 + Math.exp(-diffPct * 6.2));
  const probA = Math.round(clamp(rawProbA * 100, 8, 92));
  const probB = 100 - probA;

  const winnerSide = totalA >= totalB ? "A" : "B";
  const recommended = winnerSide === "A" ? playerA : playerB;
  const runnerUp = winnerSide === "A" ? playerB : playerA;
  const winnerProb = Math.max(probA, probB);

  let verdictLabel = "Razor-Close Toss-Up";
  let verdictTone = "info";
  if (winnerProb >= 72) {
    verdictLabel = "Strong Lean";
    verdictTone = "ok";
  } else if (winnerProb >= 61) {
    verdictLabel = "Clear Edge";
    verdictTone = "ok";
  } else if (winnerProb >= 55) {
    verdictLabel = "Slight Edge";
    verdictTone = "warn";
  }

  // Build crisp match-stat comparison detail
  const buildMatchDetail = () => {
    const hi = scoreA >= scoreB ? playerA : playerB;
    const lo = scoreA >= scoreB ? playerB : playerA;
    const bits = [];
    if (hi.di !== lo.di) {
      bits.push(`${hi.di} vs ${lo.di} disposals`);
    }
    if (hi.gl !== lo.gl && (hi.gl >= 2 || lo.gl >= 2)) {
      bits.push(`${hi.gl}.${hi.bh} vs ${lo.gl}.${lo.bh} goals`);
    }
    if (hi.cl !== lo.cl && Math.abs(hi.cl - lo.cl) >= 2) {
      bits.push(`${hi.cl} vs ${lo.cl} clearances`);
    }
    if (hi.tk !== lo.tk && Math.abs(hi.tk - lo.tk) >= 3) {
      bits.push(`${hi.tk} vs ${lo.tk} tackles`);
    }
    if (!bits.length) {
      return `Nearly identical box scores (${scoreA} vs ${scoreB} Brownlow impact)`;
    }
    return `${hi.p} edges box score (${bits.slice(0, 3).join(" · ")})`;
  };

  const factors = [
    {
      key: "match",
      title: "Match Box Score",
      edgeSide: Math.abs(matchDiff) < 1.5 ? "even" : matchDiff > 0 ? "A" : "B",
      detail: buildMatchDetail(),
      delta: Math.abs(ptsMatchA - ptsMatchB),
    },
    {
      key: "team",
      title: "Winning Team Edge",
      edgeSide: Math.abs(teamEdge) < 0.05 ? "even" : teamEdge > 0 ? "A" : "B",
      detail: teamDetail,
      delta: Math.abs(ptsTeamA - ptsTeamB),
    },
    {
      key: "pedigree",
      title: slot === 3 ? "Career & 3v BOG Pedigree" : "Career Polling Pedigree",
      edgeSide: Math.abs(pedEdge) < 0.14 ? "even" : pedEdge > 0 ? "A" : "B",
      detail: pedDetail,
      delta: Math.abs(ptsPedA - ptsPedB),
    },
    {
      key: "umpire",
      title: "2026 Umpire Love Index",
      edgeSide: Math.abs(umpEdge) < 0.18 ? "even" : umpEdge > 0 ? "A" : "B",
      detail: umpDetail,
      delta: Math.abs(ptsUmpA - ptsUmpB),
    },
    {
      key: "context",
      title: "Opponent & Venue History",
      edgeSide: Math.abs(ctxEdge) < 0.22 ? "even" : ctxEdge > 0 ? "A" : "B",
      detail: ctxDetail,
      delta: Math.abs(ptsCtxA - ptsCtxB),
    },
  ];

  // Top 3–4 plain-English bullet reasons supporting the recommendation
  const reasons = [...factors]
    .filter((f) => f.edgeSide !== "even")
    .sort((a, b) => b.delta - a.delta)
    .slice(0, 4)
    .map((f) => ({
      title: f.title,
      text: f.detail,
      supportsWinner: f.edgeSide === winnerSide,
    }));

  if (!reasons.length) {
    reasons.push({
      title: "Dead Heat",
      text: "Both players grade almost identically across box score, team result, and historical voting DNA — go with your eye test!",
      supportsWinner: true,
    });
  }

  return {
    slot,
    winnerSide,
    recommended,
    runnerUp,
    probA,
    probB,
    winnerProb,
    verdictLabel,
    verdictTone,
    scoreA,
    scoreB,
    histA,
    histB,
    factors,
    reasons,
  };
}

/**
 * #1 One-Tap Smart Fill: Suggests an unconfirmed 3-2-1 draft for a synced match
 * by scoring the top 8 box-score performers with winning-team edge, historical
 * umpire love index, career vpg, and 3v BOG pedigree.
 */
export function suggestTop3ForMatch(matchStat, currentLastR = 0) {
  const ranked = rankMatchPlayers(matchStat).slice(0, 8);
  if (ranked.length < 3) return null;

  const hClub = matchStat.home_club;
  const aClub = matchStat.away_club;
  const hPts = Number(matchStat.home_pts) || 0;
  const aPts = Number(matchStat.away_pts) || 0;
  const winnerClub = hPts > aPts ? hClub : aPts > hPts ? aClub : null;
  const margin = Math.abs(hPts - aPts);

  const scored = ranked.map((pl) => {
    const h = getPlayerHistoricalProfile(pl.p, currentLastR);
    const base = calcBrownlowMatchScore(pl);
    const won = winnerClub ? pl.c === winnerClub : false;
    const lost = winnerClub ? pl.c !== winnerClub : false;
    const isMagnet = Boolean(h?.winLoss?.isLosingMagnet);
    const teamAdj = won
      ? Math.min(11, 4 + margin * 0.14)
      : lost
      ? -Math.min(isMagnet ? 3.5 : 7, margin * (isMagnet ? 0.06 : 0.11))
      : 0;
    const umpAdj = clamp((h?.umpireIndex?.diff || 0) * 0.45, -3.5, 4.5);
    const pedAdj = clamp((h?.career?.vpg || 0) * 3.5, 0, 5.5);
    return {
      pl,
      total: round1(base + teamAdj + umpAdj + pedAdj),
    };
  });

  scored.sort((a, b) => b.total - a.total);
  return {
    v3: scored[0]?.pl?.p || "",
    v2: scored[1]?.pl?.p || "",
    v1: scored[2]?.pl?.p || "",
    ranked: scored.slice(0, 3),
  };
}

/**
 * #5 3-Player Order Shuffle ("3-Way Rank"): Ranks any 3 selected players into
 * exact 3v -> 2v -> 1v order using pairwise evaluateTossUp head-to-heads.
 */
export function evaluateThreeWayRank({
  playerA,
  playerB,
  playerC,
  matchStat,
  currentLastR = 0,
}) {
  if (!playerA || !playerB || !playerC || !matchStat) return null;
  const trio = [playerA, playerB, playerC];
  const pairs = [
    [0, 1],
    [0, 2],
    [1, 2],
  ];

  const agg = trio.map((pl) => ({
    player: pl,
    score: calcBrownlowMatchScore(pl),
    probSum: 0,
    wins: 0,
    notes: [],
  }));

  const pairwise = pairs.map(([i, j]) => {
    const res = evaluateTossUp({
      playerA: trio[i],
      playerB: trio[j],
      slot: 3,
      matchStat,
      currentLastR,
    });
    agg[i].probSum += res.probA;
    agg[j].probSum += res.probB;
    if (res.winnerSide === "A") {
      agg[i].wins += 1;
      if (res.reasons[0]) agg[i].notes.push(res.reasons[0].text);
    } else {
      agg[j].wins += 1;
      if (res.reasons[0]) agg[j].notes.push(res.reasons[0].text);
    }
    return { a: trio[i], b: trio[j], res };
  });

  const ordered = [...agg].sort(
    (x, y) => y.probSum - x.probSum || y.wins - x.wins || y.score - x.score
  );

  // Pairwise margin between #1 vs #2 and #2 vs #3
  const v3VsV2 = evaluateTossUp({
    playerA: ordered[0].player,
    playerB: ordered[1].player,
    slot: 3,
    matchStat,
    currentLastR,
  });
  const v2VsV1 = evaluateTossUp({
    playerA: ordered[1].player,
    playerB: ordered[2].player,
    slot: 2,
    matchStat,
    currentLastR,
  });

  return {
    order: [
      {
        pts: 3,
        player: ordered[0].player,
        matchScore: ordered[0].score,
        avgProb: Math.round(ordered[0].probSum / 2),
        note: v3VsV2.reasons[0]?.text || ordered[0].notes[0] || "Highest combined Brownlow score",
      },
      {
        pts: 2,
        player: ordered[1].player,
        matchScore: ordered[1].score,
        avgProb: Math.round(ordered[1].probSum / 2),
        note: v2VsV1.reasons[0]?.text || ordered[1].notes[0] || "Edges 3rd contender for 2 votes",
      },
      {
        pts: 1,
        player: ordered[2].player,
        matchScore: ordered[2].score,
        avgProb: Math.round(ordered[2].probSum / 2),
        note: `Rounds out the 3-2-1 (${ordered[2].player.di}D, ${ordered[2].player.gl}.${ordered[2].player.bh})`,
      },
    ],
    v3VsV2,
    v2VsV1,
    pairwise,
  };
}

