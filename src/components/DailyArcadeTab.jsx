import { Suspense, lazy, useMemo, useState } from "react";
import {
  ARCADE_GAMES,
  buildTodayMapForGame,
  calcLeaderboardFromRows,
  calcUserStatsFromRows,
  getMelbourneDateKey,
  getPuzzleNumber,
  getRecentDateKeys,
} from "../lib/arcadeEngine";
import {
  BMC_URL,
  getArcadeShareUrl,
  readArchiveResults,
  saveArchiveResult,
} from "../lib/arcadeService";
import { hapticTap } from "../lib/haptics";
import { ClubBadge } from "./ClubBadge";
import {
  ArcadeArenaStage,
  ArcadeThemedCard,
} from "./arcade/ArcadeArenaTheme";
import { ArcadeSubLeaderboard } from "./arcade/ArcadeSubLeaderboard";
import { VaultUnlockModal } from "./arcade/VaultUnlockModal";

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

export function DailyArcadeTab({
  playerProfile,
  arcadeRows = [],
  isPublicMode = false,
  vaultUnlocked = false,
  onVaultUnlocked,
  onSaveArcadeResult,
  onOpenPlayer,
  onToast,
}) {
  const [activeGameId, setActiveGameId] = useState(null);
  const [boardScope, setBoardScope] = useState(isPublicMode ? "public" : "crew");
  const [boardGameFilter, setBoardGameFilter] = useState("all");
  const [todayKey] = useState(() => getMelbourneDateKey());
  const [selectedDateKey, setSelectedDateKey] = useState(() =>
    getMelbourneDateKey()
  );
  const [archiveMap, setArchiveMap] = useState(() => readArchiveResults());
  const [archivePickerOpen, setArchivePickerOpen] = useState(false);
  const [vaultModalReason, setVaultModalReason] = useState(null);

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
  const aflGames = useMemo(
    () => ARCADE_GAMES.filter((g) => g.cat === "AFL Stats"),
    []
  );
  const brownlowGames = useMemo(
    () => ARCADE_GAMES.filter((g) => g.cat === "Brownlow Votes"),
    []
  );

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

  const handleCompleteForSelectedDate = async (gameId, result) => {
    if (isArchiveDay) {
      // Save Archive completions separately so Daily Leaderboard & streaks stay 100% fair
      const next = saveArchiveResult(gameId, effectiveDateKey, result);
      setArchiveMap(next);
      onToast?.(`Archive saved (${result.summary} · ${result.score} pts)`);
      return;
    }
    if (!playerProfile?.playerId || !onSaveArcadeResult) return;
    await onSaveArcadeResult(playerProfile, gameId, todayKey, result);
  };

  const handleCopyPublicUrl = async () => {
    const url = getArcadeShareUrl();
    try {
      await navigator.clipboard.writeText(url);
      onToast?.(`Copied link: ${url}`);
    } catch {
      onToast?.("Could not access clipboard");
    }
  };

  const selectedDateIdx = recentDates.indexOf(effectiveDateKey);
  const olderDateKey =
    selectedDateIdx >= 0 && selectedDateIdx < recentDates.length - 1
      ? recentDates[selectedDateIdx + 1]
      : null;
  const newerDateKey =
    selectedDateIdx > 0 ? recentDates[selectedDateIdx - 1] : null;

  const vaultModal = vaultModalReason ? (
    <VaultUnlockModal
      reason={vaultModalReason}
      onUnlocked={handleUnlocked}
      onClose={() => setVaultModalReason(null)}
    />
  ) : null;

  if (activeGameId) {
    const meta = ARCADE_GAMES.find((g) => g.id === activeGameId);
    const activeDayResult = getResultForDate(activeGameId, effectiveDateKey);
    const crewTodayMap = buildTodayMapForGame(
      arcadeRows,
      activeGameId,
      effectiveDateKey,
      effectiveScope
    );
    const gameInstanceKey = `${activeGameId}-${effectiveDateKey}`;

    return (
      <section className="tab-pane">
        <div className="arc-topbar">
          <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => {
                hapticTap(6);
                setActiveGameId(null);
              }}
            >
              &larr; All Games
            </button>
            <div className="arc-date-nav">
              <button
                type="button"
                className="btn btn-sm"
                disabled={!olderDateKey}
                onClick={() => olderDateKey && handleSelectDate(olderDateKey)}
                title={
                  hasVault
                    ? "Play previous day's puzzle"
                    : "Unlock Past Days Archive (☕)"
                }
              >
                ◀ Prev {!hasVault ? "☕" : ""}
              </button>
              <span className={`arc-date-pill ${isArchiveDay ? "is-archive" : ""}`}>
                {isArchiveDay ? "📅 " : ""}
                {formatShortDate(effectiveDateKey, todayKey, yesterdayKey)}
              </span>
              {newerDateKey && (
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={() => handleSelectDate(newerDateKey)}
                >
                  Next ▶
                </button>
              )}
              {isArchiveDay && (
                <button
                  type="button"
                  className="btn btn-sm btn-p"
                  onClick={() => handleSelectDate(todayKey)}
                >
                  Today
                </button>
              )}
            </div>
          </div>

          <div className="seg arc-quick-pills">
            {liveGames.map((g) => {
              const done = Boolean(getResultForDate(g.id, effectiveDateKey));
              return (
                <button
                  key={g.id}
                  type="button"
                  className={activeGameId === g.id ? "active" : ""}
                  onClick={() => {
                    hapticTap(6);
                    setActiveGameId(g.id);
                  }}
                >
                  {g.icon} {g.short} {done ? "✓" : ""}
                </button>
              );
            })}
          </div>
        </div>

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

        <ArcadeArenaStage
          gameMeta={meta}
          puzzleNum={puzzleNum}
          todayKey={effectiveDateKey}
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
                dateKey={effectiveDateKey}
                todayResult={activeDayResult}
                crewTodayMap={crewTodayMap}
                onCompleteDaily={handleCompleteForSelectedDate}
                onOpenPlayer={isPublicMode ? undefined : onOpenPlayer}
                vaultUnlocked={hasVault}
                onRequireVault={handleRequireVault}
                onToast={onToast}
              />
            )}
            {activeGameId === "top10" && (
              <Top10BlitzGame
                key={gameInstanceKey}
                currentSeat={playerName}
                dateKey={effectiveDateKey}
                todayResult={activeDayResult}
                crewTodayMap={crewTodayMap}
                onCompleteDaily={handleCompleteForSelectedDate}
                onOpenPlayer={isPublicMode ? undefined : onOpenPlayer}
                vaultUnlocked={hasVault}
                onRequireVault={handleRequireVault}
                onToast={onToast}
              />
            )}
            {activeGameId === "grid" && (
              <FootyGridGame
                key={gameInstanceKey}
                currentSeat={playerName}
                dateKey={effectiveDateKey}
                todayResult={activeDayResult}
                crewTodayMap={crewTodayMap}
                onCompleteDaily={handleCompleteForSelectedDate}
                vaultUnlocked={hasVault}
                onRequireVault={handleRequireVault}
                onToast={onToast}
              />
            )}
            {activeGameId === "higherlower" && (
              <HigherLowerGame
                key={`hl-afl-${effectiveDateKey}`}
                currentSeat={playerName}
                dateKey={effectiveDateKey}
                todayResult={activeDayResult}
                crewTodayMap={crewTodayMap}
                onCompleteDaily={handleCompleteForSelectedDate}
                vaultUnlocked={hasVault}
                onRequireVault={handleRequireVault}
                onToast={onToast}
              />
            )}
            {activeGameId === "careerpath" && (
              <CareerPathGame
                key={gameInstanceKey}
                currentSeat={playerName}
                dateKey={effectiveDateKey}
                todayResult={activeDayResult}
                crewTodayMap={crewTodayMap}
                onCompleteDaily={handleCompleteForSelectedDate}
                onOpenPlayer={isPublicMode ? undefined : onOpenPlayer}
                vaultUnlocked={hasVault}
                onRequireVault={handleRequireVault}
                onToast={onToast}
              />
            )}
            {activeGameId === "blindbox" && (
              <BlindBoxScoreGame
                key={gameInstanceKey}
                currentSeat={playerName}
                dateKey={effectiveDateKey}
                todayResult={activeDayResult}
                crewTodayMap={crewTodayMap}
                onCompleteDaily={handleCompleteForSelectedDate}
                onOpenPlayer={isPublicMode ? undefined : onOpenPlayer}
                vaultUnlocked={hasVault}
                onRequireVault={handleRequireVault}
                onToast={onToast}
              />
            )}
            {activeGameId === "umpireseye" && (
              <UmpiresEyeGame
                key={gameInstanceKey}
                currentSeat={playerName}
                dateKey={effectiveDateKey}
                todayResult={activeDayResult}
                crewTodayMap={crewTodayMap}
                onCompleteDaily={handleCompleteForSelectedDate}
                onOpenPlayer={isPublicMode ? undefined : onOpenPlayer}
                vaultUnlocked={hasVault}
                onRequireVault={handleRequireVault}
                onToast={onToast}
              />
            )}
            {activeGameId === "blind3v" && (
              <Blind3vGame
                key={gameInstanceKey}
                currentSeat={playerName}
                dateKey={effectiveDateKey}
                todayResult={activeDayResult}
                crewTodayMap={crewTodayMap}
                onCompleteDaily={handleCompleteForSelectedDate}
                onOpenPlayer={isPublicMode ? undefined : onOpenPlayer}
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
                dateKey={effectiveDateKey}
                todayResult={activeDayResult}
                crewTodayMap={crewTodayMap}
                onCompleteDaily={handleCompleteForSelectedDate}
                vaultUnlocked={hasVault}
                onRequireVault={handleRequireVault}
                onToast={onToast}
              />
            )}
            {activeGameId === "stattarget" && (
              <StatTargetGame
                key={gameInstanceKey}
                currentSeat={playerName}
                dateKey={effectiveDateKey}
                todayResult={activeDayResult}
                crewTodayMap={crewTodayMap}
                onCompleteDaily={handleCompleteForSelectedDate}
                onOpenPlayer={isPublicMode ? undefined : onOpenPlayer}
                vaultUnlocked={hasVault}
                onRequireVault={handleRequireVault}
                onToast={onToast}
              />
            )}
            {activeGameId === "teammatechain" && (
              <TeammateChainGame
                key={gameInstanceKey}
                currentSeat={playerName}
                dateKey={effectiveDateKey}
                todayResult={activeDayResult}
                crewTodayMap={crewTodayMap}
                onCompleteDaily={handleCompleteForSelectedDate}
                onOpenPlayer={isPublicMode ? undefined : onOpenPlayer}
                vaultUnlocked={hasVault}
                onRequireVault={handleRequireVault}
                onToast={onToast}
              />
            )}
            {activeGameId === "statladder" && (
              <StatLadderGame
                key={gameInstanceKey}
                currentSeat={playerName}
                dateKey={effectiveDateKey}
                todayResult={activeDayResult}
                crewTodayMap={crewTodayMap}
                onCompleteDaily={handleCompleteForSelectedDate}
                onOpenPlayer={isPublicMode ? undefined : onOpenPlayer}
                vaultUnlocked={hasVault}
                onRequireVault={handleRequireVault}
                onToast={onToast}
              />
            )}
          </Suspense>
        </ArcadeArenaStage>

        {meta && (
          <ArcadeSubLeaderboard
            key={meta.id}
            gameMeta={meta}
            arcadeRows={arcadeRows}
            todayKey={todayKey}
            playerProfile={playerProfile}
            effectiveScope={effectiveScope}
            boardScope={boardScope}
            onChangeScope={setBoardScope}
            isPublicMode={isPublicMode}
            iFinishedToday={Boolean(myStatsByGame[meta.id]?.todayResult)}
            collapsible
          />
        )}

        {vaultModal}
      </section>
    );
  }

  const renderGameCard = (g) => {
    const st = myStatsByGame[g.id];
    const dayRes = getResultForDate(g.id, effectiveDateKey);
    const doneForDay = Boolean(dayRes);
    return (
      <ArcadeThemedCard
        key={g.id}
        game={g}
        doneToday={doneForDay}
        todayResult={dayRes}
      >
        <div className="arc-kicker">
          GAME #{g.num} · {g.cat.toUpperCase()}
        </div>
        <h4 className="arc-gc-title">{g.name}</h4>
        <p className="sub arc-gc-desc">{g.tagline}</p>

        <div className="arc-gc-stats">
          <span>
            Played <strong>{st.played}</strong>
          </span>
          <span>
            Win <strong>{st.winPct}%</strong>
          </span>
          <span>
            Streak <strong>&#128293;{st.curStreak}</strong>
          </span>
          <span>
            Avg <strong>{st.avgScore}</strong>
          </span>
        </div>

        <button
          type="button"
          className={`btn btn-sm ${doneForDay ? "" : "btn-p"}`}
          style={{ width: "100%", marginTop: "auto" }}
          onClick={() => {
            hapticTap(8);
            setActiveGameId(g.id);
          }}
        >
          {doneForDay
            ? hasVault
              ? "View Result / Practice →"
              : "View Today's Result →"
            : isArchiveDay
              ? `Play Archive ${g.short} →`
              : `Play ${g.short} →`}
        </button>
      </ArcadeThemedCard>
    );
  };

  return (
    <section className="tab-pane arc-hub">
      {/* Broadcast Hero */}
      <div className="bc-hero">
        <div className="bc-hero-main">
          <div className="bc-kicker">
            {isArchiveDay
              ? `ARCHIVE PUZZLE #${puzzleNum} · ${effectiveDateKey}`
              : `DAILY PUZZLE #${puzzleNum} · ${todayKey} (MELBOURNE TIME)`}
          </div>
          <h2 className="bc-hero-title">
            FOOTY DAILY <span>ARCADE</span>
          </h2>
          <p className="bc-hero-sub">
            {isPublicMode
              ? "12 fresh Aussie Rules stat & medal-vote puzzles every day. Build streaks, test your footy brain & climb the live leaderboard."
              : "Same 12 daily puzzles shared live with Footy Daily Arcade. Build streaks and climb the Crew or Public ladder."}
          </p>
          <div className="bc-hero-stats">
            <span className="bc-stat is-gold">
              <strong>
                {completedToday}/{liveGames.length}
              </strong>{" "}
              Played Today
            </span>
            <span className="bc-stat">
              <strong>{myRow?.totalPts || 0}</strong> All-Time Pts
            </span>
            <span className="bc-stat">
              &#128293; <strong>{myRow?.maxStreak || 0}</strong> Best Streak
            </span>
            <span className="bc-stat">
              <strong>{myRow?.winPct || 0}%</strong> Win Rate
            </span>
            <button
              type="button"
              className="btn btn-sm"
              style={{ marginLeft: "auto" }}
              onClick={handleCopyPublicUrl}
            >
              &#128279; Share Footy Daily Arcade
            </button>
          </div>
        </div>
      </div>

      {/* 📅 Past Days Archive Bar */}
      <div className="card arc-archive-bar">
        <div className="arc-archive-head">
          <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
            <strong style={{ fontSize: 13.5 }}>📅 Daily &amp; Past Days Archive</strong>
            {hasVault ? (
              <span className="pill p-ok">☕ Vault Unlocked</span>
            ) : (
              <button
                type="button"
                className="arc-unlock-chip"
                onClick={() => handleRequireVault("archive")}
              >
                ☕ Unlock Past Days &amp; Practice →
              </button>
            )}
          </div>
          <button
            type="button"
            className="btn btn-sm"
            onClick={() => {
              if (!hasVault) {
                handleRequireVault("archive");
                return;
              }
              hapticTap(6);
              setArchivePickerOpen((v) => !v);
            }}
          >
            {archivePickerOpen
              ? "Hide Calendar"
              : hasVault
                ? "Browse 45 Days 📅"
                : "45-Day Archive 🔒"}
          </button>
        </div>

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
                    ? "☕ Vault"
                    : `${doneCnt}/${liveGames.length}${doneCnt === liveGames.length ? " ✓" : ""}`}
                </span>
              </button>
            );
          })}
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

      {/* Section 1: General AFL Stat Games */}
      <div className="arc-section-head">
        <h3>General AFL Stat Games</h3>
        <span className="sub" style={{ fontSize: 12 }}>
          Pure AFL career, season &amp; match stats (2000–2026)
        </span>
      </div>

      <div className="arc-card-grid">{aflGames.map(renderGameCard)}</div>

      {/* Section 2: Pure Brownlow Vote Games */}
      <div className="arc-section-head" style={{ marginTop: 18 }}>
        <h3>Pure Brownlow Vote Games</h3>
        <span className="sub" style={{ fontSize: 12 }}>
          Strictly official AFL umpires&apos; 3-2-1 Brownlow votes
        </span>
      </div>

      <div className="arc-card-grid">{brownlowGames.map(renderGameCard)}</div>

      {/* Live Arcade Leaderboard (Overall + Per-Game Sub-Leaderboards) */}
      <div className="card" style={{ marginTop: 18, padding: 14 }}>
        <div className="pm-sec-head" style={{ marginBottom: 10 }}>
          <div>
            <strong style={{ fontSize: 15 }}>
              {boardGameFilter === "all"
                ? effectiveScope === "crew"
                  ? "Brownlow Crew Arcade Leaderboard"
                  : "Public Footy Arcade Leaderboard"
                : (() => {
                    const gm = liveGames.find((g) => g.id === boardGameFilter);
                    return gm
                      ? `${gm.icon} ${gm.name} — ${
                          effectiveScope === "crew" ? "Crew" : "Public"
                        } Leaderboard`
                      : "Arcade Leaderboard";
                  })()}
            </strong>
            <div className="sub" style={{ fontSize: 11.5 }}>
              Today&apos;s scores stay locked (&#128274;) until you finish your own attempt
            </div>
          </div>
          {!isPublicMode ? (
            <div className="seg">
              <button
                type="button"
                className={boardScope === "crew" ? "active" : ""}
                onClick={() => setBoardScope("crew")}
              >
                Brownlow Crew
              </button>
              <button
                type="button"
                className={boardScope === "public" ? "active" : ""}
                onClick={() => setBoardScope("public")}
              >
                Everyone (Public)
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
            🏆 Overall (All {liveGames.length})
          </button>
          {liveGames.map((g) => (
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

        {boardGameFilter !== "all" ? (
          (() => {
            const gm = liveGames.find((g) => g.id === boardGameFilter);
            if (!gm) return null;
            return (
              <ArcadeSubLeaderboard
                key={`hub-${gm.id}`}
                gameMeta={gm}
                arcadeRows={arcadeRows}
                todayKey={todayKey}
                playerProfile={playerProfile}
                effectiveScope={effectiveScope}
                boardScope={boardScope}
                isPublicMode={isPublicMode}
                iFinishedToday={Boolean(myStatsByGame[gm.id]?.todayResult)}
                collapsible={false}
                onPlayGame={(gid) => setActiveGameId(gid)}
              />
            );
          })()
        ) : (
          <div style={{ overflowX: "auto" }}>
            <table className="tbl">
              <thead>
                <tr>
                  <th>#</th>
                  <th>Player</th>
                  <th className="r">All-Time Pts</th>
                  <th className="r">Played</th>
                  <th className="r">Win %</th>
                  <th className="r">Streak</th>
                  <th>Today ({todayKey.slice(5)})</th>
                </tr>
              </thead>
              <tbody>
                {leaderboard.slice(0, 50).map((row, idx) => {
                  const isMe = row.playerId === playerId;
                  return (
                    <tr key={row.playerId} className={isMe ? "is-me-row" : ""}>
                      <td className="num">{idx + 1}</td>
                      <td>
                        <div className="player-cell">
                          {row.club && <ClubBadge code={row.club} showCode={false} />}
                          <strong>{row.nickname}</strong>
                          {row.isSupporter && (
                            <span
                              className="arc-sup-badge"
                              title="Footy Daily Arcade Supporter"
                            >
                              ☕
                            </span>
                          )}
                          {isMe && (
                            <span className="reveal-me-tag" style={{ marginLeft: 4 }}>
                              You
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="r">
                        <strong>{row.totalPts}</strong>
                      </td>
                      <td className="r num">{row.totalPlayed}</td>
                      <td className="r num">{row.winPct}%</td>
                      <td className="r num">
                        {row.maxStreak > 0 ? `🔥${row.maxStreak}` : "—"}
                      </td>
                      <td>
                        <div className="arc-lb-today">
                          {liveGames.map((g) => {
                            const res = row.byGame[g.id]?.todayResult;
                            const iFinished = Boolean(
                              myStatsByGame[g.id]?.todayResult
                            );
                            if (!res) {
                              return (
                                <span
                                  key={g.id}
                                  className="arc-lb-pill is-pending"
                                  title={`${row.nickname} hasn't played ${g.name} today`}
                                >
                                  {g.icon} —
                                </span>
                              );
                            }
                            if (!iFinished && !isMe) {
                              return (
                                <span
                                  key={g.id}
                                  className="arc-lb-pill is-locked"
                                  title={`Play today's ${g.name} to reveal ${row.nickname}'s score`}
                                >
                                  {g.icon} &#128274;
                                </span>
                              );
                            }
                            return (
                              <span
                                key={g.id}
                                className={`arc-lb-pill ${
                                  res.won ? "is-won" : "is-lost"
                                }`}
                                title={`${row.nickname}: ${res.summary} (${res.score} pts)`}
                              >
                                {g.icon} {res.summary}
                              </span>
                            );
                          })}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Buy Me a Coffee Support Footer (Public Mode) */}
      {isPublicMode && (
        <div className="card arc-bmc-footer">
          {hasVault ? (
            <div className="arc-bmc-row">
              <div>
                <strong>☕ Supporter Vault Active</strong>
                <div className="sub" style={{ fontSize: 12 }}>
                  Thank you for supporting Footy Daily Arcade! Enjoy unlimited
                  Past Days Archive &amp; Practice Mode.
                </div>
              </div>
              <a
                href={BMC_URL}
                target="_blank"
                rel="noopener noreferrer"
                className="btn btn-sm"
              >
                Buy Another Coffee ☕
              </a>
            </div>
          ) : (
            <div className="arc-bmc-row">
              <div>
                <strong>☕ Enjoying Footy Daily Arcade?</strong>
                <div className="sub" style={{ fontSize: 12 }}>
                  Grab the $5 one-off Vault Pass to unlock the 45-Day Past
                  Archive, Unlimited Practice Mode &amp; a Gold Supporter badge.
                </div>
              </div>
              <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                <button
                  type="button"
                  className="btn btn-sm vault-bmc-btn-sm"
                  onClick={() => handleRequireVault("vault")}
                >
                  Unlock Vault ($5) ☕
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {vaultModal}
    </section>
  );
}
