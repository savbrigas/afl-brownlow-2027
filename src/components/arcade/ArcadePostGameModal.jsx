import { useEffect, useState } from "react";
import { getArcadeShareUrl } from "../../lib/arcadeService";
import { shareChallengeLink, shareResult } from "../../lib/arcadeShare";
import { fireConfetti } from "../../lib/confetti";
import { hapticTap } from "../../lib/haptics";
import { FESTIVE_GREETING, isFestivePeriod } from "../../lib/festiveTheme";
import { MidnightCountdown } from "./ArcadeDailyWidgets";
import { ArcadeSubLeaderboard } from "./ArcadeSubLeaderboard";

function formatGauntletTime(totalSec) {
  const s = Math.max(0, Math.round(Number(totalSec) || 0));
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return `${String(m).padStart(2, "0")}:${String(rem).padStart(2, "0")}`;
}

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
  arcadeRows = [],
  todayKey = "",
  playerProfile = null,
  effectiveScope = "public",
  boardScope = "public",
  isPublicMode = true,
  myStatsByGame = null,
  onSelectPlayer,
  onPlayNext,
  onViewLeaderboard,
  onOpenTrophies,
  onReportBug,
  onToast,
  onClose,
  playerName = "",
  unopenedPackCount = 0,
  onOpenPacks,
  activeChallenge = null,
  gauntlet = null,
}) {
  const [view, setView] = useState("summary");
  const [copied, setCopied] = useState(false);
  const [challenged, setChallenged] = useState(false);
  const [showXpDetail, setShowXpDetail] = useState(false);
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
    const duration = 700;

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
    }, 80);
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

  const dailyRankText = !comparison
    ? "—"
    : comparison.totalPlayersToday <= 1
      ? "#1"
      : comparison.isDailyLeader
        ? comparison.tiedAtRank > 1
          ? `T-#1/${comparison.totalPlayersToday}`
          : `#1/${comparison.totalPlayersToday}`
        : `#${comparison.dailyRank}/${comparison.totalPlayersToday}`;

  const dailyRankSub = !comparison
    ? ""
    : comparison.totalPlayersToday <= 1
      ? "Pace Setter"
      : comparison.isDailyLeader
        ? `High: ${shortPbValue(comparison.dailyHigh.summary, comparison.dailyHigh.score)}`
        : `${comparison.gapToLeader} pts off #1`;

  const pbSub = !comparison
    ? "Best PB"
    : comparison.pbStatus === "new_pb"
      ? "🔥 New PB!"
      : comparison.pbStatus === "tied_pb"
        ? "⭐ Tied PB"
        : comparison.pbStatus === "first"
          ? "PB Set"
          : comparison.prevPb
            ? `Prev: ${shortPbValue(comparison.prevPb.summary, comparison.prevPb.score)}`
            : "Best PB";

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

  const handleChallengeMate = async () => {
    hapticTap(7);
    const status = await shareChallengeLink({
      gameId: gameMeta.id,
      gameName: gameMeta.name,
      score,
      from: playerName || playerProfile?.name || "Your mate",
      onToast,
    });
    if (status === "copied" || status === "shared") {
      setChallenged(true);
      window.setTimeout(() => setChallenged(false), 2200);
    }
  };

  const challengeMatch =
    activeChallenge &&
    activeChallenge.game === gameMeta.id &&
    Number(activeChallenge.beat) > 0 &&
    activeChallenge.from
      ? {
          from: activeChallenge.from,
          mateScore: Number(activeChallenge.beat),
          diff: score - Number(activeChallenge.beat),
        }
      : null;

  return (
    <div
      className="bd bd-mob-sheet"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose?.();
      }}
    >
      <div
        className={`mod mod-mob-sheet nyt-post-mod arc-post-clean ${
          view === "leaderboard" ? "arc-pg-lb-mod" : ""
        }`}
        role="dialog"
        aria-modal="true"
        aria-label={
          view === "leaderboard"
            ? `${gameMeta.name} daily leaderboard`
            : `${gameMeta.name} completed`
        }
      >
        {view === "leaderboard" ? (
          <>
            <div className="nyt-post-top">
              <button
                type="button"
                className="arc-pg-back-btn"
                onClick={() => {
                  hapticTap(5);
                  setView("summary");
                }}
              >
                &larr; Summary
              </button>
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

            <div className="arc-pg-lb-head">
              <h2 className="arc-pg-lb-title">
                {gameMeta.icon} {gameMeta.name} · Today&apos;s Board
              </h2>
              <span className="arc-pg-prog-txt">
                Puzzle #{puzzleNum} · Your result: {shortResult} ({score} pts)
              </span>
            </div>

            <div className="arc-pg-lb-body">
              <ArcadeSubLeaderboard
                gameMeta={gameMeta}
                arcadeRows={arcadeRows}
                todayKey={todayKey}
                playerProfile={playerProfile}
                effectiveScope={effectiveScope}
                boardScope={boardScope}
                isPublicMode={isPublicMode}
                iFinishedToday
                myStatsByGame={myStatsByGame}
                completedTodayCount={completedCount}
                collapsible={false}
                onSelectPlayer={onSelectPlayer}
              />
            </div>

            <div className="nyt-post-actions" style={{ marginTop: 12 }}>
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
                  All {totalGames} Complete · Overall Board &rarr;
                </button>
              )}
              <div className="nyt-post-sec-row">
                <button
                  type="button"
                  className="btn nyt-pill-outline"
                  onClick={handleCopyShare}
                >
                  {copied ? "✓ Copied!" : "Share Result"}
                </button>
                <button
                  type="button"
                  className="btn nyt-pill-outline"
                  onClick={() => {
                    hapticTap(5);
                    setView("summary");
                  }}
                >
                  &larr; Back to Summary
                </button>
              </div>
            </div>
          </>
        ) : (
          <>
            {/* 1. Compact Header */}
            <div className="nyt-post-top">
              <span className="nyt-howto-kicker">
                {gameMeta.name} · #{puzzleNum}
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

            <div className="arc-pg-hero">
              <h2 className="arc-pg-title">{headline}</h2>
              <div className="arc-pg-meta-row">
                <span className={`nyt-post-badge ${won ? "is-won" : "is-lost"}`}>
                  {won ? "✓" : "•"} {result.summary ? `${shortResult} · ` : ""}
                  {score} pts
                </span>
                <span className="arc-pg-prog-txt">
                  {completedCount}/{totalGames} today
                </span>
              </div>
            </div>

            {/* #2 — Head-to-Head You vs Mate Scorecard */}
            {challengeMatch && (
              <div
                className={`arc-h2h-card ${
                  challengeMatch.diff > 0
                    ? "is-win"
                    : challengeMatch.diff < 0
                      ? "is-loss"
                      : "is-tie"
                }`}
              >
                <div className="arc-h2h-head">
                  <span>⚔️ Head-to-Head Challenge</span>
                  <strong>
                    {challengeMatch.diff > 0
                      ? `🏆 You won by +${challengeMatch.diff} pts!`
                      : challengeMatch.diff < 0
                        ? `${challengeMatch.from} holds by ${Math.abs(challengeMatch.diff)} pts`
                        : "🤝 Dead Heat!"}
                  </strong>
                </div>
                <div className="arc-h2h-grid">
                  <div className="arc-h2h-side">
                    <span>You</span>
                    <strong>{score} pts</strong>
                  </div>
                  <span className="arc-h2h-vs">VS</span>
                  <div className="arc-h2h-side">
                    <span>{challengeMatch.from}</span>
                    <strong>{challengeMatch.mateScore} pts</strong>
                  </div>
                </div>
              </div>
            )}

            {/* #1 — Daily Gauntlet Speedrun Banner */}
            {gauntlet?.finishedAll ? (
              <div className="arc-gauntlet-banner is-done">
                <div className="arc-gauntlet-banner-row">
                  <span>⚡ Daily Gauntlet Complete!</span>
                  <strong>⏱ {formatGauntletTime(gauntlet.elapsedSec)}</strong>
                </div>
                <div className="arc-gauntlet-banner-sub">
                  {gauntlet.isNewBest
                    ? "🔥 New Fastest Sweep Personal Best!"
                    : gauntlet.bestSec
                      ? `Fastest Sweep PB: ${formatGauntletTime(gauntlet.bestSec)}`
                      : "All 12 puzzles swept back-to-back!"}
                </div>
              </div>
            ) : gauntlet?.active ? (
              <div className="arc-gauntlet-banner">
                <div className="arc-gauntlet-banner-row">
                  <span>⚡ Gauntlet Mode Active</span>
                  <strong>⏱ {formatGauntletTime(gauntlet.elapsedSec)}</strong>
                </div>
                <div className="arc-gauntlet-banner-sub">
                  Keep rolling — {Math.max(0, totalGames - completedCount)} game
                  {totalGames - completedCount === 1 ? "" : "s"} left in today&apos;s sweep!
                </div>
              </div>
            ) : null}

            {/* 2. Unified 3-Stat Strip (Rank · Personal Best · Streak) */}
            <div className="arc-pg-kpi-row">
              <div className="arc-pg-kpi">
                <span className="arc-pg-kpi-k">Today</span>
                <strong className="arc-pg-kpi-v">{dailyRankText}</strong>
                {dailyRankSub && <span className="arc-pg-kpi-s">{dailyRankSub}</span>}
              </div>
              <div className="arc-pg-kpi">
                <span className="arc-pg-kpi-k">Best PB</span>
                <strong className="arc-pg-kpi-v">{bestPbDisplay}</strong>
                <span
                  className={`arc-pg-kpi-s ${
                    comparison?.pbStatus === "new_pb" ||
                    comparison?.pbStatus === "first"
                      ? "is-good"
                      : ""
                  }`}
                >
                  {pbSub}
                </span>
              </div>
              <div className="arc-pg-kpi">
                <span className="arc-pg-kpi-k">Streak</span>
                <strong className="arc-pg-kpi-v">{st.curStreak}</strong>
                <span className="arc-pg-kpi-s">
                  {st.winPct}% · {st.played}g
                </span>
              </div>
            </div>

            {/* 3. Streamlined XP & Level Bar */}
            {xpDelta && !xpDelta.isArchive && xpDelta.nextTier && (
              <div
                className={`arc-pg-xp ${xpDelta.leveledUp ? "is-levelup" : ""}`}
              >
                <div className="arc-pg-xp-top">
                  <div className="arc-pg-xp-lvl">
                    <span className="arc-lvl-pill">LVL {xpDelta.nextTier.level}</span>
                    <span className="arc-pg-rank-lbl">
                      {xpDelta.nextTier.current.icon} {xpDelta.nextTier.current.name}
                    </span>
                    {xpDelta.leveledUp && (
                      <span className="arc-pg-lvlup-tag">↑ LEVEL UP</span>
                    )}
                  </div>
                  <button
                    type="button"
                    className="arc-pg-xp-btn"
                    onClick={() => {
                      hapticTap(5);
                      setShowXpDetail((v) => !v);
                    }}
                    aria-expanded={showXpDetail}
                    title="Tap to see XP breakdown"
                  >
                    +{animXp.toLocaleString()} XP{" "}
                    <span className="arc-pg-caret">{showXpDetail ? "▴" : "▾"}</span>
                  </button>
                </div>

                <div className="arc-tier-track arc-pg-track" aria-hidden="true">
                  <div
                    className="arc-tier-fill arc-post-xp-fill"
                    style={{ width: `${barWidth}%` }}
                  />
                </div>

                <div className="arc-pg-xp-sub">
                  <span>
                    {xpDelta.nextTier.xpToNextLevel.toLocaleString()} XP to Lvl{" "}
                    {xpDelta.nextTier.level + 1}
                  </span>
                  <span>{xpDelta.nextTier.totalXp.toLocaleString()} total</span>
                </div>

                {showXpDetail && xpDelta.items.length > 0 && (
                  <div className="arc-post-xp-chips" style={{ marginTop: 8 }}>
                    {xpDelta.items.map((it) => (
                      <span key={it.id} className="arc-post-xp-chip">
                        {it.icon} +{it.xp} {it.label}
                      </span>
                    ))}
                  </div>
                )}

                {xpDelta.unlockedBadges.length > 0 && (
                  <button
                    type="button"
                    className="arc-pg-badge-pill"
                    onClick={() => {
                      hapticTap(6);
                      onClose?.();
                      onOpenTrophies?.();
                    }}
                  >
                    <span>
                      🏅 Unlocked:{" "}
                      <strong>
                        {xpDelta.unlockedBadges[0].icon}{" "}
                        {xpDelta.unlockedBadges[0].name}
                      </strong>
                      {xpDelta.unlockedBadges.length > 1
                        ? ` +${xpDelta.unlockedBadges.length - 1} more`
                        : ` (${xpDelta.unlockedBadges[0].tierLabel})`}
                    </span>
                    <span className="arc-pg-badge-cta">View &rarr;</span>
                  </button>
                )}
              </div>
            )}

            {xpDelta?.isArchive && (
              <div className="arc-post-archive-note">
                📅 Archive Replay · Play today&apos;s live puzzles for Career XP.
              </div>
            )}

            {/* 4. Primary Actions (always visible above the fold) */}
            <div className="nyt-post-actions" style={{ marginTop: 12 }}>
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
                  {gauntlet?.active
                    ? `⚡ Next Gauntlet: ${nextGame.name} →`
                    : `Play Next: ${nextGame.name} →`}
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
                  All {totalGames} Complete · Leaderboard &rarr;
                </button>
              )}

              {onOpenPacks && unopenedPackCount > 0 && (
                <button
                  type="button"
                  className="btn arc-pg-pack-banner"
                  onClick={() => {
                    hapticTap(10);
                    onClose?.();
                    onOpenPacks();
                  }}
                >
                  <span className="arc-pg-pack-banner-ico" aria-hidden="true">🃏</span>
                  <span className="arc-pg-pack-banner-copy">
                    <strong>
                      {unopenedPackCount === 1
                        ? "Pack Ready to Rip!"
                        : `${unopenedPackCount} Unopened Packs Ready!`}
                    </strong>
                    <span>Open in My Collection</span>
                  </span>
                  <span className="arc-pg-pack-banner-arrow" aria-hidden="true">&rarr;</span>
                </button>
              )}

              <div className="nyt-post-sec-row">
                <button
                  type="button"
                  className="btn nyt-pill-outline"
                  onClick={handleCopyShare}
                >
                  {copied ? "✓ Copied!" : "Share Result"}
                </button>
                <button
                  type="button"
                  className="btn nyt-pill-outline"
                  onClick={handleChallengeMate}
                >
                  {challenged
                    ? "✓ Link Ready!"
                    : challengeMatch
                      ? "⚔️ Rematch"
                      : "⚔️ Challenge Mate"}
                </button>
                <button
                  type="button"
                  className="btn nyt-pill-outline"
                  onClick={() => {
                    hapticTap(6);
                    setView("leaderboard");
                  }}
                >
                  Leaderboard
                </button>
              </div>
            </div>

            <div className="arc-pg-foot">
              <MidnightCountdown prefix="Next puzzles in" />
              {comparison?.dailyBest?.isNewBestDay && (
                <span className="arc-pg-daybest-tag">
                  🏆 New Best Day ({comparison.dailyBest.todayPts.toLocaleString()} pts)
                </span>
              )}
              {isFestivePeriod(todayKey) && (
                <span className="xmas-pg-signoff">
                  🎄 {FESTIVE_GREETING}
                </span>
              )}
              {onReportBug && (
                <button
                  type="button"
                  className="arc-pg-bug-link"
                  onClick={() => {
                    hapticTap(5);
                    onClose?.();
                    onReportBug?.();
                  }}
                >
                  Report a bug
                </button>
              )}
            </div>
          </>
        )}
      </div>
    </div>
  );
}
