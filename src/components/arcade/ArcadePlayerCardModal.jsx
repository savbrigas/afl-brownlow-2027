import { useMemo, useState } from "react";
import { clubName } from "../../data/config";
import {
  ARCADE_CATEGORIES,
  ARCADE_GAMES,
  calcBestDailyScoreFromRows,
  calcUserStatsFromRows,
} from "../../lib/arcadeEngine";
import { hapticTap } from "../../lib/haptics";
import { ClubBadge } from "../ClubBadge";

function formatShortDateKey(dateKey) {
  const parts = String(dateKey || "").split("-").map(Number);
  if (parts.length !== 3) return "";
  const d = new Date(Date.UTC(parts[0], parts[1] - 1, parts[2]));
  return d.toLocaleDateString("en-AU", {
    day: "numeric",
    month: "short",
    timeZone: "UTC",
  });
}

export function ArcadePlayerCardModal({
  player,
  arcadeRows = [],
  todayKey,
  currentPlayerId = "",
  myStatsByGame = null,
  completedTodayCount = 0,
  initialTab = "today",
  onClose,
}) {
  const isMe = Boolean(player?.playerId && player.playerId === currentPlayerId);
  const liveGames = useMemo(() => ARCADE_GAMES.filter((g) => g.live), []);

  const stats = useMemo(() => {
    if (!player?.playerId) {
      return {
        byGame: {},
        totalPts: 0,
        todayPts: 0,
        todayDone: 0,
        totalPlayed: 0,
        totalWins: 0,
        winPct: 0,
        bestStreak: 0,
        bestDailyPts: 0,
        bestDailyDate: "",
        bestDailyGames: 0,
      };
    }
    const byGame = {};
    let totalPts = 0;
    let todayPts = 0;
    let todayDone = 0;
    let totalPlayed = 0;
    let totalWins = 0;
    let bestStreak = 0;

    liveGames.forEach((g) => {
      const st = calcUserStatsFromRows(arcadeRows, player.playerId, g.id, todayKey);
      byGame[g.id] = st;
      totalPts += st.totalScore;
      totalPlayed += st.played;
      totalWins += st.wins;
      if (st.bestStreak > bestStreak) bestStreak = st.bestStreak;
      if (st.todayResult) {
        todayDone += 1;
        todayPts += Number(st.todayResult.score) || 0;
      }
    });

    const dailyBest = calcBestDailyScoreFromRows(
      arcadeRows,
      player.playerId,
      todayKey
    );

    return {
      byGame,
      totalPts,
      todayPts,
      todayDone,
      totalPlayed,
      totalWins,
      winPct: totalPlayed > 0 ? Math.round((totalWins / totalPlayed) * 100) : 0,
      bestStreak,
      bestDailyPts: dailyBest.bestDailyPts,
      bestDailyDate: dailyBest.bestDailyDate,
      bestDailyGames: dailyBest.bestDailyGames,
    };
  }, [player, arcadeRows, liveGames, todayKey]);

  const [tab, setTab] = useState(() =>
    initialTab === "today" && stats.todayDone > 0 ? "today" : "alltime"
  );

  if (!player) return null;

  const canRevealOverallToday = isMe || completedTodayCount > 0;
  const anyLockedToday =
    !isMe &&
    liveGames.some(
      (g) =>
        Boolean(stats.byGame[g.id]?.todayResult) &&
        !myStatsByGame?.[g.id]?.todayResult
    );

  const bestDayDateLabel = stats.bestDailyDate
    ? stats.bestDailyDate === todayKey
      ? "Today"
      : formatShortDateKey(stats.bestDailyDate)
    : "";

  return (
    <div
      className="bd bd-mob-sheet"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose?.();
      }}
    >
      <div
        className="mod mod-mob-sheet arc-pcard-mod"
        role="dialog"
        aria-modal="true"
        aria-label={`${player.nickname} arcade scorecard`}
      >
        <div className="arc-pcard-head">
          <div className="arc-pcard-id">
            {player.club ? (
              <ClubBadge code={player.club} showCode={false} />
            ) : (
              <span className="arc-pcard-av" aria-hidden="true">
                {player.nickname ? player.nickname[0].toUpperCase() : "?"}
              </span>
            )}
            <div style={{ minWidth: 0 }}>
              <div className="arc-pcard-name-row">
                <h2 className="arc-pcard-name">{player.nickname}</h2>
                {player.isSupporter && (
                  <span
                    className="arc-sup-badge"
                    title="Footy Daily Arcade Supporter"
                  >
                    ☕
                  </span>
                )}
                {isMe && <span className="reveal-me-tag">You</span>}
              </div>
              <div className="arc-pcard-meta">
                {player.club ? clubName(player.club) : "Footy Daily Arcade"}
                {typeof player.rank === "number" ? ` · #${player.rank}` : ""}
                {stats.bestStreak > 0 ? ` · 🔥 ${stats.bestStreak} best streak` : ""}
              </div>
            </div>
          </div>
          <button
            type="button"
            className="nyt-howto-close"
            onClick={() => {
              hapticTap(5);
              onClose?.();
            }}
            aria-label="Close"
          >
            &times;
          </button>
        </div>

        {/* Summary KPI Strip */}
        <div className="arc-pcard-kpis">
          <div className="arc-pcard-kpi">
            <strong>
              {stats.todayDone === 0
                ? "—"
                : canRevealOverallToday
                  ? stats.todayPts.toLocaleString()
                  : "🔒"}
            </strong>
            <span>Today ({stats.todayDone}/{liveGames.length})</span>
          </div>
          <div
            className="arc-pcard-kpi"
            title={
              stats.bestDailyPts > 0
                ? `${stats.bestDailyPts.toLocaleString()} pts across ${stats.bestDailyGames} game${stats.bestDailyGames === 1 ? "" : "s"} (${bestDayDateLabel})`
                : "No daily score yet"
            }
          >
            <strong>
              {stats.bestDailyPts > 0
                ? stats.bestDailyPts.toLocaleString()
                : "—"}
            </strong>
            <span>
              Best Day{bestDayDateLabel ? ` · ${bestDayDateLabel}` : ""}
            </span>
          </div>
          <div className="arc-pcard-kpi">
            <strong>{stats.totalPts.toLocaleString()}</strong>
            <span>All-Time Pts</span>
          </div>
          <div className="arc-pcard-kpi">
            <strong>{stats.winPct}%</strong>
            <span>Win ({stats.totalPlayed})</span>
          </div>
        </div>

        {/* Breakdown Toggle */}
        <div className="arc-pcard-tabs">
          <div className="seg" style={{ width: "100%" }}>
            <button
              type="button"
              className={tab === "today" ? "active" : ""}
              style={{ flex: 1 }}
              onClick={() => {
                hapticTap(5);
                setTab("today");
              }}
            >
              Today ({stats.todayDone}/{liveGames.length})
            </button>
            <button
              type="button"
              className={tab === "alltime" ? "active" : ""}
              style={{ flex: 1 }}
              onClick={() => {
                hapticTap(5);
                setTab("alltime");
              }}
            >
              All-Time Breakdown
            </button>
          </div>
        </div>

        {tab === "today" && anyLockedToday && (
          <div className="arc-pcard-lock-note">
            🔒 Individual scores unlock automatically once you finish that game today.
          </div>
        )}

        {/* Per-Category Game Breakdown */}
        <div className="arc-pcard-body">
          {ARCADE_CATEGORIES.map((cat) => {
            const catGames = liveGames.filter((g) => g.subCat === cat.id);
            return (
              <div key={cat.id} className="arc-pcard-group">
                <div className="arc-pcard-group-title">
                  {cat.icon} {cat.label}
                </div>
                <div className="arc-pcard-rows">
                  {catGames.map((g) => {
                    const st = stats.byGame[g.id];
                    if (tab === "today") {
                      const res = st?.todayResult || null;
                      const unlocked =
                        isMe || Boolean(myStatsByGame?.[g.id]?.todayResult);
                      return (
                        <div key={g.id} className="arc-pcard-row">
                          <div className="arc-pcard-game">
                            <span aria-hidden="true">{g.icon}</span>
                            <span className="arc-pcard-gname">{g.name}</span>
                          </div>
                          <div className="arc-pcard-val">
                            {!res ? (
                              <span className="sub">—</span>
                            ) : !unlocked ? (
                              <span
                                className="arc-lb-pill is-locked"
                                title={`Finish today's ${g.name} to reveal`}
                              >
                                🔒
                              </span>
                            ) : (
                              <>
                                {res.summary && (
                                  <span className="arc-pcard-summary">
                                    {res.summary}
                                  </span>
                                )}
                                <span
                                  className={`arc-lb-pill ${
                                    res.won ? "is-won" : "is-lost"
                                  }`}
                                >
                                  {res.score}
                                </span>
                              </>
                            )}
                          </div>
                        </div>
                      );
                    }

                    const played = st?.played || 0;
                    return (
                      <div key={g.id} className="arc-pcard-row">
                        <div className="arc-pcard-game">
                          <span aria-hidden="true">{g.icon}</span>
                          <span className="arc-pcard-gname">{g.name}</span>
                        </div>
                        <div className="arc-pcard-val">
                          {played === 0 ? (
                            <span className="sub">—</span>
                          ) : (
                            <>
                              <span className="arc-pcard-summary">
                                {played}p · {st.winPct}%
                                {st.curStreak > 1 ? ` · 🔥${st.curStreak}` : ""}
                              </span>
                              <strong className="arc-pcard-pts">
                                {st.totalScore.toLocaleString()}
                              </strong>
                            </>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
