import { CONFIG, clubName } from "../data/config";
import { FIXTURES } from "../data/fixtures";
import { MATCHES_2026, PLAYERS_2026 } from "../data/history2026";
import { PLAYERS_BY_TEAM, PLAYER_TO_CLUB } from "../data/players";
import { calcOfficialStandings, calcTipsterAccuracy } from "./analytics";
import { calcStandings, createEmptyPredictions } from "./consensus";

const ALL_PREDICTORS = [...CONFIG.USERS, CONFIG.AFL];

function makeRng(seed) {
  let t = seed >>> 0;
  return () => {
    t += 0x6d2b79f5;
    let r = Math.imul(t ^ (t >>> 15), 1 | t);
    r ^= r + Math.imul(r ^ (r >>> 7), 61 | r);
    return ((r ^ (r >>> 14)) >>> 0) / 4294967296;
  };
}

function hashStr(str) {
  let h = 2166136261;
  for (let i = 0; i < str.length; i += 1) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function round1(n) {
  return Math.round(n * 10) / 10;
}

function round2(n) {
  return Math.round(n * 100) / 100;
}

function decodePicks(arr) {
  if (!Array.isArray(arr) || arr.length < 3) return null;
  const v3 = PLAYERS_2026[arr[0]] || "";
  const v2 = PLAYERS_2026[arr[1]] || "";
  const v1 = PLAYERS_2026[arr[2]] || "";
  if (!v3 || !v2 || !v1) return null;
  return { v3, v2, v1 };
}

let cachedAnalysis = null;

/**
 * Analyze all 207 matches from the real 2026 Excel workbook to extract:
 * - Each predictor's exact 2026 player voting rates & personal bias vs group
 * - Each predictor's club voting rates & Home/Away splits
 * - Pairwise similarity between every predictor (used to reconstruct Niko's 63 missing games)
 * - Exact 2026 leaderboard totals for side-by-side 2026 vs Simulated 2027 comparisons
 */
export function get2026TippingAnalysis() {
  if (cachedAnalysis) return cachedAnalysis;

  const pred2026 = createEmptyPredictions();
  const decodedMatches = MATCHES_2026.map((m) => {
    const picks = {};
    ALL_PREDICTORS.forEach((seat) => {
      const dec = decodePicks(m.p?.[seat]);
      if (dec) {
        picks[seat] = dec;
        pred2026[seat][m.id] = { ...dec, ok: true };
      }
    });
    const official = decodePicks(m.o);
    return { ...m, picks, official };
  });

  // Compute match-level consensus points in 2026
  const consByMatch = {};
  const consPlayerTot = {};
  const consClubTot = {};
  const clubGames2026 = {};
  const player2026ClubVotes = {}; // player -> { club: votes } to identify 2026 club

  Object.keys(CONFIG.CLUBS).forEach((c) => {
    consClubTot[c] = 0;
    clubGames2026[c] = 0;
  });

  decodedMatches.forEach((m) => {
    clubGames2026[m.h] = (clubGames2026[m.h] || 0) + 1;
    clubGames2026[m.a] = (clubGames2026[m.a] || 0) + 1;

    const activeUsers = CONFIG.USERS.filter((u) => Boolean(m.picks[u]));
    const hasAfl = Boolean(m.picks[CONFIG.AFL]);
    const uW = activeUsers.length
      ? hasAfl
        ? (1 - CONFIG.AFL_WEIGHT) / activeUsers.length
        : 1 / activeUsers.length
      : 0;
    const aW = hasAfl ? (activeUsers.length ? CONFIG.AFL_WEIGHT : 1) : 0;

    const map = {};
    const add = (p, pts) => {
      map[p] = (map[p] || 0) + pts;
    };
    activeUsers.forEach((u) => {
      const e = m.picks[u];
      add(e.v3, 3 * uW);
      add(e.v2, 2 * uW);
      add(e.v1, 1 * uW);
    });
    if (hasAfl) {
      const e = m.picks[CONFIG.AFL];
      add(e.v3, 3 * aW);
      add(e.v2, 2 * aW);
      add(e.v1, 1 * aW);
    }
    consByMatch[m.id] = map;

    Object.entries(map).forEach(([p, pts]) => {
      consPlayerTot[p] = (consPlayerTot[p] || 0) + pts;
      const c27 = PLAYER_TO_CLUB[p];
      const matchClub = c27 === m.h || c27 === m.a ? c27 : null;
      if (matchClub) {
        consClubTot[matchClub] = (consClubTot[matchClub] || 0) + pts;
        if (!player2026ClubVotes[p]) player2026ClubVotes[p] = {};
        player2026ClubVotes[p][matchClub] =
          (player2026ClubVotes[p][matchClub] || 0) + pts;
      } else {
        // Player transferred between 2026 and 2027 — attribute to the club they played for in 2026 later
        if (!player2026ClubVotes[p]) player2026ClubVotes[p] = {};
        player2026ClubVotes[p][m.h] = (player2026ClubVotes[p][m.h] || 0) + pts;
        player2026ClubVotes[p][m.a] = (player2026ClubVotes[p][m.a] || 0) + pts;
      }
    });
  });

  // Determine exact 2026 club for players who transferred (club appearing in ALL of their polled games)
  const player2026Club = {};
  Object.entries(player2026ClubVotes).forEach(([p, cmap]) => {
    const best = Object.entries(cmap).sort((a, b) => b[1] - a[1])[0];
    player2026Club[p] = best ? best[0] : PLAYER_TO_CLUB[p] || "";
  });

  // Re-sum club totals accurately using 2026 club
  Object.keys(CONFIG.CLUBS).forEach((c) => {
    consClubTot[c] = 0;
  });
  Object.entries(consPlayerTot).forEach(([p, pts]) => {
    const c = player2026Club[p] || PLAYER_TO_CLUB[p];
    if (c && consClubTot[c] != null) consClubTot[c] += pts;
  });

  // Per-predictor tipping DNA
  const userProfiles = {};
  const similarity = {};

  ALL_PREDICTORS.forEach((seat) => {
    const pTot = {};
    const pConsOnTipped = {};
    const pV3 = {};
    const cTot = {};
    const cGames = {};
    const cHomeTot = {};
    const cHomeG = {};
    let tippedGames = 0;
    let exactV3Agree = 0;
    let sharedWithOthers = 0;

    Object.keys(CONFIG.CLUBS).forEach((c) => {
      cTot[c] = 0;
      cGames[c] = 0;
      cHomeTot[c] = 0;
      cHomeG[c] = 0;
    });

    decodedMatches.forEach((m) => {
      const e = m.picks[seat];
      if (!e) return;
      tippedGames += 1;
      cGames[m.h] += 1;
      cGames[m.a] += 1;
      cHomeG[m.h] += 1;

      const ptsList = [
        [e.v3, 3],
        [e.v2, 2],
        [e.v1, 1],
      ];
      ptsList.forEach(([p, pts]) => {
        pTot[p] = (pTot[p] || 0) + pts;
        if (pts === 3) pV3[p] = (pV3[p] || 0) + 1;
        const c = player2026Club[p] || PLAYER_TO_CLUB[p];
        if (c && cTot[c] != null) {
          cTot[c] += pts;
          if (c === m.h) cHomeTot[c] += pts;
        }
      });

      const cmap = consByMatch[m.id] || {};
      const topCons = Object.entries(cmap).sort((a, b) => b[1] - a[1])[0];
      if (topCons) {
        sharedWithOthers += 1;
        if (topCons[0] === e.v3) exactV3Agree += 1;
      }
      Object.entries(cmap).forEach(([p, pts]) => {
        pConsOnTipped[p] = (pConsOnTipped[p] || 0) + pts;
      });
    });

    // Player bias vs consensus on games tipped by this seat (normalized per 23 games)
    const playerBias = {};
    const allP = new Set([...Object.keys(pTot), ...Object.keys(pConsOnTipped)]);
    allP.forEach((p) => {
      const uV = pTot[p] || 0;
      const gV = pConsOnTipped[p] || 0;
      playerBias[p] = round2((uV - gV) / Math.max(1, tippedGames / 23));
    });

    const clubVpg = {};
    Object.keys(CONFIG.CLUBS).forEach((c) => {
      clubVpg[c] = cGames[c] > 0 ? round2(cTot[c] / cGames[c]) : 3.0;
    });

    const topFavoured = Object.entries(playerBias)
      .filter(([p]) => (pTot[p] || 0) >= 6)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 4)
      .map(([p, delta]) => ({ p, c: PLAYER_TO_CLUB[p] || "", delta }));

    const v3AgreePct =
      sharedWithOthers > 0
        ? Math.round((exactV3Agree / sharedWithOthers) * 100)
        : 70;

    userProfiles[seat] = {
      seat,
      tippedGames,
      v3AgreePct,
      pTot,
      pV3,
      playerBias,
      clubVpg,
      topFavoured,
    };

    // Pairwise similarity with every other predictor
    similarity[seat] = {};
    ALL_PREDICTORS.forEach((other) => {
      if (other === seat) {
        similarity[seat][other] = 1;
        return;
      }
      let shared = 0;
      let scoreSum = 0;
      decodedMatches.forEach((m) => {
        const a = m.picks[seat];
        const b = m.picks[other];
        if (!a || !b) return;
        shared += 1;
        const setA = new Set([a.v3, a.v2, a.v1]);
        const overlap = [b.v3, b.v2, b.v1].filter((x) => setA.has(x)).length;
        const exact3 = a.v3 === b.v3 ? 1 : 0;
        scoreSum += (overlap / 3) * 0.65 + exact3 * 0.35;
      });
      similarity[seat][other] =
        shared > 0 ? round2(scoreSum / shared) : 0.6;
    });
  });

  // Identify transferred players (2026 club !== 2027 club)
  const transfers = Object.keys(consPlayerTot)
    .filter((p) => {
      const c26 = player2026Club[p];
      const c27 = PLAYER_TO_CLUB[p];
      return c26 && c27 && c26 !== c27;
    })
    .map((p) => ({
      p,
      from: player2026Club[p],
      to: PLAYER_TO_CLUB[p],
      votes2026: round1(consPlayerTot[p] || 0),
    }))
    .sort((a, b) => b.votes2026 - a.votes2026);

  const clubStrength2026 = {};
  Object.keys(CONFIG.CLUBS).forEach((c) => {
    clubStrength2026[c] =
      clubGames2026[c] > 0 ? round2(consClubTot[c] / clubGames2026[c]) : 3.0;
  });

  // Learn Official 2026 AFL Umpire DNA (totals, bias vs group consensus, exact-3v agreement)
  const officialPlayerTot = {};
  const officialClubTot = {};
  Object.keys(CONFIG.CLUBS).forEach((c) => {
    officialClubTot[c] = 0;
  });
  let offExact3Agree = 0;
  let offGames = 0;

  decodedMatches.forEach((m) => {
    const off = m.official;
    if (!off) return;
    offGames += 1;
    [
      [off.v3, 3],
      [off.v2, 2],
      [off.v1, 1],
    ].forEach(([p, pts]) => {
      officialPlayerTot[p] = (officialPlayerTot[p] || 0) + pts;
      const c = player2026Club[p] || PLAYER_TO_CLUB[p];
      if (c && officialClubTot[c] != null) officialClubTot[c] += pts;
    });
    const cmap = consByMatch[m.id] || {};
    const topCons = Object.entries(cmap).sort((a, b) => b[1] - a[1])[0];
    if (topCons && topCons[0] === off.v3) offExact3Agree += 1;
  });

  const officialClubVpg = {};
  Object.keys(CONFIG.CLUBS).forEach((c) => {
    officialClubVpg[c] =
      clubGames2026[c] > 0 ? round2(officialClubTot[c] / clubGames2026[c]) : 3.0;
  });

  const umpireBias = {};
  const allOffP = new Set([
    ...Object.keys(officialPlayerTot),
    ...Object.keys(consPlayerTot),
  ]);
  allOffP.forEach((p) => {
    umpireBias[p] = round2(
      ((officialPlayerTot[p] || 0) - (consPlayerTot[p] || 0)) /
        Math.max(1, offGames / 23)
    );
  });

  const umpireV3AgreePct =
    offGames > 0 ? Math.round((offExact3Agree / offGames) * 100) : 69;

  // Compute exact 2026 actual accuracy per tipster using the same scoring rules as Brownlow Night
  const accuracy2026ByName = {};
  ["Consensus", ...ALL_PREDICTORS].forEach((name) => {
    let games = 0;
    let pts = 0;
    let exactV3 = 0;
    let exactAll = 0;
    let top3Hits = 0;
    decodedMatches.forEach((m) => {
      const off = m.official;
      if (!off) return;
      const offSet = new Set([off.v3, off.v2, off.v1]);
      let pick = null;
      if (name === "Consensus") {
        const cmap = consByMatch[m.id] || {};
        const top3 = Object.entries(cmap)
          .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
          .slice(0, 3)
          .map(([p]) => p);
        if (top3.length === 3) {
          pick = { v3: top3[0], v2: top3[1], v1: top3[2] };
        }
      } else {
        pick = m.picks[name] || null;
      }
      if (!pick) return;
      games += 1;
      if (pick.v3 === off.v3) {
        pts += 3;
        exactV3 += 1;
      } else if (offSet.has(pick.v3)) {
        pts += 1;
      }
      if (pick.v2 === off.v2) {
        pts += 2;
      } else if (offSet.has(pick.v2)) {
        pts += 1;
      }
      if (pick.v1 === off.v1) {
        pts += 1;
      } else if (offSet.has(pick.v1)) {
        pts += 1;
      }
      if (pick.v3 === off.v3 && pick.v2 === off.v2 && pick.v1 === off.v1) {
        exactAll += 1;
      }
      top3Hits += [pick.v3, pick.v2, pick.v1].filter((p) =>
        offSet.has(p)
      ).length;
    });
    const maxPts = games * 6;
    accuracy2026ByName[name] = {
      gamesScored: games,
      points: pts,
      maxPts,
      accuracyPct: maxPts ? Math.round((pts / maxPts) * 100) : 0,
      exactV3,
      exactV3Pct: games ? Math.round((exactV3 / games) * 100) : 0,
      exactAll,
      top3Pct: games ? Math.round((top3Hits / (games * 3)) * 100) : 0,
    };
  });

  // Precompute 2026 totals by view (Official + Consensus + each predictor)
  const totals2026ByView = {
    Official: { ...officialPlayerTot },
    Consensus: Object.fromEntries(
      Object.entries(consPlayerTot).map(([p, v]) => [p, round1(v)])
    ),
  };
  ALL_PREDICTORS.forEach((seat) => {
    totals2026ByView[seat] = { ...userProfiles[seat].pTot };
  });

  cachedAnalysis = {
    decodedMatches,
    consByMatch,
    consPlayerTot,
    officialPlayerTot,
    officialClubVpg,
    umpireBias,
    umpireV3AgreePct,
    accuracy2026ByName,
    player2026Club,
    clubStrength2026,
    userProfiles,
    similarity,
    transfers,
    totals2026ByView,
  };
  return cachedAnalysis;
}

/**
 * Pick a realistic valid replacement player on `home` or `away` when a 2026 player
 * transferred to a different club for 2027. Prefers teammates from the vacated club
 * distributed proportionally by each user's 2026 polling strength so vacated votes
 * spread naturally across a club's midfield core rather than stacking 100% on one player.
 */
function pickReplacementPlayer({
  home,
  away,
  vacatedClub,
  excludeSet,
  seat,
  analysis,
  rng,
}) {
  const sameClubPool =
    vacatedClub && (vacatedClub === home || vacatedClub === away)
      ? (PLAYERS_BY_TEAM[vacatedClub] || []).filter((p) => !excludeSet.has(p))
      : [];
  const fullPool = [
    ...(PLAYERS_BY_TEAM[home] || []),
    ...(PLAYERS_BY_TEAM[away] || []),
  ].filter((p) => !excludeSet.has(p));

  const candidates = sameClubPool.length >= 3 ? sameClubPool : fullPool;
  const isOfficial = seat === "Official";
  const prof = isOfficial ? null : analysis.userProfiles[seat];

  const scored = candidates
    .map((p) => {
      const base = analysis.consPlayerTot[p] || 0.35;
      const uTot = isOfficial
        ? analysis.officialPlayerTot?.[p] || 0
        : prof?.pTot?.[p] || 0;
      const rawBias = isOfficial
        ? analysis.umpireBias?.[p] || 0
        : prof?.playerBias?.[p] || 0;
      const bias = Math.max(-4, Math.min(8, rawBias));
      const w = Math.max(
        0.15,
        Math.pow(base * 0.55 + uTot * 0.45 + Math.max(0, bias) * 0.4, 0.85)
      );
      return { p, w };
    })
    .sort((a, b) => b.w - a.w)
    .slice(0, 7);

  const totalW = scored.reduce((s, x) => s + x.w, 0);
  if (totalW <= 0) return candidates[0] || "";
  let r = rng() * totalW;
  for (let i = 0; i < scored.length; i += 1) {
    r -= scored[i].w;
    if (r <= 0) return scored[i].p;
  }
  return scored[0]?.p || candidates[0] || "";
}

/**
 * Reconstruct a predictor's 3-2-1 for a 2026 match they did not submit
 * (e.g. Niko's R18-R24 games or AFL's R06G01) using pairwise similarity
 * weights + that user's personal player & club bias.
 */
function reconstructMissing2026Entry({
  match26,
  home27,
  away27,
  seat,
  analysis,
  respect2027Transfers,
  rng,
}) {
  const scores = {};
  const prof = analysis.userProfiles[seat];
  const simRow = analysis.similarity[seat] || {};

  ALL_PREDICTORS.forEach((other) => {
    if (other === seat) return;
    const e = match26.picks[other];
    if (!e) return;
    const w = Math.max(0.25, simRow[other] || 0.55);
    [
      [e.v3, 3],
      [e.v2, 2],
      [e.v1, 1],
    ].forEach(([p, pts]) => {
      if (
        respect2027Transfers &&
        PLAYER_TO_CLUB[p] !== home27 &&
        PLAYER_TO_CLUB[p] !== away27
      ) {
        return;
      }
      scores[p] = (scores[p] || 0) + pts * w;
    });
  });

  // Layer user's personal player bias & slight individuality
  const ranked = Object.entries(scores)
    .map(([p, base]) => {
      const bias = prof?.playerBias?.[p] || 0;
      const noise = (rng() - 0.5) * 0.9;
      return { p, score: base + bias * 0.14 + noise };
    })
    .sort((a, b) => b.score - a.score);

  const chosen = [];
  const used = new Set();
  ranked.forEach((r) => {
    if (chosen.length < 3 && !used.has(r.p)) {
      chosen.push(r.p);
      used.add(r.p);
    }
  });
  while (chosen.length < 3) {
    const rep = pickReplacementPlayer({
      home: home27,
      away: away27,
      vacatedClub: null,
      excludeSet: used,
      seat,
      analysis,
      rng,
    });
    if (!rep) break;
    chosen.push(rep);
    used.add(rep);
  }

  return { v3: chosen[0] || "", v2: chosen[1] || "", v1: chosen[2] || "" };
}

/**
 * Simulate a realistic 2nd double-up match in 2027 (31 games where two clubs
 * play twice in 2027 but only played once in 2026) using:
 * 1. Shared on-field game script anchored to club strength + 1st-meeting memory + Home edge
 * 2. Each user's personal 2026 tipping DNA (player bias, club bias, contrarian spread)
 */
function simulateDoubleUpMatch({
  match27,
  refMatch26,
  analysis,
  seedRoll,
}) {
  const matchRng = makeRng(
    hashStr(`${match27.id}-${match27.h}-${match27.a}`) + seedRoll * 7919
  );
  const { h, a } = match27;

  // Compute 1st meeting club dominance from 2026
  const refCons = refMatch26 ? analysis.consByMatch[refMatch26.id] || {} : {};
  let refHVotes = 0;
  let refAVotes = 0;
  Object.entries(refCons).forEach(([p, pts]) => {
    const c26 = analysis.player2026Club[p] || PLAYER_TO_CLUB[p];
    if (c26 === h) refHVotes += pts;
    else if (c26 === a) refAVotes += pts;
  });
  const refShareH =
    refHVotes + refAVotes > 0 ? refHVotes / (refHVotes + refAVotes) : 0.5;

  const strH = analysis.clubStrength2026[h] || 3.0;
  const strA = analysis.clubStrength2026[a] || 3.0;
  const strShareH = strH / Math.max(0.5, strH + strA);

  // Blend season strength (45%), 1st meeting echo (25%), home advantage (+5%), & game-2 variance
  const rawHomeShare =
    0.45 * strShareH +
    0.25 * refShareH +
    0.3 * 0.5 +
    0.05 +
    (matchRng() - 0.5) * 0.42;
  const homeShare = Math.max(0.16, Math.min(0.84, rawHomeShare));

  // Score every 2027 roster player on Home & Away for the shared "match-day reality"
  const poolPlayers = [
    ...(PLAYERS_BY_TEAM[h] || []).map((p) => ({ p, c: h, teamMult: homeShare })),
    ...(PLAYERS_BY_TEAM[a] || []).map((p) => ({
      p,
      c: a,
      teamMult: 1 - homeShare,
    })),
  ];

  // Underlying match-day standout score for each player (all 5 mates observe this game)
  // Calibrated with real AFL game-to-game randomness so stars poll ~55-70% of games, not 100%
  const gamePerf = {};
  poolPlayers.forEach(({ p, teamMult }) => {
    const histTot = analysis.consPlayerTot[p] || 0;
    const baseStrength =
      histTot > 0 ? Math.pow(histTot, 0.58) : 0.25;
    const refBoost = (refCons[p] || 0) * 0.22;
    const u1 = Math.max(0.02, matchRng());
    const matchDaySpike = 0.25 + Math.pow(u1, 0.65) * 2.15;
    const breakout = matchRng() < 0.11 && histTot >= 2 ? 2.15 : 1.0;

    gamePerf[p] =
      (baseStrength + refBoost) * (0.42 + teamMult * 1.18) * matchDaySpike * breakout;
  });

  const topCandidates = poolPlayers
    .map((item) => ({ ...item, perf: gamePerf[item.p] || 0 }))
    .sort((x, y) => y.perf - x.perf)
    .slice(0, 10);

  // Now generate each user's personal 3-2-1 based on their 2026 tipping DNA!
  const picksBySeat = {};
  ALL_PREDICTORS.forEach((seat, sIdx) => {
    const userRng = makeRng(
      hashStr(`${match27.id}-${seat}`) + seedRoll * 104729 + sIdx * 97
    );
    const prof = analysis.userProfiles[seat];
    // Contrarian spread: mates with lower 3v agreement have slightly wider personal noise
    const noiseScale =
      0.16 + (100 - (prof?.v3AgreePct || 70)) * 0.0045;
    const refEntry = refMatch26?.picks?.[seat];

    const personalRanked = topCandidates
      .map((cand) => {
        const bias = prof?.playerBias?.[cand.p] || 0;
        const cBias =
          ((prof?.clubVpg?.[cand.c] || 3.0) -
            (analysis.clubStrength2026[cand.c] || 3.0)) *
          0.4;
        const refPersonalEcho =
          refEntry?.v3 === cand.p
            ? 0.55
            : refEntry?.v2 === cand.p
            ? 0.35
            : refEntry?.v1 === cand.p
            ? 0.2
            : 0;
        const jitter = (userRng() - 0.5) * 2 * noiseScale * Math.max(2, cand.perf);
        const personalScore =
          cand.perf * (1 + Math.max(-0.22, Math.min(0.28, bias * 0.018))) +
          cBias +
          refPersonalEcho +
          jitter;
        return { p: cand.p, personalScore };
      })
      .sort((x, y) => y.personalScore - x.personalScore);

    picksBySeat[seat] = {
      v3: personalRanked[0]?.p || "",
      v2: personalRanked[1]?.p || "",
      v1: personalRanked[2]?.p || "",
    };
  });

  // Simulate Official AFL Umpire 3-2-1 from the same match-day reality layered with 2026 Umpire DNA
  const offRng = makeRng(
    hashStr(`${match27.id}-OFFICIAL-UMPIRES`) + seedRoll * 131071 + 409
  );
  const umpNoiseScale =
    0.22 + (100 - (analysis.umpireV3AgreePct || 69)) * 0.0052;
  const refOff = refMatch26?.official;

  const officialRanked = topCandidates
    .map((cand) => {
      const uBias = analysis.umpireBias?.[cand.p] || 0;
      const cBias =
        ((analysis.officialClubVpg?.[cand.c] || 3.0) -
          (analysis.clubStrength2026[cand.c] || 3.0)) *
        0.45;
      const refOffEcho =
        refOff?.v3 === cand.p
          ? 0.55
          : refOff?.v2 === cand.p
          ? 0.35
          : refOff?.v1 === cand.p
          ? 0.2
          : 0;
      const jitter =
        (offRng() - 0.5) * 2 * umpNoiseScale * Math.max(2, cand.perf);
      const umpScore =
        cand.perf * (1 + Math.max(-0.24, Math.min(0.32, uBias * 0.022))) +
        cBias +
        refOffEcho +
        jitter;
      return { p: cand.p, umpScore };
    })
    .sort((x, y) => y.umpScore - x.umpScore);

  const official = {
    v3: officialRanked[0]?.p || "",
    v2: officialRanked[1]?.p || "",
    v1: officialRanked[2]?.p || "",
  };

  return { picksBySeat, official };
}

/**
 * Run the full 2026 → 2027 Season Simulation across all 207 matches of the 2027 AFL Fixture,
 * including both all 5 predictors AND simulated official AFL Brownlow results modeled from
 * the real 2026 AFL Brownlow Medal umpire votes.
 */
export function simulate2027From2026({
  seedRoll = 0,
  respect2027Transfers = true,
} = {}) {
  const analysis = get2026TippingAnalysis();

  // Group 2026 matches by unordered club pair
  const poolByPair = {};
  analysis.decodedMatches.forEach((m) => {
    const key = [m.h, m.a].sort().join("-");
    if (!poolByPair[key]) poolByPair[key] = [];
    poolByPair[key].push(m);
  });

  // Group 2027 matches by unordered club pair
  const f27ByPair = {};
  FIXTURES.forEach((m) => {
    const key = [m.h, m.a].sort().join("-");
    if (!f27ByPair[key]) f27ByPair[key] = [];
    f27ByPair[key].push(m);
  });

  // Match 2027 fixtures to 2026 fixtures:
  // Pass 1: exact (h, a) -> Pass 2: swapped (a, h) -> Pass 3: simulated double-up
  const matchMapping = {};
  Object.entries(f27ByPair).forEach(([pairKey, list27]) => {
    const available26 = [...(poolByPair[pairKey] || [])];
    const used26Ids = new Set();

    // Pass 1: exact Home/Away match
    list27.forEach((m27) => {
      const idx = available26.findIndex(
        (m26) => !used26Ids.has(m26.id) && m26.h === m27.h && m26.a === m27.a
      );
      if (idx >= 0) {
        used26Ids.add(available26[idx].id);
        matchMapping[m27.id] = {
          match27: m27,
          source: "exact_ha",
          match26: available26[idx],
        };
      }
    });

    // Pass 2: same two clubs, swapped Home/Away
    list27.forEach((m27) => {
      if (matchMapping[m27.id]) return;
      const idx = available26.findIndex((m26) => !used26Ids.has(m26.id));
      if (idx >= 0) {
        used26Ids.add(available26[idx].id);
        matchMapping[m27.id] = {
          match27: m27,
          source: "exact_swapped",
          match26: available26[idx],
        };
      }
    });

    // Pass 3: extra 2027 double-up (not played twice in 2026)
    list27.forEach((m27) => {
      if (matchMapping[m27.id]) return;
      matchMapping[m27.id] = {
        match27: m27,
        source: "simulated_doubleup",
        match26: available26[0] || null,
      };
    });
  });

  const predictions = createEmptyPredictions();
  const officialVotes = {};
  const exactVotesByPlayer = {};
  const doubleUpVotesByPlayer = {};
  const exactOfficialByPlayer = {};
  const doubleUpOfficialByPlayer = {};
  const doubleUpDetails = [];
  let exactHaCount = 0;
  let exactSwappedCount = 0;
  let simulatedDoubleUpCount = 0;
  let transferSwapsCount = 0;
  let reconstructedMissingCount = 0;

  FIXTURES.forEach((m27) => {
    const mapRec = matchMapping[m27.id];
    if (mapRec.source === "simulated_doubleup") {
      simulatedDoubleUpCount += 1;
      const { picksBySeat, official } = simulateDoubleUpMatch({
        match27: m27,
        refMatch26: mapRec.match26,
        analysis,
        seedRoll,
      });
      ALL_PREDICTORS.forEach((seat) => {
        const e = picksBySeat[seat];
        if (e && e.v3 && e.v2 && e.v1) {
          predictions[seat][m27.id] = { ...e, ok: true };
        }
      });
      if (official && official.v3 && official.v2 && official.v1) {
        officialVotes[m27.id] = { ...official, ok: true };
        doubleUpOfficialByPlayer[official.v3] =
          (doubleUpOfficialByPlayer[official.v3] || 0) + 3;
        doubleUpOfficialByPlayer[official.v2] =
          (doubleUpOfficialByPlayer[official.v2] || 0) + 2;
        doubleUpOfficialByPlayer[official.v1] =
          (doubleUpOfficialByPlayer[official.v1] || 0) + 1;
      }

      // Track Consensus double-up votes for breakdown table
      const uW = (1 - CONFIG.AFL_WEIGHT) / CONFIG.USERS.length;
      CONFIG.USERS.forEach((u) => {
        const e = picksBySeat[u];
        if (!e) return;
        doubleUpVotesByPlayer[e.v3] = (doubleUpVotesByPlayer[e.v3] || 0) + 3 * uW;
        doubleUpVotesByPlayer[e.v2] = (doubleUpVotesByPlayer[e.v2] || 0) + 2 * uW;
        doubleUpVotesByPlayer[e.v1] = (doubleUpVotesByPlayer[e.v1] || 0) + 1 * uW;
      });
      const aflE = picksBySeat[CONFIG.AFL];
      if (aflE) {
        doubleUpVotesByPlayer[aflE.v3] =
          (doubleUpVotesByPlayer[aflE.v3] || 0) + 3 * CONFIG.AFL_WEIGHT;
        doubleUpVotesByPlayer[aflE.v2] =
          (doubleUpVotesByPlayer[aflE.v2] || 0) + 2 * CONFIG.AFL_WEIGHT;
        doubleUpVotesByPlayer[aflE.v1] =
          (doubleUpVotesByPlayer[aflE.v1] || 0) + 1 * CONFIG.AFL_WEIGHT;
      }

      doubleUpDetails.push({
        match27: m27,
        refMatch26: mapRec.match26,
        picksBySeat,
        official,
      });
      return;
    }

    if (mapRec.source === "exact_ha") exactHaCount += 1;
    else exactSwappedCount += 1;

    const m26 = mapRec.match26;
    ALL_PREDICTORS.forEach((seat, sIdx) => {
      const slotRng = makeRng(
        hashStr(`${m27.id}-${seat}-slot`) + seedRoll * 3571 + sIdx * 13
      );
      let raw = m26.picks[seat];
      if (!raw) {
        reconstructedMissingCount += 1;
        raw = reconstructMissing2026Entry({
          match26: m26,
          home27: m27.h,
          away27: m27.a,
          seat,
          analysis,
          respect2027Transfers,
          rng: slotRng,
        });
      }

      const slots = [raw.v3, raw.v2, raw.v1];
      const used = new Set();
      const finalSlots = slots.map((p) => {
        const isValidClub =
          !respect2027Transfers ||
          PLAYER_TO_CLUB[p] === m27.h ||
          PLAYER_TO_CLUB[p] === m27.a;
        if (p && isValidClub && !used.has(p)) {
          used.add(p);
          return p;
        }
        if (p && !isValidClub) transferSwapsCount += 1;
        const rep = pickReplacementPlayer({
          home: m27.h,
          away: m27.a,
          vacatedClub: p ? analysis.player2026Club[p] : null,
          excludeSet: used,
          seat,
          analysis,
          rng: slotRng,
        });
        if (rep) used.add(rep);
        return rep;
      });

      predictions[seat][m27.id] = {
        v3: finalSlots[0],
        v2: finalSlots[1],
        v1: finalSlots[2],
        ok: true,
      };
    });

    // Carry over exact 2026 official AFL Brownlow 3-2-1 votes (respecting 2027 transfers if enabled)
    if (m26.official) {
      const offRng = makeRng(
        hashStr(`${m27.id}-Official-slot`) + seedRoll * 3571 + 911
      );
      const usedOff = new Set();
      const offSlots = [m26.official.v3, m26.official.v2, m26.official.v1].map(
        (p) => {
          const isValidClub =
            !respect2027Transfers ||
            PLAYER_TO_CLUB[p] === m27.h ||
            PLAYER_TO_CLUB[p] === m27.a;
          if (p && isValidClub && !usedOff.has(p)) {
            usedOff.add(p);
            return p;
          }
          const rep = pickReplacementPlayer({
            home: m27.h,
            away: m27.a,
            vacatedClub: p ? analysis.player2026Club[p] : null,
            excludeSet: usedOff,
            seat: "Official",
            analysis,
            rng: offRng,
          });
          if (rep) usedOff.add(rep);
          return rep;
        }
      );
      officialVotes[m27.id] = {
        v3: offSlots[0],
        v2: offSlots[1],
        v1: offSlots[2],
        ok: true,
      };
      exactOfficialByPlayer[offSlots[0]] =
        (exactOfficialByPlayer[offSlots[0]] || 0) + 3;
      exactOfficialByPlayer[offSlots[1]] =
        (exactOfficialByPlayer[offSlots[1]] || 0) + 2;
      exactOfficialByPlayer[offSlots[2]] =
        (exactOfficialByPlayer[offSlots[2]] || 0) + 1;
    }

    // Track exact-match Consensus votes
    const uW = (1 - CONFIG.AFL_WEIGHT) / CONFIG.USERS.length;
    CONFIG.USERS.forEach((u) => {
      const e = predictions[u][m27.id];
      if (!e) return;
      exactVotesByPlayer[e.v3] = (exactVotesByPlayer[e.v3] || 0) + 3 * uW;
      exactVotesByPlayer[e.v2] = (exactVotesByPlayer[e.v2] || 0) + 2 * uW;
      exactVotesByPlayer[e.v1] = (exactVotesByPlayer[e.v1] || 0) + 1 * uW;
    });
    const aflE = predictions[CONFIG.AFL][m27.id];
    if (aflE) {
      exactVotesByPlayer[aflE.v3] =
        (exactVotesByPlayer[aflE.v3] || 0) + 3 * CONFIG.AFL_WEIGHT;
      exactVotesByPlayer[aflE.v2] =
        (exactVotesByPlayer[aflE.v2] || 0) + 2 * CONFIG.AFL_WEIGHT;
      exactVotesByPlayer[aflE.v1] =
        (exactVotesByPlayer[aflE.v1] || 0) + 1 * CONFIG.AFL_WEIGHT;
    }
  });

  // Compute simulated 2027 standings for Official, Consensus, and each predictor
  const officialStandings = calcOfficialStandings(officialVotes);
  const standingsByView = {
    Consensus: calcStandings(predictions, "Consensus", 1, 24).list,
    Official: officialStandings.list,
  };
  ALL_PREDICTORS.forEach((seat) => {
    standingsByView[seat] = calcStandings(predictions, seat, 1, 24).list;
  });

  // Score every predictor + Consensus against the simulated 2027 official Brownlow count
  const accuracyBoard = calcTipsterAccuracy(predictions, officialVotes).map(
    (row) => {
      const hist = analysis.accuracy2026ByName?.[row.name] || null;
      return {
        ...row,
        acc2026Pct: hist ? hist.accuracyPct : null,
        exactV3_2026Pct: hist ? hist.exactV3Pct : null,
        points2026: hist ? hist.points : null,
        games2026: hist ? hist.gamesScored : null,
      };
    }
  );

  // Enrich leaderboard with 2026 comparison & exact vs double-up split
  const buildComparisonRows = (viewKey) => {
    const list = standingsByView[viewKey] || [];
    const base2026 = analysis.totals2026ByView[viewKey] || {};
    const isCons = viewKey === "Consensus";
    const isOff = viewKey === "Official";

    return list.map((rec, idx) => {
      const v2026 = round1(base2026[rec.p] || 0);
      const v2027 = round1(rec.tot);
      const delta = round1(v2027 - v2026);
      const exactV = isCons
        ? round1(exactVotesByPlayer[rec.p] || 0)
        : isOff
        ? round1(exactOfficialByPlayer[rec.p] || 0)
        : null;
      const duV = isCons
        ? round1(doubleUpVotesByPlayer[rec.p] || 0)
        : isOff
        ? round1(doubleUpOfficialByPlayer[rec.p] || 0)
        : null;
      return {
        rank: idx + 1,
        p: rec.p,
        c: rec.c,
        clubName: clubName(rec.c),
        v2026,
        v2027,
        delta,
        exactV,
        duV,
        c3: rec.c3,
        c2: rec.c2,
        c1: rec.c1,
      };
    });
  };

  return {
    predictions,
    officialVotes,
    officialStandings,
    accuracyBoard,
    standingsByView,
    buildComparisonRows,
    doubleUpDetails,
    analysis,
    stats: {
      totalMatches: FIXTURES.length,
      exactMatches: exactHaCount + exactSwappedCount,
      exactHaCount,
      exactSwappedCount,
      simulatedDoubleUpCount,
      transferSwapsCount,
      reconstructedMissingCount,
      transfersCount: analysis.transfers.length,
      officialMatchesCount: Object.keys(officialVotes).length,
    },
  };
}
