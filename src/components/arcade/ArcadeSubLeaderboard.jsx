import { useMemo, useState } from "react";
import {
  calcGameLeaderboardFromRows,
  calcLeaderboardFromRows,
} from "../../lib/arcadeEngine";
import { hapticTap } from "../../lib/haptics";
import { ClubBadge } from "../ClubBadge";

export function ArcadeSubLeaderboard({
  gameMeta,
  allGames = null,
  arcadeRows = [],
  todayKey,
  playerProfile,
  effectiveScope = "crew",
  boardScope = "crew",
  onChangeScope,
  isPublicMode = false,
  iFinishedToday = false,
  myStatsByGame = null,
  completedTodayCount = 0,
  collapsible = false,
  onPlayGame,
  onSelectPlayer,
}) {
  const [sortBy, setSortBy] = useState("today");
  const [expanded, setExpanded] = useState(() => !collapsible || iFinishedToday);
  const [selectedFilter, setSelectedFilter] = useState(
    () => gameMeta?.id || "all"
  );

  const isOverall = selectedFilter === "all";
  const targetMeta = useMemo(() => {
    if (isOverall) return null;
    if (allGames && selectedFilter !== gameMeta?.id) {
      return allGames.find((g) => g.id === selectedFilter) || gameMeta;
    }
    return gameMeta;
  }, [isOverall, allGames, selectedFilter, gameMeta]);

  const canRevealToday = isOverall
    ? completedTodayCount > 0
    : myStatsByGame && targetMeta
      ? Boolean(myStatsByGame[targetMeta.id]?.todayResult)
      : iFinishedToday;

  const isDailyView = sortBy === "today";
  const engineSort = isDailyView
    ? canRevealToday
      ? "today"
      : "today_locked"
    : "total";

  const board = useMemo(() => {
    if (isOverall) {
      return calcLeaderboardFromRows(arcadeRows, todayKey, {
        scope: effectiveScope,
        currentPlayer: playerProfile,
        sortBy: engineSort,
      });
    }
    return calcGameLeaderboardFromRows(arcadeRows, targetMeta.id, todayKey, {
      scope: effectiveScope,
      currentPlayer: playerProfile,
      sortBy: engineSort,
    });
  }, [
    isOverall,
    arcadeRows,
    targetMeta,
    todayKey,
    effectiveScope,
    playerProfile,
    engineSort,
  ]);

  const playerId = playerProfile?.playerId || "";
  const myIndex = board.findIndex((r) => r.playerId === playerId);
  const getPlayed = (r) => (isOverall ? r.totalPlayed : r.played);
  const hasPlayedToday = (r) =>
    isOverall ? r.todayDone > 0 : Boolean(r.todayResult);

  const dailyLeader =
    canRevealToday && board[0] && hasPlayedToday(board[0]) ? board[0] : null;
  const allTimeLeader =
    board[0] && getPlayed(board[0]) > 0 ? board[0] : null;
  const activePlayersCount = isDailyView
    ? board.filter((r) => hasPlayedToday(r)).length
    : board.filter((r) => getPlayed(r) > 0).length;

  const isOpen = collapsible ? expanded : true;

  const headingText = isOverall
    ? "🏆 Daily & Overall Leaderboard"
    : `🏆 ${targetMeta.icon} ${targetMeta.name} Leaderboard`;

  const tableContent = (
    <>
      <div className="arc-sublb-controls">
        <div className="seg">
          <button
            type="button"
            className={isDailyView ? "active" : ""}
            onClick={() => {
              hapticTap(5);
              setSortBy("today");
            }}
          >
            {canRevealToday ? "Today" : "Today 🔒"}
          </button>
          <button
            type="button"
            className={!isDailyView ? "active" : ""}
            onClick={() => {
              hapticTap(5);
              setSortBy("total");
            }}
          >
            All-Time
          </button>
        </div>

        <div className="arc-sublb-right-ctrls">
          {collapsible && allGames && allGames.length > 0 && (
            <select
              className="arc-lb-select"
              aria-label="Filter leaderboard by game"
              value={selectedFilter}
              onChange={(e) => {
                hapticTap(5);
                setSelectedFilter(e.target.value);
              }}
            >
              <option value="all">🏆 Overall (All {allGames.length})</option>
              {allGames.map((g) => (
                <option key={g.id} value={g.id}>
                  {g.icon} {g.name}
                </option>
              ))}
            </select>
          )}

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

          {onPlayGame && !isOverall && targetMeta && (
            <button
              type="button"
              className="btn btn-sm btn-p"
              onClick={() => {
                hapticTap(6);
                onPlayGame(targetMeta.id);
              }}
            >
              {canRevealToday ? "View →" : `Play ${targetMeta.short} →`}
            </button>
          )}
        </div>
      </div>

      {isDailyView && !canRevealToday && (
        <div className="arc-lb-lock-banner">
          🔒{" "}
          {isOverall
            ? "Finish at least 1 game today to unlock today's live rankings & points."
            : `Finish today's ${targetMeta.name} to unlock today's scores & rankings.`}
        </div>
      )}

      <table className="tbl arc-lb-compact">
        <thead>
          <tr>
            <th className="arc-col-rank">#</th>
            <th>Player</th>
            {isDailyView ? (
              <>
                <th className="r arc-col-today">Today</th>
                <th className="r arc-col-pts">All-Time</th>
              </>
            ) : (
              <>
                <th className="r arc-col-pts">All-Time</th>
                <th className="r arc-col-today">Today</th>
              </>
            )}
          </tr>
        </thead>
        <tbody>
          {board.slice(0, 50).map((row, idx) => {
            const isMe = row.playerId === playerId;
            const rankedEligible = isDailyView
              ? canRevealToday && hasPlayedToday(row)
              : getPlayed(row) > 0;
            const medal = rankedEligible
              ? idx === 0
                ? "🥇"
                : idx === 1
                  ? "🥈"
                  : idx === 2
                    ? "🥉"
                    : idx + 1
              : isDailyView && !canRevealToday
                ? "•"
                : idx + 1;

            let todayCell = <span className="sub">—</span>;
            if (isOverall) {
              if (row.todayDone > 0) {
                todayCell =
                  !canRevealToday && !isMe ? (
                    <span
                      className="arc-lb-pill is-locked"
                      title={`Finish a game today to reveal ${row.nickname}'s daily points`}
                    >
                      &#128274;
                    </span>
                  ) : (
                    <span
                      className="arc-lb-pill is-won"
                      title={`${row.nickname}: ${row.todayPts.toLocaleString()} pts across ${row.todayDone} game${row.todayDone === 1 ? "" : "s"} today`}
                    >
                      {row.todayPts.toLocaleString()}
                    </span>
                  );
              }
            } else if (row.todayResult) {
              todayCell =
                !canRevealToday && !isMe ? (
                  <span
                    className="arc-lb-pill is-locked"
                    title={`Finish today's ${targetMeta.name} to reveal ${row.nickname}'s points`}
                  >
                    &#128274;
                  </span>
                ) : (
                  <span
                    className={`arc-lb-pill ${
                      row.todayResult.won ? "is-won" : "is-lost"
                    }`}
                    title={`${row.nickname}: ${row.todayResult.summary} (${row.todayResult.score} pts)`}
                  >
                    {row.todayResult.score}
                  </span>
                );
            }

            const allTimeCell = <strong>{row.totalPts.toLocaleString()}</strong>;

            return (
              <tr key={row.playerId} className={isMe ? "is-me-row" : ""}>
                <td className="num arc-col-rank">{medal}</td>
                <td className="arc-col-player">
                  <button
                    type="button"
                    className="arc-lb-player arc-lb-player-btn"
                    title={`View ${row.nickname}'s scorecard`}
                    onClick={() => {
                      hapticTap(6);
                      onSelectPlayer?.({
                        playerId: row.playerId,
                        nickname: row.nickname,
                        club: row.club || "",
                        isSupporter: Boolean(row.isSupporter),
                        rank: rankedEligible ? idx + 1 : undefined,
                        initialTab: isDailyView ? "today" : "alltime",
                      });
                    }}
                  >
                    {row.club && <ClubBadge code={row.club} showCode={false} />}
                    <span className="arc-lb-name">{row.nickname}</span>
                    {row.isSupporter && (
                      <span
                        className="arc-sup-badge"
                        title="Footy Daily Arcade Supporter"
                      >
                        ☕
                      </span>
                    )}
                    {isMe && <span className="reveal-me-tag">You</span>}
                  </button>
                </td>
                {isDailyView ? (
                  <>
                    <td className="r num arc-col-today">{todayCell}</td>
                    <td className="r num arc-col-pts">{allTimeCell}</td>
                  </>
                ) : (
                  <>
                    <td className="r num arc-col-pts">{allTimeCell}</td>
                    <td className="r num arc-col-today">{todayCell}</td>
                  </>
                )}
              </tr>
            );
          })}
        </tbody>
      </table>
    </>
  );

  if (!collapsible) {
    return <div className="arc-sublb-embed">{tableContent}</div>;
  }

  const leaderSummary = isDailyView
    ? canRevealToday
      ? dailyLeader
        ? `Today's Leader: ${dailyLeader.nickname} (${(isOverall ? dailyLeader.todayPts : dailyLeader.todayResult?.score ?? 0).toLocaleString()} pts)`
        : "No scores today yet — set the pace!"
      : "Play today to reveal daily rankings"
    : allTimeLeader
      ? `All-Time Leader: ${allTimeLeader.nickname} (${allTimeLeader.totalPts.toLocaleString()} pts)`
      : "No scores yet — set the pace!";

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
          <strong style={{ fontSize: 14 }}>{headingText}</strong>
          <span className="sub" style={{ fontSize: 11.5 }}>
            {leaderSummary}
            {myIndex >= 0 &&
            (isDailyView
              ? canRevealToday && hasPlayedToday(board[myIndex])
              : getPlayed(board[myIndex]) > 0)
              ? ` · You: #${myIndex + 1}`
              : ""}
          </span>
        </div>
        <div className="arc-sublb-head-right">
          <span className="pill p-info">
            {activePlayersCount} {isDailyView ? "today" : ""}
          </span>
          <span className="arc-sublb-chev">{isOpen ? "▲" : "▼"}</span>
        </div>
      </button>

      {isOpen && <div className="arc-sublb-body">{tableContent}</div>}
    </div>
  );
}
