import { CONFIG } from "../data/config";
import { ARCADE_GAMES } from "./arcadeEngine";
import { calcStreak } from "./arcadeStreak";
import { classifyUsername, getFootyAlterEgo } from "./usernameModeration";

export const WEEKLY_COUNTED_DAYS = 5;

export const CAREER_TIERS = [
  { id: "draftee", name: "Draftee", icon: "🧢", minPts: 0 },
  { id: "rising", name: "Rising Star", icon: "⭐", minPts: 500 },
  { id: "bnf", name: "Best & Fairest", icon: "🏅", minPts: 1500 },
  { id: "allaus", name: "All-Australian", icon: "🛡️", minPts: 3500 },
  { id: "brownlow", name: "Brownlow Medallist", icon: "🎖️", minPts: 7500 },
  { id: "hof", name: "Hall of Fame", icon: "🏛️", minPts: 15000 },
  { id: "legend", name: "AFL Legend", icon: "👑", minPts: 30000 },
];

export function getCareerTier(totalPts = 0) {
  const pts = Math.max(0, Number(totalPts) || 0);
  let current = CAREER_TIERS[0];
  let next = null;
  for (let i = 0; i < CAREER_TIERS.length; i += 1) {
    if (pts >= CAREER_TIERS[i].minPts) {
      current = CAREER_TIERS[i];
      next = CAREER_TIERS[i + 1] || null;
    }
  }
  if (!next) {
    return {
      current,
      next: null,
      progressPct: 100,
      ptsToNext: 0,
    };
  }
  const span = Math.max(1, next.minPts - current.minPts);
  const gained = Math.max(0, pts - current.minPts);
  return {
    current,
    next,
    progressPct: Math.min(100, Math.round((gained / span) * 100)),
    ptsToNext: Math.max(0, next.minPts - pts),
  };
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
    dayIndex: monOffset + 1, // 1..7
    daysRemaining: 7 - monOffset, // includes today (1 on Sunday, 7 on Monday)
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

/**
 * Deduplicates rows by (player_id, date_key, game_id), keeping only live games
 * and moderating nicknames cleanly.
 */
function prepareCleanEntries(rows = [], { scope = "public", gameId = null, maxDateKey = "" } = {}) {
  const liveIds = new Set(ARCADE_GAMES.filter((g) => g.live).map((g) => g.id));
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
        score,
        won: Boolean(r.won),
        summary: String(r.summary || ""),
      });
    }
  });

  return {
    liveIds,
    playerMap,
    entries: Array.from(entryMap.values()),
  };
}

/**
 * Computes Weekly Competition summaries (Mon-Sun, Best 5 of 7 days):
 * - Current week metadata
 * - Last completed week's Podium (1st/2nd/3rd, with shared #1 ties)
 * - Past completed weeks honour roll
 * - Map of completed weekly titles won per player
 */
export function calcWeeklyCompetitionSummary(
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

  // weekStart -> playerId -> Map(dateKey -> { pts, games })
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
  const completedWeeks = [];

  const sortedWeekStarts = Array.from(weeksMap.keys()).sort();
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
      const topScore = standings[0].best5Pts;
      // Everyone tied for top score (> 0) shares the Weekly Premiership
      const winners =
        topScore > 0 ? standings.filter((s) => s.best5Pts === topScore) : [];
      if (winners.length > 0) {
        winners.forEach((w) => {
          weeklyTitlesByPlayer.set(
            w.playerId,
            (weeklyTitlesByPlayer.get(w.playerId) || 0) + 1
          );
        });
      }

      // Competition-ranked podium (top 3 entries with shared rank numbers)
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

  completedWeeks.reverse(); // most recent completed week first
  const lastCompletedWeek = completedWeeks[0] || null;
  const reigningChampIds = new Set(
    (lastCompletedWeek?.winners || []).map((w) => w.playerId)
  );

  return {
    currentWeek: curBounds,
    lastCompletedWeek,
    pastCompletedWeeks: completedWeeks.slice(0, 8),
    weeklyTitlesByPlayer,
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

  // Group entries by playerId -> dateKey -> { pts, games, singleResult }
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

  const board = Array.from(playerMap.values()).map((pl) => {
    const dMap = byPlayerDays.get(pl.playerId) || new Map();
    let totalPts = 0;
    let totalPlayed = 0;
    let totalWins = 0;
    const weekDayPts = [];
    let weekGamesPlayed = 0;

    dMap.forEach((dVal, dk) => {
      totalPts += dVal.pts;
      totalPlayed += dVal.games;
      totalWins += dVal.wins;
      if (dk >= curWeek.weekStart && dk <= curWeek.weekEnd) {
        weekDayPts.push(dVal.pts);
        weekGamesPlayed += dVal.games;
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
    return (
      b.totalPts - a.totalPts ||
      b.avgPerDay - a.avgPerDay ||
      b.weekBest5Pts - a.weekBest5Pts ||
      a.nickname.localeCompare(b.nickname)
    );
  });

  return board;
}

function tierStatus(value, [bronze, silver, gold]) {
  if (value >= gold) {
    return { tier: "gold", nextTarget: null };
  }
  if (value >= silver) {
    return { tier: "silver", nextTarget: gold };
  }
  if (value >= bronze) {
    return { tier: "bronze", nextTarget: silver };
  }
  return { tier: "locked", nextTarget: bronze };
}

/**
 * Full retroactive progression, daily high-score crowns (shared on ties),
 * top-score streaks, weekly titles, and achievements for a player profile.
 */
export function calcPlayerProgression(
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
      activeDays: 0,
      avgPtsPerDay: 0,
      dailyCrowns: 0,
      curCrownStreak: 0,
      bestCrownStreak: 0,
      leadingOverallToday: false,
      weeklyTitles: 0,
      curWeekBest5Pts: 0,
      curWeekActiveDays: 0,
      totalGameCrowns: 0,
      distinctGamesCrowned: 0,
      bestSingleGameStreak: 0,
      bestSingleGameStreakName: "",
      gameCrownsByGame: {},
      cleanSweeps: 0,
      perfect100s: 0,
      playStreak: 0,
      bestPlayStreak: 0,
      achievements: [],
      unlockedCount: 0,
    };
  }

  // Build daily maps across ALL players so we know who tied for #1 each day
  // overallDayMap: dateKey -> Map(pid -> pts)
  // gameDayMap: gameId -> dateKey -> Map(pid -> score)
  const overallDayMap = new Map();
  const gameDayMap = new Map();
  liveGames.forEach((g) => gameDayMap.set(g.id, new Map()));

  let minDateKey = "";
  let myTotalPts = 0;
  let perfect100s = 0;
  const myGamesPerDay = new Map();
  const myPtsPerDay = new Map();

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

    if (e.playerId === playerId) {
      myTotalPts += e.score;
      if (e.score >= 100) perfect100s += 1;
      myGamesPerDay.set(e.dateKey, (myGamesPerDay.get(e.dateKey) || 0) + 1);
      myPtsPerDay.set(e.dateKey, (myPtsPerDay.get(e.dateKey) || 0) + e.score);
    }
  });

  const activeDays = myPtsPerDay.size;
  const avgPtsPerDay = activeDays > 0 ? Math.round(myTotalPts / activeDays) : 0;

  let cleanSweeps = 0;
  myGamesPerDay.forEach((cnt) => {
    if (cnt >= liveCount) cleanSweeps += 1;
  });

  // Walk completed calendar days (< todayKey) to compute Overall Daily #1 Crowns & Streaks
  // Everyone tied at maxPts (> 0) on a day receives the crown!
  let dailyCrowns = 0;
  let curCrownStreak = 0;
  let bestCrownStreak = 0;

  const gameCrownsByGame = {};
  liveGames.forEach((g) => {
    gameCrownsByGame[g.id] = {
      crowns: 0,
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
      } else {
        curCrownStreak = 0;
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
        } else {
          rec.curStreak = 0;
        }
      });
    }
  }

  // Check live Today leadership (also extends live streak preview if leading today!)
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

  // Weekly titles & current week Best-5 score
  const weeklySummary = calcWeeklyCompetitionSummary(rows, todayKey, { scope });
  const weeklyTitles = weeklySummary.weeklyTitlesByPlayer.get(playerId) || 0;
  const curBounds = weeklySummary.currentWeek;
  const myWeekDayPts = [];
  myPtsPerDay.forEach((pts, dk) => {
    if (dk >= curBounds.weekStart && dk <= curBounds.weekEnd) {
      myWeekDayPts.push(pts);
    }
  });
  const myWeekB5 = sumBestNDays(myWeekDayPts, WEEKLY_COUNTED_DAYS);

  // Daily play streak
  const streakObj = calcStreak(rows, playerId, todayKey, liveCount);
  const bestPlayStreak = Math.max(streakObj.best || 0, streakObj.streak || 0);

  // Build 8 tiered achievements
  const rawAchievements = [
    {
      id: "daily_dominator",
      icon: "👑",
      name: "Daily Dominator",
      desc: "Finish #1 (or tied #1) on the Daily Overall Leaderboard",
      value: dailyCrowns,
      thresholds: [1, 5, 15],
      unit: "days",
    },
    {
      id: "dynasty",
      icon: "⚡",
      name: "Daily Dynasty",
      desc: "Hold #1 Daily Overall on consecutive days",
      value: bestCrownStreak,
      thresholds: [2, 3, 5],
      unit: "day streak",
    },
    {
      id: "weekly_premier",
      icon: "🏆",
      name: "Weekly Premier",
      desc: "Win (or tie #1 in) the Best-5-of-7 Weekly Championship",
      value: weeklyTitles,
      thresholds: [1, 3, 5],
      unit: "weeks",
    },
    {
      id: "crown_collector",
      icon: "🥇",
      name: "Crown Collector",
      desc: `Post a #1 daily high score across all ${liveCount} different games`,
      value: distinctGamesCrowned,
      thresholds: [1, 6, liveCount],
      unit: `of ${liveCount} games`,
    },
    {
      id: "arena_king",
      icon: "🎯",
      name: "Arena Specialist",
      desc: "Consecutive #1 daily high scores in any single game",
      value: bestSingleGameStreak,
      thresholds: [2, 4, 7],
      unit: "day streak",
    },
    {
      id: "clean_sweep",
      icon: "🧹",
      name: "Clean Sweep",
      desc: `Complete all ${liveCount} daily games on the same day`,
      value: cleanSweeps,
      thresholds: [1, 5, 15],
      unit: "full days",
    },
    {
      id: "ton_up",
      icon: "💯",
      name: "Ton Up",
      desc: "Score a perfect 100 in any daily game",
      value: perfect100s,
      thresholds: [1, 10, 25],
      unit: "100s",
    },
    {
      id: "ironman",
      icon: "🔥",
      name: "Ironman Streak",
      desc: "Keep your daily play streak alive",
      value: bestPlayStreak,
      thresholds: [3, 7, 14],
      unit: "days",
    },
  ];

  const achievements = rawAchievements.map((a) => {
    const st = tierStatus(a.value, a.thresholds);
    return {
      ...a,
      tier: st.tier,
      nextTarget: st.nextTarget,
    };
  });

  const unlockedCount = achievements.filter((a) => a.tier !== "locked").length;

  return {
    careerTier: getCareerTier(myTotalPts),
    activeDays,
    avgPtsPerDay,
    dailyCrowns,
    curCrownStreak,
    bestCrownStreak,
    leadingOverallToday,
    weeklyTitles,
    curWeekBest5Pts: myWeekB5.bestPts,
    curWeekActiveDays: myWeekB5.activeDays,
    totalGameCrowns,
    distinctGamesCrowned,
    bestSingleGameStreak,
    bestSingleGameStreakName,
    gameCrownsByGame,
    cleanSweeps,
    perfect100s,
    playStreak: streakObj.streak || 0,
    bestPlayStreak,
    achievements,
    unlockedCount,
  };
}
