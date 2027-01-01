import { CONFIG } from "../data/config";
import {
  classifyUsername,
  getFootyAlterEgo,
} from "./usernameModeration";

export const ARCADE_CATEGORIES = [
  {
    id: "stats",
    label: "Stat & Number Challenges",
    short: "Stats",
    icon: "📊",
    desc: "Grids, top-10 lists, targets & rankings",
  },
  {
    id: "detective",
    label: "Player Detective",
    short: "Detective",
    icon: "🕵️",
    desc: "Mystery players, careers & teammate links",
  },
  {
    id: "brownlow",
    label: "Brownlow Vote Games",
    short: "Brownlow",
    icon: "🏅",
    desc: "Official umpires' 3-2-1 votes",
  },
];

export const ARCADE_GAMES = [
  {
    id: "footydle",
    num: 1,
    name: "Footydle",
    short: "Footydle",
    cat: "AFL Stats",
    subCat: "detective",
    icon: "🎯",
    maxPts: 100,
    live: true,
    wave: 1,
    shortDesc: "Guess the mystery player in 7 tries.",
    tagline: "Guess today's mystery active player in 7 guesses via club colours, state, jumper #, age, games & goals.",
  },
  {
    id: "top10",
    num: 2,
    name: "Top-10 Blitz",
    short: "Top-10",
    cat: "AFL Stats",
    subCat: "stats",
    icon: "🔟",
    maxPts: 100,
    live: true,
    wave: 1,
    shortDesc: "Crack today's real Top-10 list.",
    tagline: "12 guesses to crack today's real Top-10 stat leaderboard (goals, tackles, disposals, finals & clubs).",
  },
  {
    id: "grid",
    num: 3,
    name: "Footy Grid 3×3",
    short: "3×3 Grid",
    cat: "AFL Stats",
    subCat: "stats",
    icon: "🧩",
    maxPts: 100,
    live: true,
    wave: 1,
    shortDesc: "Club × Club, milestones & curveballs.",
    tagline: "Fill all 9 squares across rotating Club × Club crossovers, tough stat milestones, wildcard grids & curveballs.",
  },
  {
    id: "higherlower",
    num: 4,
    name: "Higher or Lower",
    short: "Hi / Lo",
    cat: "AFL Stats",
    subCat: "stats",
    icon: "📈",
    maxPts: 100,
    live: true,
    wave: 2,
    shortDesc: "10 rapid-fire stat head-to-heads.",
    tagline: "10 rapid-fire stat head-to-heads (goals, games, disposals, tackles & attendances).",
  },
  {
    id: "careerpath",
    num: 5,
    name: "Career Path",
    short: "Career",
    cat: "AFL Stats",
    subCat: "detective",
    icon: "🧭",
    maxPts: 100,
    live: true,
    wave: 2,
    shortDesc: "6 clues to name the player.",
    tagline: "6 progressive clues (clubs & games → years → totals → jumpers → highs → coaches) to ID the mystery player.",
  },
  {
    id: "blindbox",
    num: 6,
    name: "Blind Box Score",
    short: "Box Score",
    cat: "AFL Stats",
    subCat: "detective",
    icon: "📋",
    maxPts: 100,
    live: true,
    wave: 2,
    shortDesc: "Name the star behind 1 stat line.",
    tagline: "Name the player behind 1 iconic performance from their anonymised match stat line.",
  },
  {
    id: "umpireseye",
    num: 7,
    name: "Umpire's Eye 3-2-1",
    short: "Umpire 3-2-1",
    cat: "Brownlow Votes",
    subCat: "brownlow",
    icon: "🏅",
    maxPts: 100,
    live: true,
    wave: 3,
    shortDesc: "Tip the real umpires' 3-2-1 votes.",
    tagline: "Tip the real official umpires' 3-2-1 Brownlow votes from a spicy 2016–2026 throwback match.",
  },
  {
    id: "blind3v",
    num: 8,
    name: "Who Polled the 3?",
    short: "Who Got 3v",
    cat: "Brownlow Votes",
    subCat: "brownlow",
    icon: "⚖️",
    maxPts: 100,
    live: true,
    wave: 3,
    shortDesc: "Spot the 3-vote stat line.",
    tagline: "5 matches, 3 anonymised stat lines each (with margin, marks & CP) — 20 pts for 3v, 10 pts for 2v.",
  },
  {
    id: "brownlowhilo",
    num: 9,
    name: "Brownlow Hi/Lo",
    short: "BV Hi/Lo",
    cat: "Brownlow Votes",
    subCat: "brownlow",
    icon: "🥇",
    maxPts: 100,
    live: true,
    wave: 3,
    shortDesc: "10 official vote head-to-heads.",
    tagline: "10 official career & season Brownlow vote head-to-heads.",
  },
  {
    id: "stattarget",
    num: 10,
    name: "Stat Target",
    short: "Target",
    cat: "AFL Stats",
    subCat: "stats",
    icon: "🎲",
    maxPts: 100,
    live: true,
    wave: 4,
    shortDesc: "5 clubs — hit the number without busting.",
    tagline: "5 clubs, 1 stat target — pick 1 player per club to get closest to the number without busting!",
  },
  {
    id: "teammatechain",
    num: 11,
    name: "Teammate Chain",
    short: "Chain",
    cat: "AFL Stats",
    subCat: "detective",
    icon: "🔗",
    maxPts: 100,
    live: true,
    wave: 4,
    shortDesc: "Connect two stars via real teammates.",
    tagline: "6 Degrees of Footy — connect two stars in as few hops as possible via real match teammates.",
  },
  {
    id: "statladder",
    num: 12,
    name: "Stat Ladder",
    short: "Rank 6",
    cat: "AFL Stats",
    subCat: "stats",
    icon: "🪜",
    maxPts: 100,
    live: true,
    wave: 4,
    shortDesc: "Rank 6 stars highest to lowest.",
    tagline: "Rank 6 stars highest to lowest in 3 tries — Wordle-style hints (no direction arrows) & 1 optional Stat Peek (-15 pts).",
  },
];

const DRAFT_KEY_PREFIX = `${CONFIG.LOCAL_STORAGE_KEY}_arcade_draft_`;
const HOWTO_SEEN_KEY = `${CONFIG.LOCAL_STORAGE_KEY}_arcade_howto_seen_v1`;
const GAME_UPDATES_SEEN_KEY = `${CONFIG.LOCAL_STORAGE_KEY}_arcade_game_updates_v1`;

/**
 * Per-game "What's New" update notices shown ONCE to existing players
 * (players who already saw the game's How-To before the update).
 * Bump `version` to notify existing players of future game overhauls.
 */
export const GAME_UPDATES = {
  statladder: {
    version: "v2",
    badge: "STAT LADDER 2.0",
    title: "Stat Ladder Just Got Deeper!",
    subtitle: "We've upgraded the challenge so it tests real footy IQ:",
    bullets: [
      {
        icon: "6️⃣",
        title: "Expanded to 6 Players",
        desc: "Now 6 stars per ladder (720 combinations instead of 120) with tighter stat margins.",
      },
      {
        icon: "🎯",
        title: "No Direction Arrows",
        desc: "Hints now show 🟩 exact spot, 🟨 off by 1, or ⬜ 2+ away — without giving away ↑/↓ direction.",
      },
      {
        icon: "📊",
        title: "20 Deeper Categories",
        desc: "Added Career Per-Game Averages, Finals Legends, Single-Season Peaks & 2026 battles.",
      },
      {
        icon: "👁️",
        title: "1× Optional Stat Peek (-15 pts)",
        desc: "Tap 'Peek 1 Stat' to reveal one player's exact number as an anchor — or go blind for the full 100 pts.",
      },
    ],
  },
};

export function hasSeenHowTo(gameId) {
  if (!gameId) return true;
  try {
    const raw = JSON.parse(localStorage.getItem(HOWTO_SEEN_KEY) || "{}");
    return Boolean(raw && raw[gameId]);
  } catch {
    return false;
  }
}

export function getPendingGameUpdate(gameId) {
  if (!gameId) return null;
  const upd = GAME_UPDATES[gameId];
  if (!upd) return null;
  // Brand-new players see the updated How-To modal instead (no double popup)
  if (!hasSeenHowTo(gameId)) return null;
  try {
    const seen = JSON.parse(localStorage.getItem(GAME_UPDATES_SEEN_KEY) || "{}");
    if (seen && seen[gameId] === upd.version) return null;
  } catch {
    // ignore
  }
  return upd;
}

export function markGameUpdateSeen(gameId, version = null) {
  if (!gameId) return;
  const ver = version || GAME_UPDATES[gameId]?.version;
  if (!ver) return;
  try {
    const raw = JSON.parse(localStorage.getItem(GAME_UPDATES_SEEN_KEY) || "{}");
    const next = raw && typeof raw === "object" ? { ...raw, [gameId]: ver } : { [gameId]: ver };
    localStorage.setItem(GAME_UPDATES_SEEN_KEY, JSON.stringify(next));
  } catch {
    // ignore storage error
  }
}

export function markSeenHowTo(gameId) {
  if (!gameId) return;
  try {
    const raw = JSON.parse(localStorage.getItem(HOWTO_SEEN_KEY) || "{}");
    const next = raw && typeof raw === "object" ? { ...raw, [gameId]: true } : { [gameId]: true };
    localStorage.setItem(HOWTO_SEEN_KEY, JSON.stringify(next));
  } catch {
    // ignore storage error
  }
  // New users who just read the updated How-To don't also need the What's New popup
  if (GAME_UPDATES[gameId]) {
    markGameUpdateSeen(gameId, GAME_UPDATES[gameId].version);
  }
}

const FAVORITES_KEY = `${CONFIG.LOCAL_STORAGE_KEY}_arcade_favorites_v1`;
const FAVORITES_UPDATED_KEY = `${CONFIG.LOCAL_STORAGE_KEY}_arcade_favorites_ts_v1`;

export function readFavoriteGames() {
  try {
    const raw = JSON.parse(localStorage.getItem(FAVORITES_KEY) || "[]");
    return Array.isArray(raw) ? raw.filter((id) => typeof id === "string") : [];
  } catch {
    return [];
  }
}

export function readFavoriteGamesUpdatedAt() {
  try {
    return String(localStorage.getItem(FAVORITES_UPDATED_KEY) || "").trim();
  } catch {
    return "";
  }
}

export function saveFavoriteGames(ids = [], updatedAt = new Date().toISOString()) {
  const clean = Array.from(new Set((ids || []).filter((id) => typeof id === "string")));
  try {
    localStorage.setItem(FAVORITES_KEY, JSON.stringify(clean));
    if (updatedAt) {
      localStorage.setItem(FAVORITES_UPDATED_KEY, String(updatedAt));
    }
  } catch {
    // ignore storage error
  }
  if (typeof window !== "undefined") {
    try {
      window.dispatchEvent(new CustomEvent("fda_favorites_changed", { detail: clean }));
    } catch {
      // ignore
    }
  }
  return clean;
}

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

const CYCLE_START_DATE = "2026-12-26";

/**
 * Deterministic zero-repeat permutation cycle:
 * Shuffles [0..length-1] per cycle so no puzzle ever repeats until every
 * puzzle in the pool has been played, and avoids repeating the boundary item
 * across consecutive cycles.
 */
export function seededCycleIndex(dateKey, salt, length) {
  if (!length || length <= 0) return 0;
  if (length === 1) return 0;
  const dayNum = Math.max(0, getPuzzleNumber(dateKey) - 1);
  const cycle = Math.floor(dayNum / length);
  const pos = dayNum % length;

  const buildPerm = (cyc) => {
    const arr = Array.from({ length }, (_, i) => i);
    const rng = seededRandom(`${salt}::cycle_${cyc}::len_${length}`);
    for (let i = length - 1; i > 0; i -= 1) {
      const j = Math.floor(rng() * (i + 1));
      const tmp = arr[i];
      arr[i] = arr[j];
      arr[j] = tmp;
    }
    return arr;
  };

  const perm = buildPerm(cycle);
  if (pos === 0 && cycle > 0) {
    const prevLast = buildPerm(cycle - 1)[length - 1];
    if (perm[0] === prevLast) {
      const swap = perm[0];
      perm[0] = perm[1];
      perm[1] = swap;
    }
  }
  return perm[pos];
}

export function seededIndex(dateKey, salt, length) {
  if (!length || length <= 0) return 0;
  if (String(dateKey || "") >= CYCLE_START_DATE) {
    return seededCycleIndex(dateKey, salt, length);
  }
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

export function calcUserStatsFromRows(rows = [], playerId, gameId, todayKey) {
  const entries = (rows || [])
    .filter((r) => r.player_id === playerId && r.game_id === gameId)
    .sort((a, b) => String(a.date_key).localeCompare(String(b.date_key)));

  const played = entries.length;
  const wins = entries.filter((e) => e.won).length;
  const totalScore = entries.reduce((s, e) => s + (Number(e.score) || 0), 0);
  let bestScore = 0;
  let bestSummary = "";
  entries.forEach((e) => {
    const sc = Number(e.score) || 0;
    if (sc > bestScore || (sc === bestScore && !bestSummary && e.summary)) {
      bestScore = sc;
      bestSummary = String(e.summary || "");
    }
  });

  const winDates = new Set(entries.filter((e) => e.won).map((e) => e.date_key));
  let curStreak = 0;
  let cursor = winDates.has(todayKey) ? todayKey : prevDateKey(todayKey);
  while (cursor && winDates.has(cursor)) {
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
    if (lastWinDate && prevDateKey(e.date_key) === lastWinDate) {
      run += 1;
    } else {
      run = 1;
    }
    lastWinDate = e.date_key;
    if (run > bestStreak) bestStreak = run;
  });

  const todayRow = entries.find((e) => e.date_key === todayKey) || null;
  const todayResult = todayRow
    ? {
        ...(todayRow.detail || {}),
        won: Boolean(todayRow.won),
        score: Number(todayRow.score) || 0,
        summary: todayRow.summary || "",
      }
    : null;

  return {
    played,
    wins,
    winPct: played > 0 ? Math.round((wins / played) * 100) : 0,
    avgScore: played > 0 ? Math.round(totalScore / played) : 0,
    totalScore,
    bestScore,
    bestSummary,
    curStreak,
    bestStreak,
    todayResult,
  };
}

function resolveBoardNickname(rawName, playerId, isCrew) {
  const clean = String(rawName || "").trim();
  if (isCrew) return clean || String(playerId || "").replace(/^crew:/, "");
  const sev = classifyUsername(clean);
  if (sev === "severe") return null;
  if (sev === "mild") return getFootyAlterEgo(playerId || clean);
  return clean || String(playerId || "").replace(/^crew:/, "");
}

export function calcLeaderboardFromRows(
  rows = [],
  todayKey,
  { scope = "public", currentPlayer = null, sortBy = "total" } = {}
) {
  const liveGames = ARCADE_GAMES.filter((g) => g.live);
  const playerMap = new Map();

  // Always seed the 4 crew members when scope === "crew"
  if (scope === "crew") {
    CONFIG.USERS.forEach((seat) => {
      playerMap.set(`crew:${seat}`, {
        playerId: `crew:${seat}`,
        nickname: seat,
        club: "",
        isCrew: true,
      });
    });
  }

  // Always seed current player so they see themselves even before their first game
  if (currentPlayer?.playerId && (scope === "public" || currentPlayer.isCrew)) {
    const safeCurName = resolveBoardNickname(
      currentPlayer.nickname,
      currentPlayer.playerId,
      Boolean(currentPlayer.isCrew)
    );
    if (safeCurName) {
      playerMap.set(currentPlayer.playerId, {
        playerId: currentPlayer.playerId,
        nickname: safeCurName,
        club: currentPlayer.club || "",
        isCrew: Boolean(currentPlayer.isCrew),
        isSupporter: Boolean(currentPlayer.isSupporter && !currentPlayer.isCrew),
      });
    }
  }

  (rows || []).forEach((r) => {
    if (!r?.player_id) return;
    if (scope === "crew" && !r.is_crew) return;
    const safeName = resolveBoardNickname(
      r.nickname || r.player_id.replace(/^crew:/, ""),
      r.player_id,
      Boolean(r.is_crew)
    );
    if (!safeName) return;
    const prev = playerMap.get(r.player_id);
    if (!prev) {
      playerMap.set(r.player_id, {
        playerId: r.player_id,
        nickname: safeName,
        club: r.club || "",
        isCrew: Boolean(r.is_crew),
        isSupporter: Boolean(r.is_supporter && !r.is_crew),
      });
    } else {
      prev.nickname = safeName;
      if (r.club) prev.club = r.club;
      if (r.is_supporter && !r.is_crew) prev.isSupporter = true;
    }
  });

  const board = Array.from(playerMap.values()).map((pl) => {
    let totalPts = 0;
    let totalPlayed = 0;
    let totalWins = 0;
    let todayPts = 0;
    let todayDone = 0;
    let maxStreak = 0;
    const byGame = {};

    liveGames.forEach((g) => {
      const st = calcUserStatsFromRows(rows, pl.playerId, g.id, todayKey);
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
      ...pl,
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

  board.sort((a, b) => {
    if (sortBy === "today") {
      const aT = a.todayDone > 0 ? a.todayPts : -1;
      const bT = b.todayDone > 0 ? b.todayPts : -1;
      return (
        bT - aT ||
        b.todayDone - a.todayDone ||
        b.totalPts - a.totalPts ||
        b.totalWins - a.totalWins ||
        a.nickname.localeCompare(b.nickname)
      );
    }
    if (sortBy === "today_locked") {
      const aHas = a.todayDone > 0 ? 1 : 0;
      const bHas = b.todayDone > 0 ? 1 : 0;
      return (
        bHas - aHas ||
        b.totalPts - a.totalPts ||
        a.nickname.localeCompare(b.nickname)
      );
    }
    return (
      b.totalPts - a.totalPts ||
      b.todayPts - a.todayPts ||
      b.totalWins - a.totalWins ||
      a.nickname.localeCompare(b.nickname)
    );
  });
  return board;
}

export function buildTodayMapForGame(rows = [], gameId, dateKey, scope = "public") {
  const map = {};
  (rows || []).forEach((r) => {
    if (r.game_id !== gameId || r.date_key !== dateKey) return;
    if (scope === "crew" && !r.is_crew) return;
    const label = resolveBoardNickname(
      r.nickname || r.player_id.replace(/^crew:/, ""),
      r.player_id,
      Boolean(r.is_crew)
    );
    if (!label) return;
    map[label] = {
      ...(r.detail || {}),
      won: Boolean(r.won),
      score: Number(r.score) || 0,
      summary: r.summary || "",
      club: r.club || "",
      playerId: r.player_id,
    };
  });
  return map;
}

export function getTodayRowsForGame(rows = [], gameId, dateKey) {
  const byPlayer = new Map();
  (rows || []).forEach((r) => {
    if (!r?.player_id || r.game_id !== gameId || r.date_key !== dateKey) return;
    const safeName = resolveBoardNickname(
      r.nickname || r.player_id.replace(/^crew:/, ""),
      r.player_id,
      Boolean(r.is_crew)
    );
    byPlayer.set(r.player_id, {
      ...(r.detail || {}),
      playerId: r.player_id,
      nickname: safeName || getFootyAlterEgo(r.player_id),
      won: Boolean(r.won),
      score: Number(r.score) || 0,
      summary: r.summary || "",
      club: r.club || "",
    });
  });
  return Array.from(byPlayer.values());
}

export function calcGameLeaderboardFromRows(
  rows = [],
  gameId,
  todayKey,
  { scope = "public", currentPlayer = null, sortBy = "total" } = {}
) {
  const playerMap = new Map();

  if (scope === "crew") {
    CONFIG.USERS.forEach((seat) => {
      playerMap.set(`crew:${seat}`, {
        playerId: `crew:${seat}`,
        nickname: seat,
        club: "",
        isCrew: true,
      });
    });
  }

  if (currentPlayer?.playerId && (scope === "public" || currentPlayer.isCrew)) {
    const safeCurName = resolveBoardNickname(
      currentPlayer.nickname,
      currentPlayer.playerId,
      Boolean(currentPlayer.isCrew)
    );
    if (safeCurName) {
      playerMap.set(currentPlayer.playerId, {
        playerId: currentPlayer.playerId,
        nickname: safeCurName,
        club: currentPlayer.club || "",
        isCrew: Boolean(currentPlayer.isCrew),
        isSupporter: Boolean(currentPlayer.isSupporter && !currentPlayer.isCrew),
      });
    }
  }

  (rows || []).forEach((r) => {
    if (!r?.player_id) return;
    if (scope === "crew" && !r.is_crew) return;
    const safeName = resolveBoardNickname(
      r.nickname || r.player_id.replace(/^crew:/, ""),
      r.player_id,
      Boolean(r.is_crew)
    );
    if (!safeName) return;
    // In public scope, include anyone who has played THIS game (or current player)
    if (scope === "public" && r.game_id !== gameId && !playerMap.has(r.player_id)) {
      return;
    }
    const prev = playerMap.get(r.player_id);
    if (!prev) {
      playerMap.set(r.player_id, {
        playerId: r.player_id,
        nickname: safeName,
        club: r.club || "",
        isCrew: Boolean(r.is_crew),
        isSupporter: Boolean(r.is_supporter && !r.is_crew),
      });
    } else {
      prev.nickname = safeName;
      if (r.club) prev.club = r.club;
      if (r.is_supporter && !r.is_crew) prev.isSupporter = true;
    }
  });

  const board = Array.from(playerMap.values()).map((pl) => {
    const st = calcUserStatsFromRows(rows, pl.playerId, gameId, todayKey);
    return {
      ...pl,
      totalPts: st.totalScore,
      avgScore: st.avgScore,
      bestScore: st.bestScore,
      played: st.played,
      wins: st.wins,
      winPct: st.winPct,
      curStreak: st.curStreak,
      bestStreak: st.bestStreak,
      todayResult: st.todayResult,
      todayPts: st.todayResult ? Number(st.todayResult.score) || 0 : -1,
    };
  });

  board.sort((a, b) => {
    if (sortBy === "avg") {
      return (
        b.avgScore - a.avgScore ||
        b.played - a.played ||
        b.totalPts - a.totalPts ||
        a.nickname.localeCompare(b.nickname)
      );
    }
    if (sortBy === "today") {
      return (
        b.todayPts - a.todayPts ||
        b.totalPts - a.totalPts ||
        a.nickname.localeCompare(b.nickname)
      );
    }
    if (sortBy === "today_locked") {
      const aHas = a.todayResult ? 1 : 0;
      const bHas = b.todayResult ? 1 : 0;
      return (
        bHas - aHas ||
        b.totalPts - a.totalPts ||
        a.nickname.localeCompare(b.nickname)
      );
    }
    return (
      b.totalPts - a.totalPts ||
      b.avgScore - a.avgScore ||
      b.curStreak - a.curStreak ||
      b.wins - a.wins ||
      a.nickname.localeCompare(b.nickname)
    );
  });

  return board;
}

export function getRecentDateKeys(todayKey, daysBack = 45) {
  const list = [];
  let cursor = todayKey;
  for (let i = 0; i <= daysBack; i += 1) {
    if (!cursor) break;
    list.push(cursor);
    cursor = prevDateKey(cursor);
  }
  return list;
}

/**
 * Computes a player's highest-ever single-day combined score across all games.
 * Deduplicates by (date_key, game_id) so each game counts once per day.
 */
export function calcBestDailyScoreFromRows(rows = [], playerId, todayKey = "") {
  if (!playerId) {
    return {
      bestDailyPts: 0,
      bestDailyDate: "",
      bestDailyGames: 0,
      todayPts: 0,
      todayGames: 0,
      prevBestDailyPts: 0,
      isNewBestDay: false,
    };
  }
  const byDateGame = new Map();
  (rows || []).forEach((r) => {
    if (!r || r.player_id !== playerId || !r.date_key || !r.game_id) return;
    const key = `${r.date_key}::${r.game_id}`;
    byDateGame.set(key, {
      dateKey: r.date_key,
      score: Number(r.score) || 0,
    });
  });

  const byDate = new Map();
  byDateGame.forEach(({ dateKey, score }) => {
    const prev = byDate.get(dateKey) || { pts: 0, games: 0 };
    prev.pts += score;
    prev.games += 1;
    byDate.set(dateKey, prev);
  });

  let bestDailyPts = 0;
  let bestDailyDate = "";
  let bestDailyGames = 0;
  let prevBestDailyPts = 0;

  byDate.forEach((val, dk) => {
    if (
      val.pts > bestDailyPts ||
      (val.pts === bestDailyPts && dk > bestDailyDate)
    ) {
      bestDailyPts = val.pts;
      bestDailyDate = dk;
      bestDailyGames = val.games;
    }
    if (todayKey && dk !== todayKey && val.pts > prevBestDailyPts) {
      prevBestDailyPts = val.pts;
    }
  });

  const todayEntry = todayKey ? byDate.get(todayKey) : null;
  const todayPts = todayEntry?.pts || 0;
  const todayGames = todayEntry?.games || 0;
  const isNewBestDay =
    Boolean(todayKey) &&
    todayPts > 0 &&
    prevBestDailyPts > 0 &&
    todayPts > prevBestDailyPts;

  return {
    bestDailyPts,
    bestDailyDate,
    bestDailyGames,
    todayPts,
    todayGames,
    prevBestDailyPts,
    isNewBestDay,
  };
}

/**
 * Computes rich post-game comparison stats for a completed game:
 * - How the player stacked up against today's highest scores (rank, top result, leader)
 * - How the player compared against their own previous PB (in game-native format)
 * - How today's combined daily total compares to their best ever daily score
 */
export function calcPostGameComparison(
  rows = [],
  { gameId, dateKey, playerId, playerName = "You", currentResult, scope = "public" } = {}
) {
  const myScore = Number(currentResult?.score) || 0;
  const mySummary = String(currentResult?.summary || "");

  // 1. Today's field for THIS game (deduplicated per player, guaranteed to include self)
  const fieldMap = new Map();
  (rows || []).forEach((r) => {
    if (!r?.player_id || r.game_id !== gameId || r.date_key !== dateKey) return;
    if (scope === "crew" && !r.is_crew) return;
    const safeName = resolveBoardNickname(
      r.nickname || r.player_id.replace(/^crew:/, ""),
      r.player_id,
      Boolean(r.is_crew)
    );
    if (!safeName) return;
    fieldMap.set(r.player_id, {
      playerId: r.player_id,
      nickname: safeName,
      score: Number(r.score) || 0,
      summary: String(r.summary || ""),
      won: Boolean(r.won),
      isMe: r.player_id === playerId,
    });
  });

  if (playerId) {
    fieldMap.set(playerId, {
      playerId,
      nickname: playerName || "You",
      score: myScore,
      summary: mySummary,
      won: Boolean(currentResult?.won),
      isMe: true,
    });
  }

  const field = Array.from(fieldMap.values()).sort(
    (a, b) => b.score - a.score || (b.isMe ? 1 : 0) - (a.isMe ? 1 : 0)
  );
  const totalPlayersToday = field.length;
  const higherCount = field.filter((f) => f.score > myScore).length;
  const dailyRank = higherCount + 1;
  const tiedAtRank = field.filter((f) => f.score === myScore).length;

  const topScore = field[0]?.score ?? myScore;
  const topEntries = field.filter((f) => f.score === topScore);
  const dailyHighSummary =
    topEntries.find((f) => f.summary)?.summary || `${topScore}/100`;
  const dailyHighLeader =
    topEntries.length > 1
      ? topEntries.some((f) => f.isMe)
        ? `You + ${topEntries.length - 1} other${topEntries.length === 2 ? "" : "s"}`
        : `${topEntries[0].nickname} + ${topEntries.length - 1} tied`
      : topEntries[0]?.isMe
        ? "You"
        : topEntries[0]?.nickname || "";

  const dailyAvgScore =
    totalPlayersToday > 0
      ? Math.round(
          field.reduce((acc, f) => acc + f.score, 0) / totalPlayersToday
        )
      : myScore;

  // 2. Player's PREVIOUS personal best for THIS game (strictly excluding today's dateKey)
  let prevPb = null;
  if (playerId) {
    (rows || []).forEach((r) => {
      if (
        !r ||
        r.player_id !== playerId ||
        r.game_id !== gameId ||
        r.date_key === dateKey
      ) {
        return;
      }
      const sc = Number(r.score) || 0;
      if (
        !prevPb ||
        sc > prevPb.score ||
        (sc === prevPb.score && !prevPb.summary && r.summary)
      ) {
        prevPb = {
          score: sc,
          summary: String(r.summary || ""),
          dateKey: r.date_key,
        };
      }
    });
  }

  let pbStatus = "first";
  if (prevPb) {
    if (myScore > prevPb.score) pbStatus = "new_pb";
    else if (myScore === prevPb.score) pbStatus = "tied_pb";
    else pbStatus = "below_pb";
  }

  const bestScore = prevPb ? Math.max(prevPb.score, myScore) : myScore;
  const bestSummary =
    pbStatus === "below_pb"
      ? prevPb?.summary || `${prevPb.score} pts`
      : mySummary || prevPb?.summary || `${myScore} pts`;

  // 3. Player's Best Ever Daily Combined Score (including currentResult)
  const augmentedRows = playerId
    ? [
        ...(rows || []).filter(
          (r) =>
            !(
              r?.player_id === playerId &&
              r?.game_id === gameId &&
              r?.date_key === dateKey
            )
        ),
        {
          player_id: playerId,
          game_id: gameId,
          date_key: dateKey,
          score: myScore,
          summary: mySummary,
        },
      ]
    : rows || [];
  const dailyBest = calcBestDailyScoreFromRows(augmentedRows, playerId, dateKey);

  return {
    totalPlayersToday,
    dailyRank,
    tiedAtRank,
    isDailyLeader: dailyRank === 1,
    dailyAvgScore,
    dailyHigh: {
      score: topScore,
      summary: dailyHighSummary,
      leaderName: dailyHighLeader,
      tiedCount: topEntries.length,
    },
    gapToLeader: Math.max(0, topScore - myScore),
    prevPb,
    pbStatus,
    gapToPb: prevPb ? Math.max(0, prevPb.score - myScore) : 0,
    bestScore,
    bestSummary,
    dailyBest,
  };
}

const FREE_KICK_KEY = `${CONFIG.LOCAL_STORAGE_KEY}_arcade_free_kick_v1`;
const RIVAL_KEY = `${CONFIG.LOCAL_STORAGE_KEY}_arcade_rival_v1`;

/**
 * Punctuation/apostrophe-insensitive, multi-token player name matcher.
 * Matches e.g. "obrien" -> "O'Brien", "dambrosio" -> "D'Ambrosio",
 * "josh kennedy" -> "Josh P. Kennedy".
 */
function normSearchText(s) {
  return String(s || "")
    .toLowerCase()
    .replace(/['’‘`.-]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

export function matchesPlayerQuery(name, query) {
  const qNorm = normSearchText(query);
  if (!qNorm) return true;
  const hay = normSearchText(name);
  if (!hay) return false;
  if (hay.includes(qNorm)) return true;
  const tokens = qNorm.split(" ").filter(Boolean);
  return tokens.length > 0 && tokens.every((t) => hay.includes(t));
}

export function readFreeKickState(dateKey) {
  if (!dateKey) return null;
  try {
    const raw = JSON.parse(localStorage.getItem(FREE_KICK_KEY) || "null");
    if (raw && raw.dateKey === dateKey && raw.usedGameId) {
      return { dateKey: raw.dateKey, usedGameId: String(raw.usedGameId) };
    }
    return null;
  } catch {
    return null;
  }
}

export function hasFreeKickAvailable(dateKey) {
  if (!dateKey) return false;
  return !readFreeKickState(dateKey);
}

export function consumeFreeKick(dateKey, gameId) {
  if (!dateKey || !gameId) return null;
  const rec = { dateKey, usedGameId: String(gameId) };
  try {
    localStorage.setItem(FREE_KICK_KEY, JSON.stringify(rec));
  } catch {
    // ignore storage quota errors
  }
  return rec;
}

export function readTrackedRival() {
  try {
    const raw = JSON.parse(localStorage.getItem(RIVAL_KEY) || "null");
    if (raw && typeof raw.playerId === "string" && raw.playerId) {
      return {
        playerId: raw.playerId,
        nickname: String(raw.nickname || "Rival"),
        club: String(raw.club || ""),
      };
    }
    return null;
  } catch {
    return null;
  }
}

export function saveTrackedRival(rival) {
  try {
    if (!rival || !rival.playerId) {
      localStorage.removeItem(RIVAL_KEY);
      return null;
    }
    const clean = {
      playerId: String(rival.playerId),
      nickname: String(rival.nickname || "Rival"),
      club: String(rival.club || ""),
    };
    localStorage.setItem(RIVAL_KEY, JSON.stringify(clean));
    return clean;
  } catch {
    return rival || null;
  }
}

export function buildFullDayShareText({
  puzzleNum,
  liveGames = [],
  getResultForGame,
  shareUrl = "",
}) {
  const totalGames = liveGames.length;
  let totalPts = 0;
  let doneCount = 0;
  const cells = liveGames.map((g) => {
    const res = getResultForGame ? getResultForGame(g.id) : null;
    if (!res) return `${g.icon} ⬜`;
    doneCount += 1;
    const sc = Number(res.score) || 0;
    totalPts += sc;
    const heart = res.usedFreeKick ? "❤️" : "";
    return `${g.icon} ${sc}${heart}`;
  });
  const maxPts = totalGames * 100;
  const rows = [];
  for (let i = 0; i < cells.length; i += 4) {
    rows.push(cells.slice(i, i + 4).join(" · "));
  }
  const header = `🏉 Footy Daily #${puzzleNum} — ${totalPts.toLocaleString()}/${maxPts.toLocaleString()} pts (${doneCount}/${totalGames})`;
  return [header, ...rows, shareUrl ? `Play: ${shareUrl}` : ""]
    .filter(Boolean)
    .join("\n");
}



