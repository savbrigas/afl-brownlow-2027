import { CONFIG } from "../data/config";
import { ARCADE_GAMES } from "./arcadeEngine";
import { calcStreak } from "./arcadeStreak";
import { classifyUsername, getFootyAlterEgo } from "./usernameModeration";

export const WEEKLY_COUNTED_DAYS = 5;

/**
 * 5 Achievement Tiers + Bonus XP awarded for each tier unlocked.
 * Cumulative bonus XP if all 5 tiers of an achievement are unlocked:
 * 50 + 150 + 400 + 1,000 + 2,500 = 4,100 XP per maxed achievement.
 */
export const ACHIEVEMENT_TIERS = [
  { key: "bronze", label: "BRONZE", short: "I", xpBonus: 50 },
  { key: "silver", label: "SILVER", short: "II", xpBonus: 150 },
  { key: "gold", label: "GOLD", short: "III", xpBonus: 400 },
  { key: "platinum", label: "PLATINUM", short: "IV", xpBonus: 1000 },
  { key: "immortal", label: "IMMORTAL", short: "V", xpBonus: 2500 },
];

export const ACHIEVEMENT_CATEGORIES = [
  { id: "all", label: "All", icon: "🎖️" },
  { id: "dominance", label: "Crowns & #1s", icon: "👑" },
  { id: "consistency", label: "Ironman & Volume", icon: "🛡️" },
  { id: "scoring", label: "Skill & Scoring", icon: "💯" },
  { id: "mastery", label: "Arena Mastery", icon: "🧠" },
];

/**
 * Career Rank Titles unlocked at milestone numeric Levels.
 */
export const CAREER_RANKS = [
  { id: "combine", minLevel: 0, name: "Draft Combine", icon: "🧢" },
  { id: "rookie", minLevel: 1, name: "Rookie Listed", icon: "🌱" },
  { id: "debutant", minLevel: 3, name: "AFL Debutant", icon: "⚡" },
  { id: "rising", minLevel: 6, name: "Rising Star", icon: "⭐" },
  { id: "starting22", minLevel: 10, name: "First-Choice 22", icon: "🔥" },
  { id: "bnf", minLevel: 15, name: "Best & Fairest", icon: "🏅" },
  { id: "captain", minLevel: 20, name: "Club Captain", icon: "©️" },
  { id: "allaus", minLevel: 25, name: "All-Australian", icon: "🛡️" },
  { id: "brownlow", minLevel: 32, name: "Brownlow Medallist", icon: "🎖️" },
  { id: "skipper", minLevel: 40, name: "Premiership Skipper", icon: "🏆" },
  { id: "hof", minLevel: 50, name: "Hall of Fame", icon: "🏛️" },
  { id: "immortal", minLevel: 75, name: "AFL Immortal", icon: "👑" },
];

/**
 * Progressive cumulative XP curve:
 * - Level 1 = 50 XP   (+50)
 * - Level 2 = 150 XP  (+100)
 * - Level 3 = 300 XP  (+150)
 * - Level 4 = 500 XP  (+200)
 * - Level 5 = 750 XP  (+250)
 * - Level 6+ smoothly accelerates so early levels fly by and higher levels
 *   become rewarding multi-week / full-season prestige milestones.
 */
export function xpRequiredForLevel(level) {
  const L = Math.max(0, Math.floor(Number(level) || 0));
  if (L <= 0) return 0;
  const base = 25 * L * (L + 1);
  if (L <= 5) return base;
  const extra = Math.round(Math.pow(L - 5, 2.45) * 18);
  return Math.round((base + extra) / 25) * 25;
}

export function getRankForLevel(level) {
  let current = CAREER_RANKS[0];
  let nextRank = null;
  for (let i = 0; i < CAREER_RANKS.length; i += 1) {
    if (level >= CAREER_RANKS[i].minLevel) {
      current = CAREER_RANKS[i];
      nextRank = CAREER_RANKS[i + 1] || null;
    }
  }
  return { current, nextRank };
}

/**
 * Computes full numeric Level, within-level XP bar progress, and Career Rank
 * for a given total XP amount (game points XP + achievement bonus XP).
 */
export function getCareerTier(totalXp = 0, { gameXp = null, bonusXp = 0 } = {}) {
  const xp = Math.max(0, Math.round(Number(totalXp) || 0));
  let level = 0;
  while (level < 200 && xp >= xpRequiredForLevel(level + 1)) {
    level += 1;
  }

  const levelFloorXp = xpRequiredForLevel(level);
  const nextLevelXp = xpRequiredForLevel(level + 1);
  const stepSpan = Math.max(1, nextLevelXp - levelFloorXp);
  const stepGained = Math.max(0, xp - levelFloorXp);
  const progressPct = Math.min(100, Math.round((stepGained / stepSpan) * 100));
  const xpToNextLevel = Math.max(0, nextLevelXp - xp);

  const { current, nextRank } = getRankForLevel(level);

  return {
    level,
    totalXp: xp,
    gameXp: gameXp !== null ? gameXp : Math.max(0, xp - bonusXp),
    bonusXp,
    levelFloorXp,
    nextLevelXp,
    stepGained,
    stepSpan,
    progressPct,
    xpToNextLevel,
    ptsToNext: xpToNextLevel,
    current,
    nextRank,
    next: {
      level: level + 1,
      minPts: nextLevelXp,
      name:
        nextRank && nextRank.minLevel === level + 1
          ? `Lvl ${level + 1} · ${nextRank.name}`
          : `Level ${level + 1}`,
      icon:
        nextRank && nextRank.minLevel === level + 1 ? nextRank.icon : "⬆️",
    },
  };
}

export function getLevelRoadmap() {
  return CAREER_RANKS.map((r) => ({
    ...r,
    xpRequired: xpRequiredForLevel(r.minLevel),
  }));
}

export function addDaysKey(dateKey, delta) {
  const parts = String(dateKey || "").split("-").map(Number);
  if (parts.length !== 3) return "";
  const dt = new Date(Date.UTC(parts[0], parts[1] - 1, parts[2] + delta));
  return dt.toISOString().slice(0, 10);
}

function formatDayMonth(dateKey) {
  const parts = String(dateKey || "").split("-").map(Number);
  if (parts.length !== 3) return "";
  const dt = new Date(Date.UTC(parts[0], parts[1] - 1, parts[2]));
  return dt.toLocaleDateString("en-AU", {
    day: "numeric",
    month: "short",
    timeZone: "UTC",
  });
}

/**
 * Returns Monday..Sunday bounds (Melbourne calendar dates) for any YYYY-MM-DD key.
 */
export function getWeekBounds(dateKey) {
  const parts = String(dateKey || "").split("-").map(Number);
  if (parts.length !== 3) {
    return {
      weekStart: "",
      weekEnd: "",
      label: "",
      dayIndex: 0,
      daysRemaining: 0,
    };
  }
  const dt = new Date(Date.UTC(parts[0], parts[1] - 1, parts[2]));
  const dow = dt.getUTCDay(); // 0=Sun, 1=Mon .. 6=Sat
  const monOffset = (dow + 6) % 7;
  const weekStart = addDaysKey(dateKey, -monOffset);
  const weekEnd = addDaysKey(weekStart, 6);
  return {
    weekStart,
    weekEnd,
    label: `${formatDayMonth(weekStart)} – ${formatDayMonth(weekEnd)}`,
    dayIndex: monOffset + 1,
    daysRemaining: 7 - monOffset,
  };
}

function resolveSafeNickname(nickname, playerId, isCrew = false) {
  const raw = String(nickname || "").trim();
  if (isCrew) return raw || String(playerId || "").replace(/^crew:/, "");
  const sev = classifyUsername(raw);
  if (sev === "severe") return null;
  if (sev === "mild") return getFootyAlterEgo(playerId || raw);
  return raw || "Footy Fan";
}

function sumBestNDays(dailyTotals = [], maxDays = WEEKLY_COUNTED_DAYS) {
  if (!dailyTotals.length) {
    return { bestPts: 0, rawPts: 0, activeDays: 0, countedDays: 0 };
  }
  const sorted = [...dailyTotals].sort((a, b) => b - a);
  const counted = sorted.slice(0, maxDays);
  const bestPts = counted.reduce((acc, v) => acc + v, 0);
  const rawPts = sorted.reduce((acc, v) => acc + v, 0);
  return {
    bestPts,
    rawPts,
    activeDays: sorted.length,
    countedDays: counted.length,
  };
}

const _cleanEntriesCache = new WeakMap();
const _weeklySummaryCache = new WeakMap();

/**
 * Deduplicates rows by (player_id, date_key, game_id), keeping only live games
 * and moderating nicknames cleanly.
 */
function prepareCleanEntries(
  rows = [],
  { scope = "public", gameId = null, maxDateKey = "" } = {}
) {
  const canCache = Array.isArray(rows);
  const cacheKey = `${scope}|${gameId || ""}|${maxDateKey || ""}`;
  if (canCache) {
    const byKey = _cleanEntriesCache.get(rows);
    if (byKey && byKey.has(cacheKey)) {
      return byKey.get(cacheKey);
    }
  }

  const liveGames = ARCADE_GAMES.filter((g) => g.live);
  const liveIds = new Set(liveGames.map((g) => g.id));
  const subCatByGame = new Map(liveGames.map((g) => [g.id, g.subCat]));
  const playerMap = new Map();
  const entryMap = new Map();

  (rows || []).forEach((r) => {
    if (!r?.player_id || !r?.game_id || !r?.date_key) return;
    if (maxDateKey && r.date_key > maxDateKey) return;
    if (!liveIds.has(r.game_id)) return;
    if (gameId && r.game_id !== gameId) return;
    if (scope === "crew" && !r.is_crew) return;

    const safeName = resolveSafeNickname(
      r.nickname || r.player_id.replace(/^crew:/, ""),
      r.player_id,
      Boolean(r.is_crew)
    );
    if (!safeName) return;

    const prevPl = playerMap.get(r.player_id);
    if (!prevPl) {
      playerMap.set(r.player_id, {
        playerId: r.player_id,
        nickname: safeName,
        club: r.club || "",
        isCrew: Boolean(r.is_crew),
        isSupporter: Boolean(r.is_supporter && !r.is_crew),
      });
    } else {
      prevPl.nickname = safeName;
      if (r.club) prevPl.club = r.club;
      if (r.is_supporter && !r.is_crew) prevPl.isSupporter = true;
    }

    const eKey = `${r.player_id}|${r.date_key}|${r.game_id}`;
    const score = Number(r.score) || 0;
    const prevEntry = entryMap.get(eKey);
    if (!prevEntry || score >= prevEntry.score) {
      entryMap.set(eKey, {
        playerId: r.player_id,
        dateKey: r.date_key,
        gameId: r.game_id,
        subCat: subCatByGame.get(r.game_id) || "",
        score,
        won: Boolean(r.won),
        summary: String(r.summary || ""),
      });
    }
  });

  const result = {
    liveIds,
    playerMap,
    entries: Array.from(entryMap.values()),
  };
  if (canCache) {
    let byKey = _cleanEntriesCache.get(rows);
    if (!byKey) {
      byKey = new Map();
      _cleanEntriesCache.set(rows, byKey);
    }
    byKey.set(cacheKey, result);
  }
  return result;
}

/**
 * Computes Weekly Competition summaries (Mon-Sun, Best 5 of 7 days):
 * - Current week metadata
 * - Last completed week's Podium (1st/2nd/3rd, with shared #1 ties)
 * - Past completed weeks honour roll
 * - Map of completed weekly titles & consecutive weekly title streaks per player
 */
export function calcWeeklyCompetitionSummary(
  rows = [],
  todayKey,
  { scope = "public", gameId = null } = {}
) {
  const canCache = Array.isArray(rows);
  const wCacheKey = `${todayKey || ""}|${scope}|${gameId || ""}`;
  if (canCache) {
    const byKey = _weeklySummaryCache.get(rows);
    if (byKey && byKey.has(wCacheKey)) {
      return byKey.get(wCacheKey);
    }
  }
  const summary = _calcWeeklyCompetitionSummaryUncached(rows, todayKey, {
    scope,
    gameId,
  });
  if (canCache) {
    let byKey = _weeklySummaryCache.get(rows);
    if (!byKey) {
      byKey = new Map();
      _weeklySummaryCache.set(rows, byKey);
    }
    byKey.set(wCacheKey, summary);
  }
  return summary;
}

function _calcWeeklyCompetitionSummaryUncached(
  rows = [],
  todayKey,
  { scope = "public", gameId = null } = {}
) {
  const curBounds = getWeekBounds(todayKey);
  const { playerMap, entries } = prepareCleanEntries(rows, {
    scope,
    gameId,
    maxDateKey: todayKey,
  });

  const weeksMap = new Map();
  entries.forEach((e) => {
    const wb = getWeekBounds(e.dateKey);
    if (!wb.weekStart) return;
    if (!weeksMap.has(wb.weekStart)) {
      weeksMap.set(wb.weekStart, {
        weekStart: wb.weekStart,
        weekEnd: wb.weekEnd,
        label: wb.label,
        byPlayer: new Map(),
      });
    }
    const wk = weeksMap.get(wb.weekStart);
    if (!wk.byPlayer.has(e.playerId)) {
      wk.byPlayer.set(e.playerId, new Map());
    }
    const pDays = wk.byPlayer.get(e.playerId);
    const prev = pDays.get(e.dateKey) || { pts: 0, games: 0 };
    prev.pts += e.score;
    prev.games += 1;
    pDays.set(e.dateKey, prev);
  });

  const weeklyTitlesByPlayer = new Map();
  const curWeeklyStreakByPlayer = new Map();
  const bestWeeklyStreakByPlayer = new Map();
  const completedWeeks = [];

  const sortedWeekStarts = Array.from(weeksMap.keys()).sort();
  let prevCompletedStart = "";

  sortedWeekStarts.forEach((ws) => {
    const wk = weeksMap.get(ws);
    const isCompleted = wk.weekEnd < todayKey;
    const standings = [];

    wk.byPlayer.forEach((pDays, pid) => {
      const pl = playerMap.get(pid);
      if (!pl) return;
      const dayTotals = Array.from(pDays.values()).map((d) => d.pts);
      const gamesPlayed = Array.from(pDays.values()).reduce(
        (acc, d) => acc + d.games,
        0
      );
      const b5 = sumBestNDays(dayTotals, WEEKLY_COUNTED_DAYS);
      if (b5.bestPts <= 0 && gamesPlayed <= 0) return;
      standings.push({
        ...pl,
        best5Pts: b5.bestPts,
        rawPts: b5.rawPts,
        activeDays: b5.activeDays,
        countedDays: b5.countedDays,
        gamesPlayed,
        avgPerDay:
          b5.countedDays > 0
            ? gameId
              ? Math.round((b5.bestPts / b5.countedDays) * 10) / 10
              : Math.round(b5.bestPts / b5.countedDays)
            : 0,
      });
    });

    standings.sort(
      (a, b) =>
        b.best5Pts - a.best5Pts ||
        b.rawPts - a.rawPts ||
        b.gamesPlayed - a.gamesPlayed ||
        a.nickname.localeCompare(b.nickname)
    );

    if (isCompleted && standings.length > 0) {
      // Check if an entire week was skipped between completed weeks
      const isConsecutiveWeek =
        !prevCompletedStart || addDaysKey(prevCompletedStart, 7) === ws;
      if (!isConsecutiveWeek) {
        curWeeklyStreakByPlayer.clear();
      }
      prevCompletedStart = ws;

      const topScore = standings[0].best5Pts;
      const winners =
        topScore > 0 ? standings.filter((s) => s.best5Pts === topScore) : [];
      const winnerSet = new Set(winners.map((w) => w.playerId));

      // Reset anyone who did not win this week
      Array.from(curWeeklyStreakByPlayer.keys()).forEach((pid) => {
        if (!winnerSet.has(pid)) {
          curWeeklyStreakByPlayer.set(pid, 0);
        }
      });

      winners.forEach((w) => {
        weeklyTitlesByPlayer.set(
          w.playerId,
          (weeklyTitlesByPlayer.get(w.playerId) || 0) + 1
        );
        const nextSt = (curWeeklyStreakByPlayer.get(w.playerId) || 0) + 1;
        curWeeklyStreakByPlayer.set(w.playerId, nextSt);
        if (nextSt > (bestWeeklyStreakByPlayer.get(w.playerId) || 0)) {
          bestWeeklyStreakByPlayer.set(w.playerId, nextSt);
        }
      });

      const podium = standings.slice(0, 3).map((s) => {
        const higher = standings.filter((x) => x.best5Pts > s.best5Pts).length;
        return { ...s, rank: higher + 1 };
      });

      completedWeeks.push({
        weekStart: wk.weekStart,
        weekEnd: wk.weekEnd,
        label: wk.label,
        totalPlayers: standings.length,
        topScore,
        winners,
        podium,
      });
    }
  });

  completedWeeks.reverse();
  const lastCompletedWeek = completedWeeks[0] || null;
  const reigningChampIds = new Set(
    (lastCompletedWeek?.winners || []).map((w) => w.playerId)
  );

  return {
    currentWeek: curBounds,
    lastCompletedWeek,
    pastCompletedWeeks: completedWeeks.slice(0, 8),
    weeklyTitlesByPlayer,
    bestWeeklyStreakByPlayer,
    reigningChampIds,
  };
}

/**
 * Period-aware leaderboard (Today | This Week [Best 5 of 7] | All-Time) with Avg/Day metrics.
 */
export function calcPeriodLeaderboard(
  rows = [],
  todayKey,
  {
    gameId = null,
    scope = "public",
    currentPlayer = null,
    period = "today",
  } = {}
) {
  const curWeek = getWeekBounds(todayKey);
  const { playerMap, entries } = prepareCleanEntries(rows, {
    scope,
    gameId,
    maxDateKey: todayKey,
  });

  if (scope === "crew") {
    CONFIG.USERS.forEach((seat) => {
      const pid = `crew:${seat}`;
      if (!playerMap.has(pid)) {
        playerMap.set(pid, {
          playerId: pid,
          nickname: seat,
          club: "",
          isCrew: true,
          isSupporter: false,
        });
      }
    });
  }

  if (currentPlayer?.playerId && (scope === "public" || currentPlayer.isCrew)) {
    const safeCurName = resolveSafeNickname(
      currentPlayer.nickname,
      currentPlayer.playerId,
      Boolean(currentPlayer.isCrew)
    );
    if (safeCurName) {
      const existing = playerMap.get(currentPlayer.playerId);
      playerMap.set(currentPlayer.playerId, {
        playerId: currentPlayer.playerId,
        nickname: safeCurName,
        club: currentPlayer.club || existing?.club || "",
        isCrew: Boolean(currentPlayer.isCrew),
        isSupporter: Boolean(
          (currentPlayer.isSupporter || existing?.isSupporter) &&
            !currentPlayer.isCrew
        ),
      });
    }
  }

  const byPlayerDays = new Map();
  entries.forEach((e) => {
    if (!byPlayerDays.has(e.playerId)) {
      byPlayerDays.set(e.playerId, new Map());
    }
    const dMap = byPlayerDays.get(e.playerId);
    const prev = dMap.get(e.dateKey) || {
      pts: 0,
      games: 0,
      wins: 0,
      singleResult: null,
    };
    prev.pts += e.score;
    prev.games += 1;
    if (e.won) prev.wins += 1;
    prev.singleResult = e;
    dMap.set(e.dateKey, prev);
  });

  const curMonthKey = String(todayKey || "").slice(0, 7);

  const board = Array.from(playerMap.values()).map((pl) => {
    const dMap = byPlayerDays.get(pl.playerId) || new Map();
    let totalPts = 0;
    let totalPlayed = 0;
    let totalWins = 0;
    const weekDayPts = [];
    let weekGamesPlayed = 0;
    let monthPts = 0;
    let monthActiveDays = 0;
    let monthGamesPlayed = 0;

    dMap.forEach((dVal, dk) => {
      totalPts += dVal.pts;
      totalPlayed += dVal.games;
      totalWins += dVal.wins;
      if (dk >= curWeek.weekStart && dk <= curWeek.weekEnd) {
        weekDayPts.push(dVal.pts);
        weekGamesPlayed += dVal.games;
      }
      if (curMonthKey && dk.startsWith(curMonthKey)) {
        monthPts += dVal.pts;
        monthActiveDays += 1;
        monthGamesPlayed += dVal.games;
      }
    });

    const activeDays = dMap.size;
    const avgPerDay =
      activeDays > 0
        ? gameId
          ? Math.round((totalPts / activeDays) * 10) / 10
          : Math.round(totalPts / activeDays)
        : 0;

    const b5 = sumBestNDays(weekDayPts, WEEKLY_COUNTED_DAYS);
    const weekAvgPerDay =
      b5.countedDays > 0
        ? gameId
          ? Math.round((b5.bestPts / b5.countedDays) * 10) / 10
          : Math.round(b5.bestPts / b5.countedDays)
        : 0;

    const monthAvgPerDay =
      monthActiveDays > 0
        ? gameId
          ? Math.round((monthPts / monthActiveDays) * 10) / 10
          : Math.round(monthPts / monthActiveDays)
        : 0;

    const todayEntry = dMap.get(todayKey) || null;
    const todayDone = todayEntry?.games || 0;
    const todayResult = gameId ? todayEntry?.singleResult || null : null;
    const todayPts = gameId
      ? todayResult
        ? todayResult.score
        : -1
      : todayDone > 0
        ? todayEntry.pts
        : -1;

    return {
      ...pl,
      totalPts,
      totalPlayed,
      played: totalPlayed,
      totalWins,
      activeDays,
      avgPerDay,
      weekBest5Pts: b5.bestPts,
      weekRawPts: b5.rawPts,
      weekActiveDays: b5.activeDays,
      weekCountedDays: b5.countedDays,
      weekGamesPlayed,
      weekAvgPerDay,
      monthPts,
      monthActiveDays,
      monthGamesPlayed,
      monthAvgPerDay,
      todayDone,
      todayResult,
      todayPts,
    };
  });

  board.sort((a, b) => {
    if (period === "today") {
      return (
        b.todayPts - a.todayPts ||
        b.todayDone - a.todayDone ||
        b.weekBest5Pts - a.weekBest5Pts ||
        b.totalPts - a.totalPts ||
        a.nickname.localeCompare(b.nickname)
      );
    }
    if (period === "today_locked") {
      const aHas = (gameId ? Boolean(a.todayResult) : a.todayDone > 0) ? 1 : 0;
      const bHas = (gameId ? Boolean(b.todayResult) : b.todayDone > 0) ? 1 : 0;
      return (
        bHas - aHas ||
        b.totalPts - a.totalPts ||
        a.nickname.localeCompare(b.nickname)
      );
    }
    if (period === "week") {
      return (
        b.weekBest5Pts - a.weekBest5Pts ||
        b.weekRawPts - a.weekRawPts ||
        b.weekAvgPerDay - a.weekAvgPerDay ||
        b.totalPts - a.totalPts ||
        a.nickname.localeCompare(b.nickname)
      );
    }
    if (period === "month") {
      return (
        b.monthPts - a.monthPts ||
        b.monthAvgPerDay - a.monthAvgPerDay ||
        b.monthActiveDays - a.monthActiveDays ||
        b.totalPts - a.totalPts ||
        a.nickname.localeCompare(b.nickname)
      );
    }
    return (
      b.totalPts - a.totalPts ||
      b.avgPerDay - a.avgPerDay ||
      b.weekBest5Pts - a.weekBest5Pts ||
      a.nickname.localeCompare(b.nickname)
    );
  });

  return board;
}

const MONTH_SHORT_NAMES = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
];

export function formatMonthKeyLabel(monthKey) {
  const parts = String(monthKey || "").split("-").map(Number);
  if (parts.length < 2 || !parts[0] || !parts[1]) return String(monthKey || "");
  return `${MONTH_SHORT_NAMES[parts[1] - 1] || ""} ${parts[0]}`.trim();
}

/**
 * #7 — Monthly "Coleman / Brownlow" Arcade Seasons & Trophy Cabinet.
 * Computes completed-month Top 3 podium trophies + current month race standing.
 */
export function calcMonthlyTrophies(
  rows = [],
  playerId,
  todayKey,
  { scope = "public" } = {}
) {
  const curMonthKey = String(todayKey || "").slice(0, 7);
  const { entries } = prepareCleanEntries(rows, {
    scope,
    maxDateKey: todayKey,
  });

  const byMonth = new Map();
  entries.forEach((e) => {
    const mk = String(e.dateKey || "").slice(0, 7);
    if (!mk || mk.length !== 7) return;
    if (!byMonth.has(mk)) byMonth.set(mk, new Map());
    const pMap = byMonth.get(mk);
    pMap.set(e.playerId, (pMap.get(e.playerId) || 0) + e.score);
  });

  const trophies = [];
  let currentMonth = {
    monthKey: curMonthKey,
    label: formatMonthKeyLabel(curMonthKey),
    rank: null,
    totalPts: 0,
    leaderPts: 0,
    playersCount: 0,
  };

  Array.from(byMonth.entries())
    .sort((a, b) => b[0].localeCompare(a[0]))
    .forEach(([mk, pMap]) => {
      const ranked = Array.from(pMap.entries())
        .map(([pid, pts]) => ({ pid, pts }))
        .filter((x) => x.pts > 0)
        .sort((a, b) => b.pts - a.pts || a.pid.localeCompare(b.pid));
      if (!ranked.length) return;

      // Competition ranking (ties share rank)
      let prevPts = null;
      let prevRank = 0;
      const withRank = ranked.map((item, idx) => {
        const rank = prevPts === item.pts ? prevRank : idx + 1;
        prevPts = item.pts;
        prevRank = rank;
        return { ...item, rank };
      });

      const mine = withRank.find((x) => x.pid === playerId);
      if (mk === curMonthKey) {
        currentMonth = {
          monthKey: mk,
          label: formatMonthKeyLabel(mk),
          rank: mine?.rank || null,
          totalPts: mine?.pts || 0,
          leaderPts: withRank[0]?.pts || 0,
          playersCount: withRank.length,
        };
      } else if (mk < curMonthKey && mine && mine.rank <= 3) {
        trophies.push({
          monthKey: mk,
          label: formatMonthKeyLabel(mk),
          rank: mine.rank,
          totalPts: mine.pts,
          playersCount: withRank.length,
          badge:
            mine.rank === 1
              ? "🏆 Monthly Premier"
              : mine.rank === 2
                ? "🥈 Monthly Runner-Up"
                : "🥉 Monthly 3rd",
        });
      }
    });

  return { trophies, currentMonth };
}

/**
 * Evaluates a 5-tier achievement (Bronze -> Silver -> Gold -> Platinum -> Immortal)
 * and calculates cumulative XP bonus earned + progress toward the next tier.
 */
function evaluateFiveTier(value, thresholds) {
  let unlockedTiers = 0;
  let bonusXpEarned = 0;
  for (let i = 0; i < ACHIEVEMENT_TIERS.length; i += 1) {
    if (value >= thresholds[i]) {
      unlockedTiers = i + 1;
      bonusXpEarned += ACHIEVEMENT_TIERS[i].xpBonus;
    }
  }

  const tier =
    unlockedTiers > 0 ? ACHIEVEMENT_TIERS[unlockedTiers - 1].key : "locked";
  const prevTarget = unlockedTiers > 0 ? thresholds[unlockedTiers - 1] : 0;
  const nextTarget =
    unlockedTiers < thresholds.length ? thresholds[unlockedTiers] : null;
  const nextTierMeta =
    unlockedTiers < ACHIEVEMENT_TIERS.length
      ? ACHIEVEMENT_TIERS[unlockedTiers]
      : null;

  let nextPct = 100;
  if (nextTarget !== null) {
    const span = Math.max(1, nextTarget - prevTarget);
    const gained = Math.max(0, value - prevTarget);
    nextPct = Math.min(99, Math.round((gained / span) * 100));
  }

  return {
    tier,
    unlockedTiers,
    totalTiers: ACHIEVEMENT_TIERS.length,
    bonusXpEarned,
    nextTarget,
    nextTierLabel: nextTierMeta ? nextTierMeta.label : null,
    nextTierXp: nextTierMeta ? nextTierMeta.xpBonus : 0,
    nextPct,
  };
}

export const XP_REWARDS = {
  winBonus: 15,
  perfect100Bonus: 25,
  cleanSweepBonus: 100,
  weeklyOverallPodium: [300, 175, 100],
  dailyOverallPodium: [100, 60, 35],
  weeklyGamePodium: [75, 45, 25],
  dailyGamePodium: [25, 15, 10],
};

/**
 * Standard competition podium rank (1, 2, 3, or 0) when at least 2 players
 * posted a positive score. Ties at 1st, 2nd, or 3rd share that podium spot.
 */
function getPodiumRankFromMap(scoreMap, targetPid) {
  if (!scoreMap || !targetPid) return 0;
  const mySc = scoreMap.get(targetPid) || 0;
  if (mySc <= 0) return 0;
  let activeCount = 0;
  let higherCount = 0;
  scoreMap.forEach((sc) => {
    if (sc > 0) {
      activeCount += 1;
      if (sc > mySc) higherCount += 1;
    }
  });
  if (activeCount < 2) return 0;
  const rank = higherCount + 1;
  return rank <= 3 ? rank : 0;
}

/**
 * Full retroactive progression, progressive XP Level & Career Rank,
 * daily/weekly podium rewards (1st/2nd/3rd), top-score streaks,
 * and 22 5-tier achievements (110 total milestones).
 */
const _playerProgCache = new WeakMap();

export function calcPlayerProgression(
  rows = [],
  playerId,
  todayKey,
  { scope = "public" } = {}
) {
  const canCache = Array.isArray(rows) && Boolean(playerId);
  const pKey = `${playerId || ""}|${todayKey || ""}|${scope}`;
  if (canCache) {
    const byKey = _playerProgCache.get(rows);
    if (byKey && byKey.has(pKey)) {
      return byKey.get(pKey);
    }
  }
  const prog = _calcPlayerProgressionUncached(rows, playerId, todayKey, {
    scope,
  });
  if (canCache) {
    let byKey = _playerProgCache.get(rows);
    if (!byKey) {
      byKey = new Map();
      _playerProgCache.set(rows, byKey);
    }
    byKey.set(pKey, prog);
  }
  return prog;
}

function _calcPlayerProgressionUncached(
  rows = [],
  playerId,
  todayKey,
  { scope = "public" } = {}
) {
  const liveGames = ARCADE_GAMES.filter((g) => g.live);
  const liveCount = liveGames.length;
  const { entries } = prepareCleanEntries(rows, {
    scope,
    maxDateKey: todayKey,
  });

  if (!playerId) {
    return {
      careerTier: getCareerTier(0),
      xpBreakdown: {
        matchScoreXp: 0,
        winBonusXp: 0,
        perfectBonusXp: 0,
        winAndPerfectXp: 0,
        cleanSweepXp: 0,
        podiumXp: 0,
        weeklyOverallPodiumXp: 0,
        dailyOverallPodiumXp: 0,
        weeklyGamePodiumXp: 0,
        dailyGamePodiumXp: 0,
        achievementXp: 0,
        totalXp: 0,
      },
      medals: {
        gold: 0,
        silver: 0,
        bronze: 0,
        dailyOverall: [0, 0, 0],
        weeklyOverall: [0, 0, 0],
        arena: [0, 0, 0],
      },
      activeDays: 0,
      avgPtsPerDay: 0,
      dailyCrowns: 0,
      curCrownStreak: 0,
      bestCrownStreak: 0,
      dailyOverallPodiums: 0,
      bestDailyPodiumStreak: 0,
      leadingOverallToday: false,
      weeklyTitles: 0,
      weeklyOverallPodiums: 0,
      bestWeeklyTitleStreak: 0,
      curWeekBest5Pts: 0,
      curWeekActiveDays: 0,
      totalGameCrowns: 0,
      arenaPodiums: 0,
      distinctGamesCrowned: 0,
      bestSingleGameStreak: 0,
      bestSingleGameStreakName: "",
      gameCrownsByGame: {},
      cleanSweeps: 0,
      bestSweepStreak: 0,
      perfect100s: 0,
      maxTonsInOneDay: 0,
      bestDailyPts: 0,
      totalGamesPlayed: 0,
      totalWins: 0,
      statDetectiveWins: 0,
      brownlowWins: 0,
      playStreak: 0,
      bestPlayStreak: 0,
      achievements: [],
      upNextMilestones: [],
      unlockedCount: 0,
      unlockedTierCount: 0,
      totalTierCount: 110,
      achievementBonusXp: 0,
    };
  }

  const overallDayMap = new Map();
  const gameDayMap = new Map();
  liveGames.forEach((g) => gameDayMap.set(g.id, new Map()));

  // Weekly podium maps (completed weeks: weekEnd < todayKey)
  // weekStart -> pid -> Map(dateKey -> pts)
  const completedWeeksOverall = new Map();
  // gameId -> weekStart -> pid -> scores[]
  const completedWeeksByGame = new Map();
  liveGames.forEach((g) => completedWeeksByGame.set(g.id, new Map()));

  let minDateKey = "";
  let myTotalPts = 0;
  let totalGamesPlayed = 0;
  let totalWins = 0;
  let perfect100s = 0;
  let statDetectiveWins = 0;
  let brownlowWins = 0;

  const myGamesPerDay = new Map();
  const myPtsPerDay = new Map();
  const myTonsPerDay = new Map();

  entries.forEach((e) => {
    if (!minDateKey || e.dateKey < minDateKey) minDateKey = e.dateKey;

    if (!overallDayMap.has(e.dateKey)) overallDayMap.set(e.dateKey, new Map());
    const oMap = overallDayMap.get(e.dateKey);
    oMap.set(e.playerId, (oMap.get(e.playerId) || 0) + e.score);

    const gDates = gameDayMap.get(e.gameId);
    if (gDates) {
      if (!gDates.has(e.dateKey)) gDates.set(e.dateKey, new Map());
      gDates.get(e.dateKey).set(e.playerId, e.score);
    }

    const wb = getWeekBounds(e.dateKey);
    if (wb.weekStart && wb.weekEnd < todayKey) {
      if (!completedWeeksOverall.has(wb.weekStart)) {
        completedWeeksOverall.set(wb.weekStart, new Map());
      }
      const wkPlayers = completedWeeksOverall.get(wb.weekStart);
      if (!wkPlayers.has(e.playerId)) wkPlayers.set(e.playerId, new Map());
      const pDayMap = wkPlayers.get(e.playerId);
      pDayMap.set(e.dateKey, (pDayMap.get(e.dateKey) || 0) + e.score);

      const gWeeks = completedWeeksByGame.get(e.gameId);
      if (gWeeks) {
        if (!gWeeks.has(wb.weekStart)) gWeeks.set(wb.weekStart, new Map());
        const gwPlayers = gWeeks.get(wb.weekStart);
        if (!gwPlayers.has(e.playerId)) gwPlayers.set(e.playerId, []);
        gwPlayers.get(e.playerId).push(e.score);
      }
    }

    if (e.playerId === playerId) {
      myTotalPts += e.score;
      totalGamesPlayed += 1;
      if (e.score >= 100) {
        perfect100s += 1;
        myTonsPerDay.set(e.dateKey, (myTonsPerDay.get(e.dateKey) || 0) + 1);
      }
      if (e.won) {
        totalWins += 1;
        if (e.subCat === "brownlow") brownlowWins += 1;
        else statDetectiveWins += 1;
      }
      myGamesPerDay.set(e.dateKey, (myGamesPerDay.get(e.dateKey) || 0) + 1);
      myPtsPerDay.set(e.dateKey, (myPtsPerDay.get(e.dateKey) || 0) + e.score);
    }
  });

  const activeDays = myPtsPerDay.size;
  const avgPtsPerDay = activeDays > 0 ? Math.round(myTotalPts / activeDays) : 0;

  let bestDailyPts = 0;
  myPtsPerDay.forEach((pts) => {
    if (pts > bestDailyPts) bestDailyPts = pts;
  });

  let maxTonsInOneDay = 0;
  myTonsPerDay.forEach((cnt) => {
    if (cnt > maxTonsInOneDay) maxTonsInOneDay = cnt;
  });

  let cleanSweeps = 0;
  let bestSweepStreak = 0;
  let curSweep = 0;
  const sortedMyDates = Array.from(myGamesPerDay.keys()).sort();
  let prevSweepDate = "";
  sortedMyDates.forEach((dk) => {
    const cnt = myGamesPerDay.get(dk) || 0;
    if (cnt >= liveCount) {
      cleanSweeps += 1;
      if (prevSweepDate && addDaysKey(prevSweepDate, 1) === dk) {
        curSweep += 1;
      } else {
        curSweep = 1;
      }
      prevSweepDate = dk;
      if (curSweep > bestSweepStreak) bestSweepStreak = curSweep;
    } else {
      curSweep = 0;
      prevSweepDate = "";
    }
  });

  // Walk completed calendar days (< todayKey) for Crowns (#1) & Podiums (1st/2nd/3rd)
  let dailyCrowns = 0;
  let curCrownStreak = 0;
  let bestCrownStreak = 0;

  let dailyOverallPodiums = 0;
  let curDailyPodiumStreak = 0;
  let bestDailyPodiumStreak = 0;
  let dailyOverallPodiumXp = 0;
  let dailyGamePodiumXp = 0;

  const dailyOverallMedals = [0, 0, 0];
  const arenaMedals = [0, 0, 0];

  const gameCrownsByGame = {};
  liveGames.forEach((g) => {
    gameCrownsByGame[g.id] = {
      crowns: 0,
      podiums: 0,
      curStreak: 0,
      bestStreak: 0,
      leadingToday: false,
    };
  });

  if (minDateKey) {
    for (let dk = minDateKey; dk < todayKey; dk = addDaysKey(dk, 1)) {
      const oMap = overallDayMap.get(dk);
      if (oMap && oMap.size > 0) {
        let topPts = 0;
        oMap.forEach((pts) => {
          if (pts > topPts) topPts = pts;
        });
        const myPts = oMap.get(playerId) || 0;
        if (topPts > 0 && myPts === topPts) {
          dailyCrowns += 1;
          curCrownStreak += 1;
          if (curCrownStreak > bestCrownStreak) bestCrownStreak = curCrownStreak;
        } else {
          curCrownStreak = 0;
        }

        const podRank = getPodiumRankFromMap(oMap, playerId);
        if (podRank >= 1 && podRank <= 3) {
          dailyOverallPodiums += 1;
          dailyOverallMedals[podRank - 1] += 1;
          dailyOverallPodiumXp += XP_REWARDS.dailyOverallPodium[podRank - 1];
          curDailyPodiumStreak += 1;
          if (curDailyPodiumStreak > bestDailyPodiumStreak) {
            bestDailyPodiumStreak = curDailyPodiumStreak;
          }
        } else {
          curDailyPodiumStreak = 0;
        }
      } else {
        curCrownStreak = 0;
        curDailyPodiumStreak = 0;
      }

      liveGames.forEach((g) => {
        const gMap = gameDayMap.get(g.id)?.get(dk);
        const rec = gameCrownsByGame[g.id];
        if (gMap && gMap.size > 0) {
          let topScore = 0;
          gMap.forEach((sc) => {
            if (sc > topScore) topScore = sc;
          });
          const mySc = gMap.get(playerId) ?? -1;
          if (topScore > 0 && mySc === topScore) {
            rec.crowns += 1;
            rec.curStreak += 1;
            if (rec.curStreak > rec.bestStreak) rec.bestStreak = rec.curStreak;
          } else {
            rec.curStreak = 0;
          }

          const gPodRank = getPodiumRankFromMap(gMap, playerId);
          if (gPodRank >= 1 && gPodRank <= 3) {
            rec.podiums += 1;
            arenaMedals[gPodRank - 1] += 1;
            dailyGamePodiumXp += XP_REWARDS.dailyGamePodium[gPodRank - 1];
          }
        } else {
          rec.curStreak = 0;
        }
      });
    }
  }

  // Completed Weekly Overall & Per-Game Weekly Podiums (1st/2nd/3rd, Best 5 of 7)
  let weeklyOverallPodiums = 0;
  let weeklyOverallPodiumXp = 0;
  const weeklyOverallMedals = [0, 0, 0];

  completedWeeksOverall.forEach((wkPlayers) => {
    const scoreMap = new Map();
    wkPlayers.forEach((pDayMap, pid) => {
      const b5 = sumBestNDays(Array.from(pDayMap.values()), WEEKLY_COUNTED_DAYS);
      if (b5.bestPts > 0) scoreMap.set(pid, b5.bestPts);
    });
    const wRank = getPodiumRankFromMap(scoreMap, playerId);
    if (wRank >= 1 && wRank <= 3) {
      weeklyOverallPodiums += 1;
      weeklyOverallMedals[wRank - 1] += 1;
      weeklyOverallPodiumXp += XP_REWARDS.weeklyOverallPodium[wRank - 1];
    }
  });

  let weeklyGamePodiumXp = 0;
  completedWeeksByGame.forEach((gWeeks) => {
    gWeeks.forEach((gwPlayers) => {
      const scoreMap = new Map();
      gwPlayers.forEach((scores, pid) => {
        const b5 = sumBestNDays(scores, WEEKLY_COUNTED_DAYS);
        if (b5.bestPts > 0) scoreMap.set(pid, b5.bestPts);
      });
      const wgRank = getPodiumRankFromMap(scoreMap, playerId);
      if (wgRank >= 1 && wgRank <= 3) {
        arenaMedals[wgRank - 1] += 1;
        weeklyGamePodiumXp += XP_REWARDS.weeklyGamePodium[wgRank - 1];
      }
    });
  });

  const arenaPodiums = arenaMedals[0] + arenaMedals[1] + arenaMedals[2];
  const medals = {
    gold: dailyOverallMedals[0] + weeklyOverallMedals[0] + arenaMedals[0],
    silver: dailyOverallMedals[1] + weeklyOverallMedals[1] + arenaMedals[1],
    bronze: dailyOverallMedals[2] + weeklyOverallMedals[2] + arenaMedals[2],
    dailyOverall: dailyOverallMedals,
    weeklyOverall: weeklyOverallMedals,
    arena: arenaMedals,
  };

  let leadingOverallToday = false;
  const todayOMap = overallDayMap.get(todayKey);
  if (todayOMap && todayOMap.size > 0) {
    let topPtsToday = 0;
    todayOMap.forEach((pts) => {
      if (pts > topPtsToday) topPtsToday = pts;
    });
    if (topPtsToday > 0 && (todayOMap.get(playerId) || 0) === topPtsToday) {
      leadingOverallToday = true;
    }
  }

  liveGames.forEach((g) => {
    const todayGMap = gameDayMap.get(g.id)?.get(todayKey);
    if (todayGMap && todayGMap.size > 0) {
      let topSc = 0;
      todayGMap.forEach((sc) => {
        if (sc > topSc) topSc = sc;
      });
      if (topSc > 0 && (todayGMap.get(playerId) ?? -1) === topSc) {
        gameCrownsByGame[g.id].leadingToday = true;
      }
    }
  });

  let totalGameCrowns = 0;
  let distinctGamesCrowned = 0;
  let bestSingleGameStreak = 0;
  let bestSingleGameStreakName = "";

  liveGames.forEach((g) => {
    const rec = gameCrownsByGame[g.id];
    totalGameCrowns += rec.crowns;
    if (rec.crowns > 0) distinctGamesCrowned += 1;
    if (rec.bestStreak > bestSingleGameStreak) {
      bestSingleGameStreak = rec.bestStreak;
      bestSingleGameStreakName = g.name;
    }
  });

  const weeklySummary = calcWeeklyCompetitionSummary(rows, todayKey, { scope });
  const weeklyTitles = weeklySummary.weeklyTitlesByPlayer.get(playerId) || 0;
  const bestWeeklyTitleStreak =
    weeklySummary.bestWeeklyStreakByPlayer.get(playerId) || 0;
  const curBounds = weeklySummary.currentWeek;
  const myWeekDayPts = [];
  myPtsPerDay.forEach((pts, dk) => {
    if (dk >= curBounds.weekStart && dk <= curBounds.weekEnd) {
      myWeekDayPts.push(pts);
    }
  });
  const myWeekB5 = sumBestNDays(myWeekDayPts, WEEKLY_COUNTED_DAYS);

  const streakObj = calcStreak(rows, playerId, todayKey, liveCount);
  const bestPlayStreak = Math.max(streakObj.best || 0, streakObj.streak || 0);

  // 22 Multi-Tiered Achievements (5 tiers each = 110 total milestones!)
  const rawAchievements = [
    // Category 1: Crowns, Podiums & #1 Dominance
    {
      id: "daily_dominator",
      cat: "dominance",
      icon: "👑",
      name: "Daily Dominator",
      desc: "Finish #1 (or tied #1) on the Daily Overall Leaderboard",
      value: dailyCrowns,
      thresholds: [1, 5, 15, 40, 100],
      unit: "days",
    },
    {
      id: "daily_podium",
      cat: "dominance",
      icon: "🏅",
      name: "Daily Podium Finisher",
      desc: "Finish Top 3 (1st, 2nd or 3rd) on the Daily Overall Leaderboard",
      value: dailyOverallPodiums,
      thresholds: [1, 7, 25, 75, 200],
      unit: "podiums",
    },
    {
      id: "podium_streak",
      cat: "dominance",
      icon: "📈",
      name: "Daily Podium Streak",
      desc: "Consecutive days finishing Top 3 on the Daily Overall Leaderboard",
      value: bestDailyPodiumStreak,
      thresholds: [2, 4, 7, 14, 30],
      unit: "day streak",
    },
    {
      id: "dynasty",
      cat: "dominance",
      icon: "⚡",
      name: "Daily Dynasty",
      desc: "Hold #1 Daily Overall on consecutive days",
      value: bestCrownStreak,
      thresholds: [2, 3, 5, 10, 20],
      unit: "day streak",
    },
    {
      id: "weekly_premier",
      cat: "dominance",
      icon: "🏆",
      name: "Weekly Premier",
      desc: "Win (or tie #1 in) the Best-5-of-7 Weekly Championship",
      value: weeklyTitles,
      thresholds: [1, 3, 8, 16, 30],
      unit: "weeks",
    },
    {
      id: "weekly_podium",
      cat: "dominance",
      icon: "🥈",
      name: "Weekly Podium Contender",
      desc: "Finish Top 3 (1st, 2nd or 3rd) in the Weekly Overall Championship",
      value: weeklyOverallPodiums,
      thresholds: [1, 4, 12, 26, 52],
      unit: "weeks",
    },
    {
      id: "weekly_dynasty",
      cat: "dominance",
      icon: "🥇",
      name: "Back-to-Back Flags",
      desc: "Win consecutive Weekly Championships in a row",
      value: bestWeeklyTitleStreak,
      thresholds: [2, 3, 4, 6, 10],
      unit: "week streak",
    },
    {
      id: "crown_collector",
      cat: "dominance",
      icon: "🗺️",
      name: "Grand Slam Crowns",
      desc: `Post a #1 daily high score across all ${liveCount} different games`,
      value: distinctGamesCrowned,
      thresholds: [1, 3, 6, 9, liveCount],
      unit: `of ${liveCount} games`,
    },
    {
      id: "medal_hoarder",
      cat: "dominance",
      icon: "🎯",
      name: "Medal Hoarder",
      desc: "Earn #1 daily high-score medals across individual games",
      value: totalGameCrowns,
      thresholds: [1, 10, 35, 100, 250],
      unit: "#1 medals",
    },
    {
      id: "arena_podiums",
      cat: "dominance",
      icon: "🎖️",
      name: "Arena Podium Collector",
      desc: "Earn Top-3 (1st, 2nd or 3rd) daily or weekly finishes in individual games",
      value: arenaPodiums,
      thresholds: [3, 20, 75, 250, 600],
      unit: "podiums",
    },
    {
      id: "arena_king",
      cat: "dominance",
      icon: "🔥",
      name: "Arena Specialist",
      desc: "Consecutive #1 daily high scores in any single game",
      value: bestSingleGameStreak,
      thresholds: [2, 4, 7, 14, 25],
      unit: "day streak",
    },

    // Category 2: Ironman, Volume & Sweeps
    {
      id: "ironman",
      cat: "consistency",
      icon: "🛡️",
      name: "Ironman Streak",
      desc: "Keep your daily play streak alive (any 1 game/day)",
      value: bestPlayStreak,
      thresholds: [3, 7, 21, 60, 180],
      unit: "days",
    },
    {
      id: "games_club",
      cat: "consistency",
      icon: "🏉",
      name: "300-Game Club",
      desc: "Total daily puzzles completed across all arenas",
      value: totalGamesPlayed,
      thresholds: [5, 25, 100, 300, 1000],
      unit: "games",
    },
    {
      id: "matchdays",
      cat: "consistency",
      icon: "📅",
      name: "Season Veteran",
      desc: "Distinct calendar matchdays played",
      value: activeDays,
      thresholds: [3, 14, 45, 120, 365],
      unit: "matchdays",
    },
    {
      id: "clean_sweep",
      cat: "consistency",
      icon: "🧹",
      name: "12-for-12 Sweep",
      desc: `Complete all ${liveCount} daily games on the same day`,
      value: cleanSweeps,
      thresholds: [1, 5, 15, 50, 120],
      unit: "sweeps",
    },
    {
      id: "sweep_streak",
      cat: "consistency",
      icon: "💫",
      name: "Unstoppable Sweep",
      desc: `Complete all ${liveCount} daily games on consecutive days`,
      value: bestSweepStreak,
      thresholds: [2, 4, 7, 14, 30],
      unit: "sweep streak",
    },

    // Category 3: Skill, Precision & High Scores
    {
      id: "ton_up",
      cat: "scoring",
      icon: "💯",
      name: "Ton Up",
      desc: "Score a perfect 100/100 in any daily game",
      value: perfect100s,
      thresholds: [1, 10, 35, 100, 300],
      unit: "100s",
    },
    {
      id: "multi_ton",
      cat: "scoring",
      icon: "🚀",
      name: "Multi-Ton Day",
      desc: "Most perfect 100s scored on a single day",
      value: maxTonsInOneDay,
      thresholds: [2, 4, 6, 9, liveCount],
      unit: "100s in 1 day",
    },
    {
      id: "big_bag",
      cat: "scoring",
      icon: "🥅",
      name: "Big Bag",
      desc: "Highest single-day combined score across all games",
      value: bestDailyPts,
      thresholds: [300, 600, 850, 1000, 1150],
      unit: "pts in 1 day",
    },
    {
      id: "career_haul",
      cat: "scoring",
      icon: "📈",
      name: "Points Centurion",
      desc: "Cumulative career points scored across all daily games",
      value: myTotalPts,
      thresholds: [500, 2500, 10000, 35000, 100000],
      unit: "career pts",
    },

    // Category 4: Arena Category Mastery
    {
      id: "stat_detective",
      cat: "mastery",
      icon: "🧭",
      name: "Stat & Detective Maestro",
      desc: "Wins across Stat Challenges & Player Detective games",
      value: statDetectiveWins,
      thresholds: [5, 25, 100, 250, 600],
      unit: "wins",
    },
    {
      id: "brownlow_whisperer",
      cat: "mastery",
      icon: "🗳️",
      name: "Brownlow Whisperer",
      desc: "Wins across Umpire's Eye, Who Polled the 3? & Votes Hi/Lo",
      value: brownlowWins,
      thresholds: [3, 15, 50, 150, 350],
      unit: "wins",
    },
  ];

  let achievementBonusXp = 0;
  let unlockedCount = 0;
  let unlockedTierCount = 0;

  const achievements = rawAchievements.map((a) => {
    const ev = evaluateFiveTier(a.value, a.thresholds);
    achievementBonusXp += ev.bonusXpEarned;
    if (ev.unlockedTiers > 0) unlockedCount += 1;
    unlockedTierCount += ev.unlockedTiers;
    return {
      ...a,
      ...ev,
    };
  });

  const upNextMilestones = [...achievements]
    .filter((a) => a.nextTarget !== null)
    .sort(
      (a, b) =>
        b.nextPct - a.nextPct ||
        (a.nextTarget - a.value) - (b.nextTarget - b.value)
    )
    .slice(0, 3);

  const matchScoreXp = myTotalPts;
  const winBonusXp = totalWins * XP_REWARDS.winBonus;
  const perfectBonusXp = perfect100s * XP_REWARDS.perfect100Bonus;
  const winAndPerfectXp = winBonusXp + perfectBonusXp;
  const cleanSweepXp = cleanSweeps * XP_REWARDS.cleanSweepBonus;
  const podiumXp =
    weeklyOverallPodiumXp +
    dailyOverallPodiumXp +
    weeklyGamePodiumXp +
    dailyGamePodiumXp;

  const totalXp =
    matchScoreXp +
    winAndPerfectXp +
    cleanSweepXp +
    podiumXp +
    achievementBonusXp;

  const xpBreakdown = {
    matchScoreXp,
    winBonusXp,
    perfectBonusXp,
    winAndPerfectXp,
    cleanSweepXp,
    podiumXp,
    weeklyOverallPodiumXp,
    dailyOverallPodiumXp,
    weeklyGamePodiumXp,
    dailyGamePodiumXp,
    achievementXp: achievementBonusXp,
    totalXp,
  };

  const careerTier = getCareerTier(totalXp, {
    gameXp: matchScoreXp,
    bonusXp: totalXp - matchScoreXp,
  });

  return {
    careerTier,
    xpBreakdown,
    medals,
    activeDays,
    avgPtsPerDay,
    dailyCrowns,
    curCrownStreak,
    bestCrownStreak,
    dailyOverallPodiums,
    bestDailyPodiumStreak,
    leadingOverallToday,
    weeklyTitles,
    weeklyOverallPodiums,
    bestWeeklyTitleStreak,
    curWeekBest5Pts: myWeekB5.bestPts,
    curWeekActiveDays: myWeekB5.activeDays,
    totalGameCrowns,
    arenaPodiums,
    distinctGamesCrowned,
    bestSingleGameStreak,
    bestSingleGameStreakName,
    gameCrownsByGame,
    cleanSweeps,
    bestSweepStreak,
    perfect100s,
    maxTonsInOneDay,
    bestDailyPts,
    totalGamesPlayed,
    totalWins,
    statDetectiveWins,
    brownlowWins,
    playStreak: streakObj.streak || 0,
    bestPlayStreak,
    achievements,
    upNextMilestones,
    unlockedCount,
    unlockedTierCount,
    totalTierCount: rawAchievements.length * ACHIEVEMENT_TIERS.length,
    achievementBonusXp,
  };
}

/**
 * Computes exact before-vs-after XP, Level-Up, Rank-Up, itemized XP chips,
 * and newly unlocked achievement tiers for a just-completed daily game.
 */
export function calcPostGameXpDelta(
  rows = [],
  {
    playerProfile,
    gameId,
    dateKey,
    todayKey,
    result,
    scope = "public",
  } = {}
) {
  const pid = playerProfile?.playerId || "";
  if (!pid || !gameId || !result || dateKey !== todayKey) {
    return {
      isArchive: dateKey !== todayKey,
      xpEarned: 0,
      items: [],
      unlockedBadges: [],
      leveledUp: false,
      rankUp: false,
      prevTier: null,
      nextTier: null,
    };
  }

  const beforeRows = (rows || []).filter(
    (r) =>
      !(
        r?.player_id === pid &&
        r?.game_id === gameId &&
        r?.date_key === todayKey
      )
  );

  const nextRow = {
    player_id: pid,
    nickname: playerProfile.nickname || "Player",
    club: playerProfile.club || "",
    is_crew: Boolean(playerProfile.isCrew),
    is_supporter: Boolean(playerProfile.isSupporter && !playerProfile.isCrew),
    game_id: gameId,
    date_key: todayKey,
    won: Boolean(result.won),
    score: Number(result.score) || 0,
    summary: String(result.summary || ""),
  };

  const prevProg = calcPlayerProgression(beforeRows, pid, todayKey, { scope });
  const nextProg = calcPlayerProgression(
    [...beforeRows, nextRow],
    pid,
    todayKey,
    { scope }
  );

  const prevB = prevProg.xpBreakdown;
  const nextB = nextProg.xpBreakdown;

  const items = [];
  const scoreDiff = Math.max(0, nextB.matchScoreXp - prevB.matchScoreXp);
  const winDiff = Math.max(0, nextB.winBonusXp - prevB.winBonusXp);
  const perfDiff = Math.max(0, nextB.perfectBonusXp - prevB.perfectBonusXp);
  const sweepDiff = Math.max(0, nextB.cleanSweepXp - prevB.cleanSweepXp);
  const badgeDiff = Math.max(0, nextB.achievementXp - prevB.achievementXp);

  if (scoreDiff > 0) {
    items.push({ id: "score", icon: "🏉", label: "Match Score", xp: scoreDiff });
  }
  if (winDiff > 0) {
    items.push({ id: "win", icon: "✓", label: "Win Bonus", xp: winDiff });
  }
  if (perfDiff > 0) {
    items.push({
      id: "perfect",
      icon: "💯",
      label: "Perfect 100",
      xp: perfDiff,
    });
  }
  if (sweepDiff > 0) {
    items.push({
      id: "sweep",
      icon: "🧹",
      label: "12/12 Sweep",
      xp: sweepDiff,
    });
  }
  if (badgeDiff > 0) {
    items.push({
      id: "badge",
      icon: "🎖️",
      label: "Badge Bonus",
      xp: badgeDiff,
    });
  }

  const prevById = new Map(prevProg.achievements.map((a) => [a.id, a]));
  const unlockedBadges = [];
  nextProg.achievements.forEach((nextA) => {
    const prevA = prevById.get(nextA.id);
    const prevUnlocked = prevA ? prevA.unlockedTiers : 0;
    if (nextA.unlockedTiers > prevUnlocked) {
      const topIdx = nextA.unlockedTiers - 1;
      const tierMeta = ACHIEVEMENT_TIERS[topIdx] || ACHIEVEMENT_TIERS[0];
      const earnedXp = Math.max(
        0,
        nextA.bonusXpEarned - (prevA ? prevA.bonusXpEarned : 0)
      );
      unlockedBadges.push({
        id: nextA.id,
        icon: nextA.icon,
        name: nextA.name,
        desc: nextA.desc,
        tier: nextA.tier,
        tierLabel: `${tierMeta.label} ${tierMeta.short}`,
        xpEarned: earnedXp,
      });
    }
  });

  const prevTier = prevProg.careerTier;
  const nextTier = nextProg.careerTier;
  const leveledUp = nextTier.level > prevTier.level;
  const rankUp = nextTier.current.id !== prevTier.current.id;
  const xpEarned = Math.max(0, nextTier.totalXp - prevTier.totalXp);

  return {
    isArchive: false,
    xpEarned,
    items,
    unlockedBadges,
    leveledUp,
    rankUp,
    prevTier,
    nextTier,
  };
}
