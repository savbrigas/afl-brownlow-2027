import { CONFIG, clubName } from "../data/config";
import { CLUB_VOTE_BLEED_BASELINE } from "../data/clubVoteBleed";
import { FIXTURES } from "../data/fixtures";
import { PLAYER_TO_CLUB } from "../data/players";
import { calcStandings } from "./consensus";
import { calcClubStrengths } from "./venueIntel";

const ALL_CLUBS = Object.keys(CONFIG.CLUBS);

function round1(n) {
  return Math.round(n * 10) / 10;
}

function round2(n) {
  return Math.round(n * 100) / 100;
}

function clamp(v, lo, hi) {
  return Math.max(lo, Math.min(hi, v));
}

function calcMatchConsensusMap(predictions, matchId) {
  const map = {};
  const activeUsers = CONFIG.USERS.filter((u) => {
    const e = predictions?.[u]?.[matchId];
    return e && e.ok && e.v3 && e.v2 && e.v1;
  });
  const aflEntry = predictions?.[CONFIG.AFL]?.[matchId];
  const hasAfl = Boolean(
    aflEntry && aflEntry.ok && aflEntry.v3 && aflEntry.v2 && aflEntry.v1
  );
  if (!activeUsers.length && !hasAfl) return { map, hasVotes: false };

  const uW = activeUsers.length
    ? hasAfl
      ? (1 - CONFIG.AFL_WEIGHT) / activeUsers.length
      : 1 / activeUsers.length
    : 0;
  const aW = hasAfl ? (activeUsers.length ? CONFIG.AFL_WEIGHT : 1) : 0;

  const add = (p, pts, w) => {
    if (!p || w <= 0) return;
    map[p] = (map[p] || 0) + pts * w;
  };
  activeUsers.forEach((u) => {
    const e = predictions[u][matchId];
    add(e.v3, 3, uW);
    add(e.v2, 2, uW);
    add(e.v1, 1, uW);
  });
  if (hasAfl) {
    add(aflEntry.v3, 3, aW);
    add(aflEntry.v2, 2, aW);
    add(aflEntry.v1, 1, aW);
  }
  return { map, hasVotes: true };
}

/**
 * #8 Club "Vote Bleed" Engine:
 * Combines 2023–2026 AFL historical vote concession baseline with live 2027 consensus votes
 * to rank which clubs surrender the most Brownlow votes & highest opposition BL scores.
 */
export function buildClubVoteBleed(predictions = {}, matchStats = {}) {
  const liveBuckets = {};
  ALL_CLUBS.forEach((c) => {
    liveBuckets[c] = { games: 0, oppVotes: 0, opp3v: 0, oppTop1BL: 0, blGames: 0 };
  });

  let liveScoredMatches = 0;

  FIXTURES.forEach((m) => {
    const { map, hasVotes } = calcMatchConsensusMap(predictions, m.id);
    if (!hasVotes) return;
    liveScoredMatches += 1;

    let hVotes = 0;
    let aVotes = 0;
    let topPlayer = null;
    let topPts = -1;
    Object.entries(map).forEach(([p, pts]) => {
      const c = PLAYER_TO_CLUB[p];
      if (c === m.h) hVotes += pts;
      else if (c === m.a) aVotes += pts;
      if (pts > topPts) {
        topPts = pts;
        topPlayer = p;
      }
    });
    const topClub = topPlayer ? PLAYER_TO_CLUB[topPlayer] : null;

    if (liveBuckets[m.h]) {
      liveBuckets[m.h].games += 1;
      liveBuckets[m.h].oppVotes += aVotes;
      if (topClub === m.a) liveBuckets[m.h].opp3v += 1;
    }
    if (liveBuckets[m.a]) {
      liveBuckets[m.a].games += 1;
      liveBuckets[m.a].oppVotes += hVotes;
      if (topClub === m.h) liveBuckets[m.a].opp3v += 1;
    }
  });

  // Also check live matchStats for opposition top-1 BL scores if available
  Object.values(matchStats || {}).forEach((ms) => {
    if (!ms || !Array.isArray(ms.players) || !ms.players.length) return;
    const h = ms.home_club;
    const a = ms.away_club;
    if (!liveBuckets[h] || !liveBuckets[a]) return;
    const maxDi = (club) =>
      Math.max(
        0,
        ...ms.players
          .filter((pl) => pl.c === club)
          .map((pl) => Number(pl.di) || 0)
      );
    if (maxDi(a) > 0) {
      liveBuckets[h].blGames += 1;
      liveBuckets[h].oppTop1BL += Math.min(96, 48 + maxDi(a) * 1.15);
    }
    if (maxDi(h) > 0) {
      liveBuckets[a].blGames += 1;
      liveBuckets[a].oppTop1BL += Math.min(96, 48 + maxDi(h) * 1.15);
    }
  });

  const byClub = {};
  const list = ALL_CLUBS.map((club) => {
    const base = CLUB_VOTE_BLEED_BASELINE[club] || {
      g: 90,
      oppVotesPg: 3.0,
      opp3vPct: 50,
      oppTop1BL: 77.0,
      oppTop3BL: 71.0,
      midBleedPct: 72,
      fwdBleedPct: 14,
    };
    const live = liveBuckets[club];
    const hasLive = live.games > 0;
    const liveVotesPg = hasLive ? live.oppVotes / live.games : base.oppVotesPg;
    const live3vPct = hasLive
      ? Math.round((live.opp3v / live.games) * 100)
      : base.opp3vPct;

    // Smoothly blend live 2027 (up to 70% weight as games accumulate) with 2023-26 baseline
    const liveW = hasLive ? Math.min(0.7, live.games / 12) : 0;
    const blendedVotesPg = round2(
      liveVotesPg * liveW + base.oppVotesPg * (1 - liveW)
    );
    const blended3vPct = Math.round(
      live3vPct * liveW + base.opp3vPct * (1 - liveW)
    );

    // 0-100 Softness index (higher = concedes MORE votes to opponents -> juicy matchup!)
    const bleedScore = Math.round(
      clamp(((blendedVotesPg - 1.5) / 3.6) * 100, 5, 99)
    );
    let tier = "Neutral";
    let tone = "info";
    if (blendedVotesPg >= 3.65) {
      tier = "Prime Target";
      tone = "ok";
    } else if (blendedVotesPg >= 3.15) {
      tier = "Soft Matchup";
      tone = "ok";
    } else if (blendedVotesPg <= 2.35) {
      tier = "Lockdown";
      tone = "err";
    } else if (blendedVotesPg <= 2.75) {
      tier = "Stingy";
      tone = "warn";
    }

    const rec = {
      club,
      name: clubName(club),
      liveGames: live.games,
      liveVotesPg: hasLive ? round2(liveVotesPg) : null,
      live3vPct: hasLive ? live3vPct : null,
      baseVotesPg: base.oppVotesPg,
      base3vPct: base.opp3vPct,
      blendedVotesPg,
      blended3vPct,
      oppTop1BL: base.oppTop1BL,
      oppTop3BL: base.oppTop3BL,
      midBleedPct: base.midBleedPct,
      fwdBleedPct: base.fwdBleedPct,
      bleedScore,
      tier,
      tone,
    };
    byClub[club] = rec;
    return rec;
  }).sort((a, b) => b.blendedVotesPg - a.blendedVotesPg || b.oppTop1BL - a.oppTop1BL);

  return {
    liveScoredMatches,
    byClub,
    list,
  };
}

/**
 * #7 Club "Run Home" Schedule Difficulty Matrix:
 * Evaluates each club's upcoming fixtures (Next 5, Next 8, or Full Remaining) using
 * opponent Vote Bleed + Club Strength so tipsters see who has the softest run for polling votes.
 */
export function buildClubRunHomeMatrix(
  predictions = {},
  matchStats = {},
  windowSize = 5
) {
  const standings = calcStandings(predictions, "Consensus", 1, 24);
  const lastR = standings.lastR || 0;
  const startR = lastR >= 24 ? 19 : lastR + 1;
  const bleed = buildClubVoteBleed(predictions, matchStats);
  const strengths = calcClubStrengths(predictions);

  const byClub = {};
  const list = ALL_CLUBS.map((club) => {
    const upcoming = FIXTURES.filter(
      (m) => m.r >= startR && (m.h === club || m.a === club)
    );
    const slice = windowSize === "all" ? upcoming : upcoming.slice(0, windowSize);

    const games = slice.map((m) => {
      const isHome = m.h === club;
      const opp = isHome ? m.a : m.h;
      const oppBleed = bleed.byClub[opp];
      const oppStr = strengths[opp];
      // Combine opp vote bleed (65%) + opp weakness from Club Strength (35%) + small home boost
      const bleedEase = oppBleed ? oppBleed.bleedScore : 50;
      const strEase = oppStr
        ? clamp(Math.round(((20 - (oppStr.expWins || 11.5)) / 14) * 100), 10, 95)
        : 50;
      const homeAdj = isHome ? 6 : -4;
      const easeScore = clamp(
        Math.round(bleedEase * 0.65 + strEase * 0.35 + homeAdj),
        5,
        99
      );

      let diff = "med";
      let diffLabel = "Medium";
      if (easeScore >= 64) {
        diff = "easy";
        diffLabel = "Soft";
      } else if (easeScore <= 40) {
        diff = "hard";
        diffLabel = "Tough";
      }

      return {
        matchId: m.id,
        round: m.r,
        opp,
        oppName: clubName(opp),
        isHome,
        venue: m.v || "",
        easeScore,
        diff,
        diffLabel,
        oppVotesPg: oppBleed?.blendedVotesPg ?? 3.0,
      };
    });

    const avgEase = games.length
      ? Math.round(games.reduce((s, g) => s + g.easeScore, 0) / games.length)
      : 50;
    const easyCount = games.filter((g) => g.diff === "easy").length;
    const hardCount = games.filter((g) => g.diff === "hard").length;
    const avgOppBleed = games.length
      ? round2(games.reduce((s, g) => s + g.oppVotesPg, 0) / games.length)
      : 3.0;
    // Expected extra votes for club's #1 pollster over this window vs neutral 3.0v/g schedule
    const voteBoost = round1((avgOppBleed - 3.0) * games.length * 0.42);

    let verdict = "Balanced";
    let tone = "info";
    if (avgEase >= 60) {
      verdict = "Soft Run";
      tone = "ok";
    } else if (avgEase <= 44) {
      verdict = "Brutal Run";
      tone = "err";
    }

    const rec = {
      club,
      name: clubName(club),
      games,
      avgEase,
      easyCount,
      hardCount,
      avgOppBleed,
      voteBoost,
      verdict,
      tone,
      nextGame: games[0] || null,
    };
    byClub[club] = rec;
    return rec;
  }).sort((a, b) => b.avgEase - a.avgEase || b.avgOppBleed - a.avgOppBleed);

  return {
    startR,
    lastR,
    windowSize,
    byClub,
    list,
    bleed,
  };
}
