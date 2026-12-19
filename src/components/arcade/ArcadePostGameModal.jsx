import { useState } from "react";
import { getArcadeShareUrl } from "../../lib/arcadeService";
import { shareResult } from "../../lib/arcadeShare";
import { hapticTap } from "../../lib/haptics";
import { MidnightCountdown } from "./ArcadeDailyWidgets";

function shortPbValue(summary, score) {
  const s = String(summary || "").trim();
  if (!s) return `${score}`;
  // Strip verbose parentheticals for the compact 4-box KPI cell (e.g. "93.5% (2,805/3,000)" -> "93.5%")
  const compact = s.replace(/\s*\([^)]*\)/g, "").trim();
  return compact.length <= 12 ? compact : `${score} pts`;
}

export function ArcadePostGameModal({
  gameMeta,
  result,
  puzzleNum,
  userStats,
  comparison = null,
  completedCount = 0,
  totalGames = 12,
  nextGame = null,
  onPlayNext,
  onViewLeaderboard,
  onToast,
  onClose,
  playerName = "",
}) {
  const [copied, setCopied] = useState(false);
  if (!gameMeta || !result) return null;

  const won = Boolean(result.won);
  const score = Number(result.score) || 0;
  const st = userStats || {
    played: 1,
    winPct: won ? 100 : 0,
    curStreak: won ? 1 : 0,
    bestStreak: won ? 1 : 0,
    bestScore: score,
    bestSummary: result.summary || "",
  };

  const headline =
    score >= 100
      ? "Genius!"
      : comparison?.pbStatus === "new_pb"
        ? "New Personal Best!"
        : comparison?.isDailyLeader && (comparison?.totalPlayersToday || 0) > 1
          ? "Today's Leader!"
          : won
            ? "Well Played!"
            : "Nice Try!";

  const shortResult = shortPbValue(result.summary, score);
  const bestPbDisplay = shortPbValue(
    comparison?.bestSummary || st.bestSummary,
    comparison?.bestScore ?? st.bestScore ?? score
  );

  const handleCopyShare = async () => {
    hapticTap(6);
    const fallback = `${gameMeta.icon} ${gameMeta.name} #${puzzleNum}\n${result.summary || `${score}/100`} · ${score} pts\nPlay: ${getArcadeShareUrl()}`;
    const text = result.share
      ? `${result.share}\n${getArcadeShareUrl()}`
      : fallback;
    const status = await shareResult(text, {
      gameId: gameMeta.id,
      score,
      from: playerName,
      onToast,
      copiedMsg: `Copied ${gameMeta.name} result!`,
    });
    if (status === "copied" || status === "shared") {
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2200);
    }
  };

  return (
    <div
      className="bd bd-mob-sheet"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose?.();
      }}
    >
      <div
        className="mod mod-mob-sheet nyt-post-mod"
        role="dialog"
        aria-modal="true"
        aria-label={`${gameMeta.name} completed`}
      >
        <div className="nyt-post-top">
          <span className="nyt-howto-kicker">
            {gameMeta.name} · Puzzle #{puzzleNum}
          </span>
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

        <div className="nyt-post-hero">
          <div className={`nyt-post-badge ${won ? "is-won" : "is-lost"}`}>
            {won ? "✓" : "•"} {result.summary ? `${shortResult} · ` : ""}
            {score} / 100 pts
          </div>
          <h2 className="nyt-post-title">{headline}</h2>
          <p className="nyt-post-sub">
            {result.summary ? (
              <>
                Result: <strong>{result.summary}</strong> ·{" "}
              </>
            ) : null}
            {completedCount}/{totalGames} completed today
          </p>
        </div>

        {/* Daily Field Stack-Up & Previous PB Comparison */}
        {comparison && (
          <div className="nyt-post-compare">
            <div className="nyt-post-cmp-row">
              <div className="nyt-post-cmp-left">
                <span className="nyt-post-cmp-k">🏆 Today&apos;s High Score</span>
                <strong className="nyt-post-cmp-v">
                  {comparison.dailyHigh.summary}
                  <small>
                    {" "}
                    ({comparison.dailyHigh.score} pts
                    {comparison.dailyHigh.leaderName
                      ? ` · ${comparison.dailyHigh.leaderName}`
                      : ""}
                    )
                  </small>
                </strong>
              </div>
              <div className="nyt-post-cmp-right">
                <span
                  className={`nyt-post-pill ${
                    comparison.isDailyLeader ? "is-gold" : "is-neutral"
                  }`}
                >
                  {comparison.totalPlayersToday <= 1
                    ? "🥇 Pace Setter"
                    : comparison.isDailyLeader
                      ? comparison.tiedAtRank > 1
                        ? `🥇 T-#1 of ${comparison.totalPlayersToday}`
                        : `🥇 #1 of ${comparison.totalPlayersToday}`
                      : `#${comparison.dailyRank} of ${comparison.totalPlayersToday}`}
                </span>
                {!comparison.isDailyLeader && comparison.gapToLeader > 0 && (
                  <span className="nyt-post-cmp-sub">
                    {comparison.gapToLeader} pts off #1
                  </span>
                )}
              </div>
            </div>

            <div className="nyt-post-cmp-row">
              <div className="nyt-post-cmp-left">
                <span className="nyt-post-cmp-k">⭐ Previous PB</span>
                <strong className="nyt-post-cmp-v">
                  {comparison.prevPb ? (
                    <>
                      {comparison.prevPb.summary ||
                        `${comparison.prevPb.score} pts`}
                      <small> ({comparison.prevPb.score} pts)</small>
                    </>
                  ) : (
                    <span>First time played</span>
                  )}
                </strong>
              </div>
              <div className="nyt-post-cmp-right">
                {comparison.pbStatus === "new_pb" && (
                  <span className="nyt-post-pill is-green">🔥 New PB!</span>
                )}
                {comparison.pbStatus === "tied_pb" && (
                  <span className="nyt-post-pill is-gold">⭐ Tied PB</span>
                )}
                {comparison.pbStatus === "first" && (
                  <span className="nyt-post-pill is-green">🎉 PB Set</span>
                )}
                {comparison.pbStatus === "below_pb" && (
                  <span className="nyt-post-pill is-neutral">
                    {comparison.gapToPb} pts off PB
                  </span>
                )}
              </div>
            </div>
          </div>
        )}

        <div className="nyt-stats-grid" style={{ marginBottom: 12 }}>
          <div className="nyt-stat-cell">
            <strong>{st.played}</strong>
            <span>Played</span>
          </div>
          <div className="nyt-stat-cell">
            <strong>{st.winPct}%</strong>
            <span>Win %</span>
          </div>
          <div className="nyt-stat-cell">
            <strong>{st.curStreak}</strong>
            <span>Streak</span>
          </div>
          <div className="nyt-stat-cell">
            <strong>{bestPbDisplay}</strong>
            <span>Best PB</span>
          </div>
        </div>

        {comparison?.dailyBest && comparison.dailyBest.bestDailyPts > 0 && (
          <div
            className={`nyt-post-daybest ${
              comparison.dailyBest.isNewBestDay ? "is-new" : ""
            }`}
          >
            {comparison.dailyBest.isNewBestDay ? (
              <>
                🏆 <strong>New Best Day Ever!</strong>{" "}
                {comparison.dailyBest.todayPts.toLocaleString()} pts today
              </>
            ) : (
              <>
                Today&apos;s Total:{" "}
                <strong>
                  {comparison.dailyBest.todayPts.toLocaleString()} pts
                </strong>{" "}
                · Best Day Ever:{" "}
                <strong>
                  {comparison.dailyBest.bestDailyPts.toLocaleString()} pts
                </strong>
              </>
            )}
          </div>
        )}

        <div className="nyt-post-cd">
          <MidnightCountdown prefix="Next puzzles in" />
        </div>

        <div className="nyt-post-actions">
          {nextGame ? (
            <button
              type="button"
              className="btn nyt-pill-dark"
              onClick={() => {
                hapticTap(7);
                onClose?.();
                onPlayNext?.(nextGame.id);
              }}
            >
              Play Next: {nextGame.name} &rarr;
            </button>
          ) : (
            <button
              type="button"
              className="btn nyt-pill-dark"
              onClick={() => {
                hapticTap(7);
                onClose?.();
                onViewLeaderboard?.();
              }}
            >
              All {totalGames} Complete · View Leaderboard &rarr;
            </button>
          )}

          <div className="nyt-post-sec-row">
            <button
              type="button"
              className="btn nyt-pill-outline"
              onClick={handleCopyShare}
            >
              {copied ? "✓ Copied to clipboard!" : "Share Result"}
            </button>
            <button
              type="button"
              className="btn nyt-pill-outline"
              onClick={() => {
                hapticTap(5);
                onClose?.();
              }}
            >
              Admire Board
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
