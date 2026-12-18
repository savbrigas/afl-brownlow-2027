import { useMemo } from "react";
import { extractRowStage } from "../../lib/arcadeCrowdStats";
import { hapticTap } from "../../lib/haptics";
import { MidnightCountdown } from "./ArcadeDailyWidgets";

const STAGE_CONFIG = {
  footydle: { max: 7, mode: "tries", prefix: "Guess" },
  careerpath: { max: 6, mode: "clues", prefix: "Clue" },
  blindbox: { max: 5, mode: "clues", prefix: "Clue" },
  teammatechain: { max: 6, mode: "hops", prefix: "Hop" },
};

const SCORE_TIERS = [
  { key: "100", label: "100", match: (s) => s >= 100 },
  { key: "80", label: "80–99", match: (s) => s >= 80 && s < 100 },
  { key: "60", label: "60–79", match: (s) => s >= 60 && s < 80 },
  { key: "40", label: "40–59", match: (s) => s >= 40 && s < 60 },
  { key: "low", label: "< 40", match: (s) => s < 40 },
];

export function ArcadeGameStatsModal({
  gameMeta,
  userStats,
  arcadeRows = [],
  playerId = "",
  onClose,
}) {
  const myGameRows = useMemo(() => {
    if (!gameMeta?.id || !playerId) return [];
    return (arcadeRows || []).filter(
      (r) => r.player_id === playerId && r.game_id === gameMeta.id
    );
  }, [arcadeRows, playerId, gameMeta]);

  const distribution = useMemo(() => {
    if (!gameMeta?.id) return { title: "", buckets: [], maxCount: 0 };
    const stCfg = STAGE_CONFIG[gameMeta.id];
    if (stCfg) {
      const counts = {};
      for (let i = 1; i <= stCfg.max; i += 1) counts[i] = 0;
      counts.miss = 0;
      myGameRows.forEach((r) => {
        const st = extractRowStage(
          { ...(r.detail || {}), won: Boolean(r.won), summary: r.summary || "" },
          stCfg.mode
        );
        if (st === "miss") counts.miss += 1;
        else if (typeof st === "number" && st >= 1 && st <= stCfg.max) {
          counts[st] += 1;
        }
      });
      const buckets = [];
      for (let i = 1; i <= stCfg.max; i += 1) {
        buckets.push({
          key: String(i),
          label:
            stCfg.mode === "hops"
              ? `${i} ${i === 1 ? "Hop" : "Hops"}`
              : `${stCfg.prefix} ${i}`,
          count: counts[i],
        });
      }
      buckets.push({
        key: "miss",
        label: stCfg.mode === "hops" ? "DNF" : "Missed",
        count: counts.miss,
        isMiss: true,
      });
      return {
        title: "Your Solve Distribution",
        buckets,
        maxCount: buckets.reduce((m, b) => Math.max(m, b.count), 0),
      };
    }

    const buckets = SCORE_TIERS.map((tier) => ({
      key: tier.key,
      label: tier.label,
      count: myGameRows.filter((r) => tier.match(Number(r.score) || 0)).length,
    }));
    return {
      title: "Your Score Distribution",
      buckets,
      maxCount: buckets.reduce((m, b) => Math.max(m, b.count), 0),
    };
  }, [gameMeta, myGameRows]);

  if (!gameMeta) return null;

  const st = userStats || {
    played: 0,
    winPct: 0,
    curStreak: 0,
    bestStreak: 0,
    avgScore: 0,
    bestScore: 0,
    todayResult: null,
  };

  return (
    <div
      className="bd bd-mob-sheet"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose?.();
      }}
    >
      <div
        className="mod mod-mob-sheet nyt-stats-mod"
        role="dialog"
        aria-modal="true"
        aria-label={`${gameMeta.name} statistics`}
      >
        <div className="nyt-howto-head">
          <div>
            <div className="nyt-howto-kicker">{gameMeta.name}</div>
            <h2 className="nyt-howto-title">Statistics</h2>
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

        <div className="nyt-stats-grid">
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
            <span>Current Streak</span>
          </div>
          <div className="nyt-stat-cell">
            <strong>{st.bestStreak}</strong>
            <span>Max Streak</span>
          </div>
        </div>

        <div className="nyt-stats-subrow">
          <span>
            Average: <strong>{st.avgScore} pts</strong>
          </span>
          <span>
            Best: <strong>{st.bestScore} pts</strong>
          </span>
        </div>

        {st.played > 0 && distribution.buckets.length > 0 ? (
          <div className="nyt-stats-dist">
            <div className="nyt-stats-dist-title">{distribution.title}</div>
            <div className="arc-dist-list">
              {distribution.buckets.map((b) => {
                const barW =
                  distribution.maxCount > 0 && b.count > 0
                    ? Math.max(12, Math.round((b.count / distribution.maxCount) * 100))
                    : 0;
                return (
                  <div key={b.key} className="arc-dist-row nyt-stat-dist-row">
                    <span className="arc-dist-lbl">{b.label}</span>
                    <div className="arc-dist-track">
                      {b.count > 0 ? (
                        <div
                          className={`arc-dist-bar ${
                            b.isMiss ? "is-miss" : "is-me"
                          }`}
                          style={{ width: `${barW}%` }}
                        >
                          <span>{b.count}</span>
                        </div>
                      ) : (
                        <span className="arc-dist-zero">0</span>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        ) : (
          <div className="nyt-stats-empty">
            Complete your first {gameMeta.name} daily puzzle to track your streak
            and score history.
          </div>
        )}

        <div className="nyt-stats-foot">
          {st.todayResult ? (
            <div className="nyt-stats-today-pill">
              Today: <strong>{st.todayResult.summary}</strong> (
              {st.todayResult.score} pts)
            </div>
          ) : (
            <div className="sub" style={{ fontSize: 12 }}>
              Today&apos;s puzzle is still waiting.
            </div>
          )}
          <MidnightCountdown prefix="Next puzzle in" />
        </div>
      </div>
    </div>
  );
}
