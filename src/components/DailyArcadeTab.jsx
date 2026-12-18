import { Suspense, lazy, useMemo, useState } from "react";
import {
  ARCADE_GAMES,
  buildTodayMapForGame,
  calcLeaderboardFromRows,
  calcUserStatsFromRows,
  getMelbourneDateKey,
  getPuzzleNumber,
} from "../lib/arcadeEngine";
import { getArcadeShareUrl } from "../lib/arcadeService";
import { hapticTap } from "../lib/haptics";
import { ClubBadge } from "./ClubBadge";
import { ArcadeSubLeaderboard } from "./arcade/ArcadeSubLeaderboard";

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

export function DailyArcadeTab({
  playerProfile,
  arcadeRows = [],
  isPublicMode = false,
  onSaveArcadeResult,
  onOpenPlayer,
  onToast,
}) {
  const [activeGameId, setActiveGameId] = useState(null);
  const [boardScope, setBoardScope] = useState(isPublicMode ? "public" : "crew");
  const [boardGameFilter, setBoardGameFilter] = useState("all");
  const [todayKey] = useState(() => getMelbourneDateKey());
  const puzzleNum = getPuzzleNumber(todayKey);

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

  const handleCompleteDaily = async (gameId, result) => {
    if (!playerProfile?.playerId || !onSaveArcadeResult) return;
    await onSaveArcadeResult(playerProfile, gameId, todayKey, result);
  };

  const handleCopyPublicUrl = async () => {
    const url = getArcadeShareUrl();
    try {
      await navigator.clipboard.writeText(url);
      onToast?.(`Copied public Arcade link (${url})`);
    } catch {
      onToast?.("Could not access clipboard");
    }
  };

  if (activeGameId) {
    const meta = ARCADE_GAMES.find((g) => g.id === activeGameId);
    const todayResult = myStatsByGame[activeGameId]?.todayResult || null;
    const crewTodayMap = buildTodayMapForGame(
      arcadeRows,
      activeGameId,
      todayKey,
      effectiveScope
    );

    return (
      <section className="tab-pane">
        <div className="arc-topbar">
          <button
            type="button"
            className="btn btn-sm"
            onClick={() => {
              hapticTap(6);
              setActiveGameId(null);
            }}
          >
            &larr; All Daily Games
          </button>
          <div className="seg arc-quick-pills">
            {liveGames.map((g) => {
              const done = Boolean(myStatsByGame[g.id]?.todayResult);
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

        <Suspense
          fallback={
            <div className="card" style={{ padding: 20 }}>
              <span className="sub">Loading {meta?.name || "game"}...</span>
            </div>
          }
        >
          {activeGameId === "footydle" && (
            <FootydleGame
              currentSeat={playerName}
              dateKey={todayKey}
              todayResult={todayResult}
              crewTodayMap={crewTodayMap}
              onCompleteDaily={handleCompleteDaily}
              onOpenPlayer={isPublicMode ? undefined : onOpenPlayer}
              onToast={onToast}
            />
          )}
          {activeGameId === "top10" && (
            <Top10BlitzGame
              currentSeat={playerName}
              dateKey={todayKey}
              todayResult={todayResult}
              crewTodayMap={crewTodayMap}
              onCompleteDaily={handleCompleteDaily}
              onOpenPlayer={isPublicMode ? undefined : onOpenPlayer}
              onToast={onToast}
            />
          )}
          {activeGameId === "grid" && (
            <FootyGridGame
              currentSeat={playerName}
              dateKey={todayKey}
              todayResult={todayResult}
              crewTodayMap={crewTodayMap}
              onCompleteDaily={handleCompleteDaily}
              onToast={onToast}
            />
          )}
          {activeGameId === "higherlower" && (
            <HigherLowerGame
              key="hl-afl"
              currentSeat={playerName}
              dateKey={todayKey}
              todayResult={todayResult}
              crewTodayMap={crewTodayMap}
              onCompleteDaily={handleCompleteDaily}
              onToast={onToast}
            />
          )}
          {activeGameId === "careerpath" && (
            <CareerPathGame
              currentSeat={playerName}
              dateKey={todayKey}
              todayResult={todayResult}
              crewTodayMap={crewTodayMap}
              onCompleteDaily={handleCompleteDaily}
              onOpenPlayer={isPublicMode ? undefined : onOpenPlayer}
              onToast={onToast}
            />
          )}
          {activeGameId === "blindbox" && (
            <BlindBoxScoreGame
              currentSeat={playerName}
              dateKey={todayKey}
              todayResult={todayResult}
              crewTodayMap={crewTodayMap}
              onCompleteDaily={handleCompleteDaily}
              onOpenPlayer={isPublicMode ? undefined : onOpenPlayer}
              onToast={onToast}
            />
          )}
          {activeGameId === "umpireseye" && (
            <UmpiresEyeGame
              currentSeat={playerName}
              dateKey={todayKey}
              todayResult={todayResult}
              crewTodayMap={crewTodayMap}
              onCompleteDaily={handleCompleteDaily}
              onOpenPlayer={isPublicMode ? undefined : onOpenPlayer}
              onToast={onToast}
            />
          )}
          {activeGameId === "blind3v" && (
            <Blind3vGame
              currentSeat={playerName}
              dateKey={todayKey}
              todayResult={todayResult}
              crewTodayMap={crewTodayMap}
              onCompleteDaily={handleCompleteDaily}
              onOpenPlayer={isPublicMode ? undefined : onOpenPlayer}
              onToast={onToast}
            />
          )}
          {activeGameId === "brownlowhilo" && (
            <HigherLowerGame
              key="hl-brownlow"
              gameId="brownlowhilo"
              gameNum={9}
              title="Brownlow Votes Hi/Lo"
              icon="🥇"
              subtitle="10 official AFL Brownlow vote head-to-heads (career totals, seasons & 3v BOG games)."
              seedSalt="bvhilo_v1"
              loadCards={loadBrownlowHiLoCards}
              currentSeat={playerName}
              dateKey={todayKey}
              todayResult={todayResult}
              crewTodayMap={crewTodayMap}
              onCompleteDaily={handleCompleteDaily}
              onToast={onToast}
            />
          )}
          {activeGameId === "stattarget" && (
            <StatTargetGame
              currentSeat={playerName}
              dateKey={todayKey}
              todayResult={todayResult}
              crewTodayMap={crewTodayMap}
              onCompleteDaily={handleCompleteDaily}
              onOpenPlayer={isPublicMode ? undefined : onOpenPlayer}
              onToast={onToast}
            />
          )}
          {activeGameId === "teammatechain" && (
            <TeammateChainGame
              currentSeat={playerName}
              dateKey={todayKey}
              todayResult={todayResult}
              crewTodayMap={crewTodayMap}
              onCompleteDaily={handleCompleteDaily}
              onOpenPlayer={isPublicMode ? undefined : onOpenPlayer}
              onToast={onToast}
            />
          )}
          {activeGameId === "statladder" && (
            <StatLadderGame
              currentSeat={playerName}
              dateKey={todayKey}
              todayResult={todayResult}
              crewTodayMap={crewTodayMap}
              onCompleteDaily={handleCompleteDaily}
              onOpenPlayer={isPublicMode ? undefined : onOpenPlayer}
              onToast={onToast}
            />
          )}
        </Suspense>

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
            iFinishedToday={Boolean(todayResult)}
            collapsible
          />
        )}
      </section>
    );
  }

  const renderGameCard = (g) => {
    const st = myStatsByGame[g.id];
    const doneToday = Boolean(st?.todayResult);
    return (
      <div
        key={g.id}
        className={`card arc-game-card ${doneToday ? "is-done" : ""}`}
      >
        <div className="arc-gc-top">
          <span className="arc-gc-ico" aria-hidden="true">
            {g.icon}
          </span>
          {doneToday ? (
            <span className="pill p-ok">
              ✓ {st.todayResult.summary} ({st.todayResult.score}pts)
            </span>
          ) : (
            <span className="pill p-warn">Today&apos;s Puzzle Live</span>
          )}
        </div>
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
          className={`btn btn-sm ${doneToday ? "" : "btn-p"}`}
          style={{ width: "100%", marginTop: "auto" }}
          onClick={() => {
            hapticTap(8);
            setActiveGameId(g.id);
          }}
        >
          {doneToday ? "View Today / Play Practice →" : `Play ${g.short} →`}
        </button>
      </div>
    );
  };

  return (
    <section className="tab-pane arc-hub">
      {/* Broadcast Hero */}
      <div className="bc-hero">
        <div className="bc-hero-main">
          <div className="bc-kicker">
            DAILY PUZZLE #{puzzleNum} · {todayKey} (MELBOURNE TIME)
          </div>
          <h2 className="bc-hero-title">
            DAILY AFL <span>ARCADE</span>
          </h2>
          <p className="bc-hero-sub">
            {isPublicMode
              ? "12 fresh AFL stat & official Brownlow vote puzzles every day. Build streaks, test your footy brain & climb the live leaderboard."
              : "Same 12 daily puzzles for the crew and public players on /arcade. Build streaks and climb the live ladder."}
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
              &#128279; Invite Mates (/arcade)
            </button>
          </div>
        </div>
      </div>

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
                  : "Public AFL Arcade Leaderboard"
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

        {/* Game Filter Pills: Overall (All 12) + Individual Game Sub-Leaderboards */}
        <div className="arc-lb-filter-bar" role="tablist" aria-label="Filter leaderboard by game">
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
    </section>
  );
}
