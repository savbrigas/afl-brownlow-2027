import { CONFIG } from "../data/config";

export const ARCADE_GAMES = [
  {
    id: "footydle",
    num: 1,
    name: "Footydle",
    short: "Footydle",
    cat: "AFL Stats",
    icon: "🎯",
    maxPts: 100,
    live: true,
    wave: 1,
    tagline: "Guess today's mystery active AFL player in 6 guesses via club, jumper #, age, games & goals.",
  },
  {
    id: "top10",
    num: 2,
    name: "AFL Top-10 Blitz",
    short: "Top-10",
    cat: "AFL Stats",
    icon: "🔟",
    maxPts: 100,
    live: true,
    wave: 1,
    tagline: "12 guesses to crack today's real AFL Top-10 stat leaderboard (goals, tackles, disposals, finals & clubs).",
  },
  {
    id: "grid",
    num: 3,
    name: "Footy Grid 3×3",
    short: "3×3 Grid",
    cat: "AFL Stats",
    icon: "🧩",
    maxPts: 100,
    live: true,
    wave: 1,
    tagline: "Fill all 9 club × AFL milestone squares with unique players in 9 guesses.",
  },
  {
    id: "higherlower",
    num: 4,
    name: "AFL Higher or Lower",
    short: "Hi / Lo",
    cat: "AFL Stats",
    icon: "📈",
    maxPts: 100,
    live: false,
    wave: 2,
    tagline: "10 rapid-fire AFL stat head-to-heads (goals, games, disposals, tackles & attendances).",
  },
  {
    id: "careerpath",
    num: 5,
    name: "Career Path",
    short: "Career",
    cat: "AFL Stats",
    icon: "🧭",
    maxPts: 100,
    live: false,
    wave: 2,
    tagline: "5 progressive career clues (clubs, jumpers, games, highs & coaches) to ID the mystery player.",
  },
  {
    id: "blindbox",
    num: 6,
    name: "Blind Box Score",
    short: "Box Score",
    cat: "AFL Stats",
    icon: "📋",
    maxPts: 100,
    live: false,
    wave: 2,
    tagline: "Name the player behind 1 iconic AFL performance from their anonymised match stat line.",
  },
  {
    id: "umpireseye",
    num: 7,
    name: "Umpire's Eye 3-2-1",
    short: "Umpire 3-2-1",
    cat: "Brownlow Votes",
    icon: "🏅",
    maxPts: 100,
    live: false,
    wave: 3,
    tagline: "Tip the real official AFL umpires' 3-2-1 Brownlow votes from a spicy 2016–2026 throwback match.",
  },
  {
    id: "blind3v",
    num: 8,
    name: "Who Polled the 3?",
    short: "Who Got 3v",
    cat: "Brownlow Votes",
    icon: "⚖️",
    maxPts: 100,
    live: false,
    wave: 3,
    tagline: "5 matches, 4 anonymised stat lines each — pure stat reading to pick the official 3-vote winner.",
  },
  {
    id: "brownlowhilo",
    num: 9,
    name: "Brownlow Votes Hi/Lo",
    short: "BV Hi/Lo",
    cat: "Brownlow Votes",
    icon: "🥇",
    maxPts: 100,
    live: false,
    wave: 3,
    tagline: "10 official career & season Brownlow vote head-to-heads.",
  },
];

const DRAFT_KEY_PREFIX = `${CONFIG.LOCAL_STORAGE_KEY}_arcade_draft_`;

export function getMelbourneDateKey(date = new Date()) {
  try {
    const fmt = new Intl.DateTimeFormat("en-CA", {
      timeZone: "Australia/Melbourne",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    });
    return fmt.format(date);
  } catch {
    return date.toISOString().slice(0, 10);
  }
}

export function getPuzzleNumber(dateKey) {
  const base = Date.UTC(2026, 11, 1); // Dec 1, 2026 epoch
  const parts = String(dateKey || "").split("-").map(Number);
  if (parts.length !== 3) return 1;
  const cur = Date.UTC(parts[0], parts[1] - 1, parts[2]);
  return Math.max(1, Math.floor((cur - base) / 86400000) + 1);
}

export function prevDateKey(dateKey) {
  const parts = String(dateKey || "").split("-").map(Number);
  if (parts.length !== 3) return "";
  const d = new Date(Date.UTC(parts[0], parts[1] - 1, parts[2] - 1));
  return d.toISOString().slice(0, 10);
}

export function hashSeed(str) {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < str.length; i += 1) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h >>> 0;
}

export function seededIndex(dateKey, salt, length) {
  if (!length || length <= 0) return 0;
  return hashSeed(`${dateKey}::${salt}`) % length;
}

export function seededRandom(seedStr) {
  let a = hashSeed(seedStr) || 1;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function readArcadeDraft(seat, gameId, dateKey) {
  if (!seat || !gameId || !dateKey) return null;
  try {
    const raw = JSON.parse(
      localStorage.getItem(`${DRAFT_KEY_PREFIX}${seat}_${gameId}`) || "null"
    );
    if (raw && raw.dateKey === dateKey) return raw.state || null;
  } catch {
    // ignore corrupt draft
  }
  return null;
}

export function saveArcadeDraft(seat, gameId, dateKey, state) {
  if (!seat || !gameId || !dateKey) return;
  try {
    localStorage.setItem(
      `${DRAFT_KEY_PREFIX}${seat}_${gameId}`,
      JSON.stringify({ dateKey, state })
    );
  } catch {
    // ignore quota error
  }
}

export function calcUserGameStats(arcadeScores = {}, seat, gameId, todayKey) {
  const gameMap = arcadeScores?.[gameId] || {};
  const entries = [];
  Object.entries(gameMap).forEach(([dk, bySeat]) => {
    const res = bySeat?.[seat];
    if (res && typeof res.score === "number") {
      entries.push({ dateKey: dk, ...res });
    }
  });
  entries.sort((a, b) => a.dateKey.localeCompare(b.dateKey));

  const played = entries.length;
  const wins = entries.filter((e) => e.won).length;
  const totalScore = entries.reduce((s, e) => s + (Number(e.score) || 0), 0);
  const bestScore = entries.reduce(
    (m, e) => Math.max(m, Number(e.score) || 0),
    0
  );

  // Compute current streak (consecutive played days ending today or yesterday) and best streak
  const dateSet = new Set(entries.filter((e) => e.won).map((e) => e.dateKey));
  let curStreak = 0;
  let cursor = dateSet.has(todayKey) ? todayKey : prevDateKey(todayKey);
  while (cursor && dateSet.has(cursor)) {
    curStreak += 1;
    cursor = prevDateKey(cursor);
  }

  let bestStreak = 0;
  let run = 0;
  let lastWinDate = null;
  entries.forEach((e) => {
    if (!e.won) {
      run = 0;
      lastWinDate = null;
      return;
    }
    if (lastWinDate && prevDateKey(e.dateKey) === lastWinDate) {
      run += 1;
    } else {
      run = 1;
    }
    lastWinDate = e.dateKey;
    if (run > bestStreak) bestStreak = run;
  });

  const todayResult = gameMap?.[todayKey]?.[seat] || null;

  return {
    played,
    wins,
    winPct: played > 0 ? Math.round((wins / played) * 100) : 0,
    avgScore: played > 0 ? Math.round(totalScore / played) : 0,
    totalScore,
    bestScore,
    curStreak,
    bestStreak,
    todayResult,
  };
}

export function calcCrewArcadeBoard(arcadeScores = {}, todayKey) {
  const liveGames = ARCADE_GAMES.filter((g) => g.live);
  const rows = CONFIG.USERS.map((seat) => {
    let totalPts = 0;
    let totalPlayed = 0;
    let totalWins = 0;
    let todayPts = 0;
    let todayDone = 0;
    let maxStreak = 0;
    const byGame = {};

    liveGames.forEach((g) => {
      const st = calcUserGameStats(arcadeScores, seat, g.id, todayKey);
      byGame[g.id] = st;
      totalPts += st.totalScore;
      totalPlayed += st.played;
      totalWins += st.wins;
      if (st.curStreak > maxStreak) maxStreak = st.curStreak;
      if (st.todayResult) {
        todayDone += 1;
        todayPts += Number(st.todayResult.score) || 0;
      }
    });

    return {
      seat,
      totalPts,
      totalPlayed,
      totalWins,
      winPct: totalPlayed > 0 ? Math.round((totalWins / totalPlayed) * 100) : 0,
      avgPts: totalPlayed > 0 ? Math.round(totalPts / totalPlayed) : 0,
      todayPts,
      todayDone,
      maxStreak,
      byGame,
    };
  });

  rows.sort(
    (a, b) =>
      b.totalPts - a.totalPts ||
      b.todayPts - a.todayPts ||
      b.totalWins - a.totalWins ||
      a.seat.localeCompare(b.seat)
  );
  return rows;
}
