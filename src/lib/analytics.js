import { CONFIG, clubName } from "../data/config";
import { FIXTURES, ROUNDS } from "../data/fixtures";
import { MATCHES_2026, PLAYERS_2026 } from "../data/history2026";
import { PLAYER_HISTORY } from "../data/playerHistory";
import { PLAYER_TO_CLUB } from "../data/players";
import { calcStandings, formatVotes } from "./consensus";
import { LEG_TYPES, calcMultiOdds, evaluateLeg } from "./betBuilder";
import { calcProjectedPace } from "./insights";

/**
 * Helper: build a player-to-points map for a single confirmed entry { v3, v2, v1 }.
 */
function entryToPoints(entry) {
  if (!entry || !entry.ok || !entry.v3 || !entry.v2 || !entry.v1) return null;
  return { [entry.v3]: 3, [entry.v2]: 2, [entry.v1]: 1 };
}

/**
 * Compute consensus-weighted player votes for a single match across all OTHER sources
 * (or overall consensus) so we can compare a tipster against the group fairly.
 */
function matchConsensusPoints(pred, matchId) {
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
 * Tipster Profile Insights for a given seat (Gunners, Rags, Niko, Jarrod).
 * Calculates:
 * - Favoured Players (highest positive delta vs Consensus on games the user tipped)
 * - Cold Players (biggest negative delta vs Consensus on games the user tipped)
 * - Favoured Clubs (club vote delta vs Consensus)
 * - Risky vs Safe (Contrarian Score 0-100, label, v3 agreement %, lone wolf calls)
 * - 3-Vote Specialist (player given most 3-vote games by this tipster)
 * - Pairwise agreement with every other mate
 */
export function calcTipsterProfile(pred, seat) {
  const userMap = pred?.[seat] || {};
  const userVotesByPlayer = {};
  const consVotesByPlayer = {};
  const userVotesByClub = {};
  const consVotesByClub = {};
  const user3sByPlayer = {};

  let confirmedGames = 0;
  let sharedGames = 0;
  let v3ConsensusMatches = 0;
  let loneWolfCalls = 0;
  let totalDivergence = 0;
  let maxPossibleDivergence = 0;

  const pairwise = {};
  CONFIG.USERS.filter((u) => u !== seat).forEach((mate) => {
    pairwise[mate] = { shared: 0, exactV3: 0, overlapSum: 0 };
  });

  FIXTURES.forEach((m) => {
    const e = userMap[m.id];
    const uPts = entryToPoints(e);
    if (!uPts) return;

    confirmedGames += 1;
    user3sByPlayer[e.v3] = (user3sByPlayer[e.v3] || 0) + 1;

    Object.entries(uPts).forEach(([p, pts]) => {
      userVotesByPlayer[p] = (userVotesByPlayer[p] || 0) + pts;
      const c = PLAYER_TO_CLUB[p] || m.h;
      userVotesByClub[c] = (userVotesByClub[c] || 0) + pts;
    });

    // Compare against consensus on the exact same match so missing rounds don't skew bias
    const cPts = matchConsensusPoints(pred, m.id);
    if (cPts) {
      Object.entries(cPts).forEach(([p, pts]) => {
        consVotesByPlayer[p] = (consVotesByPlayer[p] || 0) + pts;
        const c = PLAYER_TO_CLUB[p] || m.h;
        consVotesByClub[c] = (consVotesByClub[c] || 0) + pts;
      });
    }

    // Check other human mates on this match
    const otherMates = CONFIG.USERS.filter((u) => {
      if (u === seat) return false;
      const oe = pred?.[u]?.[m.id];
      return oe && oe.ok && oe.v3 && oe.v2 && oe.v1;
    });

    if (otherMates.length > 0 && cPts) {
      sharedGames += 1;

      // Consensus top-vote player for this game
      const consTop = Object.entries(cPts).sort((a, b) => b[1] - a[1])[0]?.[0];
      if (consTop === e.v3) v3ConsensusMatches += 1;

      // Did NO other mate give 3 votes to our 3-vote pick?
      const anyMateSameV3 = otherMates.some((u) => pred[u][m.id].v3 === e.v3);
      if (!anyMateSameV3) loneWolfCalls += 1;

      // L1 divergence between user's 3-2-1 vector and consensus vector (max L1 = 12)
      const allPlayers = new Set([...Object.keys(uPts), ...Object.keys(cPts)]);
      let l1 = 0;
      allPlayers.forEach((p) => {
        l1 += Math.abs((uPts[p] || 0) - (cPts[p] || 0));
      });
      totalDivergence += l1;
      maxPossibleDivergence += 10; // practical ceiling for full disagreement
    }

    // Pairwise mate similarity
    otherMates.forEach((mate) => {
      const me = pred[mate][m.id];
      pairwise[mate].shared += 1;
      if (me.v3 === e.v3) pairwise[mate].exactV3 += 1;
      const setA = new Set([e.v3, e.v2, e.v1]);
      const overlap = [me.v3, me.v2, me.v1].filter((p) => setA.has(p)).length;
      pairwise[mate].overlapSum += overlap / 3;
    });
  });

  // Player deltas (user votes minus consensus votes on the matches the user tipped)
  const allPlayerNames = new Set([
    ...Object.keys(userVotesByPlayer),
    ...Object.keys(consVotesByPlayer),
  ]);
  const playerDeltas = [...allPlayerNames].map((p) => {
    const userV = userVotesByPlayer[p] || 0;
    const consV = consVotesByPlayer[p] || 0;
    return {
      p,
      c: PLAYER_TO_CLUB[p] || "",
      userV,
      consV,
      delta: userV - consV,
    };
  });

  const favouredPlayers = [...playerDeltas]
    .filter((x) => x.delta > 0.05)
    .sort((a, b) => b.delta - a.delta || b.userV - a.userV)
    .slice(0, 6);

  const coldPlayers = [...playerDeltas]
    .filter((x) => x.delta < -0.05)
    .sort((a, b) => a.delta - b.delta || b.consV - a.consV)
    .slice(0, 6);

  // Club deltas
  const clubDeltas = Object.keys(CONFIG.CLUBS)
    .map((c) => {
      const userV = userVotesByClub[c] || 0;
      const consV = consVotesByClub[c] || 0;
      return {
        c,
        name: clubName(c),
        userV,
        consV,
        delta: userV - consV,
      };
    })
    .filter((x) => x.userV > 0 || x.consV > 0);

  const favouredClubs = [...clubDeltas]
    .filter((x) => x.delta > 0.05)
    .sort((a, b) => b.delta - a.delta || b.userV - a.userV)
    .slice(0, 5);

  const fadedClubs = [...clubDeltas]
    .filter((x) => x.delta < -0.05)
    .sort((a, b) => a.delta - b.delta || b.consV - a.consV)
    .slice(0, 5);

  // Risky vs Safe Contrarian Score (0 = pure consensus, 100 = total rogue)
  const riskScore =
    sharedGames > 0
      ? Math.min(
          100,
          Math.round((totalDivergence / Math.max(1, maxPossibleDivergence)) * 145)
        )
      : 0;

  let style = { label: "Not Enough Data", tone: "neutral", blurb: "" };
  if (sharedGames > 0) {
    if (riskScore <= 26) {
      style = {
        label: "Consensus Anchor (Safe)",
        tone: "ok",
        blurb: "Rarely strays from the group — steady, high-floor Brownlow eye.",
      };
    } else if (riskScore <= 46) {
      style = {
        label: "Balanced Eye",
        tone: "info",
        blurb: "Mostly aligned with the boys, with selective bold 3-vote swings.",
      };
    } else if (riskScore <= 66) {
      style = {
        label: "Bold Caller (Spicy)",
        tone: "warn",
        blurb: "Loves backing pod midfielders and fading the consensus favourites.",
      };
    } else {
      style = {
        label: "Rogue Contrarian (High Risk)",
        tone: "err",
        blurb: "Marches to their own beat — massive upside if the umpires agree.",
      };
    }
  }

  const v3AgreementPct =
    sharedGames > 0 ? Math.round((v3ConsensusMatches / sharedGames) * 100) : 0;

  const top3VotePlayer = Object.entries(user3sByPlayer)
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))[0];

  const mateSimilarity = Object.entries(pairwise)
    .map(([mate, s]) => ({
      mate,
      shared: s.shared,
      top3Pct: s.shared ? Math.round((s.overlapSum / s.shared) * 100) : 0,
      exactV3Pct: s.shared ? Math.round((s.exactV3 / s.shared) * 100) : 0,
    }))
    .sort((a, b) => b.top3Pct - a.top3Pct || b.exactV3Pct - a.exactV3Pct);

  return {
    seat,
    confirmedGames,
    sharedGames,
    uniquePlayers: Object.keys(userVotesByPlayer).length,
    riskScore,
    style,
    v3AgreementPct,
    loneWolfCalls,
    top3VotePlayer: top3VotePlayer
      ? {
          p: top3VotePlayer[0],
          c: PLAYER_TO_CLUB[top3VotePlayer[0]] || "",
          count: top3VotePlayer[1],
        }
      : null,
    favouredPlayers,
    coldPlayers,
    favouredClubs,
    fadedClubs,
    mateSimilarity,
  };
}

/**
 * 4x4 pairwise agreement matrix across all human predictors.
 */
export function calcAgreementMatrix(pred) {
  const matrix = {};
  CONFIG.USERS.forEach((uA) => {
    matrix[uA] = {};
    CONFIG.USERS.forEach((uB) => {
      if (uA === uB) {
        matrix[uA][uB] = { pct: 100, shared: 0, self: true };
        return;
      }
      let shared = 0;
      let overlapSum = 0;
      FIXTURES.forEach((m) => {
        const a = pred?.[uA]?.[m.id];
        const b = pred?.[uB]?.[m.id];
        if (!a?.ok || !b?.ok || !a.v3 || !b.v3) return;
        shared += 1;
        const setA = new Set([a.v3, a.v2, a.v1]);
        const overlap = [b.v3, b.v2, b.v1].filter((p) => setA.has(p)).length;
        overlapSum += overlap / 3;
      });
      matrix[uA][uB] = {
        pct: shared ? Math.round((overlapSum / shared) * 100) : null,
        shared,
        self: false,
      };
    });
  });
  return matrix;
}

/**
 * Match Consensus & Biggest Debates across all matches (or a specific round).
 */
export function calcMatchDebates(pred, roundFilter = "ALL") {
  const games = [];

  FIXTURES.forEach((m) => {
    if (roundFilter !== "ALL" && m.r !== Number(roundFilter)) return;

    const matePicks = CONFIG.USERS.map((u) => {
      const e = pred?.[u]?.[m.id];
      const ok = Boolean(e && e.ok && e.v3 && e.v2 && e.v1);
      return {
        seat: u,
        ok,
        v3: ok ? e.v3 : "",
        v2: ok ? e.v2 : "",
        v1: ok ? e.v1 : "",
        note: ok ? (e.note || "").trim() : "",
      };
    }).filter((x) => x.ok);

    if (matePicks.length < 2) return;

    const afl = pred?.[CONFIG.AFL]?.[m.id];
    const hasAfl = Boolean(afl && afl.ok && afl.v3 && afl.v2 && afl.v1);

    const v3Counts = {};
    const allPickedPlayers = new Set();
    matePicks.forEach((p) => {
      v3Counts[p.v3] = (v3Counts[p.v3] || 0) + 1;
      allPickedPlayers.add(p.v3);
      allPickedPlayers.add(p.v2);
      allPickedPlayers.add(p.v1);
    });

    const uniqueV3 = Object.keys(v3Counts).length;
    const topV3Entry = Object.entries(v3Counts).sort((a, b) => b[1] - a[1])[0];

    // Pairwise average overlap among confirmed mates (0-100%)
    let pairCount = 0;
    let overlapAcc = 0;
    for (let i = 0; i < matePicks.length; i += 1) {
      for (let j = i + 1; j < matePicks.length; j += 1) {
        const a = matePicks[i];
        const b = matePicks[j];
        const setA = new Set([a.v3, a.v2, a.v1]);
        const overlap = [b.v3, b.v2, b.v1].filter((p) => setA.has(p)).length;
        const v3Bonus = a.v3 === b.v3 ? 1 : 0;
        overlapAcc += (overlap / 3) * 0.65 + v3Bonus * 0.35;
        pairCount += 1;
      }
    }

    const agreementPct = pairCount ? Math.round((overlapAcc / pairCount) * 100) : 0;
    const controversy = 100 - agreementPct;

    let category = "moderate";
    let label = "Mixed Views";
    let tone = "info";

    if (uniqueV3 === 1 && agreementPct >= 80) {
      category = "lock";
      label =
        matePicks.length === CONFIG.USERS.length
          ? "Unanimous Lock"
          : `${matePicks.length}/4 Unanimous`;
      tone = "ok";
    } else if (uniqueV3 >= 3 || agreementPct <= 50) {
      category = "split";
      label = uniqueV3 >= 4 ? "4-Way Chaos Split" : `Biggest Split (${uniqueV3} diff 3v)`;
      tone = "err";
    } else if (uniqueV3 === 2 && topV3Entry[1] === Math.floor(matePicks.length / 2)) {
      category = "split";
      label = "50/50 Split";
      tone = "warn";
    }

    games.push({
      match: m,
      matePicks,
      aflPick: hasAfl ? { v3: afl.v3, v2: afl.v2, v1: afl.v1 } : null,
      uniqueV3,
      topV3Player: topV3Entry[0],
      topV3Count: topV3Entry[1],
      totalUniquePlayers: allPickedPlayers.size,
      agreementPct,
      controversy,
      category,
      label,
      tone,
    });
  });

  const locksCount = games.filter((g) => g.category === "lock").length;
  const splitsCount = games.filter((g) => g.category === "split").length;
  const avgAgreement = games.length
    ? Math.round(
        games.reduce((sum, g) => sum + g.agreementPct, 0) / games.length
      )
    : 0;

  return { games, locksCount, splitsCount, avgAgreement };
}

/**
 * Standings computed strictly from Official Brownlow Night votes.
 */
export function calcOfficialStandings(officialVotes = {}) {
  const map = {};
  let lastR = 0;
  let scoredGames = 0;

  const add = (player, fallbackClub, round, pts, tier) => {
    if (!player) return;
    if (!map[player]) {
      map[player] = {
        p: player,
        c: PLAYER_TO_CLUB[player] || fallbackClub || "",
        tot: 0,
        c3: 0,
        c2: 0,
        c1: 0,
        rnd: {},
      };
    }
    const rec = map[player];
    rec.tot += pts;
    rec[tier] += 1;
    rec.rnd[round] = (rec.rnd[round] || 0) + pts;
  };

  FIXTURES.forEach((m) => {
    const e = officialVotes?.[m.id];
    if (!e || !e.ok || !e.v3 || !e.v2 || !e.v1) return;
    scoredGames += 1;
    if (m.r > lastR) lastR = m.r;
    add(e.v3, m.h, m.r, 3, "c3");
    add(e.v2, m.h, m.r, 2, "c2");
    add(e.v1, m.h, m.r, 1, "c1");
  });

  const list = Object.values(map).sort(
    (a, b) =>
      b.tot - a.tot || b.c3 - a.c3 || b.c2 - a.c2 || a.p.localeCompare(b.p)
  );

  return {
    list,
    lastR,
    scoredGames,
    totalGames: FIXTURES.length,
    isComplete: scoredGames >= FIXTURES.length,
  };
}

/**
 * Score Gunners, Rags, Niko, Jarrod, AFL.com.au, and Consensus against Official Brownlow Votes.
 * Per-match accuracy points (max 6 pts per match):
 *  - Exact 3v match: +3
 *  - Exact 2v match: +2
 *  - Exact 1v match: +1
 *  - Player picked in your 3-2-1 who polled in official 3-2-1 (different slot): +1
 */
export function calcTipsterAccuracy(pred, officialVotes = {}) {
  const officialMatches = FIXTURES.filter((m) => {
    const o = officialVotes?.[m.id];
    return o && o.ok && o.v3 && o.v2 && o.v1;
  });

  if (!officialMatches.length) return [];

  const contestants = ["Consensus", ...CONFIG.USERS, CONFIG.AFL];

  const rows = contestants.map((name) => {
    let gamesScored = 0;
    let points = 0;
    let exactV3 = 0;
    let exactAll = 0;
    let top3Hits = 0;

    officialMatches.forEach((m) => {
      const off = officialVotes[m.id];
      const offSet = new Set([off.v3, off.v2, off.v1]);

      let pick = null;
      if (name === "Consensus") {
        const cPts = matchConsensusPoints(pred, m.id);
        if (cPts) {
          const top3 = Object.entries(cPts)
            .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
            .slice(0, 3)
            .map(([p]) => p);
          if (top3.length === 3) {
            pick = { v3: top3[0], v2: top3[1], v1: top3[2] };
          }
        }
      } else {
        const e = pred?.[name]?.[m.id];
        if (e && e.ok && e.v3 && e.v2 && e.v1) {
          pick = { v3: e.v3, v2: e.v2, v1: e.v1 };
        }
      }

      if (!pick) return;
      gamesScored += 1;

      if (pick.v3 === off.v3) {
        points += 3;
        exactV3 += 1;
      } else if (offSet.has(pick.v3)) {
        points += 1;
      }

      if (pick.v2 === off.v2) {
        points += 2;
      } else if (offSet.has(pick.v2)) {
        points += 1;
      }

      if (pick.v1 === off.v1) {
        points += 1;
      } else if (offSet.has(pick.v1)) {
        points += 1;
      }

      if (pick.v3 === off.v3 && pick.v2 === off.v2 && pick.v1 === off.v1) {
        exactAll += 1;
      }

      const hits = [pick.v3, pick.v2, pick.v1].filter((p) =>
        offSet.has(p)
      ).length;
      top3Hits += hits;
    });

    const maxPts = gamesScored * 6;
    const accuracyPct = maxPts ? Math.round((points / maxPts) * 100) : 0;
    const exactV3Pct = gamesScored
      ? Math.round((exactV3 / gamesScored) * 100)
      : 0;
    const top3Pct = gamesScored
      ? Math.round((top3Hits / (gamesScored * 3)) * 100)
      : 0;

    return {
      name,
      label: name === CONFIG.AFL ? "AFL.com.au" : name,
      isConsensus: name === "Consensus",
      gamesScored,
      points,
      maxPts,
      accuracyPct,
      exactV3,
      exactV3Pct,
      exactAll,
      top3Pct,
    };
  });

  return rows.sort(
    (a, b) =>
      b.points - a.points ||
      b.exactV3 - a.exactV3 ||
      b.accuracyPct - a.accuracyPct ||
      a.label.localeCompare(b.label)
  );
}

/**
 * Evaluate a saved Bet Builder multi against Official Brownlow Night results.
 * Auto-settles as WON / LOST once official count is complete (or early if Over cleared / Under busted).
 */
export function evaluateMultiOfficial(multi, officialStandings, ineligible = {}) {
  const legs = multi.legs || [];
  const isFinal = Boolean(officialStandings?.isComplete);

  const legResults = legs.map((leg) => {
    const live = evaluateLeg(leg, officialStandings, false, ineligible);
    const byPlayer = {};
    (officialStandings?.list || []).forEach((r) => {
      byPlayer[r.p] = r;
    });

    let settled = "live"; // 'won' | 'lost' | 'live'
    if (live.badge === "Ineligible") {
      settled = "lost";
    } else if (leg.type === LEG_TYPES.OVER_UNDER) {
      const cur = byPlayer[leg.player]?.tot || 0;
      const line = Number(leg.line);
      if (leg.direction !== "under") {
        if (cur > line) settled = "won";
        else if (isFinal) settled = "lost";
      } else {
        if (cur > line) settled = "lost";
        else if (isFinal) settled = "won";
      }
    } else if (isFinal) {
      settled = live.state === "win" ? "won" : "lost";
    }

    return { leg, live, settled };
  });

  const anyLost = legResults.some((r) => r.settled === "lost");
  const allWon = legResults.length > 0 && legResults.every((r) => r.settled === "won");
  const status = anyLost ? "lost" : allWon ? "won" : "live";

  const combinedOdds = calcMultiOdds(legs);
  const stake = Number(multi.stake) || 0;
  const payout = Math.round(combinedOdds * stake * 100) / 100;
  const netProfit =
    status === "won"
      ? Math.round((payout - stake) * 100) / 100
      : status === "lost"
      ? -stake
      : 0;

  return { legResults, status, combinedOdds, stake, payout, netProfit };
}

/**
 * Copy-friendly WhatsApp banter summary for a Tipster Profile.
 */
export function buildTipsterProfileShareText(profile) {
  if (!profile || !profile.confirmedGames) return "";
  const lines = [
    `📊 2027 Brownlow Tipster Profile — ${profile.seat}`,
    `Style: ${profile.style.label} (Risk Score: ${profile.riskScore}/100)`,
    `3-Vote Agreement w/ Group: ${profile.v3AgreementPct}% · Lone Wolf 3v Calls: ${profile.loneWolfCalls}`,
  ];

  if (profile.favouredPlayers.length) {
    const top = profile.favouredPlayers[0];
    lines.push(
      `❤️ Most Favoured Player: ${top.p} (${formatVotes(top.userV, false)}v vs ${formatVotes(top.consV, true)}v group, +${formatVotes(top.delta, true)})`
    );
  }
  if (profile.coldPlayers.length) {
    const cold = profile.coldPlayers[0];
    lines.push(
      `🧊 Coldest On: ${cold.p} (${formatVotes(cold.userV, false)}v vs ${formatVotes(cold.consV, true)}v group, ${formatVotes(cold.delta, true)})`
    );
  }
  if (profile.favouredClubs.length) {
    const club = profile.favouredClubs[0];
    lines.push(
      `🏟️ Most Favoured Club: ${club.name} (+${formatVotes(club.delta, true)}v above group)`
    );
  }
  if (profile.mateSimilarity[0]?.shared) {
    const twin = profile.mateSimilarity[0];
    lines.push(
      `🤝 Closest Tipping Twin: ${twin.mate} (${twin.top3Pct}% top-3 overlap)`
    );
  }

  return lines.join("\n");
}

/**
 * Helper used in Brownlow Night to show consensus winner vs official winner.
 */
export function getConsensusVsOfficialSummary(pred, officialVotes) {
  const cons = calcStandings(pred, "Consensus", 1, 24);
  const off = calcOfficialStandings(officialVotes);
  return {
    consLeader: cons.list[0] || null,
    offLeader: off.list[0] || null,
    officialStandings: off,
  };
}

/**
 * "Vote Stealers" Teammate Cannibalisation Radar:
 * Analyses each AFL club's vote concentration across its Top 3 pollers.
 * Tags clubs as:
 *  - "Solo Star" (top player >= 46% of club votes or >= 18% ahead of #2)
 *  - "1-2 Punch" (top 2 share >= 74% with #2 closely trailing #1)
 *  - "Crowded Midfield" (high vote-stealing risk — top player < 38% across 3+ pollers)
 */
export function calcVoteStealers(standingsList = []) {
  const byClub = {};
  Object.keys(CONFIG.CLUBS).forEach((c) => {
    byClub[c] = [];
  });
  standingsList.forEach((rec) => {
    if (byClub[rec.c]) byClub[rec.c].push(rec);
  });

  const clubs = Object.keys(CONFIG.CLUBS)
    .map((club) => {
      const players = byClub[club] || [];
      const totalVotes = players.reduce((s, r) => s + r.tot, 0);
      if (totalVotes <= 0) return null;

      const top3 = players.slice(0, 3).map((r) => ({
        p: r.p,
        tot: r.tot,
        pct: Math.round((r.tot / totalVotes) * 100),
      }));
      const restVotes = Math.max(
        0,
        totalVotes - top3.reduce((s, x) => s + x.tot, 0)
      );
      const restPct = Math.max(
        0,
        100 - top3.reduce((s, x) => s + x.pct, 0)
      );

      const p1 = top3[0]?.pct || 0;
      const p2 = top3[1]?.pct || 0;
      const gap12 = p1 - p2;

      let tag = "Balanced";
      let category = "balanced";
      let tone = "info";

      if (p1 >= 46 || (players.length >= 2 && gap12 >= 18)) {
        tag = "Solo Star";
        category = "solo";
        tone = "ok";
      } else if (players.length >= 3 && p1 <= 38) {
        tag = "Crowded Midfield";
        category = "crowded";
        tone = "err";
      } else if (players.length >= 2 && p1 + p2 >= 72 && gap12 <= 14) {
        tag = "1-2 Punch";
        category = "duo";
        tone = "warn";
      }

      return {
        club,
        name: clubName(club),
        totalVotes,
        playerCount: players.length,
        top3,
        restVotes,
        restPct,
        topShare: p1,
        tag,
        category,
        tone,
      };
    })
    .filter(Boolean)
    .sort((a, b) => a.topShare - b.topShare || b.totalVotes - a.totalVotes);

  return clubs;
}

/**
 * Deep player scouting analytics for PlayerModal & CompareModal:
 *  - 24-round heatmap (v3 / v2 / v1 / zero / bye / future)
 *  - Polling consistency %, 3-vote conversion %, current & longest polling streaks
 *  - Home vs Away & top venue splits
 *  - Per-mate totals & 3/2/1 breakdowns
 *  - Cumulative round-by-round curve
 */
export function calcPlayerDeepStats(predictions, playerName) {
  const club = PLAYER_TO_CLUB[playerName] || "";
  const sources = [...CONFIG.USERS, CONFIG.AFL];
  const consStandings = calcStandings(predictions, "Consensus", 1, 24);
  const lastR = consStandings.lastR || 0;
  const consIdx = consStandings.list.findIndex((x) => x.p === playerName);
  const consRec = consIdx >= 0 ? consStandings.list[consIdx] : null;
  const rank = consIdx >= 0 ? consIdx + 1 : null;
  const tot = consRec?.tot || 0;
  const pace = lastR > 0 ? calcProjectedPace(tot, lastR) : 0;

  const mateTotals = sources.map((src) => {
    const rec = calcStandings(predictions, src, 1, 24).list.find(
      (x) => x.p === playerName
    );
    return {
      source: src,
      label: src === CONFIG.AFL ? "AFL.com.au" : src,
      tot: rec?.tot || 0,
      c3: rec?.c3 || 0,
      c2: rec?.c2 || 0,
      c1: rec?.c1 || 0,
    };
  });

  // Index club fixtures by round
  const clubMatchByRound = {};
  FIXTURES.forEach((m) => {
    if (club && (m.h === club || m.a === club)) {
      clubMatchByRound[m.r] = m;
    }
  });

  let playedRounds = 0;
  let polledRounds = 0;
  let high3Rounds = 0;
  let currentStreak = 0;
  let longestStreak = 0;
  let runningStreak = 0;
  let homeVotes = 0;
  let awayVotes = 0;
  let homeGames = 0;
  let awayGames = 0;
  const venueMap = {};
  const byRoundTable = [];
  const cumulative = [];
  let cumAcc = 0;

  const rounds24 = ROUNDS.map((r) => {
    const m = clubMatchByRound[r] || null;
    const consV = consRec?.rnd?.[r] || 0;
    const hits = {};
    let anyMateHit = false;
    let matchScored = false;

    if (m) {
      sources.forEach((src) => {
        const e = predictions?.[src]?.[m.id];
        if (!e || !e.ok) return;
        matchScored = true;
        const pts =
          e.v3 === playerName
            ? 3
            : e.v2 === playerName
            ? 2
            : e.v1 === playerName
            ? 1
            : 0;
        if (pts) {
          hits[src] = pts;
          anyMateHit = true;
        }
      });
    }

    const isHome = Boolean(m && m.h === club);
    const opponent = m ? (isHome ? m.a : m.h) : "";
    const venue = m?.v || "";

    let status = "future";
    if (!m) {
      status = "bye";
    } else if (matchScored || r <= lastR) {
      if (matchScored) {
        playedRounds += 1;
        if (isHome) {
          homeGames += 1;
          homeVotes += consV;
        } else {
          awayGames += 1;
          awayVotes += consV;
        }
        if (venue) {
          if (!venueMap[venue]) venueMap[venue] = { venue, votes: 0, games: 0 };
          venueMap[venue].votes += consV;
          venueMap[venue].games += 1;
        }
      }
      if (consV > 0) {
        polledRounds += 1;
        runningStreak += 1;
        if (runningStreak > longestStreak) longestStreak = runningStreak;
        if (consV >= 2.25) {
          high3Rounds += 1;
          status = "v3";
        } else if (consV >= 1.25) {
          status = "v2";
        } else {
          status = "v1";
        }
      } else {
        if (matchScored) runningStreak = 0;
        status = matchScored ? "zero" : "future";
      }
    }

    if (anyMateHit && m) {
      byRoundTable.push({ m, hits, consV });
    }

    if (r <= lastR) {
      cumAcc = Math.round((cumAcc + consV) * 100) / 100;
      cumulative.push({ r, cum: cumAcc, roundV: consV });
    }

    return {
      r,
      match: m,
      isHome,
      opponent,
      venue,
      consV,
      hits,
      played: matchScored,
      status,
    };
  });

  currentStreak = runningStreak;

  const pollRatePct =
    playedRounds > 0 ? Math.round((polledRounds / playedRounds) * 100) : 0;
  const conv3vPct =
    polledRounds > 0 ? Math.round((high3Rounds / polledRounds) * 100) : 0;

  const topVenues = Object.values(venueMap)
    .filter((v) => v.votes > 0)
    .sort((a, b) => b.votes - a.votes || b.games - a.games)
    .slice(0, 4);

  return {
    player: playerName,
    club,
    rank,
    tot,
    pace,
    lastR,
    c3: consRec?.c3 || 0,
    c2: consRec?.c2 || 0,
    c1: consRec?.c1 || 0,
    playedRounds,
    polledRounds,
    pollRatePct,
    conv3vPct,
    currentStreak,
    longestStreak,
    homeVotes: Math.round(homeVotes * 100) / 100,
    awayVotes: Math.round(awayVotes * 100) / 100,
    homeGames,
    awayGames,
    topVenues,
    mateTotals,
    rounds24,
    byRoundTable,
    cumulative,
  };
}

/**
 * #1 Club Vote Power Rankings (All 18 Clubs):
 * Ranks every club by total consensus votes & votes/game (out of 6 max),
 * plus unique vote-getters and Top-1 / Top-2 concentration %.
 */
export function calcClubPowerRankings(predictions) {
  const standings = calcStandings(predictions, "Consensus", 1, 24);
  const byClub = {};
  const gamesByClub = {};

  Object.keys(CONFIG.CLUBS).forEach((c) => {
    byClub[c] = [];
    gamesByClub[c] = 0;
  });

  FIXTURES.forEach((m) => {
    const pts = matchConsensusPoints(predictions, m.id);
    if (!pts) return;
    if (gamesByClub[m.h] != null) gamesByClub[m.h] += 1;
    if (gamesByClub[m.a] != null) gamesByClub[m.a] += 1;
  });

  standings.list.forEach((rec) => {
    if (!byClub[rec.c]) byClub[rec.c] = [];
    byClub[rec.c].push(rec);
  });

  const clubs = Object.keys(CONFIG.CLUBS)
    .map((club) => {
      const players = (byClub[club] || []).sort(
        (a, b) => b.tot - a.tot || a.p.localeCompare(b.p)
      );
      const totalVotes =
        Math.round(players.reduce((s, x) => s + x.tot, 0) * 100) / 100;
      const gamesPlayed = gamesByClub[club] || 0;
      const votesPerGame =
        gamesPlayed > 0
          ? Math.round((totalVotes / gamesPlayed) * 100) / 100
          : 0;
      const leader = players[0] || null;
      const runnerUp = players[1] || null;
      const top1SharePct =
        totalVotes > 0 && leader
          ? Math.round((leader.tot / totalVotes) * 100)
          : 0;
      const top2SharePct =
        totalVotes > 0 && leader
          ? Math.round(
              ((leader.tot + (runnerUp?.tot || 0)) / totalVotes) * 100
            )
          : 0;

      let profile = "Balanced";
      let tone = "no";
      if (totalVotes === 0) {
        profile = "No Votes";
        tone = "no";
      } else if (top1SharePct >= 42) {
        profile = "One-Man Show";
        tone = "ok";
      } else if (top2SharePct >= 62 && runnerUp) {
        profile = "Two-Headed";
        tone = "warn";
      } else if (players.length >= 8) {
        profile = "Wide Spread";
        tone = "info";
      }

      return {
        club,
        name: clubName(club),
        totalVotes,
        gamesPlayed,
        votesPerGame,
        uniquePlayers: players.length,
        leader,
        runnerUp,
        top1SharePct,
        top2SharePct,
        profile,
        tone,
      };
    })
    .sort(
      (a, b) =>
        b.totalVotes - a.totalVotes ||
        b.votesPerGame - a.votesPerGame ||
        a.name.localeCompare(b.name)
    );

  const clubTierMap = {};
  clubs.forEach((item, idx) => {
    clubTierMap[item.club] = idx < 6 ? "top6" : idx < 12 ? "mid6" : "bot6";
  });

  return {
    clubs,
    clubTierMap,
    hasData: standings.list.length > 0,
    maxVotes: Math.max(1, clubs[0]?.totalVotes || 1),
  };
}

/**
 * #2 Teammate Co-Polling Pairs ("Dynamic Duos"):
 * Finds teammate pairs who poll in the exact same match most often,
 * tracking who leads (takes the higher votes) when both poll together.
 */
export function calcDynamicDuos(predictions) {
  const pairMap = {};

  FIXTURES.forEach((m) => {
    const pts = matchConsensusPoints(predictions, m.id);
    if (!pts) return;

    const byClub = {};
    Object.entries(pts).forEach(([p, v]) => {
      if (v <= 0) return;
      const c = PLAYER_TO_CLUB[p];
      if (!c) return;
      if (!byClub[c]) byClub[c] = [];
      byClub[c].push({ p, v });
    });

    Object.entries(byClub).forEach(([club, list]) => {
      if (list.length < 2) return;
      for (let i = 0; i < list.length; i += 1) {
        for (let j = i + 1; j < list.length; j += 1) {
          const [first, second] =
            list[i].p.localeCompare(list[j].p) <= 0
              ? [list[i], list[j]]
              : [list[j], list[i]];
          const key = `${club}::${first.p}::${second.p}`;
          if (!pairMap[key]) {
            pairMap[key] = {
              club,
              a: first.p,
              b: second.p,
              sharedGames: 0,
              aLed: 0,
              bLed: 0,
              tied: 0,
              aVotes: 0,
              bVotes: 0,
              rounds: [],
            };
          }
          const rec = pairMap[key];
          rec.sharedGames += 1;
          rec.aVotes += first.v;
          rec.bVotes += second.v;
          rec.rounds.push(m.r);
          if (first.v > second.v + 0.01) rec.aLed += 1;
          else if (second.v > first.v + 0.01) rec.bLed += 1;
          else rec.tied += 1;
        }
      }
    });
  });

  const all = Object.values(pairMap).map((rec) => {
    // Always orient playerA as the teammate who led more often (or polled more in shared games)
    const swap =
      rec.bLed > rec.aLed || (rec.bLed === rec.aLed && rec.bVotes > rec.aVotes);
    const playerA = swap ? rec.b : rec.a;
    const playerB = swap ? rec.a : rec.b;
    const aLed = swap ? rec.bLed : rec.aLed;
    const bLed = swap ? rec.aLed : rec.bLed;
    const aVotes = Math.round((swap ? rec.bVotes : rec.aVotes) * 10) / 10;
    const bVotes = Math.round((swap ? rec.aVotes : rec.bVotes) * 10) / 10;
    const decided = aLed + bLed;
    const aWinPct = decided > 0 ? Math.round((aLed / decided) * 100) : 50;

    return {
      key: `${rec.club}-${playerA}-${playerB}`,
      club: rec.club,
      clubName: clubName(rec.club),
      playerA,
      playerB,
      sharedGames: rec.sharedGames,
      aLed,
      bLed,
      tied: rec.tied,
      aVotes,
      bVotes,
      combinedSharedVotes: Math.round((aVotes + bVotes) * 10) / 10,
      aWinPct,
      rounds: rec.rounds.sort((x, y) => x - y),
    };
  });

  const sorted = all.sort(
    (a, b) =>
      b.sharedGames - a.sharedGames ||
      b.combinedSharedVotes - a.combinedSharedVotes ||
      a.playerA.localeCompare(b.playerA)
  );

  const multi = sorted.filter((x) => x.sharedGames >= 2);
  return (multi.length >= 4 ? multi : sorted).slice(0, 14);
}

/**
 * #3 Most Polarising Players vs Unanimous Darlings:
 * Measures season-long total vote spread across active mates (Gunners, Rags, Niko, Jarrod).
 */
export function calcPolarisingPlayers(predictions) {
  const activeMates = CONFIG.USERS.filter((u) =>
    Object.values(predictions?.[u] || {}).some((e) => e && e.ok)
  );
  if (activeMates.length < 2) {
    return { activeMates, polarising: [], unanimous: [] };
  }

  const cons = calcStandings(predictions, "Consensus", 1, 24);
  const mateMaps = {};
  activeMates.forEach((m) => {
    const map = {};
    calcStandings(predictions, m, 1, 24).list.forEach((rec) => {
      map[rec.p] = rec.tot;
    });
    mateMaps[m] = map;
  });

  const minVotes = cons.lastR >= 6 ? 4 : 1.5;
  const candidates = cons.list
    .filter((rec) => rec.tot >= minVotes)
    .slice(0, 60)
    .map((rec) => {
      const scores = activeMates.map((m) => ({
        mate: m,
        tot: mateMaps[m][rec.p] || 0,
      }));
      const sortedScores = [...scores].sort(
        (a, b) => b.tot - a.tot || a.mate.localeCompare(b.mate)
      );
      const high = sortedScores[0];
      const low = sortedScores[sortedScores.length - 1];
      const spread = Math.round((high.tot - low.tot) * 10) / 10;

      return {
        p: rec.p,
        c: rec.c,
        consTot: rec.tot,
        scores,
        high,
        low,
        spread,
        relSpread: rec.tot > 0 ? spread / rec.tot : 0,
      };
    });

  const polarising = [...candidates]
    .filter((x) => x.spread > 0)
    .sort((a, b) => b.spread - a.spread || b.consTot - a.consTot)
    .slice(0, 8);

  const unanimousMin = cons.lastR >= 6 ? 7 : 2.5;
  const unanimousPool = candidates.filter((x) => x.consTot >= unanimousMin);
  const unanimous = [...(unanimousPool.length >= 4 ? unanimousPool : candidates)]
    .sort(
      (a, b) =>
        a.relSpread - b.relSpread || a.spread - b.spread || b.consTot - a.consTot
    )
    .slice(0, 8);

  return { activeMates, polarising, unanimous };
}

/**
 * #7 Big-Game Pollers vs Flat-Track Bullies (Opponent Strength Split):
 * Splits each player's votes by opponent tier (Top-6 vs Mid-6 vs Bottom-6 clubs
 * ranked by total club votes) plus identifies their favourite opponent.
 */
export function calcOpponentStrengthSplits(predictions, clubTierMapInput = null) {
  const clubTierMap =
    clubTierMapInput || calcClubPowerRankings(predictions).clubTierMap;
  const clubTierGames = {};
  const playerMap = {};

  Object.keys(CONFIG.CLUBS).forEach((c) => {
    clubTierGames[c] = { top6: 0, mid6: 0, bot6: 0 };
  });

  FIXTURES.forEach((m) => {
    const pts = matchConsensusPoints(predictions, m.id);
    if (!pts) return;

    const hOppTier = clubTierMap[m.a] || "mid6";
    const aOppTier = clubTierMap[m.h] || "mid6";
    if (clubTierGames[m.h]) clubTierGames[m.h][hOppTier] += 1;
    if (clubTierGames[m.a]) clubTierGames[m.a][aOppTier] += 1;

    Object.entries(pts).forEach(([p, v]) => {
      if (v <= 0) return;
      const c = PLAYER_TO_CLUB[p];
      if (!c) return;
      const opp = c === m.h ? m.a : c === m.a ? m.h : null;
      if (!opp) return;
      const tier = clubTierMap[opp] || "mid6";

      if (!playerMap[p]) {
        playerMap[p] = {
          p,
          c,
          tot: 0,
          top6Votes: 0,
          mid6Votes: 0,
          bot6Votes: 0,
          byOpp: {},
        };
      }
      const rec = playerMap[p];
      rec.tot += v;
      if (tier === "top6") rec.top6Votes += v;
      else if (tier === "bot6") rec.bot6Votes += v;
      else rec.mid6Votes += v;
      rec.byOpp[opp] = (rec.byOpp[opp] || 0) + v;
    });
  });

  const byPlayer = {};
  const list = Object.values(playerMap).map((rec) => {
    const cg = clubTierGames[rec.c] || { top6: 0, mid6: 0, bot6: 0 };
    const top6Votes = Math.round(rec.top6Votes * 10) / 10;
    const mid6Votes = Math.round(rec.mid6Votes * 10) / 10;
    const bot6Votes = Math.round(rec.bot6Votes * 10) / 10;
    const tot = Math.round(rec.tot * 10) / 10;

    const top6Avg =
      cg.top6 > 0 ? Math.round((top6Votes / cg.top6) * 100) / 100 : 0;
    const mid6Avg =
      cg.mid6 > 0 ? Math.round((mid6Votes / cg.mid6) * 100) / 100 : 0;
    const bot6Avg =
      cg.bot6 > 0 ? Math.round((bot6Votes / cg.bot6) * 100) / 100 : 0;
    const diffAvg = Math.round((top6Avg - bot6Avg) * 100) / 100;

    const topOppEntry = Object.entries(rec.byOpp).sort(
      (a, b) => b[1] - a[1]
    )[0];
    const bestOpp = topOppEntry
      ? {
          club: topOppEntry[0],
          name: clubName(topOppEntry[0]),
          votes: Math.round(topOppEntry[1] * 10) / 10,
        }
      : null;

    let tag = "All-Rounder";
    let tone = "info";
    if (cg.top6 >= 1 && cg.bot6 >= 1) {
      if (diffAvg >= 0.45) {
        tag = "Big-Game Poller";
        tone = "ok";
      } else if (diffAvg <= -0.45) {
        tag = "Flat-Track Bully";
        tone = "warn";
      }
    }

    const enriched = {
      p: rec.p,
      c: rec.c,
      tot,
      top6Votes,
      top6Games: cg.top6,
      top6Avg,
      mid6Votes,
      mid6Games: cg.mid6,
      mid6Avg,
      bot6Votes,
      bot6Games: cg.bot6,
      bot6Avg,
      diffAvg,
      bestOpp,
      tag,
      tone,
    };
    byPlayer[rec.p] = enriched;
    return enriched;
  });

  const qualified = list.filter((x) => x.tot >= 4);
  const pool = qualified.length >= 6 ? qualified : list;

  const bigGamePollers = [...pool]
    .filter((x) => x.top6Games >= 1 && x.top6Votes > 0)
    .sort((a, b) => b.top6Avg - a.top6Avg || b.top6Votes - a.top6Votes)
    .slice(0, 7);

  const flatTrackBullies = [...pool]
    .filter((x) => x.bot6Games >= 1 && x.bot6Votes > 0)
    .sort(
      (a, b) =>
        a.diffAvg - b.diffAvg || b.bot6Avg - a.bot6Avg || b.bot6Votes - a.bot6Votes
    )
    .slice(0, 7);

  return { byPlayer, bigGamePollers, flatTrackBullies };
}

/**
 * #1 Round-by-Round "#1 Leader Timeline" (Who Wore the Medal):
 * Traces cumulative Consensus standings after every round from R1 through lastR,
 * counting total lead changes and rounds spent at #1 per player.
 */
export function calcLeaderTimeline(predictions) {
  const full = calcStandings(predictions, "Consensus", 1, 24);
  const lastR = full.lastR || 0;
  if (lastR < 1 || !full.list.length) {
    return { timeline: [], leadChanges: 0, weeksLed: [], lastR: 0 };
  }

  const timeline = [];
  const ledCountMap = {};
  let prevLeader = null;
  let leadChanges = 0;

  for (let r = 1; r <= lastR; r += 1) {
    const st = calcStandings(predictions, "Consensus", 1, r);
    const first = st.list[0];
    const second = st.list[1];
    if (!first) continue;

    const changed = Boolean(prevLeader && prevLeader !== first.p);
    if (changed) leadChanges += 1;
    prevLeader = first.p;

    const margin = second
      ? Math.round((first.tot - second.tot) * 10) / 10
      : first.tot;

    timeline.push({
      r,
      leader: first.p,
      club: first.c,
      votes: first.tot,
      runnerUp: second?.p || null,
      margin,
      changed,
    });

    if (!ledCountMap[first.p]) {
      ledCountMap[first.p] = {
        p: first.p,
        c: first.c,
        rounds: 0,
        lastRoundLed: r,
      };
    }
    ledCountMap[first.p].rounds += 1;
    ledCountMap[first.p].lastRoundLed = r;
  }

  const weeksLed = Object.values(ledCountMap).sort(
    (a, b) => b.rounds - a.rounds || b.lastRoundLed - a.lastRoundLed
  );

  return { timeline, leadChanges, weeksLed, lastR };
}

/**
 * #2 Season Momentum Swings (Biggest Surgers vs Faders):
 * Compares each player's Last 5 played rounds rate directly against their
 * earlier-season rate to isolate peaking breakouts vs cooling faders.
 */
export function calcMomentumSwings(predictions) {
  const full = calcStandings(predictions, "Consensus", 1, 24);
  const lastR = full.lastR || 0;
  if (lastR < 4 || !full.list.length) {
    return { ready: false, windowSize: 5, surgers: [], faders: [], lastR };
  }

  const windowSize = lastR >= 7 ? 5 : Math.min(3, Math.floor(lastR / 2));
  const splitR = lastR - windowSize;

  // Count how many confirmed games each club played in early (1..splitR) and recent (splitR+1..lastR)
  const clubGames = {};
  Object.keys(CONFIG.CLUBS).forEach((c) => {
    clubGames[c] = { early: 0, recent: 0 };
  });

  FIXTURES.forEach((m) => {
    if (m.r > lastR) return;
    const pts = matchConsensusPoints(predictions, m.id);
    if (!pts) return;
    const bucket = m.r <= splitR ? "early" : "recent";
    if (clubGames[m.h]) clubGames[m.h][bucket] += 1;
    if (clubGames[m.a]) clubGames[m.a][bucket] += 1;
  });

  const rows = full.list
    .filter((rec) => rec.tot >= 3)
    .map((rec) => {
      let earlyVotes = 0;
      let recentVotes = 0;
      for (let r = 1; r <= lastR; r += 1) {
        const v = Number(rec.rnd[r]) || 0;
        if (r <= splitR) earlyVotes += v;
        else recentVotes += v;
      }
      const cg = clubGames[rec.c] || { early: splitR, recent: windowSize };
      const earlyG = Math.max(1, cg.early);
      const recentG = Math.max(1, cg.recent);
      const earlyAvg = Math.round((earlyVotes / earlyG) * 100) / 100;
      const recentAvg = Math.round((recentVotes / recentG) * 100) / 100;
      const swing = Math.round((recentAvg - earlyAvg) * 100) / 100;

      return {
        p: rec.p,
        c: rec.c,
        tot: rec.tot,
        earlyVotes: Math.round(earlyVotes * 10) / 10,
        recentVotes: Math.round(recentVotes * 10) / 10,
        earlyG,
        recentG,
        earlyAvg,
        recentAvg,
        swing,
      };
    });

  const surgers = [...rows]
    .filter((x) => x.swing > 0.15 && x.recentVotes >= 2)
    .sort((a, b) => b.swing - a.swing || b.recentVotes - a.recentVotes)
    .slice(0, 7);

  const faders = [...rows]
    .filter((x) => x.swing < -0.15 && x.earlyVotes >= 3)
    .sort((a, b) => a.swing - b.swing || b.earlyVotes - a.earlyVotes)
    .slice(0, 7);

  return {
    ready: true,
    windowSize,
    splitR,
    lastR,
    surgers,
    faders,
  };
}

/**
 * #6 Weekly Round Recap Summary Card + shareable text (WhatsApp / iMessage).
 */
export function buildRoundRecap(predictions, roundNum = null) {
  const full = calcStandings(predictions, "Consensus", 1, 24);
  const targetR = roundNum || full.lastR || 1;
  const roundStandings = calcStandings(predictions, "Consensus", targetR, targetR);
  const top3Round = roundStandings.list.slice(0, 3).map((r) => ({
    p: r.p,
    c: r.c,
    v: Math.round(r.tot * 10) / 10,
  }));

  // Biggest Leaderboard Mover entering vs leaving targetR
  let biggestMover = null;
  if (targetR > 1) {
    const before = calcStandings(predictions, "Consensus", 1, targetR - 1).list;
    const after = calcStandings(predictions, "Consensus", 1, targetR).list;
    const beforeRank = {};
    before.forEach((rec, i) => {
      beforeRank[rec.p] = i + 1;
    });
    after.slice(0, 30).forEach((rec, idx) => {
      const prevR = beforeRank[rec.p] || before.length + 1;
      const gain = prevR - (idx + 1);
      const addedV = Number(rec.rnd?.[targetR]) || 0;
      if (
        gain > 0 &&
        addedV > 0 &&
        (!biggestMover ||
          gain > biggestMover.gain ||
          (gain === biggestMover.gain && addedV > biggestMover.addedV))
      ) {
        biggestMover = {
          p: rec.p,
          c: rec.c,
          fromRank: prevR,
          toRank: idx + 1,
          gain,
          addedV: Math.round(addedV * 10) / 10,
          tot: Math.round(rec.tot * 10) / 10,
        };
      }
    });
  }

  // Debates in targetR -> Unanimous BOGs & Biggest Disagreement
  const debates = calcMatchDebates(predictions, targetR);
  const unanimousBogs = debates.games
    .filter((g) => g.uniqueV3 === 1 && g.matePicks.length >= 2)
    .map((g) => ({
      matchId: g.match.id,
      h: g.match.h,
      a: g.match.a,
      player: g.topV3Player,
      club: PLAYER_TO_CLUB[g.topV3Player] || g.match.h,
      count: g.topV3Count,
      totalMates: g.matePicks.length,
    }));

  const biggestDebate =
    [...debates.games].sort(
      (a, b) => b.controversy - a.controversy || b.uniqueV3 - a.uniqueV3
    )[0] || null;

  const leaderAfter = calcStandings(predictions, "Consensus", 1, targetR).list[0] || null;

  const lines = [
    `🏆 2027 AFL Brownlow — Round ${targetR} Recap`,
    leaderAfter
      ? `🥇 Season Leader: ${leaderAfter.p} (${leaderAfter.c}) — ${formatVotes(leaderAfter.tot, true)} votes`
      : "",
    top3Round.length
      ? `🔥 Round ${targetR} Top Pollers: ${top3Round
          .map((x, i) => `${i + 1}. ${x.p} (${x.v}v)`)
          .join(" · ")}`
      : "",
    biggestMover
      ? `📈 Biggest Mover: ${biggestMover.p} (#${biggestMover.fromRank} → #${biggestMover.toRank}, +${biggestMover.addedV}v)`
      : "",
    unanimousBogs.length
      ? `✅ Unanimous BOGs (${unanimousBogs.length}): ${unanimousBogs
          .slice(0, 4)
          .map((u) => `${u.player} (${u.h}v${u.a})`)
          .join(", ")}`
      : "",
    biggestDebate
      ? `⚡ Biggest Split: ${biggestDebate.match.h} vs ${biggestDebate.match.a} (${biggestDebate.agreementPct}% crew agree — ${biggestDebate.uniqueV3} different 3-vote picks)`
      : "",
  ].filter(Boolean);

  return {
    round: targetR,
    hasData: top3Round.length > 0,
    leaderAfter,
    top3Round,
    biggestMover,
    unanimousBogs,
    biggestDebate,
    shareText: lines.join("\n"),
  };
}

/**
 * #8 Club Deep-Dive Drawer data:
 * - Club vote-getters with % share bar
 * - Cannibalisation Risk meter (0–100)
 * - 2026 Official Club Votes vs 2027 Consensus comparison
 * - Remaining 2027 fixtures for this club
 */
let _club2026Cache = null;
function getClub2026Totals() {
  if (_club2026Cache) return _club2026Cache;
  const totals = {};
  const topByClub = {};
  Object.keys(CONFIG.CLUBS).forEach((c) => {
    totals[c] = 0;
    topByClub[c] = {};
  });
  MATCHES_2026.forEach((m) => {
    if (!Array.isArray(m.o)) return;
    [3, 2, 1].forEach((pts, idx) => {
      const pName = PLAYERS_2026[m.o[idx]];
      if (!pName) return;
      const club = PLAYER_TO_CLUB[pName] || m.h;
      if (totals[club] != null) {
        totals[club] += pts;
        topByClub[club][pName] = (topByClub[club][pName] || 0) + pts;
      }
    });
  });
  _club2026Cache = { totals, topByClub };
  return _club2026Cache;
}

export function calcClubDeepDive(
  predictions,
  clubCode,
  injuries = {},
  ineligible = {}
) {
  const full = calcStandings(predictions, "Consensus", 1, 24);
  const lastR = full.lastR || 0;
  const clubPlayers = full.list
    .filter((rec) => rec.c === clubCode)
    .map((rec) => ({
      ...rec,
      tot: Math.round(rec.tot * 10) / 10,
      injured: injuries?.[rec.p] || null,
      ineligible: Boolean(ineligible?.[rec.p]),
    }));

  const clubTotal2027 =
    Math.round(clubPlayers.reduce((s, r) => s + r.tot, 0) * 10) / 10;

  const playersWithShare = clubPlayers.map((rec) => ({
    ...rec,
    sharePct:
      clubTotal2027 > 0 ? Math.round((rec.tot / clubTotal2027) * 100) : 0,
  }));

  const top1 = playersWithShare[0] || null;
  const top2 = playersWithShare[1] || null;
  const gap12 =
    top1 && top2 ? Math.round((top1.tot - top2.tot) * 10) / 10 : top1?.tot || 0;

  // Cannibalisation Risk (0-100): high when #2 & #3 take big bite near #1
  let cannibScore = 0;
  if (top1 && top2 && clubTotal2027 > 0) {
    const ratio21 = top1.tot > 0 ? top2.tot / top1.tot : 0;
    const top2Share = (top1.tot + top2.tot) / clubTotal2027;
    const spreadPenalty = (1 - top1.sharePct / 100) * 60;
    cannibScore = Math.min(
      100,
      Math.round(ratio21 * 55 + spreadPenalty * 0.65 + (top2Share < 0.65 ? 12 : 0))
    );
  }
  const cannibLevel =
    cannibScore >= 68
      ? { label: "High Risk", tone: "err", desc: "Heavy vote-splitting among club stars." }
      : cannibScore >= 42
      ? { label: "Moderate", tone: "warn", desc: "Solid #2 teammate stealing occasional 3s." }
      : { label: "Alpha Clear", tone: "ok", desc: "Clear #1 vote magnet with minimal theft." };

  const c2026 = getClub2026Totals();
  const clubTotal2026 = c2026.totals[clubCode] || 0;
  const top2026Players = Object.entries(c2026.topByClub[clubCode] || {})
    .sort((a, b) => b[1] - a[1])
    .slice(0, 3)
    .map(([p, v]) => ({ p, v }));

  const pace2027 =
    lastR > 0 ? Math.round((clubTotal2027 / lastR) * 24 * 10) / 10 : 0;

  const remainingFixtures = FIXTURES.filter(
    (m) => m.r > lastR && (m.h === clubCode || m.a === clubCode)
  ).map((m) => ({
    id: m.id,
    r: m.r,
    opp: m.h === clubCode ? m.a : m.h,
    oppName: clubName(m.h === clubCode ? m.a : m.h),
    isHome: m.h === clubCode,
    venue: m.v || "",
  }));

  return {
    clubCode,
    clubName: clubName(clubCode),
    lastR,
    clubTotal2027,
    pace2027,
    clubTotal2026,
    top2026Players,
    players: playersWithShare,
    top1,
    top2,
    gap12,
    cannibScore,
    cannibLevel,
    remainingFixtures,
  };
}

/**
 * #9 "Who Would Win Without [Mate]?" Consensus Sensitivity Check.
 */
function calcStandingsExcluding(predictions, excludeSource) {
  const map = {};
  const add = (p, fallbackC, pts) => {
    if (!p) return;
    if (!map[p]) {
      map[p] = { p, c: PLAYER_TO_CLUB[p] || fallbackC || "", tot: 0 };
    }
    map[p].tot += pts;
  };

  FIXTURES.forEach((m) => {
    const activeUsers = CONFIG.USERS.filter((u) => {
      if (u === excludeSource) return false;
      const e = predictions?.[u]?.[m.id];
      return e && e.ok && e.v3 && e.v2 && e.v1;
    });
    const aflEntry =
      excludeSource === CONFIG.AFL ? null : predictions?.[CONFIG.AFL]?.[m.id];
    const hasAfl = Boolean(
      aflEntry && aflEntry.ok && aflEntry.v3 && aflEntry.v2 && aflEntry.v1
    );
    if (!activeUsers.length && !hasAfl) return;

    const uW = activeUsers.length
      ? hasAfl
        ? (1 - CONFIG.AFL_WEIGHT) / activeUsers.length
        : 1 / activeUsers.length
      : 0;
    const aW = hasAfl ? (activeUsers.length ? CONFIG.AFL_WEIGHT : 1) : 0;

    activeUsers.forEach((u) => {
      const e = predictions[u][m.id];
      add(e.v3, m.h, 3 * uW);
      add(e.v2, m.h, 2 * uW);
      add(e.v1, m.h, 1 * uW);
    });
    if (hasAfl) {
      add(aflEntry.v3, m.h, 3 * aW);
      add(aflEntry.v2, m.h, 2 * aW);
      add(aflEntry.v1, m.h, 1 * aW);
    }
  });

  return Object.values(map)
    .map((r) => ({ ...r, tot: Math.round(r.tot * 10) / 10 }))
    .sort((a, b) => b.tot - a.tot || a.p.localeCompare(b.p));
}

export function calcConsensusSensitivity(predictions) {
  const baseList = calcStandings(predictions, "Consensus", 1, 24).list;
  const baseLeader = baseList[0] || null;
  if (!baseLeader) return { ready: false, baseLeader: null, scenarios: [] };

  const sources = [...CONFIG.USERS, CONFIG.AFL];
  const scenarios = sources.map((src) => {
    const list = calcStandingsExcluding(predictions, src);
    const leader = list[0] || null;
    const runnerUp = list[1] || null;
    const margin =
      leader && runnerUp
        ? Math.round((leader.tot - runnerUp.tot) * 10) / 10
        : 0;
    return {
      excluded: src,
      label: src === CONFIG.AFL ? "AFL.com.au (10%)" : src,
      leader,
      runnerUp,
      margin,
      leaderChanged: Boolean(leader && leader.p !== baseLeader.p),
      top5: list.slice(0, 5),
    };
  });

  return {
    ready: true,
    baseLeader: {
      p: baseLeader.p,
      c: baseLeader.c,
      tot: Math.round(baseLeader.tot * 10) / 10,
    },
    scenarios,
  };
}

/**
 * #10 Multi-Season Player Consistency Matrix (2022–2026 Official + 2027 Pace).
 */
export function calcMultiSeasonMatrix(predictions, injuries = {}) {
  const years = [2022, 2023, 2024, 2025, 2026];
  const full = calcStandings(predictions, "Consensus", 1, 24);
  const lastR = full.lastR || 0;
  const map2027 = {};
  full.list.forEach((rec) => {
    map2027[rec.p] = rec;
  });

  const candidateSet = new Set();
  full.list.slice(0, 32).forEach((rec) => candidateSet.add(rec.p));
  // Also include top career/2026 Brownlow stars even if 2027 votes haven't started
  Object.entries(PLAYER_HISTORY)
    .sort((a, b) => (b[1].c?.[0] || 0) - (a[1].c?.[0] || 0))
    .slice(0, 35)
    .forEach(([p]) => candidateSet.add(p));

  const rows = [...candidateSet]
    .map((p) => {
      const h = PLAYER_HISTORY[p] || null;
      const byYear = {};
      years.forEach((y) => {
        byYear[y] = 0;
      });
      if (h?.yr) {
        h.yr.forEach(([y, v]) => {
          if (byYear[y] != null) byYear[y] = v;
        });
      }
      const rec27 = map2027[p] || null;
      const tot2027 = rec27 ? Math.round(rec27.tot * 10) / 10 : 0;
      const injOut = Math.max(0, Number(injuries?.[p]?.gamesOut) || 0);
      const effSeasonGames = Math.max(lastR, 24 - injOut);
      const pace2027 =
        lastR > 0
          ? Math.round((tot2027 / lastR) * effSeasonGames * 10) / 10
          : null;

      const vals5 = years.map((y) => byYear[y]);
      const avg5 =
        Math.round((vals5.reduce((s, v) => s + v, 0) / years.length) * 10) / 10;
      const recent2 = (byYear[2025] + byYear[2026]) / 2;
      const earlier2 = (byYear[2022] + byYear[2023]) / 2;

      let trend = "Steady";
      let trendTone = "no";
      const bigYears = vals5.filter((v) => v >= 15).length;
      if (bigYears >= 4) {
        trend = "★ Perennial";
        trendTone = "ok";
      } else if (
        (pace2027 != null && pace2027 >= recent2 + 5) ||
        recent2 >= earlier2 + 6
      ) {
        trend = "↗ Riser";
        trendTone = "info";
      } else if (
        (pace2027 != null && pace2027 <= recent2 - 6 && recent2 >= 10) ||
        (earlier2 >= 14 && recent2 <= earlier2 - 7)
      ) {
        trend = "↘ Fader";
        trendTone = "warn";
      }

      return {
        p,
        c: rec27?.c || PLAYER_TO_CLUB[p] || "",
        byYear,
        tot2027,
        pace2027,
        avg5,
        careerTot: h?.c?.[0] || 0,
        trend,
        trendTone,
      };
    })
    .filter((r) => r.c && (r.tot2027 > 0 || r.avg5 >= 8))
    .sort(
      (a, b) =>
        (b.pace2027 ?? b.byYear[2026]) - (a.pace2027 ?? a.byYear[2026]) ||
        b.avg5 - a.avg5
    )
    .slice(0, 35);

  return { years, lastR, rows };
}

/**
 * #17 Weekly "Tipping Streak & Speed" Crew Leaderboard.
 * Tracks completed rounds, current streak, total %, and "Early Bird" round wins
 * using prediction `updated_at` timestamps.
 */
export function calcCrewSpeedStats(predictions) {
  const totalSeasonGames = FIXTURES.length;
  const statsBySeat = {};
  CONFIG.USERS.forEach((seat) => {
    statsBySeat[seat] = {
      seat,
      confirmedGames: 0,
      seasonPct: 0,
      completedRounds: 0,
      currentStreak: 0,
      longestStreak: 0,
      earlyBirdWins: 0,
      timedRounds: 0,
      rankSum: 0,
      avgFinishRank: null,
    };
  });

  // Compute round completion & streaks per seat
  const roundFinishTimes = {}; // r -> [{ seat, ts }]
  ROUNDS.forEach((r) => {
    const rGames = FIXTURES.filter((m) => m.r === r);
    roundFinishTimes[r] = [];

    CONFIG.USERS.forEach((seat) => {
      const map = predictions?.[seat] || {};
      let done = 0;
      let latestTs = 0;
      rGames.forEach((m) => {
        const e = map[m.id];
        if (e?.ok && e.v3 && e.v2 && e.v1) {
          done += 1;
          statsBySeat[seat].confirmedGames += 1;
          if (e.updated_at) {
            const t = Date.parse(e.updated_at);
            if (!Number.isNaN(t) && t > latestTs) latestTs = t;
          }
        }
      });

      const isComplete = rGames.length > 0 && done === rGames.length;
      if (isComplete) {
        statsBySeat[seat].completedRounds += 1;
        statsBySeat[seat].currentStreak += 1;
        if (statsBySeat[seat].currentStreak > statsBySeat[seat].longestStreak) {
          statsBySeat[seat].longestStreak = statsBySeat[seat].currentStreak;
        }
        if (latestTs > 0) {
          roundFinishTimes[r].push({ seat, ts: latestTs });
        }
      } else {
        // Only reset current streak if any mate completed this round
        // (we keep a rolling streak from R1 up to latest tipped round)
        statsBySeat[seat].currentStreak = 0;
      }
    });
  });

  // Re-calculate active streak up to the latest round ANY mate has completed
  let latestActiveRound = 0;
  ROUNDS.forEach((r) => {
    const rGames = FIXTURES.filter((m) => m.r === r);
    const anyDone = CONFIG.USERS.some((u) =>
      rGames.every((m) => predictions?.[u]?.[m.id]?.ok)
    );
    if (anyDone) latestActiveRound = r;
  });

  CONFIG.USERS.forEach((seat) => {
    let activeStreak = 0;
    for (let r = latestActiveRound; r >= 1; r -= 1) {
      const rGames = FIXTURES.filter((m) => m.r === r);
      const isDone =
        rGames.length > 0 &&
        rGames.every((m) => predictions?.[seat]?.[m.id]?.ok);
      if (isDone) activeStreak += 1;
      else break;
    }
    statsBySeat[seat].currentStreak = activeStreak;
    statsBySeat[seat].seasonPct = totalSeasonGames
      ? Math.round((statsBySeat[seat].confirmedGames / totalSeasonGames) * 100)
      : 0;
  });

  // Early Bird rankings per round where >= 2 mates have timestamps
  Object.values(roundFinishTimes).forEach((arr) => {
    if (arr.length < 2) return;
    // Ignore bulk imports where all mates share the exact same second (< 3s gap)
    const sorted = [...arr].sort((a, b) => a.ts - b.ts);
    if (sorted[sorted.length - 1].ts - sorted[0].ts < 3000) return;
    sorted.forEach((item, idx) => {
      statsBySeat[item.seat].timedRounds += 1;
      statsBySeat[item.seat].rankSum += idx + 1;
      if (idx === 0) statsBySeat[item.seat].earlyBirdWins += 1;
    });
  });

  const rows = Object.values(statsBySeat)
    .map((s) => ({
      ...s,
      avgFinishRank:
        s.timedRounds > 0
          ? Math.round((s.rankSum / s.timedRounds) * 10) / 10
          : null,
    }))
    .sort(
      (a, b) =>
        b.completedRounds - a.completedRounds ||
        b.earlyBirdWins - a.earlyBirdWins ||
        b.confirmedGames - a.confirmedGames
    );

  return { rows, latestActiveRound };
}


