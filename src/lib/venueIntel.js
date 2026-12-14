import { CONFIG, clubName } from "../data/config";
import { FIXTURES } from "../data/fixtures";
import { PLAYER_TO_CLUB } from "../data/players";
import { calcStandings } from "./consensus";
import { calcProjectedPace } from "./insights";

const CLUB_STATE = {
  ADE: "SA",
  PTA: "SA",
  FRE: "WA",
  WCE: "WA",
  SYD: "NSW",
  GWS: "NSW",
  BRL: "QLD",
  GCS: "QLD",
  CAR: "VIC",
  COL: "VIC",
  ESS: "VIC",
  GEE: "VIC",
  HAW: "VIC",
  MEL: "VIC",
  NTH: "VIC",
  RIC: "VIC",
  STK: "VIC",
  WBD: "VIC",
};

const MELB_TENANTS = new Set([
  "CAR",
  "COL",
  "ESS",
  "HAW",
  "MEL",
  "NTH",
  "RIC",
  "STK",
  "WBD",
]);

const SECOND_HOMES = {
  "UTAS Stadium": "HAW",
  "Ninja Stadium": "NTH",
  "Manuka Oval": "GWS",
  "Mars Stadium": "WBD",
};

const SOLD_NEUTRAL_VENUES = new Set([
  "Hands Oval",
  "TIO Stadium",
  "TIO Traeger Park",
]);

/**
 * #5 Real Home-Ground vs Neutral Venue Detection
 * Mirrors TrueFooty's rule: home ground counts only when it is real
 * (club in its own state vs an interstate side, GMHBA fortress, or true 2nd home).
 * Shared Melbourne grounds, WA/SA derbies, Gather Round, and sold neutral games are Neutral.
 */
export function getVenueContext(match) {
  if (!match) {
    return {
      kind: "neutral",
      badge: "NEUTRAL",
      shortBadge: "NEUTRAL",
      detail: "Neutral venue",
      homeAdvBoost: 0,
    };
  }

  const { h, a, v = "", r } = match;
  const hState = CLUB_STATE[h] || "VIC";
  const aState = CLUB_STATE[a] || "VIC";
  const isGather =
    r === 4 || v === "Barossa Park" || v === "Norwood Oval";

  // Gather Round in South Australia
  if (isGather) {
    if ((h === "ADE" && a === "PTA") || (h === "PTA" && a === "ADE")) {
      return {
        kind: "derby",
        badge: "SHOWDOWN · NEUTRAL",
        shortBadge: "DERBY",
        detail: "Shared Adelaide Oval derby — no venue edge",
        homeAdvBoost: 0,
      };
    }
    if ((h === "ADE" || h === "PTA") && v === "Adelaide Oval") {
      return {
        kind: "home",
        badge: `${h} AT HOME`,
        shortBadge: `${h} HOME`,
        detail: `${clubName(h)} genuine home crowd at Adelaide Oval`,
        homeAdvBoost: 1,
      };
    }
    if ((a === "ADE" || a === "PTA") && v === "Adelaide Oval") {
      return {
        kind: "neutral",
        badge: "GATHER · SA CROWD",
        shortBadge: "GATHER",
        detail: `Gather Round at Adelaide Oval (${clubName(a)} local crowd)`,
        homeAdvBoost: -0.6,
      };
    }
    return {
      kind: "gather",
      badge: "GATHER ROUND · NEUTRAL",
      shortBadge: "GATHER",
      detail: "Gather Round neutral venue in South Australia",
      homeAdvBoost: 0,
    };
  }

  // Sold / neutral regional games (Bunbury, Darwin, Alice Springs)
  if (SOLD_NEUTRAL_VENUES.has(v)) {
    return {
      kind: "neutral",
      badge: "SOLD GAME · NEUTRAL",
      shortBadge: "NEUTRAL",
      detail: `${v} sold regional venue — neutral ground`,
      homeAdvBoost: 0,
    };
  }

  // Shared-stadium derbies (WA Derby & SA Showdown)
  if (
    ((h === "ADE" && a === "PTA") || (h === "PTA" && a === "ADE")) &&
    v === "Adelaide Oval"
  ) {
    return {
      kind: "derby",
      badge: "SHOWDOWN · NEUTRAL",
      shortBadge: "DERBY",
      detail: "Shared Adelaide Oval — neutral home-ground effect",
      homeAdvBoost: 0,
    };
  }
  if (
    ((h === "FRE" && a === "WCE") || (h === "WCE" && a === "FRE")) &&
    v === "Optus Stadium"
  ) {
    return {
      kind: "derby",
      badge: "DERBY · NEUTRAL",
      shortBadge: "DERBY",
      detail: "Shared Optus Stadium — neutral home-ground effect",
      homeAdvBoost: 0,
    };
  }

  // Geelong's GMHBA fortress is a genuine home edge even vs Melbourne clubs
  if (v === "GMHBA Stadium" && h === "GEE") {
    return {
      kind: "home",
      badge: "GEE AT HOME",
      shortBadge: "GEE HOME",
      detail: "GMHBA Stadium fortress — genuine home-ground edge",
      homeAdvBoost: 1,
    };
  }

  // Official 2nd home grounds (UTAS, Ninja, Manuka, Mars)
  const secondOwner = SECOND_HOMES[v];
  if (secondOwner) {
    if (secondOwner === h) {
      return {
        kind: "home",
        badge: `${h} 2ND HOME`,
        shortBadge: `${h} 2ND`,
        detail: `${clubName(h)} secondary home venue (${v})`,
        homeAdvBoost: 0.7,
      };
    }
    return {
      kind: "neutral",
      badge: "REGIONAL · NEUTRAL",
      shortBadge: "NEUTRAL",
      detail: `Regional venue (${v}) — neutral ground`,
      homeAdvBoost: 0,
    };
  }

  // Shared Melbourne grounds (MCG / Marvel)
  if (v === "MCG" || v === "Marvel Stadium") {
    if (MELB_TENANTS.has(h) && MELB_TENANTS.has(a)) {
      return {
        kind: "shared",
        badge: "SHARED MELB · NEUTRAL",
        shortBadge: "NEUTRAL",
        detail: `Both clubs are Melbourne tenants at ${v}`,
        homeAdvBoost: 0,
      };
    }
    if (hState === "VIC" && aState === "VIC") {
      return {
        kind: "shared",
        badge: "SHARED VIC · NEUTRAL",
        shortBadge: "NEUTRAL",
        detail: `Victorian matchup at ${v} — minimal home edge`,
        homeAdvBoost: 0.15,
      };
    }
    if (hState === "VIC" && aState !== "VIC") {
      return {
        kind: "home",
        badge: `${h} AT HOME`,
        shortBadge: `${h} HOME`,
        detail: `${clubName(h)} in Victoria vs interstate opponent`,
        homeAdvBoost: 0.9,
      };
    }
  }

  // Interstate home club vs visiting opponent (SCG, ENGIE, Gabba, People First, Optus, Adelaide Oval)
  if (hState === aState && hState !== "VIC") {
    // Sydney Derby (SCG vs ENGIE) & QClash (Gabba vs People First) have distinct home grounds
    return {
      kind: "home",
      badge: `${h} AT HOME`,
      shortBadge: `${h} HOME`,
      detail: `${clubName(h)} home venue in local rivalry`,
      homeAdvBoost: 0.65,
    };
  }

  return {
    kind: "home",
    badge: `${h} AT HOME`,
    shortBadge: `${h} HOME`,
    detail: `${clubName(h)} genuine interstate home advantage at ${v}`,
    homeAdvBoost: 1,
  };
}

/**
 * #7 2027 Predicted Club Wins & "Winning-Team Vote Edge"
 * Uses live 2027 consensus vote share per club (with Bayesian shrinkage so early rounds stay sane)
 * combined with real home-ground advantage from getVenueContext() to estimate Expected Wins & match win %.
 */
export function calcClubStrengths(predictions, activeWeights = null) {
  const clubVotes = {};
  const clubGames = {};
  Object.keys(CONFIG.CLUBS).forEach((c) => {
    clubVotes[c] = 0;
    clubGames[c] = 0;
  });

  let scoredGames = 0;

  FIXTURES.forEach((m) => {
    const playerVotes = {};
    const addVote = (player, pts, w) => {
      if (!player || w <= 0) return;
      playerVotes[player] = (playerVotes[player] || 0) + pts * w;
    };

    if (activeWeights) {
      const sources = [...CONFIG.USERS, CONFIG.AFL].filter((src) => {
        const w = Number(activeWeights[src]) || 0;
        if (w <= 0) return false;
        const e = predictions?.[src]?.[m.id];
        return Boolean(e && e.ok && e.v3 && e.v2 && e.v1);
      });
      const totalW = sources.reduce(
        (sum, src) => sum + (Number(activeWeights[src]) || 0),
        0
      );
      if (!sources.length || totalW <= 0) return;
      sources.forEach((src) => {
        const w = (Number(activeWeights[src]) || 0) / totalW;
        const e = predictions[src][m.id];
        addVote(e.v3, 3, w);
        addVote(e.v2, 2, w);
        addVote(e.v1, 1, w);
      });
    } else {
      const activeUsers = CONFIG.USERS.filter((u) => {
        const e = predictions?.[u]?.[m.id];
        return e && e.ok && e.v3 && e.v2 && e.v1;
      });
      const aflEntry = predictions?.[CONFIG.AFL]?.[m.id];
      const hasAfl = Boolean(
        aflEntry && aflEntry.ok && aflEntry.v3 && aflEntry.v2 && aflEntry.v1
      );
      if (!activeUsers.length && !hasAfl) return;
      const userWeight = activeUsers.length
        ? hasAfl
          ? (1 - CONFIG.AFL_WEIGHT) / activeUsers.length
          : 1 / activeUsers.length
        : 0;
      const aflWeight = hasAfl
        ? activeUsers.length
          ? CONFIG.AFL_WEIGHT
          : 1
        : 0;
      activeUsers.forEach((u) => {
        const e = predictions[u][m.id];
        addVote(e.v3, 3, userWeight);
        addVote(e.v2, 2, userWeight);
        addVote(e.v1, 1, userWeight);
      });
      if (hasAfl) {
        addVote(aflEntry.v3, 3, aflWeight);
        addVote(aflEntry.v2, 2, aflWeight);
        addVote(aflEntry.v1, 1, aflWeight);
      }
    }

    let hV = 0;
    let aV = 0;
    Object.entries(playerVotes).forEach(([p, v]) => {
      const c = PLAYER_TO_CLUB[p];
      if (c === m.a) aV += v;
      else hV += v;
    });
    if (hV + aV <= 0) return;
    scoredGames += 1;
    clubVotes[m.h] = (clubVotes[m.h] || 0) + hV;
    clubVotes[m.a] = (clubVotes[m.a] || 0) + aV;
    clubGames[m.h] = (clubGames[m.h] || 0) + 1;
    clubGames[m.a] = (clubGames[m.a] || 0) + 1;
  });

  // Bayesian smoothed average votes per game (neutral = 3.0 out of 6.0)
  const PRIOR_GAMES = 4;
  const ratingByClub = {};
  Object.keys(CONFIG.CLUBS).forEach((c) => {
    const g = clubGames[c] || 0;
    const avg = (clubVotes[c] + 3.0 * PRIOR_GAMES) / (g + PRIOR_GAMES);
    ratingByClub[c] = avg; // range roughly 1.2 .. 4.8, centered on 3.0
  });

  // Compute Expected Wins across all 207 fixtures using club vote strength + real home-ground edge
  const expWinsMap = {};
  Object.keys(CONFIG.CLUBS).forEach((c) => {
    expWinsMap[c] = 0;
  });

  const matchProb = (m) => {
    const ctx = getVenueContext(m);
    const diff = (ratingByClub[m.h] - ratingByClub[m.a]) * 1.15 + ctx.homeAdvBoost * 0.36;
    const homeWin = 1 / (1 + Math.exp(-diff));
    return Math.min(0.92, Math.max(0.08, homeWin));
  };

  FIXTURES.forEach((m) => {
    const pHome = matchProb(m);
    expWinsMap[m.h] += pHome;
    expWinsMap[m.a] += 1 - pHome;
  });

  const byClub = {};
  const ladder = Object.keys(CONFIG.CLUBS)
    .map((c) => {
      const g = clubGames[c] || 0;
      const rawAvg = g > 0 ? clubVotes[c] / g : 3.0;
      const expWins = Math.round(expWinsMap[c] * 10) / 10;
      const voteSharePct = Math.round((rawAvg / 6) * 100);
      const tier =
        expWins >= 14
          ? "Contender"
          : expWins >= 11.5
          ? "Top 8"
          : expWins >= 9
          ? "Mid-Table"
          : "Rebuild";
      const rec = {
        club: c,
        name: clubName(c),
        gamesScored: g,
        totalVotes: Math.round(clubVotes[c] * 10) / 10,
        avgVotesPerGame: Math.round(rawAvg * 10) / 10,
        rating: ratingByClub[c],
        voteSharePct,
        expWins,
        tier,
      };
      byClub[c] = rec;
      return rec;
    })
    .sort((a, b) => b.expWins - a.expWins || b.rating - a.rating);

  return {
    byClub,
    ladder,
    scoredGames,
    hasData: scoredGames > 0,
  };
}

/**
 * Per-match pre-game win/vote edge combining club vote strength & genuine home ground.
 */
export function calcMatchVoteEdge(match, clubStrengths) {
  if (!match || !clubStrengths?.byClub) return null;
  const hRec = clubStrengths.byClub[match.h];
  const aRec = clubStrengths.byClub[match.a];
  if (!hRec || !aRec) return null;
  const ctx = getVenueContext(match);
  const diff = (hRec.rating - aRec.rating) * 1.15 + ctx.homeAdvBoost * 0.36;
  const homeWin = Math.min(0.92, Math.max(0.08, 1 / (1 + Math.exp(-diff))));
  const homeWinPct = Math.round(homeWin * 100);
  const awayWinPct = 100 - homeWinPct;
  const favClub = homeWinPct >= 50 ? match.h : match.a;
  const favPct = Math.max(homeWinPct, awayWinPct);
  const isTossUp = favPct <= 53;

  return {
    homeWinPct,
    awayWinPct,
    favClub,
    favPct,
    isTossUp,
    label: isTossUp ? "Even 50/50" : `${favClub} ${favPct}% edge`,
    hasData: clubStrengths.hasData,
  };
}

/**
 * #8 "Risers & Fallers" Live Form Movers
 * Compares each player's projected 24-round pace now vs 3 rounds ago (or R1 if early).
 */
export function calcProjectionMovers(
  predictions,
  lastR,
  activeWeights = null,
  ineligible = {}
) {
  if (!lastR || lastR < 2) {
    return {
      ready: false,
      topRisers: [],
      topFallers: [],
      fromRound: 1,
      toRound: lastR || 1,
    };
  }

  const fromRound = Math.max(1, lastR - 3);
  const curStand = calcStandings(predictions, "Consensus", 1, lastR, activeWeights);
  const prevStand = calcStandings(
    predictions,
    "Consensus",
    1,
    fromRound,
    activeWeights
  );

  const prevPaceMap = {};
  const prevTotMap = {};
  prevStand.list.forEach((r) => {
    prevPaceMap[r.p] = calcProjectedPace(r.tot, fromRound);
    prevTotMap[r.p] = r.tot;
  });

  const rows = [];
  const seen = new Set();

  // Consider top 45 contenders currently + anyone who was top 25 previously
  const pool = [
    ...curStand.list.slice(0, 45),
    ...prevStand.list.slice(0, 25),
  ];

  pool.forEach((r) => {
    if (seen.has(r.p) || ineligible?.[r.p]) return;
    seen.add(r.p);
    const curRec = curStand.list.find((x) => x.p === r.p);
    const curTot = curRec ? curRec.tot : 0;
    const curPace = calcProjectedPace(curTot, lastR);
    const prevPace = prevPaceMap[r.p] ?? 0;
    const prevTot = prevTotMap[r.p] ?? 0;
    const deltaPace = Math.round((curPace - prevPace) * 10) / 10;
    const addedVotes = Math.round((curTot - prevTot) * 10) / 10;

    // Filter out tiny 1-vote noise
    if (curTot < 2 && prevTot < 2) return;

    rows.push({
      p: r.p,
      c: r.c,
      curTot: Math.round(curTot * 10) / 10,
      curPace: Math.round(curPace * 10) / 10,
      prevPace: Math.round(prevPace * 10) / 10,
      deltaPace,
      addedVotes,
    });
  });

  const topRisers = rows
    .filter((r) => r.deltaPace > 0.3)
    .sort((a, b) => b.deltaPace - a.deltaPace || b.curPace - a.curPace)
    .slice(0, 3);

  const topFallers = rows
    .filter((r) => r.deltaPace < -0.3)
    .sort((a, b) => a.deltaPace - b.deltaPace || b.prevPace - a.prevPace)
    .slice(0, 3);

  return {
    ready: topRisers.length > 0 || topFallers.length > 0,
    topRisers,
    topFallers,
    fromRound,
    toRound: lastR,
  };
}
