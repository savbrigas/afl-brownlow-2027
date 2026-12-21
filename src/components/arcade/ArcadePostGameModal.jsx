import { useEffect, useState } from "react";
import { XP_REWARDS } from "../../lib/arcadeProgression";
import { getArcadeShareUrl } from "../../lib/arcadeService";
import { shareResult } from "../../lib/arcadeShare";
import { fireConfetti } from "../../lib/confetti";
import { hapticTap } from "../../lib/haptics";
import { MidnightCountdown } from "./ArcadeDailyWidgets";

function shortPbValue(summary, score) {
  const s = String(summary || "").trim();
  if (!s) return `${score}`;
  const compact = s.replace(/\s*\([^)]*\)/g, "").trim();
  return compact.length <= 12 ? compact : `${score} pts`;
}

export function ArcadePostGameModal({
  gameMeta,
  result,
  puzzleNum,
  userStats,
  comparison = null,
  xpDelta = null,
  completedCount = 0,
  totalGames = 12,
  nextGame = null,
  onPlayNext,
  onViewLeaderboard,
  onOpenTrophies,
  onToast,
  onClose,
  playerName = "",
}) {
  const [copied, setCopied] = useState(false);
  const [animXp, setAnimXp] = useState(0);
  const [barWidth, setBarWidth] = useState(() =>
    xpDelta?.leveledUp
      ? 0
      : xpDelta?.prevTier?.progressPct ?? xpDelta?.nextTier?.progressPct ?? 0
  );

  const targetXp = xpDelta?.xpEarned || 0;
  const targetBarPct = xpDelta?.nextTier?.progressPct ?? 0;
  const didLevelUp = Boolean(xpDelta?.leveledUp);

  useEffect(() => {
    if (!xpDelta || xpDelta.isArchive) return undefined;
    let rafId = 0;
    const startTs = performance.now();
    const duration = 760;

    if (didLevelUp) {
      hapticTap([14, 28, 18]);
      fireConfetti();
    }

    const tick = (now) => {
      const t = Math.min(1, (now - startTs) / duration);
      const eased = 1 - Math.pow(1 - t, 3);
      setAnimXp(Math.round(targetXp * eased));
      if (t === 1) {
        setBarWidth(targetBarPct);
      }
      if (t < 1) {
        rafId = window.requestAnimationFrame(tick);
      }
    };

    const barTimer = window.setTimeout(() => {
      setBarWidth(targetBarPct);
    }, 90);
    rafId = window.requestAnimationFrame(tick);

    return () => {
      window.cancelAnimationFrame(rafId);
      window.clearTimeout(barTimer);
    };
  }, [xpDelta, targetXp, targetBarPct, didLevelUp]);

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

  // Live Podium XP projection if currently Top 3 today with 2+ players
  const projectedPodium =
    !xpDelta?.isArchive &&
    score > 0 &&
    (comparison?.totalPlayersToday || 0) >= 2 &&
    comparison?.dailyRank >= 1 &&
    comparison?.dailyRank <= 3
      ? {
          rank: comparison.dailyRank,
          medal:
            comparison.dailyRank === 1
              ? "🥇"
              : comparison.dailyRank === 2
                ? "🥈"
                : "🥉",
          xp: XP_REWARDS.dailyGamePodium[comparison.dailyRank - 1],
        }
      : null;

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

        {/* Satisfying Post-Game XP Summary, Level-Up Banner & Unlocked Achievements */}
        {xpDelta && !xpDelta.isArchive && xpDelta.nextTier && (
          <div
            className={`arc-post-xp-card ${
              xpDelta.leveledUp ? "is-levelup" : ""
            }`}
          >
            {xpDelta.leveledUp && (
              <div className="arc-post-lvlup-banner">
                <span>
                  🎉 <strong>LEVEL UP!</strong> LVL {xpDelta.prevTier?.level} &rarr;{" "}
                  <strong>LVL {xpDelta.nextTier.level}</strong>
                </span>
                {xpDelta.rankUp && (
                  <span className="arc-post-newrank">
                    {xpDelta.nextTier.current.icon}{" "}
                    {xpDelta.nextTier.current.name}
                  </span>
                )}
              </div>
            )}

            <div className="arc-post-xp-head">
              <div className="arc-lvl-cluster">
                <span className="arc-lvl-pill">
                  LVL {xpDelta.nextTier.level}
                </span>
                <strong style={{ fontSize: 12.5 }}>
                  {xpDelta.nextTier.current.icon}{" "}
                  {xpDelta.nextTier.current.name}
                </strong>
              </div>
              <span className="arc-post-xp-gain">
                +{animXp.toLocaleString()} XP
              </span>
            </div>

            {xpDelta.items.length > 0 && (
              <div className="arc-post-xp-chips">
                {xpDelta.items.map((it) => (
                  <span key={it.id} className="arc-post-xp-chip">
                    {it.icon} +{it.xp} {it.label}
                  </span>
                ))}
              </div>
            )}

            <div className="arc-tier-track arc-post-xp-track" aria-hidden="true">
              <div
                className="arc-tier-fill arc-post-xp-fill"
                style={{ width: `${barWidth}%` }}
              />
            </div>

            <div className="arc-post-xp-foot">
              <span>
                <strong>{xpDelta.nextTier.totalXp.toLocaleString()} XP</strong>{" "}
                total
              </span>
              <span>
                {xpDelta.nextTier.xpToNextLevel.toLocaleString()} XP to{" "}
                <strong>Lvl {xpDelta.nextTier.level + 1}</strong>
              </span>
            </div>

            {projectedPodium && (
              <div className="arc-post-podium-proj">
                {projectedPodium.medal} Currently{" "}
                <strong>#{projectedPodium.rank} Today</strong> · On track for{" "}
                <strong>+{projectedPodium.xp} Podium XP</strong>
              </div>
            )}

            {xpDelta.unlockedBadges.length > 0 && (
              <div className="arc-post-unlocked-wrap">
                <div className="arc-post-unlocked-kicker">
                  🎖️ Achievement{xpDelta.unlockedBadges.length > 1 ? "s" : ""}{" "}
                  Unlocked!
                </div>
                <div className="arc-post-unlocked-list">
                  {xpDelta.unlockedBadges.map((b, idx) => (
                    <button
                      key={b.id}
                      type="button"
                      className={`arc-post-unlocked-item tier-${b.tier}`}
                      style={{ animationDelay: `${idx * 90}ms` }}
                      onClick={() => {
                        hapticTap(6);
                        onClose?.();
                        onOpenTrophies?.();
                      }}
                    >
                      <span className="arc-post-unl-ico" aria-hidden="true">
                        {b.icon}
                      </span>
                      <div className="arc-post-unl-txt">
                        <strong>{b.name}</strong>
                        <span>{b.tierLabel}</span>
                      </div>
                      <span className="arc-xp-reward-tag">+{b.xpEarned} XP</span>
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}

        {xpDelta?.isArchive && (
          <div className="arc-post-archive-note">
            📅 Archive Replay · Play today&apos;s live daily puzzles to earn Career
            XP &amp; podium bonuses.
          </div>
        )}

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
                onViewLeaderboard?.();
              }}
            >
              Leaderboard
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
