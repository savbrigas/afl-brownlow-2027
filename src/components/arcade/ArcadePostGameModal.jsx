import { getArcadeShareUrl } from "../../lib/arcadeService";
import { hapticTap } from "../../lib/haptics";
import { MidnightCountdown } from "./ArcadeDailyWidgets";

export function ArcadePostGameModal({
  gameMeta,
  result,
  puzzleNum,
  userStats,
  completedCount = 0,
  totalGames = 12,
  nextGame = null,
  onPlayNext,
  onViewLeaderboard,
  onToast,
  onClose,
}) {
  if (!gameMeta || !result) return null;

  const won = Boolean(result.won);
  const score = Number(result.score) || 0;
  const st = userStats || { played: 1, winPct: won ? 100 : 0, curStreak: won ? 1 : 0, bestStreak: won ? 1 : 0 };

  const handleCopyShare = async () => {
    hapticTap(6);
    const fallback = `${gameMeta.icon} ${gameMeta.name} #${puzzleNum}\n${result.summary || `${score}/100`} · ${score} pts\nPlay: ${getArcadeShareUrl()}`;
    const text = result.share ? `${result.share}\n${getArcadeShareUrl()}` : fallback;
    try {
      await navigator.clipboard.writeText(text);
      onToast?.(`Copied ${gameMeta.name} result!`);
    } catch {
      onToast?.("Could not access clipboard");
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
            {won ? "✓" : "•"} {score} / 100 pts
          </div>
          <h2 className="nyt-post-title">
            {score >= 100
              ? "Genius!"
              : won
                ? "Well Played!"
                : "Nice Try!"}
          </h2>
          {result.summary && (
            <p className="nyt-post-sub">
              Result: <strong>{result.summary}</strong> · {completedCount}/
              {totalGames} completed today
            </p>
          )}
        </div>

        <div className="nyt-stats-grid" style={{ marginBottom: 14 }}>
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
            <strong>{st.bestStreak}</strong>
            <span>Best</span>
          </div>
        </div>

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
              Share Result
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
