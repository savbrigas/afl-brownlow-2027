import { CONFIG } from "../data/config";
import { MATCHES_2026, PLAYERS_2026 } from "../data/history2026";
import { PLAYER_TO_CLUB } from "../data/players";

const ALL_PREDICTORS = [...CONFIG.USERS, CONFIG.AFL];
const ALL_CONTESTANTS = ["Consensus", ...ALL_PREDICTORS];

function round1(n) {
  return Math.round(n * 10) / 10;
}

function decodePicks(arr) {
  if (!Array.isArray(arr) || arr.length < 3) return null;
  const v3 = PLAYERS_2026[arr[0]] || "";
  const v2 = PLAYERS_2026[arr[1]] || "";
  const v1 = PLAYERS_2026[arr[2]] || "";
  if (!v3 || !v2 || !v1) return null;
  return { v3, v2, v1 };
}

function normalizeRoundKey(raw) {
  if (raw === "OR") return "OR";
  const n = parseInt(String(raw), 10);
  return Number.isFinite(n) ? String(n) : String(raw || "");
}

function roundLabel(key) {
  return key === "OR" ? "Opening Round" : `Round ${key}`;
}

function scorePickAgainstOfficial(pick, off) {
  if (!pick || !off) return null;
  const offSet = new Set([off.v3, off.v2, off.v1]);
  let points = 0;
  let exactV3 = 0;
  const slots = [
    { pts: 3, name: pick.v3, target: off.v3 },
    { pts: 2, name: pick.v2, target: off.v2 },
    { pts: 1, name: pick.v1, target: off.v1 },
  ].map((s) => {
    if (s.name === s.target) {
      points += s.pts;
      if (s.pts === 3) exactV3 = 1;
      return { pts: s.pts, name: s.name, status: "exact" };
    }
    if (offSet.has(s.name)) {
      points += 1;
      return { pts: s.pts, name: s.name, status: "inTop3" };
    }
    return { pts: s.pts, name: s.name, status: "miss" };
  });

  const top3Hits = slots.filter((s) => s.status !== "miss").length;
  const isPerfect =
    pick.v3 === off.v3 && pick.v2 === off.v2 && pick.v1 === off.v1;

  return {
    ...pick,
    slots,
    points,
    exactV3,
    top3Hits,
    isPerfect,
  };
}

let cachedArchive = null;

/**
 * Build the complete 2026 Historical Brownlow Archive from the real 2026 Excel predictions
 * and official 2026 AFL Brownlow Medal votes (207 matches across OR–R24).
 */
export function get2026Archive() {
  if (cachedArchive) return cachedArchive;

  const accMap = {};
  ALL_CONTESTANTS.forEach((name) => {
    accMap[name] = {
      name,
      label: name === CONFIG.AFL ? "AFL.com.au" : name,
      isConsensus: name === "Consensus",
      gamesScored: 0,
      points: 0,
      exactV3: 0,
      exactAll: 0,
      top3Hits: 0,
    };
  });

  const playerStats = {};
  const playerClubVotes = {};

  const ensurePlayer = (p) => {
    if (!playerStats[p]) {
      playerStats[p] = {
        p,
        offTot: 0,
        off3: 0,
        off2: 0,
        off1: 0,
        consTot: 0,
        bySeat: {
          Gunners: 0,
          Rags: 0,
          Jarrod: 0,
          Niko: 0,
          [CONFIG.AFL]: 0,
        },
      };
    }
    return playerStats[p];
  };

  const roundsSeen = [];
  const roundsSet = new Set();
  const roundSeatPts = {};

  const matches = MATCHES_2026.map((m) => {
    const rKey = normalizeRoundKey(m.r);
    if (!roundsSet.has(rKey)) {
      roundsSet.add(rKey);
      roundsSeen.push({ key: rKey, label: roundLabel(rKey) });
    }
    if (!roundSeatPts[rKey]) {
      roundSeatPts[rKey] = {};
      ALL_CONTESTANTS.forEach((c) => {
        roundSeatPts[rKey][c] = { pts: 0, games: 0 };
      });
    }

    const official = decodePicks(m.o);
    const picks = {};
    ALL_PREDICTORS.forEach((seat) => {
      const dec = decodePicks(m.p?.[seat]);
      if (dec) picks[seat] = dec;
    });

    // Compute match Consensus points (90% mates / 10% AFL.com.au)
    const activeUsers = CONFIG.USERS.filter((u) => Boolean(picks[u]));
    const hasAfl = Boolean(picks[CONFIG.AFL]);
    const uW = activeUsers.length
      ? hasAfl
        ? (1 - CONFIG.AFL_WEIGHT) / activeUsers.length
        : 1 / activeUsers.length
      : 0;
    const aW = hasAfl ? (activeUsers.length ? CONFIG.AFL_WEIGHT : 1) : 0;

    const cPts = {};
    const addCons = (p, w) => {
      cPts[p] = (cPts[p] || 0) + w;
    };
    activeUsers.forEach((u) => {
      const e = picks[u];
      addCons(e.v3, 3 * uW);
      addCons(e.v2, 2 * uW);
      addCons(e.v1, 1 * uW);
    });
    if (hasAfl) {
      const e = picks[CONFIG.AFL];
      addCons(e.v3, 3 * aW);
      addCons(e.v2, 2 * aW);
      addCons(e.v1, 1 * aW);
    }

    const top3Cons = Object.entries(cPts)
      .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
      .slice(0, 3)
      .map(([p]) => p);
    const consensusPick =
      top3Cons.length === 3
        ? { v3: top3Cons[0], v2: top3Cons[1], v1: top3Cons[2] }
        : null;

    // Accumulate player totals & 2026 club detection
    const trackClub = (p, pts) => {
      if (!playerClubVotes[p]) playerClubVotes[p] = {};
      const c27 = PLAYER_TO_CLUB[p];
      if (c27 === m.h || c27 === m.a) {
        playerClubVotes[p][c27] = (playerClubVotes[p][c27] || 0) + pts * 2;
      } else {
        playerClubVotes[p][m.h] = (playerClubVotes[p][m.h] || 0) + pts;
        playerClubVotes[p][m.a] = (playerClubVotes[p][m.a] || 0) + pts;
      }
    };

    if (official) {
      [
        [official.v3, 3, "off3"],
        [official.v2, 2, "off2"],
        [official.v1, 1, "off1"],
      ].forEach(([p, pts, tier]) => {
        const rec = ensurePlayer(p);
        rec.offTot += pts;
        rec[tier] += 1;
        trackClub(p, pts);
      });
    }

    Object.entries(cPts).forEach(([p, pts]) => {
      const rec = ensurePlayer(p);
      rec.consTot += pts;
      trackClub(p, pts);
    });

    ALL_PREDICTORS.forEach((seat) => {
      const e = picks[seat];
      if (!e) return;
      [
        [e.v3, 3],
        [e.v2, 2],
        [e.v1, 1],
      ].forEach(([p, pts]) => {
        const rec = ensurePlayer(p);
        rec.bySeat[seat] = (rec.bySeat[seat] || 0) + pts;
      });
    });

    // Score each contestant for this match
    const seatRows = [];
    ALL_CONTESTANTS.forEach((name) => {
      const pick = name === "Consensus" ? consensusPick : picks[name] || null;
      const scored = scorePickAgainstOfficial(pick, official);
      if (scored) {
        const acc = accMap[name];
        acc.gamesScored += 1;
        acc.points += scored.points;
        acc.exactV3 += scored.exactV3;
        if (scored.isPerfect) acc.exactAll += 1;
        acc.top3Hits += scored.top3Hits;
        roundSeatPts[rKey][name].pts += scored.points;
        roundSeatPts[rKey][name].games += 1;
      }
      seatRows.push({
        name,
        label: name === CONFIG.AFL ? "AFL" : name,
        isConsensus: name === "Consensus",
        scored,
      });
    });

    return {
      id: m.id,
      roundKey: rKey,
      roundLabel: roundLabel(rKey),
      h: m.h,
      a: m.a,
      official,
      seatRows,
    };
  });

  // Finalize accuracy board
  const accuracyBoard = Object.values(accMap)
    .map((a) => {
      const maxPts = a.gamesScored * 6;
      return {
        ...a,
        maxPts,
        accuracyPct: maxPts ? Math.round((a.points / maxPts) * 100) : 0,
        exactV3Pct: a.gamesScored
          ? Math.round((a.exactV3 / a.gamesScored) * 100)
          : 0,
        top3Pct: a.gamesScored
          ? Math.round((a.top3Hits / (a.gamesScored * 3)) * 100)
          : 0,
        avgPtsPerGame: a.gamesScored
          ? Number((a.points / a.gamesScored).toFixed(2))
          : 0,
      };
    })
    .sort(
      (a, b) =>
        b.accuracyPct - a.accuracyPct ||
        b.points - a.points ||
        b.exactV3 - a.exactV3 ||
        a.label.localeCompare(b.label)
    );

  // Finalize player leaderboard (Official 2026 vs Crew Predictions)
  const leaderboard = Object.values(playerStats)
    .map((rec) => {
      const cmap = playerClubVotes[rec.p] || {};
      const bestClub = Object.entries(cmap).sort((a, b) => b[1] - a[1])[0];
      const club26 = bestClub ? bestClub[0] : PLAYER_TO_CLUB[rec.p] || "";
      const club27 = PLAYER_TO_CLUB[rec.p] || club26;
      const consTot = round1(rec.consTot);
      const diff = round1(rec.offTot - consTot);
      return {
        ...rec,
        club26,
        club27,
        transferred: Boolean(club26 && club27 && club26 !== club27),
        consTot,
        diff,
      };
    })
    .sort(
      (a, b) =>
        b.offTot - a.offTot ||
        b.off3 - a.off3 ||
        b.consTot - a.consTot ||
        a.p.localeCompare(b.p)
    );

  const umpireDarlings = [...leaderboard]
    .filter((r) => r.diff >= 2)
    .sort((a, b) => b.diff - a.diff);

  const modelOverrated = [...leaderboard]
    .filter((r) => r.diff <= -2)
    .sort((a, b) => a.diff - b.diff);

  const roundWinners = {};
  Object.entries(roundSeatPts).forEach(([rKey, seatObj]) => {
    const ranked = Object.entries(seatObj)
      .filter(([, v]) => v.games > 0)
      .map(([name, v]) => ({
        name,
        label: name === CONFIG.AFL ? "AFL.com.au" : name,
        isConsensus: name === "Consensus",
        pts: v.pts,
        maxPts: v.games * 6,
        pct: Math.round((v.pts / (v.games * 6)) * 100),
      }))
      .sort((a, b) => b.pts - a.pts || b.pct - a.pct);
    roundWinners[rKey] = ranked;
  });

  cachedArchive = {
    totalMatches: matches.length,
    rounds: roundsSeen,
    matches,
    accuracyBoard,
    leaderboard,
    umpireDarlings,
    modelOverrated,
    roundWinners,
  };
  return cachedArchive;
}
