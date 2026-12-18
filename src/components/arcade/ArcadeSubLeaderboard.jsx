import { useMemo, useState } from "react";
import { calcGameLeaderboardFromRows } from "../../lib/arcadeEngine";
import { hapticTap } from "../../lib/haptics";
import { ClubBadge } from "../ClubBadge";

export function ArcadeSubLeaderboard({
  gameMeta,
  arcadeRows = [],
  todayKey,
  playerProfile,
  effectiveScope = "crew",
  boardScope = "crew",
  onChangeScope,
  isPublicMode = false,
  iFinishedToday = false,
  collapsible = false,
  onPlayGame,
}) {
  const [sortBy, setSortBy] = useState("total");
  // When collapsible inside a game, start open if the user finished today, else collapsed (1 tap to peek)
  const [expanded, setExpanded] = useState(() => !collapsible || iFinishedToday);

  const effectiveSort = sortBy === "today" && !iFinishedToday ? "total" : sortBy;

  const board = useMemo(
    () =>
      calcGameLeaderboardFromRows(arcadeRows, gameMeta.id, todayKey, {
        scope: effectiveScope,
        currentPlayer: playerProfile,
        sortBy: effectiveSort,
      }),
    [arcadeRows, gameMeta.id, todayKey, effectiveScope, playerProfile, effectiveSort]
  );

  const playerId = playerProfile?.playerId || "";
  const myIndex = board.findIndex((r) => r.playerId === playerId);
  const leader = board[0] && board[0].played > 0 ? board[0] : null;
  const activePlayersCount = board.filter((r) => r.played > 0).length;

  const isOpen = collapsible ? expanded : true;

  const tableContent = (
    <>
      <div className="arc-sublb-controls">
        <div className="seg">
          <button
            type="button"
            className={effectiveSort === "total" ? "active" : ""}
            onClick={() => {
              hapticTap(5);
              setSortBy("total");
            }}
          >
            All-Time
          </button>
          <button
            type="button"
            className={effectiveSort === "avg" ? "active" : ""}
            onClick={() => {
              hapticTap(5);
              setSortBy("avg");
            }}
          >
            Avg
          </button>
          <button
            type="button"
            className={effectiveSort === "today" ? "active" : ""}
            disabled={!iFinishedToday}
            title={
              iFinishedToday
                ? "Sort by today's scores"
                : `Finish today's ${gameMeta.name} to unlock Today's ranking`
            }
            onClick={() => {
              hapticTap(5);
              setSortBy("today");
            }}
          >
            {iFinishedToday ? "Today" : "Today 🔒"}
          </button>
        </div>

        <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
          {!isPublicMode && onChangeScope && collapsible && (
            <div className="seg">
              <button
                type="button"
                className={boardScope === "crew" ? "active" : ""}
                onClick={() => {
                  hapticTap(5);
                  onChangeScope("crew");
                }}
              >
                Crew
              </button>
              <button
                type="button"
                className={boardScope === "public" ? "active" : ""}
                onClick={() => {
                  hapticTap(5);
                  onChangeScope("public");
                }}
              >
                Public
              </button>
            </div>
          )}
          {onPlayGame && (
            <button
              type="button"
              className="btn btn-sm btn-p"
              onClick={() => {
                hapticTap(6);
                onPlayGame(gameMeta.id);
              }}
            >
              {iFinishedToday ? "View Game →" : `Play ${gameMeta.short} →`}
            </button>
          )}
        </div>
      </div>

      <div style={{ overflowX: "auto" }}>
        <table className="tbl">
          <thead>
            <tr>
              <th>#</th>
              <th>Player</th>
              <th className="r">Pts</th>
              <th className="r">Avg</th>
              <th className="r">Played</th>
              <th className="r">Win %</th>
              <th className="r">Streak</th>
              <th>Today ({todayKey.slice(5)})</th>
            </tr>
          </thead>
          <tbody>
            {board.slice(0, 50).map((row, idx) => {
              const isMe = row.playerId === playerId;
              const medal =
                row.played > 0
                  ? idx === 0
                    ? "🥇"
                    : idx === 1
                      ? "🥈"
                      : idx === 2
                        ? "🥉"
                        : idx + 1
                  : idx + 1;
              return (
                <tr key={row.playerId} className={isMe ? "is-me-row" : ""}>
                  <td className="num">{medal}</td>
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
                  <td className="r num">{row.played > 0 ? row.avgScore : "—"}</td>
                  <td className="r num">{row.played}</td>
                  <td className="r num">{row.played > 0 ? `${row.winPct}%` : "—"}</td>
                  <td className="r num">
                    {row.curStreak > 0 ? `🔥${row.curStreak}` : "—"}
                  </td>
                  <td>
                    {!row.todayResult ? (
                      <span className="arc-lb-pill is-pending">—</span>
                    ) : !iFinishedToday && !isMe ? (
                      <span
                        className="arc-lb-pill is-locked"
                        title={`Finish today's ${gameMeta.name} to reveal ${row.nickname}'s score`}
                      >
                        &#128274; Done
                      </span>
                    ) : (
                      <span
                        className={`arc-lb-pill ${
                          row.todayResult.won ? "is-won" : "is-lost"
                        }`}
                        title={`${row.nickname}: ${row.todayResult.summary} (${row.todayResult.score} pts)`}
                      >
                        {row.todayResult.summary} ({row.todayResult.score}pts)
                      </span>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </>
  );

  if (!collapsible) {
    return <div className="arc-sublb-embed">{tableContent}</div>;
  }

  return (
    <div className="card arc-sublb-card">
      <button
        type="button"
        className="arc-sublb-toggle"
        onClick={() => {
          hapticTap(6);
          setExpanded((v) => !v);
        }}
        aria-expanded={isOpen}
      >
        <div className="arc-sublb-head-left">
          <strong style={{ fontSize: 14 }}>
            🏆 {gameMeta.icon} {gameMeta.name} Leaderboard
          </strong>
          <span className="sub" style={{ fontSize: 11.5 }}>
            {leader
              ? `Leader: ${leader.nickname} (${leader.totalPts} pts)`
              : "No scores recorded yet — set the pace!"}
            {myIndex >= 0 && board[myIndex]?.played > 0
              ? ` · Your Rank: #${myIndex + 1}`
              : ""}
          </span>
        </div>
        <div className="arc-sublb-head-right">
          <span className="pill p-info">
            {activePlayersCount} {activePlayersCount === 1 ? "Player" : "Players"}
          </span>
          <span className="arc-sublb-chev">{isOpen ? "▲" : "▼"}</span>
        </div>
      </button>

      {isOpen && <div className="arc-sublb-body">{tableContent}</div>}
    </div>
  );
}
