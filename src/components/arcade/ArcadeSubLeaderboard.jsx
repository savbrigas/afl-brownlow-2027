import { useMemo, useState } from "react";
import { CONFIG, clubName } from "../../data/config";
import {
  WEEKLY_COUNTED_DAYS,
  calcPeriodLeaderboard,
  calcPlayerProgression,
  calcWeeklyCompetitionSummary,
  formatMonthKeyLabel,
} from "../../lib/arcadeProgression";
import { hapticTap } from "../../lib/haptics";
import { ClubBadge } from "../ClubBadge";

const TOP_LIMIT = 10;

const SORTED_CLUB_CODES = Object.keys(CONFIG.CLUBS).sort((a, b) =>
  clubName(a).localeCompare(clubName(b))
);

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
  controlledClubFilter,
  onClubFilterChange,
  trackedRivalId = "",
  cardsFlairByPlayer = null,
  onPlayGame,
  onSelectPlayer,
}) {
  // sortBy: "today" | "week" | "total"
  const [sortBy, setSortBy] = useState("today");
  const [expanded, setExpanded] = useState(() => !collapsible || iFinishedToday);
  const [showPastWeeks, setShowPastWeeks] = useState(false);
  const [selectedFilter, setSelectedFilter] = useState(
    () => gameMeta?.id || "all"
  );
  const [internalClubFilter, setInternalClubFilter] = useState("all");

  const selectedClub =
    controlledClubFilter !== undefined ? controlledClubFilter : internalClubFilter;
  const setSelectedClub = (val) => {
    if (onClubFilterChange) onClubFilterChange(val);
    else setInternalClubFilter(val);
  };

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
  const isWeeklyView = sortBy === "week";
  const isMonthlyView = sortBy === "month";
  const curMonthLabel = formatMonthKeyLabel(String(todayKey || "").slice(0, 7)) || "Month";

  const enginePeriod = isDailyView
    ? canRevealToday
      ? "today"
      : "today_locked"
    : isWeeklyView
      ? "week"
      : isMonthlyView
        ? "month"
        : "total";

  const activeGameId = isOverall ? null : targetMeta?.id || null;

  const rawBoard = useMemo(
    () =>
      calcPeriodLeaderboard(arcadeRows, todayKey, {
        gameId: activeGameId,
        scope: effectiveScope,
        currentPlayer: playerProfile,
        period: enginePeriod,
      }),
    [
      arcadeRows,
      todayKey,
      activeGameId,
      effectiveScope,
      playerProfile,
      enginePeriod,
    ]
  );

  const weeklySummary = useMemo(
    () =>
      calcWeeklyCompetitionSummary(arcadeRows, todayKey, {
        scope: effectiveScope,
        gameId: activeGameId,
      }),
    [arcadeRows, todayKey, effectiveScope, activeGameId]
  );

  const playerId = playerProfile?.playerId || "";
  const myClub = playerProfile?.club || "";
  const hasPlayedToday = (r) =>
    isOverall ? r.todayDone > 0 : Boolean(r.todayResult);

  // Filter strictly to active players in the selected window
  const modeBoard = useMemo(() => {
    if (isDailyView) {
      return rawBoard.filter((r) =>
        isOverall ? r.todayDone > 0 : Boolean(r.todayResult)
      );
    }
    if (isWeeklyView) {
      return rawBoard.filter((r) => r.weekGamesPlayed > 0);
    }
    if (isMonthlyView) {
      return rawBoard.filter((r) => (r.monthGamesPlayed || 0) > 0);
    }
    const active = rawBoard.filter((r) => r.totalPlayed > 0);
    return active.length > 0 ? active : rawBoard;
  }, [rawBoard, isDailyView, isWeeklyView, isMonthlyView, isOverall]);

  // Count supporters per club in the active view so the dropdown shows live numbers
  const clubCounts = useMemo(() => {
    const counts = {};
    modeBoard.forEach((r) => {
      if (r.club) counts[r.club] = (counts[r.club] || 0) + 1;
    });
    return counts;
  }, [modeBoard]);

  // Apply Club Supporter filter (re-ranking cleanly inside the selected club)
  const filteredBoard = useMemo(() => {
    if (selectedClub === "all") return modeBoard;
    return modeBoard.filter((r) => r.club === selectedClub);
  }, [modeBoard, selectedClub]);

  const topRows = filteredBoard.slice(0, TOP_LIMIT);
  const myIndex = filteredBoard.findIndex((r) => r.playerId === playerId);
  const pinnedMe =
    myIndex >= TOP_LIMIT
      ? { row: filteredBoard[myIndex], rank: myIndex + 1 }
      : null;

  const visibleTiers = useMemo(() => {
    const map = {};
    const top = filteredBoard.slice(0, TOP_LIMIT);
    const meIdx = filteredBoard.findIndex((r) => r.playerId === playerId);
    const rowsToCalc =
      meIdx >= TOP_LIMIT ? [...top, filteredBoard[meIdx]] : top;
    rowsToCalc.forEach((r) => {
      if (r?.playerId && !map[r.playerId]) {
        map[r.playerId] = calcPlayerProgression(
          arcadeRows,
          r.playerId,
          todayKey,
          { scope: effectiveScope }
        ).careerTier;
      }
    });
    return map;
  }, [filteredBoard, playerId, arcadeRows, todayKey, effectiveScope]);

  const dailyLeader =
    canRevealToday && filteredBoard[0] && hasPlayedToday(filteredBoard[0])
      ? filteredBoard[0]
      : null;
  const weeklyLeader =
    filteredBoard[0] && filteredBoard[0].weekGamesPlayed > 0
      ? filteredBoard[0]
      : null;
  const monthlyLeader =
    filteredBoard[0] && (filteredBoard[0].monthGamesPlayed || 0) > 0
      ? filteredBoard[0]
      : null;
  const allTimeLeader =
    filteredBoard[0] && filteredBoard[0].totalPlayed > 0
      ? filteredBoard[0]
      : null;
  const activePlayersCount = filteredBoard.length;

  const isOpen = collapsible ? expanded : true;

  const headingText = isOverall
    ? "🏆 Daily, Weekly & Overall Leaderboard"
    : `🏆 ${targetMeta.icon} ${targetMeta.name} Leaderboard`;

  const formatAvgCell = (val, daysCount) => {
    if (!daysCount || val <= 0) return <span className="sub">—</span>;
    return (
      <span
        className="arc-avg-val"
        title={`Average across ${daysCount} active day${daysCount === 1 ? "" : "s"}`}
      >
        {val.toLocaleString()}
        <small>/d</small>
      </span>
    );
  };

  const renderPlayerRow = (row, rankNum, extraClass = "") => {
    const isMe = row.playerId === playerId;
    const isReigningWeeklyChamp = weeklySummary.reigningChampIds.has(
      row.playerId
    );
    const weeklyTitles =
      weeklySummary.weeklyTitlesByPlayer.get(row.playerId) || 0;

    const rankedEligible = isDailyView
      ? canRevealToday && hasPlayedToday(row)
      : isWeeklyView
        ? row.weekGamesPlayed > 0
        : isMonthlyView
          ? (row.monthGamesPlayed || 0) > 0
          : row.totalPlayed > 0;

    const medal = rankedEligible
      ? rankNum === 1
        ? "🥇"
        : rankNum === 2
          ? "🥈"
          : rankNum === 3
            ? "🥉"
            : rankNum
      : isDailyView && !canRevealToday
        ? "•"
        : rankNum;

    const compactGameResultSummary = (rawSummary) => {
      const s = String(rawSummary || "").trim();
      if (!s) return "";
      if (s.length <= 14) return s;
      const stripped = s.replace(/\s*\([^)]*\)\s*/g, "").trim();
      return stripped.length > 0 && stripped.length <= 14
        ? stripped
        : `${s.slice(0, 13)}…`;
    };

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
              className="arc-lb-today-combo"
              title={`${row.nickname}: ${row.todayPts.toLocaleString()} pts across ${row.todayDone} game${row.todayDone === 1 ? "" : "s"} today`}
            >
              <span className="arc-lb-res-tag">{row.todayDone}g</span>
              <span className="arc-lb-pill is-won">
                {row.todayPts.toLocaleString()}
              </span>
            </span>
          );
      }
    } else if (row.todayResult) {
      const shortRes = compactGameResultSummary(row.todayResult.summary);
      todayCell =
        !canRevealToday && !isMe ? (
          <span
            className="arc-lb-pill is-locked"
            title={`Finish today's ${targetMeta.name} to reveal ${row.nickname}'s result`}
          >
            &#128274;
          </span>
        ) : (
          <span
            className="arc-lb-today-combo"
            title={`${row.nickname}: ${row.todayResult.summary} (${row.todayResult.score} pts)`}
          >
            {shortRes && <span className="arc-lb-res-tag">{shortRes}</span>}
            <span
              className={`arc-lb-pill ${
                row.todayResult.won ? "is-won" : "is-lost"
              }`}
            >
              {row.todayResult.score}
            </span>
          </span>
        );
    }

    const weekTitle =
      row.weekActiveDays > WEEKLY_COUNTED_DAYS
        ? `Best ${WEEKLY_COUNTED_DAYS} of ${row.weekActiveDays} days counted (${row.weekBest5Pts.toLocaleString()} pts · raw ${row.weekRawPts.toLocaleString()} pts)`
        : `${row.weekBest5Pts.toLocaleString()} pts across ${row.weekActiveDays} day${row.weekActiveDays === 1 ? "" : "s"} this week`;

    const weekCell = (
      <span className="arc-week-score" title={weekTitle}>
        <strong>{row.weekBest5Pts.toLocaleString()}</strong>
        <small className="arc-week-days-tag">
          {row.weekCountedDays}/{WEEKLY_COUNTED_DAYS}d
        </small>
      </span>
    );

    const monthCell = (
      <span
        className="arc-week-score"
        title={`${curMonthLabel}: ${(row.monthPts || 0).toLocaleString()} pts across ${row.monthActiveDays || 0} active day${row.monthActiveDays === 1 ? "" : "s"}`}
      >
        <strong>{(row.monthPts || 0).toLocaleString()}</strong>
        <small className="arc-week-days-tag">{row.monthActiveDays || 0}d</small>
      </span>
    );

    const allTimeCell = <strong>{row.totalPts.toLocaleString()}</strong>;

    const avgCell = isWeeklyView
      ? formatAvgCell(row.weekAvgPerDay, row.weekCountedDays)
      : isMonthlyView
        ? formatAvgCell(row.monthAvgPerDay, row.monthActiveDays)
        : formatAvgCell(row.avgPerDay, row.activeDays);

    return (
      <tr
        key={`${extraClass}${row.playerId}`}
        className={`${isMe ? "is-me-row" : ""} ${trackedRivalId && row.playerId === trackedRivalId && !isMe ? "is-rival-row" : ""} ${extraClass}`.trim()}
      >
        <td className="num arc-col-rank">{medal}</td>
        <td className="arc-col-player">
          <button
            type="button"
            className="arc-lb-player arc-lb-player-btn"
            title={`View ${row.nickname}'s career card, crowns & achievements`}
            onClick={() => {
              hapticTap(6);
              onSelectPlayer?.({
                playerId: row.playerId,
                nickname: row.nickname,
                club: row.club || "",
                isSupporter: Boolean(row.isSupporter),
                rank: rankedEligible ? rankNum : undefined,
                initialTab: isDailyView ? "today" : "trophies",
              });
            }}
          >
            {row.club && <ClubBadge code={row.club} showCode={false} />}
            <span className="arc-lb-name">{row.nickname}</span>
            {visibleTiers[row.playerId] && (
              <span
                className={`arc-lb-lvl ${
                  visibleTiers[row.playerId].level >= 50
                    ? "is-p4"
                    : visibleTiers[row.playerId].level >= 25
                      ? "is-p3"
                      : visibleTiers[row.playerId].level >= 10
                        ? "is-p2"
                        : "is-p1"
                }`}
                title={`Level ${visibleTiers[row.playerId].level} · ${visibleTiers[row.playerId].current.name} (${visibleTiers[row.playerId].totalXp.toLocaleString()} XP)`}
              >
                Lv {visibleTiers[row.playerId].level}
              </span>
            )}
            {isReigningWeeklyChamp && (
              <span
                className="arc-champ-flair"
                title={`Reigning Weekly Champion${weeklyTitles > 1 ? ` (${weeklyTitles}× Weekly Titles)` : ""}`}
              >
                🏆
              </span>
            )}
            {row.isSupporter && (
              <span
                className="arc-sup-badge"
                title="Footy Daily Arcade Supporter"
              >
                ☕
              </span>
            )}
            {cardsFlairByPlayer?.[row.playerId] && (
              <span
                className="arc-cards-lb-flair"
                title={`${cardsFlairByPlayer[row.playerId].tierLabel} · ${cardsFlairByPlayer[row.playerId].ownedUnique}/${cardsFlairByPlayer[row.playerId].totalRoster} 2027 cards (${cardsFlairByPlayer[row.playerId].completedClubs}/18 clubs)`}
              >
                {cardsFlairByPlayer[row.playerId].tierIcon}
              </span>
            )}
            {trackedRivalId && row.playerId === trackedRivalId && !isMe && (
              <span className="arc-rival-tag" title="Your tracked rival">
                ⚔️
              </span>
            )}
            {isMe && <span className="reveal-me-tag">You</span>}
          </button>
        </td>
        {isDailyView ? (
          <>
            <td className="r num arc-col-today">{todayCell}</td>
            <td className="r num arc-col-pts">{allTimeCell}</td>
            <td className="r num arc-col-avg">{avgCell}</td>
          </>
        ) : isWeeklyView ? (
          <>
            <td className="r num arc-col-pts">{weekCell}</td>
            <td className="r num arc-col-today">{todayCell}</td>
            <td className="r num arc-col-avg">{avgCell}</td>
          </>
        ) : isMonthlyView ? (
          <>
            <td className="r num arc-col-pts">{monthCell}</td>
            <td className="r num arc-col-today">{todayCell}</td>
            <td className="r num arc-col-avg">{avgCell}</td>
          </>
        ) : (
          <>
            <td className="r num arc-col-pts">{allTimeCell}</td>
            <td className="r num arc-col-today">{todayCell}</td>
            <td className="r num arc-col-avg">{avgCell}</td>
          </>
        )}
      </tr>
    );
  };

  const emptyMessage =
    selectedClub !== "all"
      ? isDailyView
        ? `No ${clubName(selectedClub)} supporters have finished ${
            isOverall ? "a game" : targetMeta.name
          } today yet.`
        : isWeeklyView
          ? `No ${clubName(selectedClub)} supporters have played ${
              isOverall ? "this week" : `${targetMeta.name} this week`
            } yet.`
          : isMonthlyView
            ? `No ${clubName(selectedClub)} supporters have played in ${curMonthLabel} yet.`
            : `No ${clubName(selectedClub)} supporters on this leaderboard yet.`
      : isDailyView
        ? `No one has finished ${
            isOverall ? "a game" : targetMeta.name
          } today yet — set the pace!`
        : isWeeklyView
          ? `New Weekly Championship underway (${weeklySummary.currentWeek.label}) — play today to claim #1!`
          : isMonthlyView
            ? `${curMonthLabel} Monthly Season just tipped off — play today to lead the race!`
            : "No scores recorded yet.";

  const curWeek = weeklySummary.currentWeek;
  const lastWeek = weeklySummary.lastCompletedWeek;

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
            className={isWeeklyView ? "active" : ""}
            onClick={() => {
              hapticTap(5);
              setSortBy("week");
            }}
          >
            This Week
          </button>
          <button
            type="button"
            className={isMonthlyView ? "active" : ""}
            onClick={() => {
              hapticTap(5);
              setSortBy("month");
            }}
          >
            📅 {curMonthLabel}
          </button>
          <button
            type="button"
            className={!isDailyView && !isWeeklyView && !isMonthlyView ? "active" : ""}
            onClick={() => {
              hapticTap(5);
              setSortBy("total");
            }}
          >
            All-Time
          </button>
        </div>

        <div className="arc-sublb-right-ctrls">
          <select
            className="arc-lb-select arc-lb-club-select"
            aria-label="Filter leaderboard by AFL club supporters"
            value={selectedClub}
            onChange={(e) => {
              hapticTap(5);
              setSelectedClub(e.target.value);
            }}
          >
            <option value="all">
              All Clubs ({modeBoard.length})
            </option>
            {myClub && CONFIG.CLUBS[myClub] && (
              <option value={myClub}>
                ★ {clubName(myClub)} ({clubCounts[myClub] || 0})
              </option>
            )}
            {SORTED_CLUB_CODES.filter((code) => code !== myClub).map((code) => (
              <option key={code} value={code}>
                {clubName(code)} ({clubCounts[code] || 0})
              </option>
            ))}
          </select>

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

      {/* Weekly Competition Mode Banner + Last Week's Podium */}
      {isWeeklyView && (
        <div className="arc-week-comp-banner">
          <div className="arc-week-comp-top">
            <div>
              <div className="arc-week-comp-kicker">
                🏆 WEEKLY CHAMPIONSHIP · {curWeek.label.toUpperCase()}
              </div>
              <div className="arc-week-comp-rule">
                <strong>Best {WEEKLY_COUNTED_DAYS} of 7 days</strong> count
                (Mon–Sun) — miss a busy day without losing ground.
              </div>
            </div>
            <div className="arc-week-comp-right">
              <span className="pill p-info">
                {curWeek.daysRemaining === 1
                  ? "Final day (Sun)"
                  : `${curWeek.daysRemaining} days left`}
              </span>
              {weeklySummary.pastCompletedWeeks.length > 0 && (
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={() => {
                    hapticTap(5);
                    setShowPastWeeks((v) => !v);
                  }}
                >
                  {showPastWeeks
                    ? "Hide Champions"
                    : `Past Winners (${weeklySummary.pastCompletedWeeks.length})`}
                </button>
              )}
            </div>
          </div>

          {lastWeek && lastWeek.podium.length > 0 && (
            <div className="arc-week-podium">
              <span className="arc-week-podium-lbl">
                Last Week ({lastWeek.label}):
              </span>
              {lastWeek.podium.map((p) => (
                <button
                  key={p.playerId}
                  type="button"
                  className="arc-week-podium-chip"
                  onClick={() => {
                    hapticTap(5);
                    onSelectPlayer?.({
                      playerId: p.playerId,
                      nickname: p.nickname,
                      club: p.club || "",
                      isSupporter: Boolean(p.isSupporter),
                      initialTab: "trophies",
                    });
                  }}
                >
                  <span>
                    {p.rank === 1 ? "🥇" : p.rank === 2 ? "🥈" : "🥉"}
                  </span>
                  {p.club && <ClubBadge code={p.club} showCode={false} />}
                  <strong>{p.nickname}</strong>
                  <small>{p.best5Pts.toLocaleString()}</small>
                </button>
              ))}
            </div>
          )}

          {showPastWeeks && weeklySummary.pastCompletedWeeks.length > 0 && (
            <div className="arc-week-history">
              {weeklySummary.pastCompletedWeeks.map((wk) => (
                <div key={wk.weekStart} className="arc-week-hist-row">
                  <span className="arc-week-hist-lbl">{wk.label}</span>
                  <span className="arc-week-hist-win">
                    🏆{" "}
                    <strong>
                      {wk.winners.map((w) => w.nickname).join(" & ")}
                    </strong>{" "}
                    <small>({wk.topScore.toLocaleString()} pts)</small>
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {isMonthlyView && (
        <div className="arc-week-comp-banner">
          <div className="arc-week-comp-top">
            <div>
              <div className="arc-week-comp-kicker">
                🏆 MONTHLY SEASON · {curMonthLabel.toUpperCase()}
              </div>
              <div className="arc-week-comp-rule">
                Cumulative points across every day of <strong>{curMonthLabel}</strong>. Top 3 earn
                permanent silverware in their <strong>Monthly Trophy Cabinet</strong>!
              </div>
            </div>
          </div>
        </div>
      )}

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
            <th>
              {selectedClub !== "all"
                ? `${clubName(selectedClub)} Top ${TOP_LIMIT}`
                : `Top ${TOP_LIMIT}`}
            </th>
            {isDailyView ? (
              <>
                <th className="r arc-col-today">
                  {isOverall ? "Today" : "Result"}
                </th>
                <th className="r arc-col-pts">All-Time</th>
                <th className="r arc-col-avg" title="Average points per active day played">
                  Avg/Day
                </th>
              </>
            ) : isWeeklyView ? (
              <>
                <th
                  className="r arc-col-pts"
                  title={`Best ${WEEKLY_COUNTED_DAYS} daily totals from Mon–Sun`}
                >
                  Week (Best 5)
                </th>
                <th className="r arc-col-today">Today</th>
                <th
                  className="r arc-col-avg"
                  title="Weekly average across counted days"
                >
                  Avg/Day
                </th>
              </>
            ) : isMonthlyView ? (
              <>
                <th
                  className="r arc-col-pts"
                  title={`Total points earned in ${curMonthLabel}`}
                >
                  {curMonthLabel}
                </th>
                <th className="r arc-col-today">Today</th>
                <th
                  className="r arc-col-avg"
                  title={`Average points per active day in ${curMonthLabel}`}
                >
                  Avg/Day
                </th>
              </>
            ) : (
              <>
                <th className="r arc-col-pts">All-Time</th>
                <th className="r arc-col-today">Today</th>
                <th
                  className="r arc-col-avg"
                  title="Average points per active day played"
                >
                  Avg/Day
                </th>
              </>
            )}
          </tr>
        </thead>
        <tbody>
          {topRows.length === 0 ? (
            <tr>
              <td colSpan={5} className="arc-lb-empty">
                {emptyMessage}
              </td>
            </tr>
          ) : (
            <>
              {topRows.map((row, idx) => renderPlayerRow(row, idx + 1))}
              {pinnedMe && (
                <>
                  <tr className="arc-lb-sep-row" aria-hidden="true">
                    <td colSpan={5}>• • • &nbsp;Your Position</td>
                  </tr>
                  {renderPlayerRow(
                    pinnedMe.row,
                    pinnedMe.rank,
                    "arc-lb-pinned-me"
                  )}
                </>
              )}
            </>
          )}
        </tbody>
      </table>

      {filteredBoard.length > TOP_LIMIT && (
        <div className="arc-lb-foot-note">
          Showing Top {TOP_LIMIT} of {filteredBoard.length}{" "}
          {selectedClub !== "all" ? `${clubName(selectedClub)} ` : ""}
          {isDailyView
            ? "players today"
            : isWeeklyView
              ? "players this week"
              : isMonthlyView
                ? `players in ${curMonthLabel}`
                : "players"}
          {myIndex >= 0 && (!isDailyView || canRevealToday)
            ? ` · You are #${myIndex + 1}`
            : ""}
        </div>
      )}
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
    : isWeeklyView
      ? weeklyLeader
        ? `Week Leader: ${weeklyLeader.nickname} (${weeklyLeader.weekBest5Pts.toLocaleString()} pts)`
        : "New week underway — set the pace!"
      : isMonthlyView
        ? monthlyLeader
          ? `${curMonthLabel} Leader: ${monthlyLeader.nickname} (${(monthlyLeader.monthPts || 0).toLocaleString()} pts)`
          : `${curMonthLabel} underway — set the pace!`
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
            {myIndex >= 0 && (!isDailyView || canRevealToday)
              ? ` · You: #${myIndex + 1}`
              : ""}
          </span>
        </div>
        <div className="arc-sublb-head-right">
          <span className="pill p-info">
            {activePlayersCount}{" "}
            {isDailyView ? "today" : isWeeklyView ? "this wk" : ""}
          </span>
          <span className="arc-sublb-chev">{isOpen ? "▲" : "▼"}</span>
        </div>
      </button>

      {isOpen && <div className="arc-sublb-body">{tableContent}</div>}
    </div>
  );
}
