import { Suspense, lazy, useMemo, useState } from "react";
import {
  ARCADE_GAMES,
  calcCrewArcadeBoard,
  calcUserGameStats,
  getMelbourneDateKey,
  getPuzzleNumber,
} from "../lib/arcadeEngine";
import { hapticTap } from "../lib/haptics";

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
  currentSeat,
  arcadeScores = {},
  onSaveArcadeResult,
  onOpenPlayer,
  onToast,
}) {
  const [activeGameId, setActiveGameId] = useState(null);
  const [todayKey] = useState(() => getMelbourneDateKey());
  const puzzleNum = getPuzzleNumber(todayKey);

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
      map[g.id] = calcUserGameStats(arcadeScores, currentSeat, g.id, todayKey);
    });
    return map;
  }, [arcadeScores, currentSeat, todayKey]);

  const crewBoard = useMemo(
    () => calcCrewArcadeBoard(arcadeScores, todayKey),
    [arcadeScores, todayKey]
  );

  const myRow = crewBoard.find((r) => r.seat === currentSeat) || null;
  const completedToday = myRow?.todayDone || 0;

  const handleCompleteDaily = async (gameId, result) => {
    if (!currentSeat || !onSaveArcadeResult) return;
    await onSaveArcadeResult(currentSeat, gameId, todayKey, result);
  };

  if (activeGameId) {
    const meta = ARCADE_GAMES.find((g) => g.id === activeGameId);
    const todayResult = arcadeScores?.[activeGameId]?.[todayKey]?.[currentSeat] || null;
    const crewTodayMap = arcadeScores?.[activeGameId]?.[todayKey] || {};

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
              currentSeat={currentSeat}
              dateKey={todayKey}
              todayResult={todayResult}
              crewTodayMap={crewTodayMap}
              onCompleteDaily={handleCompleteDaily}
              onOpenPlayer={onOpenPlayer}
              onToast={onToast}
            />
          )}
          {activeGameId === "top10" && (
            <Top10BlitzGame
              currentSeat={currentSeat}
              dateKey={todayKey}
              todayResult={todayResult}
              crewTodayMap={crewTodayMap}
              onCompleteDaily={handleCompleteDaily}
              onOpenPlayer={onOpenPlayer}
              onToast={onToast}
            />
          )}
          {activeGameId === "grid" && (
            <FootyGridGame
              currentSeat={currentSeat}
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
              currentSeat={currentSeat}
              dateKey={todayKey}
              todayResult={todayResult}
              crewTodayMap={crewTodayMap}
              onCompleteDaily={handleCompleteDaily}
              onToast={onToast}
            />
          )}
          {activeGameId === "careerpath" && (
            <CareerPathGame
              currentSeat={currentSeat}
              dateKey={todayKey}
              todayResult={todayResult}
              crewTodayMap={crewTodayMap}
              onCompleteDaily={handleCompleteDaily}
              onOpenPlayer={onOpenPlayer}
              onToast={onToast}
            />
          )}
          {activeGameId === "blindbox" && (
            <BlindBoxScoreGame
              currentSeat={currentSeat}
              dateKey={todayKey}
              todayResult={todayResult}
              crewTodayMap={crewTodayMap}
              onCompleteDaily={handleCompleteDaily}
              onOpenPlayer={onOpenPlayer}
              onToast={onToast}
            />
          )}
          {activeGameId === "umpireseye" && (
            <UmpiresEyeGame
              currentSeat={currentSeat}
              dateKey={todayKey}
              todayResult={todayResult}
              crewTodayMap={crewTodayMap}
              onCompleteDaily={handleCompleteDaily}
              onOpenPlayer={onOpenPlayer}
              onToast={onToast}
            />
          )}
          {activeGameId === "blind3v" && (
            <Blind3vGame
              currentSeat={currentSeat}
              dateKey={todayKey}
              todayResult={todayResult}
              crewTodayMap={crewTodayMap}
              onCompleteDaily={handleCompleteDaily}
              onOpenPlayer={onOpenPlayer}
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
              currentSeat={currentSeat}
              dateKey={todayKey}
              todayResult={todayResult}
              crewTodayMap={crewTodayMap}
              onCompleteDaily={handleCompleteDaily}
              onToast={onToast}
            />
          )}
        </Suspense>
      </section>
    );
  }

  const renderGameCard = (g) => {
    const st = myStatsByGame[g.id];
    const doneToday = Boolean(st?.todayResult);
    return (
      <div
        key={g.id}
        className={`card arc-game-card ${g.live ? "" : "is-soon"} ${
          doneToday ? "is-done" : ""
        }`}
      >
        <div className="arc-gc-top">
          <span className="arc-gc-ico" aria-hidden="true">
            {g.icon}
          </span>
          {g.live ? (
            doneToday ? (
              <span className="pill p-ok">
                ✓ {st.todayResult.summary} ({st.todayResult.score}pts)
              </span>
            ) : (
              <span className="pill p-warn">Today&apos;s Puzzle Live</span>
            )
          ) : (
            <span className="pill p-no">Wave {g.wave} Next</span>
          )}
        </div>
        <div className="arc-kicker">
          GAME #{g.num} · {g.cat.toUpperCase()}
        </div>
        <h4 className="arc-gc-title">{g.name}</h4>
        <p className="sub arc-gc-desc">{g.tagline}</p>

        {g.live && (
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
        )}

        <button
          type="button"
          className={`btn btn-sm ${!g.live ? "" : doneToday ? "" : "btn-p"}`}
          style={{ width: "100%", marginTop: "auto" }}
          disabled={!g.live}
          onClick={() => {
            hapticTap(8);
            setActiveGameId(g.id);
          }}
        >
          {!g.live
            ? `Coming in Wave ${g.wave}`
            : doneToday
            ? "View Today / Play Practice →"
            : `Play ${g.short} →`}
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
            Same 9 daily puzzles for Gunners, Rags, Niko &amp; Jarrod. Build
            streaks, track your personal stats, and climb the all-time crew ladder.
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
          </div>
        </div>
      </div>

      {/* Section 1: General AFL Stat Games */}
      <div className="arc-section-head">
        <h3>General AFL Stat Games (1–6)</h3>
        <span className="sub" style={{ fontSize: 12 }}>
          Pure AFL career, season &amp; match stats (2000–2026)
        </span>
      </div>

      <div className="arc-card-grid">{aflGames.map(renderGameCard)}</div>

      {/* Section 2: Pure Brownlow Vote Games */}
      <div className="arc-section-head" style={{ marginTop: 18 }}>
        <h3>Pure Brownlow Vote Games (7–9)</h3>
        <span className="sub" style={{ fontSize: 12 }}>
          Strictly official AFL umpires&apos; 3-2-1 Brownlow votes
        </span>
      </div>

      <div className="arc-card-grid">{brownlowGames.map(renderGameCard)}</div>

      {/* Crew Arcade Leaderboard */}
      <div className="card" style={{ marginTop: 18, padding: 14 }}>
        <div className="pm-sec-head" style={{ marginBottom: 10 }}>
          <div>
            <strong style={{ fontSize: 15 }}>Crew Arcade Leaderboard</strong>
            <div className="sub" style={{ fontSize: 11.5 }}>
              Today&apos;s scores stay locked until you finish your own attempt (no peeking!)
            </div>
          </div>
          <span className="pill p-info">All-Time + Today</span>
        </div>

        <div style={{ overflowX: "auto" }}>
          <table className="tbl">
            <thead>
              <tr>
                <th>#</th>
                <th>Mate</th>
                <th className="r">All-Time Pts</th>
                <th className="r">Played</th>
                <th className="r">Win %</th>
                <th className="r">Streak</th>
                <th>Today ({todayKey.slice(5)})</th>
              </tr>
            </thead>
            <tbody>
              {crewBoard.map((row, idx) => (
                <tr
                  key={row.seat}
                  className={row.seat === currentSeat ? "is-me-row" : ""}
                >
                  <td className="num">{idx + 1}</td>
                  <td>
                    <strong>{row.seat}</strong>
                    {row.seat === currentSeat && (
                      <span className="reveal-me-tag" style={{ marginLeft: 5 }}>
                        You
                      </span>
                    )}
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
                              title={`${row.seat} hasn't played ${g.name} today`}
                            >
                              {g.icon} —
                            </span>
                          );
                        }
                        if (!iFinished && row.seat !== currentSeat) {
                          return (
                            <span
                              key={g.id}
                              className="arc-lb-pill is-locked"
                              title={`Play today's ${g.name} to reveal ${row.seat}'s score`}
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
                            title={`${row.seat}: ${res.summary} (${res.score} pts)`}
                          >
                            {g.icon} {res.summary}
                          </span>
                        );
                      })}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </section>
  );
}
