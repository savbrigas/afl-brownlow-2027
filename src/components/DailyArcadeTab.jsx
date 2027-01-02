import { shareChallengeLink, shareResult } from "../lib/arcadeShare";
import { Suspense, lazy, useEffect, useMemo, useState } from "react";
import {
  ARCADE_CATEGORIES,
  ARCADE_GAMES,
  buildFullDayShareText,
  calcBestDailyScoreFromRows,
  calcLeaderboardFromRows,
  calcPostGameComparison,
  calcUserStatsFromRows,
  getMelbourneDateKey,
  getPendingGameUpdate,
  getPuzzleNumber,
  getRecentDateKeys,
  getTodayRowsForGame,
  hasSeenHowTo,
  markGameUpdateSeen,
  markSeenHowTo,
  readFavoriteGames,
  readTrackedRival,
  saveFavoriteGames,
  saveTrackedRival,
  seededIndex,
} from "../lib/arcadeEngine";
import {
  pullCloudAccountPreferences,
  saveCloudFavoriteGames,
} from "../lib/arcadeAccountSync";
import {
  calcPlayerProgression,
  calcPostGameXpDelta,
} from "../lib/arcadeProgression";
import {
  BMC_URL,
  BMC_VAULT_ITEM_URL,
  getArcadeShareUrl,
  readArchiveResults,
  saveArchiveResult,
} from "../lib/arcadeService";
import { hapticTap } from "../lib/haptics";
import { FESTIVE_GREETING, isFestivePeriod } from "../lib/festiveTheme";
import { ArcadeAchievementToast } from "./arcade/ArcadeAchievementToast";
import {
  ArcadeArenaStage,
  ArcadeFeaturedHero,
  ArcadeThemedCard,
} from "./arcade/ArcadeArenaTheme";
import { ArcadeCategoryCarousel } from "./arcade/ArcadeCategoryCarousel";
import {
  DailyProgressRing,
  MidnightCountdown,
} from "./arcade/ArcadeDailyWidgets";
import { ArcadeNavBar } from "./arcade/ArcadeNavBar";
import { ArcadeSubLeaderboard } from "./arcade/ArcadeSubLeaderboard";

const ArcadeGameStatsModal = lazy(() =>
  import("./arcade/ArcadeGameStatsModal").then((m) => ({
    default: m.ArcadeGameStatsModal,
  }))
);
const ArcadePlayerCardModal = lazy(() =>
  import("./arcade/ArcadePlayerCardModal").then((m) => ({
    default: m.ArcadePlayerCardModal,
  }))
);
const ArcadePostGameModal = lazy(() =>
  import("./arcade/ArcadePostGameModal").then((m) => ({
    default: m.ArcadePostGameModal,
  }))
);
const ArcadeQuickPlayerCard = lazy(() =>
  import("./arcade/ArcadeQuickPlayerCard").then((m) => ({
    default: m.ArcadeQuickPlayerCard,
  }))
);
const HowToPlayModal = lazy(() =>
  import("./arcade/HowToPlayModal").then((m) => ({ default: m.HowToPlayModal }))
);
const GameUpdateModal = lazy(() =>
  import("./arcade/GameUpdateModal").then((m) => ({
    default: m.GameUpdateModal,
  }))
);
const VaultUnlockModal = lazy(() =>
  import("./arcade/VaultUnlockModal").then((m) => ({
    default: m.VaultUnlockModal,
  }))
);

const FootydleGame = lazy(() =>
  import("./arcade/FootydleGame").then((m) => ({ default: m.FootydleGame }))
);
const Top10BlitzGame = lazy(() =>
  import("./arcade/Top10BlitzGame").then((m) => ({ default: m.Top10BlitzGame }))
);
const FootyGridGame = lazy(() =>
  import("./arcade/FootyGridGame").then((m) => ({ default: m.FootyGridGame }))
);
const HigherLowerGame = lazy(() =>
  import("./arcade/HigherLowerGame").then((m) => ({ default: m.HigherLowerGame }))
);
const CareerPathGame = lazy(() =>
  import("./arcade/CareerPathGame").then((m) => ({ default: m.CareerPathGame }))
);
const BlindBoxScoreGame = lazy(() =>
  import("./arcade/BlindBoxScoreGame").then((m) => ({
    default: m.BlindBoxScoreGame,
  }))
);
const UmpiresEyeGame = lazy(() =>
  import("./arcade/UmpiresEyeGame").then((m) => ({
    default: m.UmpiresEyeGame,
  }))
);
const Blind3vGame = lazy(() =>
  import("./arcade/Blind3vGame").then((m) => ({ default: m.Blind3vGame }))
);
const StatTargetGame = lazy(() =>
  import("./arcade/StatTargetGame").then((m) => ({ default: m.StatTargetGame }))
);
const TeammateChainGame = lazy(() =>
  import("./arcade/TeammateChainGame").then((m) => ({
    default: m.TeammateChainGame,
  }))
);
const StatLadderGame = lazy(() =>
  import("./arcade/StatLadderGame").then((m) => ({ default: m.StatLadderGame }))
);

const GAME_LOADERS = {
  footydle: () => import("./arcade/FootydleGame"),
  top10: () => import("./arcade/Top10BlitzGame"),
  grid: () => import("./arcade/FootyGridGame"),
  higherlower: () => import("./arcade/HigherLowerGame"),
  careerpath: () => import("./arcade/CareerPathGame"),
  blindbox: () => import("./arcade/BlindBoxScoreGame"),
  umpireseye: () => import("./arcade/UmpiresEyeGame"),
  blind3v: () => import("./arcade/Blind3vGame"),
  brownlowhilo: () => import("./arcade/HigherLowerGame"),
  stattarget: () => import("./arcade/StatTargetGame"),
  teammatechain: () => import("./arcade/TeammateChainGame"),
  statladder: () => import("./arcade/StatLadderGame"),
};

let cachedBrownlowHiLo = null;
let brownlowHiLoPromise = null;
function loadBrownlowHiLoCards() {
  if (cachedBrownlowHiLo) return Promise.resolve(cachedBrownlowHiLo);
  if (!brownlowHiLoPromise) {
    brownlowHiLoPromise = import("../data/arcadeBrownlowHiLoData").then((m) => {
      cachedBrownlowHiLo = m.BROWNLOW_HILO_CARDS || [];
      return cachedBrownlowHiLo;
    });
  }
  return brownlowHiLoPromise;
}

function formatShortDate(dateKey, todayKey, yesterdayKey) {
  if (dateKey === todayKey) return "Today";
  if (dateKey === yesterdayKey) return "Yesterday";
  const parts = String(dateKey || "").split("-").map(Number);
  if (parts.length !== 3) return dateKey;
  const d = new Date(Date.UTC(parts[0], parts[1] - 1, parts[2]));
  return d.toLocaleDateString("en-AU", {
    day: "numeric",
    month: "short",
    timeZone: "UTC",
  });
}

function formatEditorialDate(dateKey) {
  const parts = String(dateKey || "").split("-").map(Number);
  if (parts.length !== 3) return dateKey;
  const d = new Date(Date.UTC(parts[0], parts[1] - 1, parts[2]));
  return d.toLocaleDateString("en-AU", {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  });
}

const GAUNTLET_PB_KEY = "fda_gauntlet_best_v1";

function readGauntletBestSec() {
  try {
    const raw = window.localStorage.getItem(GAUNTLET_PB_KEY);
    const n = Number(raw);
    return Number.isFinite(n) && n > 0 ? Math.round(n) : 0;
  } catch {
    return 0;
  }
}

function saveGauntletBestSec(sec) {
  try {
    window.localStorage.setItem(GAUNTLET_PB_KEY, String(Math.round(sec)));
  } catch {
    /* ignore */
  }
}

function formatGauntletClock(totalSec) {
  const s = Math.max(0, Math.round(Number(totalSec) || 0));
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return `${String(m).padStart(2, "0")}:${String(rem).padStart(2, "0")}`;
}

export function DailyArcadeTab({
  playerProfile,
  arcadeRows = [],
  isPublicMode = false,
  vaultUnlocked = false,
  onVaultUnlocked,
  onSaveArcadeResult,
  onOpenPlayer,
  onEditProfile,
  onOpenSync,
  onToast,
  controlledActiveGameId,
  onActiveGameIdChange,
  controlledBoardGameFilter,
  onBoardGameFilterChange,
  controlledArchiveOpen,
  onArchiveOpenChange,
  controlledPlayerCard,
  onPlayerCardChange,
  onReportBug,
  freeKickAvailable = false,
  onUseFreeKick,
  cardsEnabled = false,
  cardsSummary = null,
  cardsFlairByPlayer = null,
  onOpenCardsBinder,
  onOpenPacks,
  onCardsSummaryChanged,
  hideDesktopNav = false,
  hideInPageNav = false,
  hideHubProgressRing = false,
  activeChallenge = null,
}) {
  const [internalActiveGameId, setInternalActiveGameId] = useState(null);
  const [manualHowToId, setManualHowToId] = useState(null);
  const [dismissedHowTo, setDismissedHowTo] = useState({});
  const [dismissedUpdates, setDismissedUpdates] = useState({});
  const [statsGameId, setStatsGameId] = useState(null);
  const [postGamePopup, setPostGamePopup] = useState(null);
  const [quickPlayerName, setQuickPlayerName] = useState(null);
  const [gauntlet, setGauntlet] = useState(() => ({
    active: false,
    startedAt: 0,
    elapsedSec: 0,
    finishedAll: false,
    isNewBest: false,
    bestSec: readGauntletBestSec(),
  }));
  const [trophyBanner, setTrophyBanner] = useState(null);
  const [boardScope, setBoardScope] = useState(isPublicMode ? "public" : "crew");
  const [internalBoardGameFilter, setInternalBoardGameFilter] = useState("all");
  const [boardClubFilter, setBoardClubFilter] = useState("all");
  const [quickSwitchOpen, setQuickSwitchOpen] = useState(false);
  const [trackedRival, setTrackedRival] = useState(() => readTrackedRival());
  const [todayKey, setTodayKey] = useState(() => getMelbourneDateKey());
  const [selectedDateKey, setSelectedDateKey] = useState(() =>
    getMelbourneDateKey()
  );

  // #1 — Live Gauntlet stopwatch ticker
  useEffect(() => {
    if (!gauntlet.active || gauntlet.finishedAll || !gauntlet.startedAt) return undefined;
    const id = window.setInterval(() => {
      setGauntlet((prev) => {
        if (!prev.active || prev.finishedAll || !prev.startedAt) return prev;
        return {
          ...prev,
          elapsedSec: Math.max(0, Math.floor((Date.now() - prev.startedAt) / 1000)),
        };
      });
    }, 1000);
    return () => window.clearInterval(id);
  }, [gauntlet.active, gauntlet.finishedAll, gauntlet.startedAt]);

  // #5 — Interactive "Why?" Quick Player Stat Card fallback for public Arcade mode
  const handleOpenPlayerCard = onOpenPlayer || ((name) => setQuickPlayerName(name));

  useEffect(() => {
    const checkDate = () => {
      const next = getMelbourneDateKey();
      setTodayKey((prev) => {
        if (prev === next) return prev;
        setSelectedDateKey((sel) => (sel === prev ? next : sel));
        return next;
      });
    };
    const onVis = () => {
      if (document.visibilityState === "visible") checkDate();
    };
    const id = window.setInterval(checkDate, 60000);
    window.addEventListener("focus", checkDate);
    document.addEventListener("visibilitychange", onVis);
    return () => {
      window.clearInterval(id);
      window.removeEventListener("focus", checkDate);
      document.removeEventListener("visibilitychange", onVis);
    };
  }, []);
  const [archiveMap, setArchiveMap] = useState(() => readArchiveResults());
  const [internalArchiveOpen, setInternalArchiveOpen] = useState(false);
  const [vaultModalReason, setVaultModalReason] = useState(null);
  const [favoriteIds, setFavoriteIds] = useState(() => readFavoriteGames());
  const [internalSelectedPlayerCard, setInternalSelectedPlayerCard] =
    useState(null);

  const selectedPlayerCard =
    controlledPlayerCard !== undefined
      ? controlledPlayerCard
      : internalSelectedPlayerCard;
  const setSelectedPlayerCard = (val) => {
    if (onPlayerCardChange) onPlayerCardChange(val);
    else setInternalSelectedPlayerCard(val);
  };

  const archivePickerOpen =
    controlledArchiveOpen !== undefined
      ? controlledArchiveOpen
      : internalArchiveOpen;
  const setArchivePickerOpen = (val) => {
    const next = typeof val === "function" ? val(archivePickerOpen) : val;
    if (onArchiveOpenChange) onArchiveOpenChange(next);
    else setInternalArchiveOpen(next);
  };

  const activeGameIdForPrefetch =
    controlledActiveGameId !== undefined
      ? controlledActiveGameId
      : internalActiveGameId;
  // Warm the neighbouring games' code while the player is busy, so the arrows feel instant.
  useEffect(() => {
    if (!activeGameIdForPrefetch) return undefined;
    const ids = ARCADE_GAMES.filter((g) => g.live).map((g) => g.id);
    const i = ids.indexOf(activeGameIdForPrefetch);
    if (i < 0) return undefined;
    const run = () =>
      [ids[(i + 1) % ids.length], ids[(i - 1 + ids.length) % ids.length]].forEach((id) =>
        GAME_LOADERS[id]?.().catch(() => {})
      );
    const t = window.setTimeout(run, 1200);
    return () => window.clearTimeout(t);
  }, [activeGameIdForPrefetch]);

  const activeGameId =
    controlledActiveGameId !== undefined
      ? controlledActiveGameId
      : internalActiveGameId;
  const setActiveGameId = (val) => {
    if (onActiveGameIdChange) onActiveGameIdChange(val);
    else setInternalActiveGameId(val);
  };

  const boardGameFilter =
    controlledBoardGameFilter !== undefined
      ? controlledBoardGameFilter
      : internalBoardGameFilter;
  const setBoardGameFilter = (val) => {
    if (onBoardGameFilterChange) onBoardGameFilterChange(val);
    else setInternalBoardGameFilter(val);
  };

  // Crew seats automatically have Vault access; public visitors unlock via Buy Me a Coffee / VIP code
  const hasVault = !isPublicMode || Boolean(vaultUnlocked);
  const effectiveDateKey = hasVault ? selectedDateKey : todayKey;
  const isArchiveDay = effectiveDateKey !== todayKey;
  const puzzleNum = getPuzzleNumber(effectiveDateKey);

  const recentDates = useMemo(() => getRecentDateKeys(todayKey, 45), [todayKey]);
  const yesterdayKey = recentDates[1] || "";

  const effectiveScope = isPublicMode ? "public" : boardScope;
  const playerId = playerProfile?.playerId || "";
  const playerName = playerProfile?.nickname || "Player";

  const liveGames = useMemo(() => ARCADE_GAMES.filter((g) => g.live), []);
  const orderedLiveGames = useMemo(
    () =>
      ARCADE_CATEGORIES.flatMap((c) =>
        liveGames.filter((g) => g.subCat === c.id)
      ),
    [liveGames]
  );
  const favoriteSet = useMemo(() => new Set(favoriteIds), [favoriteIds]);
  const favoriteGames = useMemo(
    () => orderedLiveGames.filter((g) => favoriteSet.has(g.id)),
    [orderedLiveGames, favoriteSet]
  );

  useEffect(() => {
    if (typeof window === "undefined") return undefined;
    const onFavsChanged = (e) => {
      const next = Array.isArray(e?.detail) ? e.detail : readFavoriteGames();
      setFavoriteIds(next);
    };
    window.addEventListener("fda_favorites_changed", onFavsChanged);
    return () => window.removeEventListener("fda_favorites_changed", onFavsChanged);
  }, []);

  useEffect(() => {
    if (!playerProfile?.playerId || playerProfile.playerId === "pub:guest") return;
    if (playerProfile.isCrew) {
      pullCloudAccountPreferences(playerProfile).catch(() => {});
    }
  }, [playerProfile]);

  const handleToggleFavorite = (gameId) => {
    hapticTap(7);
    const meta = ARCADE_GAMES.find((g) => g.id === gameId);
    const nowIso = new Date().toISOString();
    setFavoriteIds((prev) => {
      const exists = prev.includes(gameId);
      const next = exists
        ? prev.filter((id) => id !== gameId)
        : [...prev, gameId];
      saveFavoriteGames(next, nowIso);
      onToast?.(
        exists
          ? `Removed ${meta?.name || "game"} from Favourites`
          : `Pinned ${meta?.name || "game"} to Favourites ★`
      );
      if (playerId && playerId !== "pub:guest") {
        saveCloudFavoriteGames(playerId, next, nowIso).catch(() => {});
      }
      return next;
    });
  };

  const myStatsByGame = useMemo(() => {
    const map = {};
    ARCADE_GAMES.forEach((g) => {
      map[g.id] = calcUserStatsFromRows(arcadeRows, playerId, g.id, todayKey);
    });
    return map;
  }, [arcadeRows, playerId, todayKey]);

  const leaderboard = useMemo(
    () =>
      calcLeaderboardFromRows(arcadeRows, todayKey, {
        scope: effectiveScope,
        currentPlayer: playerProfile,
      }),
    [arcadeRows, todayKey, effectiveScope, playerProfile]
  );

  const myRow = leaderboard.find((r) => r.playerId === playerId) || null;
  const completedToday = myRow?.todayDone || 0;
  const myBestDaily = useMemo(
    () => calcBestDailyScoreFromRows(arcadeRows, playerId, todayKey),
    [arcadeRows, playerId, todayKey]
  );
  const myProg = useMemo(
    () =>
      calcPlayerProgression(arcadeRows, playerId, todayKey, {
        scope: effectiveScope,
      }),
    [arcadeRows, playerId, todayKey, effectiveScope]
  );

  // Lookup result for a given game & date (checks live daily rows first, then local Archive completions)
  const getResultForDate = (gameId, dk) => {
    if (dk === todayKey) {
      return myStatsByGame[gameId]?.todayResult || null;
    }
    const cloudRow = arcadeRows.find(
      (r) =>
        r.player_id === playerId && r.game_id === gameId && r.date_key === dk
    );
    if (cloudRow) {
      return {
        ...(cloudRow.detail || {}),
        won: Boolean(cloudRow.won),
        score: Number(cloudRow.score) || 0,
        summary: cloudRow.summary || "",
      };
    }
    return archiveMap[`${gameId}|${dk}`] || null;
  };

  const countCompletedOnDate = (dk) =>
    liveGames.reduce((n, g) => n + (getResultForDate(g.id, dk) ? 1 : 0), 0);

  const handleSelectDate = (dk) => {
    if (dk !== todayKey && !hasVault) {
      hapticTap(8);
      setVaultModalReason("archive");
      return;
    }
    hapticTap(6);
    setSelectedDateKey(dk);
    setArchivePickerOpen(false);
  };

  const handleRequireVault = (reason = "practice") => {
    hapticTap(8);
    setVaultModalReason(reason);
  };

  const handleUnlocked = (access) => {
    setVaultModalReason(null);
    onVaultUnlocked?.(access);
    onToast?.("☕ Supporter Vault unlocked! Full Past Days Archive & Practice Mode ready.");
  };

  const openMyTrophies = () => {
    if (!playerProfile?.playerId) return;
    setSelectedPlayerCard({
      playerId: playerProfile.playerId,
      nickname: playerProfile.nickname || "You",
      club: playerProfile.club || "",
      isSupporter: Boolean(playerProfile.isSupporter || vaultUnlocked),
      initialTab: "trophies",
    });
  };

  const handleCompleteForSelectedDate = async (gameId, result) => {
    if (isArchiveDay) {
      // Save Archive completions separately so Daily Leaderboard & streaks stay 100% fair
      const next = saveArchiveResult(gameId, effectiveDateKey, result);
      setArchiveMap(next);
      pushPrefsIfSynced();
      onToast?.(`Archive saved (${result.summary} · ${result.score} pts)`);
      window.setTimeout(() => {
        setPostGamePopup({
          gameId,
          result,
          xpDelta: { isArchive: true },
        });
      }, 450);
      return;
    }
    if (!playerProfile?.playerId || !onSaveArcadeResult) return;

    const xpDelta = calcPostGameXpDelta(arcadeRows, {
      playerProfile,
      gameId,
      dateKey: todayKey,
      todayKey,
      result,
      scope: effectiveScope,
    });

    await onSaveArcadeResult(playerProfile, gameId, todayKey, result);

    if (xpDelta.unlockedBadges.length > 0 || xpDelta.leveledUp) {
      const bid = Date.now();
      hapticTap([12, 26, 16]);
      setTrophyBanner({ ...xpDelta, id: bid });
      window.setTimeout(() => {
        setTrophyBanner((cur) => (cur?.id === bid ? null : cur));
      }, 5200);
    }

    // #1 — Check if this game completes a Daily Gauntlet sweep
    if (gauntlet.active && !gauntlet.finishedAll) {
      const afterDone = new Set(completedIdsForDate);
      afterDone.add(gameId);
      if (afterDone.size >= liveGames.length) {
        const finalSec = Math.max(
          1,
          Math.floor((Date.now() - (gauntlet.startedAt || Date.now())) / 1000)
        );
        const prevBest = readGauntletBestSec();
        const isNewBest = !prevBest || finalSec < prevBest;
        if (isNewBest) saveGauntletBestSec(finalSec);
        setGauntlet({
          active: true,
          startedAt: gauntlet.startedAt,
          elapsedSec: finalSec,
          finishedAll: true,
          isNewBest,
          bestSec: isNewBest ? finalSec : prevBest,
        });
      }
    }

    window.setTimeout(() => {
      setPostGamePopup({ gameId, result, xpDelta });
    }, 450);
  };

  const startGauntlet = () => {
    const firstUnplayed = orderedLiveGames.find(
      (g) => !completedIdsForDate.has(g.id)
    );
    if (!firstUnplayed) {
      onToast?.("You've already swept all 12 games today! 🏆");
      return;
    }
    hapticTap(10);
    setSelectedDateKey(todayKey);
    setGauntlet({
      active: true,
      startedAt: Date.now(),
      elapsedSec: 0,
      finishedAll: false,
      isNewBest: false,
      bestSec: readGauntletBestSec(),
    });
    openGame(firstUnplayed.id);
    onToast?.("⚡ Daily Gauntlet started — clock is ticking!");
  };

  const exitGauntlet = () => {
    hapticTap(5);
    setGauntlet((prev) => ({
      ...prev,
      active: false,
      startedAt: 0,
      elapsedSec: 0,
      finishedAll: false,
      isNewBest: false,
    }));
  };

  const handleCopyPublicUrl = async () => {
    const url = getArcadeShareUrl();
    await shareResult(`Play the Footy Daily Arcade — 12 fresh footy puzzles every day 🏉\n${url}`, {
      onToast,
      copiedMsg: "Link copied — send it to your mates!",
    });
  };

  const selectedDateIdx = recentDates.indexOf(effectiveDateKey);
  const olderDateKey =
    selectedDateIdx >= 0 && selectedDateIdx < recentDates.length - 1
      ? recentDates[selectedDateIdx + 1]
      : null;
  const newerDateKey =
    selectedDateIdx > 0 ? recentDates[selectedDateIdx - 1] : null;

  const openGame = (gid) => {
    hapticTap(7);
    setPostGamePopup(null);
    setStatsGameId(null);
    setActiveGameId(gid);
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const handleNavHome = () => {
    setPostGamePopup(null);
    setStatsGameId(null);
    setActiveGameId(null);
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const handleNavLeaderboard = (filterId) => {
    setPostGamePopup(null);
    setStatsGameId(null);
    setBoardGameFilter(filterId || "all");
    setActiveGameId(null);
    window.setTimeout(() => {
      const el = document.getElementById("arc-leaderboard");
      if (el) el.scrollIntoView({ behavior: "smooth", block: "start" });
    }, 70);
  };

  const effectiveHowToId =
    manualHowToId ||
    (activeGameId &&
    !hasSeenHowTo(activeGameId) &&
    !dismissedHowTo[activeGameId]
      ? activeGameId
      : null);

  const closeHowTo = () => {
    if (effectiveHowToId) {
      markSeenHowTo(effectiveHowToId);
      setDismissedHowTo((prev) => ({ ...prev, [effectiveHowToId]: true }));
    }
    setManualHowToId(null);
  };

  const completedIdsForDate = new Set(
    liveGames
      .filter((g) => Boolean(getResultForDate(g.id, effectiveDateKey)))
      .map((g) => g.id)
  );

  // #5 — Live Crowd Difficulty Meter per game for the selected date
  const crowdDiffByGame = useMemo(() => {
    const byGame = new Map();
    const listAll = arcadeRows || [];
    for (let idx = 0; idx < listAll.length; idx += 1) {
      const r = listAll[idx];
      if (!r || r.date_key !== effectiveDateKey || !r.game_id) continue;
      if (!byGame.has(r.game_id)) byGame.set(r.game_id, new Map());
      byGame.get(r.game_id).set(r.player_id || `row_${idx}`, r);
    }
    const out = {};
    byGame.forEach((pMap, gid) => {
      const list = Array.from(pMap.values());
      if (list.length < 2) return;
      let wins = 0;
      let sumScore = 0;
      for (const row of list) {
        if (row.won) wins += 1;
        sumScore += Number(row.score) || 0;
      }
      const solvePct = Math.round((wins / list.length) * 100);
      const avgScore = Math.round(sumScore / list.length);
      let level = "tricky";
      let label = "Tricky";
      let icon = "🟡";
      if (solvePct >= 72 && avgScore >= 65) {
        level = "easy";
        label = "Easy";
        icon = "🟢";
      } else if (solvePct < 45 || avgScore < 48) {
        level = "brutal";
        label = "Brutal";
        icon = "🔴";
      }
      out[gid] = { level, label, icon, solvePct, avgScore, count: list.length };
    });
    return out;
  }, [arcadeRows, effectiveDateKey]);

  const arcadeNavBar = hideInPageNav ? null : (
    <ArcadeNavBar
      categories={ARCADE_CATEGORIES}
      games={orderedLiveGames}
      activeGameId={activeGameId}
      boardGameFilter={boardGameFilter}
      completedIds={completedIdsForDate}
      mobOnly={hideDesktopNav}
      onHome={handleNavHome}
      onOpenGame={openGame}
      onOpenLeaderboard={handleNavLeaderboard}
    />
  );

  const vaultModal = vaultModalReason ? (
    <Suspense fallback={null}>
      <VaultUnlockModal
        reason={vaultModalReason}
        onUnlocked={handleUnlocked}
        onClose={() => setVaultModalReason(null)}
      />
    </Suspense>
  ) : null;

  const pendingGameUpdate =
    activeGameId && !effectiveHowToId && !dismissedUpdates[activeGameId]
      ? getPendingGameUpdate(activeGameId)
      : null;

  const closeGameUpdate = () => {
    if (activeGameId && pendingGameUpdate) {
      markGameUpdateSeen(activeGameId, pendingGameUpdate.version);
      setDismissedUpdates((prev) => ({ ...prev, [activeGameId]: true }));
    }
  };

  const howToModal = effectiveHowToId ? (
    <Suspense fallback={null}>
      <HowToPlayModal
        gameMeta={ARCADE_GAMES.find((g) => g.id === effectiveHowToId) || null}
        onClose={closeHowTo}
      />
    </Suspense>
  ) : null;

  const gameUpdateModal = pendingGameUpdate ? (
    <Suspense fallback={null}>
      <GameUpdateModal
        gameMeta={ARCADE_GAMES.find((g) => g.id === activeGameId) || null}
        updateInfo={pendingGameUpdate}
        onClose={closeGameUpdate}
      />
    </Suspense>
  ) : null;

  const gameStatsModal = statsGameId ? (
    <Suspense fallback={null}>
      <ArcadeGameStatsModal
        gameMeta={ARCADE_GAMES.find((g) => g.id === statsGameId) || null}
        userStats={myStatsByGame[statsGameId] || null}
        arcadeRows={arcadeRows}
        playerId={playerId}
        onClose={() => setStatsGameId(null)}
      />
    </Suspense>
  ) : null;

  const handleToggleRival = (rivalObj) => {
    if (!rivalObj?.playerId) return;
    if (trackedRival?.playerId === rivalObj.playerId) {
      saveTrackedRival(null);
      setTrackedRival(null);
      onToast?.(`Stopped tracking ${rivalObj.nickname} as your rival.`);
    } else {
      const saved = saveTrackedRival(rivalObj);
      setTrackedRival(saved);
      onToast?.(`⚔️ Tracking ${rivalObj.nickname} as your Rival!`);
    }
  };

  const playerCardModal = selectedPlayerCard ? (
    <Suspense fallback={null}>
      <ArcadePlayerCardModal
        player={selectedPlayerCard}
        arcadeRows={arcadeRows}
        todayKey={todayKey}
        currentPlayerId={playerId}
        myStatsByGame={myStatsByGame}
        completedTodayCount={completedToday}
        effectiveScope={effectiveScope}
        initialTab={selectedPlayerCard.initialTab || "today"}
        isRival={Boolean(
          trackedRival?.playerId &&
            selectedPlayerCard.playerId === trackedRival.playerId
        )}
        onToggleRival={handleToggleRival}
        onEditProfile={isPublicMode ? onEditProfile : undefined}
        onOpenSync={onOpenSync || undefined}
        cardsEnabled={cardsEnabled}
        cardsSummary={cardsSummary}
        onOpenCardsBinder={onOpenCardsBinder}
        onCardsSummaryChanged={onCardsSummaryChanged}
        onClose={() => setSelectedPlayerCard(null)}
      />
    </Suspense>
  ) : null;

  const achievementToast = trophyBanner ? (
    <ArcadeAchievementToast
      banner={trophyBanner}
      onOpenTrophies={openMyTrophies}
      onDismiss={() => setTrophyBanner(null)}
    />
  ) : null;

  const sortIncompleteFirst = (list) => {
    const incomplete = [];
    const done = [];
    list.forEach((g) => {
      if (completedIdsForDate.has(g.id)) done.push(g);
      else incomplete.push(g);
    });
    return [...incomplete, ...done];
  };

  if (activeGameId) {
    const meta = ARCADE_GAMES.find((g) => g.id === activeGameId);
    const activeDayResult = getResultForDate(activeGameId, effectiveDateKey);
    const todayCrowdRows = getTodayRowsForGame(
      arcadeRows,
      activeGameId,
      effectiveDateKey
    );
    const gameInstanceKey = `${activeGameId}-${effectiveDateKey}`;
    const dailyFreeKickReady = !isArchiveDay && freeKickAvailable;

    const completedCountForDate = completedIdsForDate.size;
    const unplayedFav = favoriteGames.find(
      (g) => g.id !== activeGameId && !completedIdsForDate.has(g.id)
    );
    const curOrderIdx = orderedLiveGames.findIndex((g) => g.id === activeGameId);
    const prevGame =
      curOrderIdx >= 0
        ? orderedLiveGames[
            (curOrderIdx - 1 + orderedLiveGames.length) % orderedLiveGames.length
          ]
        : null;
    const nextGame =
      curOrderIdx >= 0
        ? orderedLiveGames[(curOrderIdx + 1) % orderedLiveGames.length]
        : null;
    const rotatedOrder =
      curOrderIdx >= 0
        ? [
            ...orderedLiveGames.slice(curOrderIdx + 1),
            ...orderedLiveGames.slice(0, curOrderIdx),
          ]
        : orderedLiveGames;
    const nextUnplayedGame =
      unplayedFav ||
      rotatedOrder.find((g) => !completedIdsForDate.has(g.id)) ||
      null;

    return (
      <section className="tab-pane">
        {arcadeNavBar}

        {/* Mobile/Tablet Quick Prev/Next Game Switcher + 12-Game Checklist Popover */}
        {prevGame && nextGame && (
          <div className="arc-mob-game-nav-wrap">
            <div className="arc-mob-game-nav" aria-label="Switch game">
              <button
                type="button"
                className="arc-mob-gnav-btn"
                onClick={() => {
                  setQuickSwitchOpen(false);
                  openGame(prevGame.id);
                }}
              >
                <span className="arc-mob-gnav-chev" aria-hidden="true">
                  &#8249;
                </span>
                <span className="arc-mob-gnav-lbl">
                  {prevGame.icon} {prevGame.short}
                </span>
              </button>
              <button
                type="button"
                className={`arc-mob-gnav-pos arc-qswitch-trigger ${quickSwitchOpen ? "is-open" : ""}`}
                onClick={() => {
                  hapticTap(5);
                  setQuickSwitchOpen((v) => !v);
                }}
                aria-expanded={quickSwitchOpen}
                aria-label="Open 12-game quick switcher"
                title="Jump to any of the 12 daily games"
              >
                {curOrderIdx + 1} / {orderedLiveGames.length}{" "}
                <span aria-hidden="true">{quickSwitchOpen ? "▴" : "▾"}</span>
              </button>
              <button
                type="button"
                className="arc-mob-gnav-btn is-right"
                onClick={() => {
                  setQuickSwitchOpen(false);
                  openGame(nextGame.id);
                }}
              >
                <span className="arc-mob-gnav-lbl">
                  {nextGame.icon} {nextGame.short}
                </span>
                <span className="arc-mob-gnav-chev" aria-hidden="true">
                  &#8250;
                </span>
              </button>
            </div>

            {quickSwitchOpen && (
              <div
                className="arc-qswitch-pop card"
                role="menu"
                aria-label="Jump to any daily game"
              >
                <div className="arc-qswitch-head">
                  <strong>
                    Quick Switch ({completedCountForDate}/{orderedLiveGames.length} done)
                  </strong>
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={() => setQuickSwitchOpen(false)}
                    aria-label="Close game switcher"
                  >
                    &times;
                  </button>
                </div>
                <div className="arc-qswitch-grid">
                  {orderedLiveGames.map((g) => {
                    const gRes = getResultForDate(g.id, effectiveDateKey);
                    const isCur = g.id === activeGameId;
                    return (
                      <button
                        key={g.id}
                        type="button"
                        role="menuitem"
                        className={`arc-qswitch-item ${isCur ? "is-current" : ""} ${gRes ? "is-done" : ""}`}
                        onClick={() => {
                          hapticTap(6);
                          setQuickSwitchOpen(false);
                          openGame(g.id);
                        }}
                      >
                        <span className="arc-qswitch-ico" aria-hidden="true">
                          {g.icon}
                        </span>
                        <span className="arc-qswitch-name">{g.short}</span>
                        <span className="arc-qswitch-status">
                          {gRes ? `✓ ${gRes.score}` : "Play"}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        )}

        {isArchiveDay && (
          <div className="arc-archive-banner">
            <span>
              📅 <strong>Archive Mode:</strong> Playing Puzzle #{puzzleNum} (
              {effectiveDateKey}) — saved to your Archive progress without
              affecting Daily Leaderboard streaks.
            </span>
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => handleSelectDate(todayKey)}
            >
              Back to Today
            </button>
          </div>
        )}

        {gauntlet.active && !isArchiveDay && (
          <div className="arc-gauntlet-live-bar">
            <div className="arc-gauntlet-live-left">
              <span className="arc-gauntlet-live-dot" aria-hidden="true" />
              <strong>⚡ Daily Gauntlet</strong>
              <span className="arc-gauntlet-live-clock">
                ⏱ {formatGauntletClock(gauntlet.elapsedSec)}
              </span>
              <span className="arc-gauntlet-live-prog">
                {completedCountForDate}/{liveGames.length}
              </span>
            </div>
            <button
              type="button"
              className="btn btn-sm"
              onClick={exitGauntlet}
            >
              Exit Gauntlet
            </button>
          </div>
        )}

        <div className="arc-stage-shell">
          {prevGame && (
            <button
              type="button"
              className="arc-side-arrow is-prev"
              onClick={() => openGame(prevGame.id)}
              title={`Previous game: ${prevGame.name}`}
              aria-label={`Previous game: ${prevGame.name}`}
            >
              <span className="arc-side-chev" aria-hidden="true">
                &#8249;
              </span>
              <span className="arc-side-meta">
                <span aria-hidden="true">{prevGame.icon}</span>
                <span className="arc-side-name">{prevGame.short}</span>
                {completedIdsForDate.has(prevGame.id) && (
                  <span className="arc-side-done">✓</span>
                )}
              </span>
            </button>
          )}

          <div className="arc-stage-center">
            <ArcadeArenaStage
              gameMeta={meta}
              puzzleNum={puzzleNum}
              dateLabel={formatShortDate(effectiveDateKey, todayKey, yesterdayKey)}
              isArchiveDay={isArchiveDay}
              canPrevDate={Boolean(olderDateKey)}
              canNextDate={Boolean(newerDateKey)}
              hasVault={hasVault}
              onBack={handleNavHome}
              onPrevDate={() => olderDateKey && handleSelectDate(olderDateKey)}
              onNextDate={() => newerDateKey && handleSelectDate(newerDateKey)}
              onTodayDate={() => handleSelectDate(todayKey)}
              onOpenStats={() => {
                hapticTap(5);
                setStatsGameId(activeGameId);
              }}
              onOpenHelp={() => {
                hapticTap(5);
                setManualHowToId(activeGameId);
              }}
            >
              <Suspense
                fallback={
                  <div className="card" style={{ padding: 20 }}>
                    <span className="sub">Loading {meta?.name || "game"}...</span>
                  </div>
                }
              >
                {activeGameId === "footydle" && (
                  <FootydleGame
                    key={gameInstanceKey}
                    currentSeat={playerName}
                    currentPlayerId={playerId}
                    dateKey={effectiveDateKey}
                    todayResult={activeDayResult}
                    todayCrowdRows={todayCrowdRows}
                    onCompleteDaily={handleCompleteForSelectedDate}
                    onOpenPlayer={handleOpenPlayerCard}
                    vaultUnlocked={hasVault}
                    onRequireVault={handleRequireVault}
                    freeKickAvailable={dailyFreeKickReady}
                    onUseFreeKick={onUseFreeKick}
                    onToast={onToast}
                  />
                )}
                {activeGameId === "top10" && (
                  <Top10BlitzGame
                    key={gameInstanceKey}
                    currentSeat={playerName}
                    currentPlayerId={playerId}
                    dateKey={effectiveDateKey}
                    todayResult={activeDayResult}
                    todayCrowdRows={todayCrowdRows}
                    onCompleteDaily={handleCompleteForSelectedDate}
                    onOpenPlayer={handleOpenPlayerCard}
                    vaultUnlocked={hasVault}
                    onRequireVault={handleRequireVault}
                    freeKickAvailable={dailyFreeKickReady}
                    onUseFreeKick={onUseFreeKick}
                    onToast={onToast}
                  />
                )}
                {activeGameId === "grid" && (
                  <FootyGridGame
                    key={gameInstanceKey}
                    currentSeat={playerName}
                    currentPlayerId={playerId}
                    dateKey={effectiveDateKey}
                    todayResult={activeDayResult}
                    todayCrowdRows={todayCrowdRows}
                    onCompleteDaily={handleCompleteForSelectedDate}
                    vaultUnlocked={hasVault}
                    onRequireVault={handleRequireVault}
                    freeKickAvailable={dailyFreeKickReady}
                    onUseFreeKick={onUseFreeKick}
                    onToast={onToast}
                  />
                )}
                {activeGameId === "higherlower" && (
                  <HigherLowerGame
                    key={`hl-afl-${effectiveDateKey}`}
                    currentSeat={playerName}
                    currentPlayerId={playerId}
                    dateKey={effectiveDateKey}
                    todayResult={activeDayResult}
                    todayCrowdRows={todayCrowdRows}
                    onCompleteDaily={handleCompleteForSelectedDate}
                    vaultUnlocked={hasVault}
                    onRequireVault={handleRequireVault}
                    freeKickAvailable={dailyFreeKickReady}
                    onUseFreeKick={onUseFreeKick}
                    onToast={onToast}
                  />
                )}
                {activeGameId === "careerpath" && (
                  <CareerPathGame
                    key={gameInstanceKey}
                    currentSeat={playerName}
                    currentPlayerId={playerId}
                    dateKey={effectiveDateKey}
                    todayResult={activeDayResult}
                    todayCrowdRows={todayCrowdRows}
                    onCompleteDaily={handleCompleteForSelectedDate}
                    onOpenPlayer={handleOpenPlayerCard}
                    vaultUnlocked={hasVault}
                    onRequireVault={handleRequireVault}
                    freeKickAvailable={dailyFreeKickReady}
                    onUseFreeKick={onUseFreeKick}
                    onToast={onToast}
                  />
                )}
                {activeGameId === "blindbox" && (
                  <BlindBoxScoreGame
                    key={gameInstanceKey}
                    currentSeat={playerName}
                    currentPlayerId={playerId}
                    dateKey={effectiveDateKey}
                    todayResult={activeDayResult}
                    todayCrowdRows={todayCrowdRows}
                    onCompleteDaily={handleCompleteForSelectedDate}
                    onOpenPlayer={handleOpenPlayerCard}
                    vaultUnlocked={hasVault}
                    onRequireVault={handleRequireVault}
                    freeKickAvailable={dailyFreeKickReady}
                    onUseFreeKick={onUseFreeKick}
                    onToast={onToast}
                  />
                )}
                {activeGameId === "umpireseye" && (
                  <UmpiresEyeGame
                    key={gameInstanceKey}
                    currentSeat={playerName}
                    currentPlayerId={playerId}
                    dateKey={effectiveDateKey}
                    todayResult={activeDayResult}
                    todayCrowdRows={todayCrowdRows}
                    onCompleteDaily={handleCompleteForSelectedDate}
                    onOpenPlayer={handleOpenPlayerCard}
                    vaultUnlocked={hasVault}
                    onRequireVault={handleRequireVault}
                    onToast={onToast}
                  />
                )}
                {activeGameId === "blind3v" && (
                  <Blind3vGame
                    key={gameInstanceKey}
                    currentSeat={playerName}
                    currentPlayerId={playerId}
                    dateKey={effectiveDateKey}
                    todayResult={activeDayResult}
                    todayCrowdRows={todayCrowdRows}
                    onCompleteDaily={handleCompleteForSelectedDate}
                    onOpenPlayer={handleOpenPlayerCard}
                    vaultUnlocked={hasVault}
                    onRequireVault={handleRequireVault}
                    onToast={onToast}
                  />
                )}
                {activeGameId === "brownlowhilo" && (
                  <HigherLowerGame
                    key={`hl-brownlow-${effectiveDateKey}`}
                    gameId="brownlowhilo"
                    gameNum={9}
                    title="Brownlow Votes Hi/Lo"
                    icon="🥇"
                    subtitle="10 official AFL Brownlow vote head-to-heads (career totals, seasons & 3v BOG games)."
                    seedSalt="bvhilo_v1"
                    loadCards={loadBrownlowHiLoCards}
                    currentSeat={playerName}
                    currentPlayerId={playerId}
                    dateKey={effectiveDateKey}
                    todayResult={activeDayResult}
                    todayCrowdRows={todayCrowdRows}
                    onCompleteDaily={handleCompleteForSelectedDate}
                    vaultUnlocked={hasVault}
                    onRequireVault={handleRequireVault}
                    freeKickAvailable={dailyFreeKickReady}
                    onUseFreeKick={onUseFreeKick}
                    onToast={onToast}
                  />
                )}
                {activeGameId === "stattarget" && (
                  <StatTargetGame
                    key={gameInstanceKey}
                    currentSeat={playerName}
                    dateKey={effectiveDateKey}
                    todayResult={activeDayResult}
                    onCompleteDaily={handleCompleteForSelectedDate}
                    onOpenPlayer={handleOpenPlayerCard}
                    vaultUnlocked={hasVault}
                    onRequireVault={handleRequireVault}
                    freeKickAvailable={dailyFreeKickReady}
                    onUseFreeKick={onUseFreeKick}
                    onToast={onToast}
                  />
                )}
                {activeGameId === "teammatechain" && (
                  <TeammateChainGame
                    key={gameInstanceKey}
                    currentSeat={playerName}
                    currentPlayerId={playerId}
                    dateKey={effectiveDateKey}
                    todayResult={activeDayResult}
                    todayCrowdRows={todayCrowdRows}
                    onCompleteDaily={handleCompleteForSelectedDate}
                    onOpenPlayer={handleOpenPlayerCard}
                    vaultUnlocked={hasVault}
                    onRequireVault={handleRequireVault}
                    freeKickAvailable={dailyFreeKickReady}
                    onUseFreeKick={onUseFreeKick}
                    onToast={onToast}
                  />
                )}
                {activeGameId === "statladder" && (
                  <StatLadderGame
                    key={gameInstanceKey}
                    currentSeat={playerName}
                    currentPlayerId={playerId}
                    dateKey={effectiveDateKey}
                    todayResult={activeDayResult}
                    todayCrowdRows={todayCrowdRows}
                    onCompleteDaily={handleCompleteForSelectedDate}
                    onOpenPlayer={handleOpenPlayerCard}
                    vaultUnlocked={hasVault}
                    onRequireVault={handleRequireVault}
                    freeKickAvailable={dailyFreeKickReady}
                    onUseFreeKick={onUseFreeKick}
                    onToast={onToast}
                  />
                )}
              </Suspense>
            </ArcadeArenaStage>
          </div>

          {nextGame && (
            <button
              type="button"
              className="arc-side-arrow is-next"
              onClick={() => openGame(nextGame.id)}
              title={`Next game: ${nextGame.name}`}
              aria-label={`Next game: ${nextGame.name}`}
            >
              <span className="arc-side-chev" aria-hidden="true">
                &#8250;
              </span>
              <span className="arc-side-meta">
                <span aria-hidden="true">{nextGame.icon}</span>
                <span className="arc-side-name">{nextGame.short}</span>
                {completedIdsForDate.has(nextGame.id) && (
                  <span className="arc-side-done">✓</span>
                )}
              </span>
            </button>
          )}
        </div>

        {activeDayResult && (
          <div className="arc-next-bar">
            {nextUnplayedGame ? (
              <>
                <div className="arc-next-info">
                  <span className="arc-next-badge">
                    ✓ {completedCountForDate}/{liveGames.length}{" "}
                    {isArchiveDay ? "Archive" : "Today"}
                  </span>
                  <div className="arc-next-text">
                    <strong>
                      Up next: {nextUnplayedGame.icon} {nextUnplayedGame.name}
                    </strong>
                    <span>{nextUnplayedGame.shortDesc}</span>
                  </div>
                </div>
                <button
                  type="button"
                  className="btn arc-next-cta"
                  onClick={() => openGame(nextUnplayedGame.id)}
                >
                  Play Next Game &rarr;
                </button>
              </>
            ) : (
              <>
                <div className="arc-next-info">
                  <span className="arc-next-badge">
                    🏆 {liveGames.length}/{liveGames.length} Complete
                  </span>
                  <div className="arc-next-text">
                    <strong>
                      You&apos;ve finished all {liveGames.length} games for{" "}
                      {isArchiveDay ? effectiveDateKey : "today"}!
                    </strong>
                    <span>Check where you sit on the live leaderboard.</span>
                  </div>
                </div>
                <button
                  type="button"
                  className="btn arc-next-cta"
                  onClick={() => handleNavLeaderboard("all")}
                >
                  View Leaderboard &rarr;
                </button>
              </>
            )}
          </div>
        )}

        {meta && (
          <ArcadeSubLeaderboard
            controlledClubFilter={boardClubFilter}
            onClubFilterChange={setBoardClubFilter}
            trackedRivalId={trackedRival?.playerId || ""}
            cardsFlairByPlayer={cardsFlairByPlayer}
            key={meta.id}
            gameMeta={meta}
            allGames={orderedLiveGames}
            arcadeRows={arcadeRows}
            todayKey={todayKey}
            playerProfile={playerProfile}
            effectiveScope={effectiveScope}
            boardScope={boardScope}
            onChangeScope={setBoardScope}
            isPublicMode={isPublicMode}
            iFinishedToday={Boolean(myStatsByGame[meta.id]?.todayResult)}
            myStatsByGame={myStatsByGame}
            completedTodayCount={completedToday}
            collapsible
            onSelectPlayer={setSelectedPlayerCard}
          />
        )}

        {vaultModal}
        {howToModal}
        {gameUpdateModal}
        {gameStatsModal}
        {playerCardModal}
        {achievementToast}
        {postGamePopup && postGamePopup.gameId === activeGameId && meta && (
          <Suspense fallback={null}>
            <ArcadePostGameModal
              gameMeta={meta}
              result={postGamePopup.result}
              puzzleNum={puzzleNum}
              userStats={myStatsByGame[meta.id] || null}
              comparison={calcPostGameComparison(arcadeRows, {
                gameId: meta.id,
                dateKey: effectiveDateKey,
                playerId,
                playerName,
                currentResult: postGamePopup.result,
                scope: effectiveScope,
              })}
              xpDelta={postGamePopup.xpDelta || null}
              completedCount={completedCountForDate}
              totalGames={liveGames.length}
              nextGame={nextUnplayedGame}
              arcadeRows={arcadeRows}
              todayKey={effectiveDateKey}
              playerProfile={playerProfile}
              effectiveScope={effectiveScope}
              boardScope={boardScope}
              isPublicMode={isPublicMode}
              myStatsByGame={myStatsByGame}
              onSelectPlayer={(pl) => {
                setPostGamePopup(null);
                setSelectedPlayerCard(pl);
              }}
              onPlayNext={openGame}
              onViewLeaderboard={() => handleNavLeaderboard("all")}
              onOpenTrophies={openMyTrophies}
              onReportBug={onReportBug}
              onToast={onToast}
              playerName={playerName}
              unopenedPackCount={
                cardsEnabled ? cardsSummary?.unopenedPacks?.length || 0 : 0
              }
              onOpenPacks={cardsEnabled ? onOpenPacks : undefined}
              activeChallenge={activeChallenge}
              gauntlet={gauntlet}
              onClose={() => setPostGamePopup(null)}
            />
          </Suspense>
        )}
        {quickPlayerName && (
          <Suspense fallback={null}>
            <ArcadeQuickPlayerCard
              playerName={quickPlayerName}
              onClose={() => setQuickPlayerName(null)}
            />
          </Suspense>
        )}
      </section>
    );
  }

  const renderGameCard = (g, keyPrefix = "") => {
    const dayRes = getResultForDate(g.id, effectiveDateKey);
    const doneForDay = Boolean(dayRes);
    return (
      <ArcadeThemedCard
        key={`${keyPrefix}${g.id}`}
        game={g}
        doneToday={doneForDay}
        todayResult={dayRes}
        isArchiveDay={isArchiveDay}
        isFavorite={favoriteSet.has(g.id)}
        crowdDiff={crowdDiffByGame[g.id] || null}
        onToggleFavorite={handleToggleFavorite}
        onSelect={openGame}
      />
    );
  };

  // Pick Featured Hero: unplayed Favourite first, else deterministic daily showcase (or next unplayed)
  const unplayedFavHero = favoriteGames.find(
    (g) => !completedIdsForDate.has(g.id)
  );
  const dailySpotlight =
    orderedLiveGames[
      seededIndex(effectiveDateKey, "featured_daily_v1", orderedLiveGames.length)
    ] || orderedLiveGames[0];
  const featuredGame =
    unplayedFavHero ||
    (!completedIdsForDate.has(dailySpotlight?.id)
      ? dailySpotlight
      : orderedLiveGames.find((g) => !completedIdsForDate.has(g.id)) ||
        dailySpotlight);
  const featuredKicker = unplayedFavHero
    ? "Your Favourite"
    : completedIdsForDate.size >= liveGames.length
      ? "All Complete"
      : "Featured Daily";
  const featuredResult = featuredGame
    ? getResultForDate(featuredGame.id, effectiveDateKey)
    : null;

  const festive = isFestivePeriod(todayKey);

  return (
    <section className="tab-pane arc-hub nyt-hub">
      {arcadeNavBar}

      {festive && (
        <div className="xmas-hub-banner" role="region" aria-label="Christmas Greeting">
          <div className="xmas-hub-lights" aria-hidden="true" />
          <div className="xmas-hub-in">
            <span className="xmas-hub-ico" aria-hidden="true">
              🎄
            </span>
            <div className="xmas-hub-txt">
              <strong>{FESTIVE_GREETING}</strong>
              <span>
                ❄️ Special Christmas &amp; Holidays edition puzzles live Dec 25–27
              </span>
            </div>
            <span className="xmas-hub-ico" aria-hidden="true">
              🎅
            </span>
          </div>
        </div>
      )}

      {/* Top NYT-Games-Style Supporter Vault Payment Banner */}
      {isPublicMode && !hasVault && (
        <div className="nyt-promo-bar">
          <div className="nyt-promo-left">
            <span className="nyt-promo-ico" aria-hidden="true">
              ☕
            </span>
            <div>
              <strong className="nyt-promo-title">
                Unlock the Past Days Archive &amp; Unlimited Practice
              </strong>
              <span className="nyt-promo-sub">
                Play 45+ past days across all 12 games with a one-off $5 Archive
                Pass.
              </span>
            </div>
          </div>
          <div className="nyt-promo-actions">
            <a
              href={BMC_VAULT_ITEM_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="btn btn-sm nyt-promo-btn"
              onClick={() => hapticTap(8)}
            >
              Get Archive Pass — $5
            </a>
            <button
              type="button"
              className="nyt-promo-link"
              onClick={() => handleRequireVault("vault")}
            >
              Already supported?
            </button>
          </div>
        </div>
      )}

      {/* Clean Editorial NYT-Style Hub Masthead */}
      <div className="nyt-hub-header">
        <div className="nyt-hub-title-row">
          <div>
            <div className="nyt-hub-date">
              {formatEditorialDate(effectiveDateKey)} · Puzzle #{puzzleNum}
            </div>
            <h2 className="nyt-hub-title">Footy Daily Arcade</h2>
          </div>

          <div className="nyt-hub-right-cluster">
            {!hideHubProgressRing && (
              <DailyProgressRing
                done={completedIdsForDate.size}
                total={liveGames.length}
                size={48}
              />
            )}
            {completedIdsForDate.size > 0 && (
              <button
                type="button"
                className="btn btn-sm nyt-share-card-btn"
                onClick={async () => {
                  hapticTap(8);
                  const cardText = buildFullDayShareText({
                    puzzleNum,
                    liveGames: orderedLiveGames,
                    getResultForGame: (gid) =>
                      getResultForDate(gid, effectiveDateKey),
                    shareUrl: getArcadeShareUrl(),
                  });
                  await shareResult(cardText, {
                    onToast,
                    copiedMsg: "Copied Today's Card for WhatsApp!",
                  });
                }}
                title="Share your full-day summary card for all 12 games"
              >
                📤 Today&apos;s Card
              </button>
            )}
            <button
              type="button"
              className="btn btn-sm nyt-share-pill"
              onClick={handleCopyPublicUrl}
            >
              Share
            </button>
          </div>
        </div>

        <div className="nyt-hub-metrics">
          <span className="nyt-metric">
            <strong>{(myRow?.todayPts || 0).toLocaleString()}</strong> Today
          </span>
          {trackedRival && (() => {
            const rivalRow = leaderboard.find(
              (r) => r.playerId === trackedRival.playerId
            );
            const myPts = myRow?.todayPts || 0;
            const rivalPts = rivalRow?.todayPts || 0;
            const diff = myPts - rivalPts;
            const canShowDiff = completedToday > 0;
            return (
              <button
                type="button"
                className={`nyt-metric nyt-metric-btn arc-rival-pill ${
                  canShowDiff
                    ? diff > 0
                      ? "is-ahead"
                      : diff < 0
                        ? "is-behind"
                        : "is-tied"
                    : ""
                }`}
                title={`View ${trackedRival.nickname}'s scorecard (your tracked rival)`}
                onClick={() => {
                  hapticTap(6);
                  setSelectedPlayerCard({
                    playerId: trackedRival.playerId,
                    nickname: rivalRow?.nickname || trackedRival.nickname,
                    club: rivalRow?.club || trackedRival.club || "",
                    isSupporter: Boolean(rivalRow?.isSupporter),
                    initialTab: "today",
                  });
                }}
              >
                ⚔️ vs <strong>{rivalRow?.nickname || trackedRival.nickname}</strong>:{" "}
                {!canShowDiff
                  ? "Play to compare"
                  : diff > 0
                    ? `+${diff} pts`
                    : diff < 0
                      ? `${diff} pts`
                      : "Tied"}
              </button>
            );
          })()}
          <button
            type="button"
            className="nyt-metric nyt-metric-btn"
            title={
              myBestDaily.bestDailyPts > 0
                ? `Best Ever Daily Score: ${myBestDaily.bestDailyPts.toLocaleString()} pts across ${myBestDaily.bestDailyGames} game${myBestDaily.bestDailyGames === 1 ? "" : "s"} (${formatShortDate(myBestDaily.bestDailyDate, todayKey, yesterdayKey)}) — tap for full scorecard`
                : "Play today to set your Best Ever Daily Score"
            }
            onClick={() => {
              if (!playerProfile?.playerId) return;
              hapticTap(6);
              setSelectedPlayerCard({
                playerId: playerProfile.playerId,
                nickname: playerProfile.nickname || "You",
                club: playerProfile.club || "",
                isSupporter: Boolean(playerProfile.isSupporter || vaultUnlocked),
                initialTab: "today",
              });
            }}
          >
            🏆 <strong>{myBestDaily.bestDailyPts.toLocaleString()}</strong> Best
            Day
          </button>
          <span className="nyt-metric">
            <strong>{(myRow?.totalPts || 0).toLocaleString()}</strong> All-Time
          </span>
          <button
            type="button"
            className="nyt-metric nyt-metric-btn"
            title={`Level ${myProg.careerTier.level} (${myProg.careerTier.current.name}) · ${myProg.careerTier.totalXp.toLocaleString()} XP (${myProg.careerTier.xpToNextLevel.toLocaleString()} XP to Lvl ${myProg.careerTier.level + 1}) · ${myProg.unlockedTierCount}/${myProg.totalTierCount} Milestone Tiers — tap to open Trophy Cabinet`}
            onClick={() => {
              if (!playerProfile?.playerId) return;
              hapticTap(6);
              setSelectedPlayerCard({
                playerId: playerProfile.playerId,
                nickname: playerProfile.nickname || "You",
                club: playerProfile.club || "",
                isSupporter: Boolean(playerProfile.isSupporter || vaultUnlocked),
                initialTab: "trophies",
              });
            }}
          >
            {myProg.careerTier.current.icon}{" "}
            <strong>Lvl {myProg.careerTier.level}</strong> ·{" "}
            {myProg.careerTier.current.name}
            {myProg.unlockedTierCount > 0
              ? ` · ${myProg.unlockedTierCount}🎖️`
              : ""}
          </button>
          {!isPublicMode && cardsEnabled && onOpenCardsBinder && (
            <button
              type="button"
              className="nyt-metric nyt-metric-btn"
              style={{
                background: "linear-gradient(135deg, #1d4ed8 0%, #6d28d9 100%)",
                color: "#ffffff",
                borderColor: "rgba(99, 102, 241, 0.55)",
              }}
              title="Open My Collection (Beta) — 2027 AFL Player Cards, Packs & Best 22"
              onClick={() => {
                hapticTap(6);
                onOpenCardsBinder();
              }}
            >
              🃏 <strong>My Collection</strong>{" "}
              <span
                style={{
                  fontSize: 9,
                  fontWeight: 900,
                  padding: "1px 5px",
                  borderRadius: 999,
                  background: "rgba(255,255,255,0.22)",
                  letterSpacing: "0.06em",
                }}
              >
                BETA
              </span>
              {(cardsSummary?.unopenedPacks?.length || 0) > 0 && (
                <span
                  style={{
                    fontSize: 10,
                    fontWeight: 900,
                    padding: "1px 6px",
                    borderRadius: 999,
                    background: "#f59e0b",
                    color: "#111827",
                  }}
                >
                  {cardsSummary.unopenedPacks.length}
                </span>
              )}
            </button>
          )}
          {!isArchiveDay && completedToday < liveGames.length && (
            <button
              type="button"
              className="nyt-metric nyt-metric-btn arc-gauntlet-hub-btn"
              title={
                gauntlet.bestSec
                  ? `Play all ${liveGames.length} puzzles back-to-back on a live stopwatch · Fastest Sweep PB: ${formatGauntletClock(gauntlet.bestSec)}`
                  : `Play all ${liveGames.length} puzzles back-to-back on a live stopwatch`
              }
              onClick={startGauntlet}
            >
              ⚡ <strong>Gauntlet</strong>
              {gauntlet.bestSec > 0 && (
                <small style={{ opacity: 0.85, fontWeight: 800 }}>
                  PB {formatGauntletClock(gauntlet.bestSec)}
                </small>
              )}
            </button>
          )}
          {!isArchiveDay && (myRow?.todayPts || 0) > 0 && (
            <button
              type="button"
              className="nyt-metric nyt-metric-btn arc-challenge-hub-btn"
              title="Send a Head-to-Head link challenging a mate to beat your daily total"
              onClick={() => {
                hapticTap(7);
                shareChallengeLink({
                  gameId: "day",
                  gameName: "Footy Daily Arcade",
                  score: myRow?.todayPts || 0,
                  from: playerProfile?.nickname || "Your mate",
                  onToast,
                });
              }}
            >
              ⚔️ <strong>Challenge Mate</strong>
            </button>
          )}
          {onOpenSync && (
            <button
              type="button"
              className="nyt-metric nyt-metric-btn"
              title="Sync your account & progress across mobile and desktop"
              onClick={() => {
                hapticTap(6);
                onOpenSync();
              }}
            >
              🔄 <strong>Sync</strong>
            </button>
          )}
          {!isArchiveDay && (
            <span className="nyt-metric nyt-metric-cd">
              <MidnightCountdown prefix="Next puzzles in" compact />
            </span>
          )}
        </div>

        {/* Compact Past Days Archive Strip */}
        <div id="arc-archive-strip" className="nyt-archive-strip">
          <div className="arc-archive-chips">
            {recentDates.slice(0, 7).map((dk) => {
              const isToday = dk === todayKey;
              const isSelected = dk === effectiveDateKey;
              const locked = !isToday && !hasVault;
              const doneCnt = countCompletedOnDate(dk);
              return (
                <button
                  key={dk}
                  type="button"
                  className={`arc-day-chip ${isSelected ? "active" : ""} ${
                    locked ? "is-locked" : ""
                  }`}
                  onClick={() => handleSelectDate(dk)}
                >
                  <span className="arc-day-lbl">
                    {formatShortDate(dk, todayKey, yesterdayKey)}
                  </span>
                  <span className="arc-day-sub">
                    {locked
                      ? "🔒 $5"
                      : `${doneCnt}/${liveGames.length}${doneCnt === liveGames.length ? " ✓" : ""}`}
                  </span>
                </button>
              );
            })}
            <button
              type="button"
              className="arc-day-chip"
              onClick={() => {
                if (!hasVault) {
                  handleRequireVault("archive");
                  return;
                }
                hapticTap(6);
                setArchivePickerOpen((v) => !v);
              }}
            >
              <span className="arc-day-lbl">
                {archivePickerOpen ? "Hide" : "Archive"}
              </span>
              <span className="arc-day-sub">
                {hasVault ? "45 Days 📅" : "🔒 45 Days"}
              </span>
            </button>
          </div>

          {hasVault && archivePickerOpen && (
            <div className="arc-calendar-grid">
              {recentDates.map((dk) => {
                const isSelected = dk === effectiveDateKey;
                const doneCnt = countCompletedOnDate(dk);
                return (
                  <button
                    key={dk}
                    type="button"
                    className={`arc-cal-cell ${isSelected ? "active" : ""} ${
                      doneCnt > 0 ? "has-done" : ""
                    }`}
                    onClick={() => handleSelectDate(dk)}
                  >
                    <strong>{formatShortDate(dk, todayKey, yesterdayKey)}</strong>
                    <span>
                      #{getPuzzleNumber(dk)} · {doneCnt}/{liveGames.length}
                    </span>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {isArchiveDay && (
        <div className="arc-archive-banner">
          <span>
            📅 Viewing <strong>Archive Puzzle #{puzzleNum} ({effectiveDateKey})</strong>
            . Pick any game below to play this past day!
          </span>
          <button
            type="button"
            className="btn btn-sm btn-p"
            onClick={() => handleSelectDate(todayKey)}
          >
            Return to Today
          </button>
        </div>
      )}

      {/* Featured Game of the Day Hero Card */}
      {featuredGame && (
        <ArcadeFeaturedHero
          game={featuredGame}
          puzzleNum={puzzleNum}
          doneToday={Boolean(featuredResult)}
          todayResult={featuredResult}
          kickerLabel={featuredKicker}
          isArchiveDay={isArchiveDay}
          onSelect={openGame}
        />
      )}

      {/* Prioritised Favourites Section (when user has starred games) */}
      {favoriteGames.length > 0 && (
        <ArcadeCategoryCarousel
          title="★ Your Favourites"
          subtitle={`${favoriteGames.length} pinned · tap ★ on any tile to edit`}
          items={sortIncompleteFirst(favoriteGames)}
          renderCard={(g) => renderGameCard(g, "fav-")}
        />
      )}

      {/* Categorised Game Sections: Stat & Number Challenges → Player Detective → Brownlow Vote Games */}
      {ARCADE_CATEGORIES.map((cat, idx) => {
        const catGames = sortIncompleteFirst(
          orderedLiveGames.filter((g) => g.subCat === cat.id)
        );
        return (
          <ArcadeCategoryCarousel
            key={cat.id}
            title={cat.label}
            subtitle={cat.desc}
            items={catGames}
            renderCard={(g) => renderGameCard(g)}
            marginTop={idx > 0 || favoriteGames.length > 0 ? 26 : 0}
          />
        );
      })}

      {/* Live Arcade Leaderboard (Overall + Per-Game Sub-Leaderboards) */}
      <div id="arc-leaderboard" className="card arc-lb-card">
        <div className="pm-sec-head" style={{ marginBottom: 10 }}>
          <div>
            <strong style={{ fontSize: 15 }}>
              {boardGameFilter === "all"
                ? effectiveScope === "crew"
                  ? "Brownlow Crew Arcade Leaderboard"
                  : "Footy Daily Arcade Leaderboard"
                : (() => {
                    const gm = orderedLiveGames.find(
                      (g) => g.id === boardGameFilter
                    );
                    return gm
                      ? `${gm.icon} ${gm.name} Leaderboard`
                      : "Arcade Leaderboard";
                  })()}
            </strong>
            <div className="sub" style={{ fontSize: 11.5 }}>
              Tap any player for their scorecard · Today&apos;s points stay
              locked (&#128274;) until you play
            </div>
          </div>
          {!isPublicMode ? (
            <div className="seg">
              <button
                type="button"
                className={boardScope === "crew" ? "active" : ""}
                onClick={() => setBoardScope("crew")}
              >
                Crew
              </button>
              <button
                type="button"
                className={boardScope === "public" ? "active" : ""}
                onClick={() => setBoardScope("public")}
              >
                Public
              </button>
            </div>
          ) : (
            <span className="pill p-info">
              {leaderboard.length} Player{leaderboard.length === 1 ? "" : "s"}
            </span>
          )}
        </div>

        {/* Game Filter Pills */}
        <div
          className="arc-lb-filter-bar"
          role="tablist"
          aria-label="Filter leaderboard by game"
        >
          <button
            type="button"
            role="tab"
            aria-selected={boardGameFilter === "all"}
            className={`arc-lb-filter-pill ${boardGameFilter === "all" ? "active" : ""}`}
            onClick={() => {
              hapticTap(5);
              setBoardGameFilter("all");
            }}
          >
            🏆 Overall
          </button>
          {orderedLiveGames.map((g) => (
            <button
              key={g.id}
              type="button"
              role="tab"
              aria-selected={boardGameFilter === g.id}
              className={`arc-lb-filter-pill ${boardGameFilter === g.id ? "active" : ""}`}
              onClick={() => {
                hapticTap(5);
                setBoardGameFilter(g.id);
              }}
            >
              {g.icon} {g.short}
            </button>
          ))}
        </div>

        <ArcadeSubLeaderboard
          controlledClubFilter={boardClubFilter}
          onClubFilterChange={setBoardClubFilter}
          trackedRivalId={trackedRival?.playerId || ""}
            cardsFlairByPlayer={cardsFlairByPlayer}
          key={`hub-${boardGameFilter}`}
          gameMeta={
            boardGameFilter === "all"
              ? null
              : orderedLiveGames.find((g) => g.id === boardGameFilter) || null
          }
          arcadeRows={arcadeRows}
          todayKey={todayKey}
          playerProfile={playerProfile}
          effectiveScope={effectiveScope}
          boardScope={boardScope}
          isPublicMode={isPublicMode}
          iFinishedToday={
            boardGameFilter === "all"
              ? completedToday > 0
              : Boolean(myStatsByGame[boardGameFilter]?.todayResult)
          }
          myStatsByGame={myStatsByGame}
          completedTodayCount={completedToday}
          collapsible={false}
          onPlayGame={openGame}
          onSelectPlayer={setSelectedPlayerCard}
        />
      </div>

      {/* Bottom Supporter Status Strip (moved to bottom for subscribed customers) */}
      {isPublicMode && hasVault && (
        <div className="nyt-promo-bar is-unlocked">
          <div className="nyt-promo-left">
            <span className="nyt-promo-ico" aria-hidden="true">
              ☕
            </span>
            <span style={{ fontSize: 12.5 }}>
              <strong>Archive Pass Active</strong> — 45-Day Past Archive &amp;
              Unlimited Practice unlocked.
            </span>
          </div>
          <a
            href={BMC_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="nyt-promo-link"
          >
            Support again ↗
          </a>
        </div>
      )}

      {vaultModal}
      {howToModal}
      {playerCardModal}
      {achievementToast}
    </section>
  );
}
