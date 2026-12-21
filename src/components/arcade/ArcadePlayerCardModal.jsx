import { useMemo, useState } from "react";
import { clubName } from "../../data/config";
import {
  ARCADE_CATEGORIES,
  ARCADE_GAMES,
  calcBestDailyScoreFromRows,
  calcUserStatsFromRows,
} from "../../lib/arcadeEngine";
import {
  ACHIEVEMENT_CATEGORIES,
  ACHIEVEMENT_TIERS,
  calcPlayerProgression,
  getLevelRoadmap,
} from "../../lib/arcadeProgression";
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

const TIER_LABEL = {
  immortal: "IMMORTAL V",
  platinum: "PLATINUM IV",
  gold: "GOLD III",
  silver: "SILVER II",
  bronze: "BRONZE I",
  locked: "LOCKED",
};

export function ArcadePlayerCardModal({
  player,
  arcadeRows = [],
  todayKey,
  currentPlayerId = "",
  myStatsByGame = null,
  completedTodayCount = 0,
  effectiveScope = "public",
  initialTab = "today",
  onEditProfile,
  onOpenSync,
  onClose,
}) {
  const isMe = Boolean(player?.playerId && player.playerId === currentPlayerId);
  const liveGames = useMemo(() => ARCADE_GAMES.filter((g) => g.live), []);
  const playerId = player?.playerId || "";

  const stats = useMemo(() => {
    if (!playerId) {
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
      const st = calcUserStatsFromRows(arcadeRows, playerId, g.id, todayKey);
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

    const dailyBest = calcBestDailyScoreFromRows(arcadeRows, playerId, todayKey);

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
  }, [playerId, arcadeRows, liveGames, todayKey]);

  const prog = useMemo(
    () =>
      calcPlayerProgression(arcadeRows, playerId, todayKey, {
        scope: effectiveScope,
      }),
    [arcadeRows, playerId, todayKey, effectiveScope]
  );

  const [tab, setTab] = useState(() => {
    if (initialTab === "trophies") return "trophies";
    if (initialTab === "alltime") return "alltime";
    return stats.todayDone > 0 ? "today" : "trophies";
  });
  const [achCat, setAchCat] = useState("all");
  const [showRoadmap, setShowRoadmap] = useState(false);

  const roadmap = useMemo(() => getLevelRoadmap(), []);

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

  const tier = prog.careerTier;
  const filteredAchievements =
    achCat === "earned"
      ? [...prog.achievements]
          .filter((a) => a.unlockedTiers > 0)
          .sort(
            (a, b) =>
              b.unlockedTiers - a.unlockedTiers || b.nextPct - a.nextPct
          )
      : achCat === "all"
        ? prog.achievements
        : prog.achievements.filter((a) => a.cat === achCat);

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
        aria-label={`${player.nickname} arcade career card`}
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
                {prog.weeklyTitles > 0 && (
                  <span
                    className="arc-champ-flair"
                    title={`${prog.weeklyTitles}× Weekly Championship Winner`}
                  >
                    🏆{prog.weeklyTitles > 1 ? `×${prog.weeklyTitles}` : ""}
                  </span>
                )}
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
                {prog.dailyCrowns > 0
                  ? ` · 👑 ${prog.dailyCrowns} daily #1${prog.dailyCrowns === 1 ? "" : "s"}`
                  : ""}
                {prog.leadingOverallToday && canRevealOverallToday
                  ? " · Leading Today"
                  : ""}
              </div>
            </div>
          </div>

          <div className="bar-group" style={{ gap: 6 }}>
            {isMe && onEditProfile && (
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => {
                  hapticTap(5);
                  onClose?.();
                  onEditProfile();
                }}
                title="Edit nickname or favourite AFL club"
              >
                ✏️ Edit
              </button>
            )}
            {isMe && onOpenSync && (
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => {
                  hapticTap(5);
                  onClose?.();
                  onOpenSync();
                }}
                title="Sync progress across mobile & desktop"
              >
                🔄 Sync
              </button>
            )}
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
        </div>

        {/* Progressive Level & Career Rank XP Card */}
        <div className="arc-tier-card">
          <div className="arc-tier-top">
            <div className="arc-lvl-cluster">
              <span className="arc-lvl-pill">LVL {tier.level}</span>
              <span className="arc-tier-title">
                <span aria-hidden="true">{tier.current.icon}</span>{" "}
                <strong>{tier.current.name}</strong>
              </span>
            </div>
            <button
              type="button"
              className="arc-roadmap-btn"
              onClick={() => {
                hapticTap(5);
                setShowRoadmap((v) => !v);
              }}
            >
              {showRoadmap ? "Hide Ranks ▲" : "Rank Ladder ▾"}
            </button>
          </div>

          <div className="arc-tier-track" aria-hidden="true">
            <div
              className="arc-tier-fill"
              style={{ width: `${tier.progressPct}%` }}
            />
          </div>

          <div className="arc-tier-foot">
            <span>
              <strong>{tier.totalXp.toLocaleString()} XP</strong>
              {tier.bonusXp > 0
                ? ` (${tier.gameXp.toLocaleString()} pts + ${tier.bonusXp.toLocaleString()} badge XP)`
                : ""}
            </span>
            <span>
              {tier.xpToNextLevel.toLocaleString()} XP to{" "}
              <strong>Lvl {tier.level + 1}</strong>
              {tier.nextRank && tier.nextRank.minLevel > tier.level
                ? ` · ${tier.nextRank.icon} ${tier.nextRank.name} at Lvl ${tier.nextRank.minLevel}`
                : ""}
            </span>
          </div>

          {showRoadmap && (
            <div className="arc-roadmap-panel">
              <div className="arc-roadmap-grid">
                {roadmap.map((r) => {
                  const reached = tier.level >= r.minLevel;
                  const isCurrent = tier.current.id === r.id;
                  return (
                    <div
                      key={r.id}
                      className={`arc-roadmap-item ${
                        reached ? "is-reached" : ""
                      } ${isCurrent ? "is-current" : ""}`}
                    >
                      <span>
                        {r.icon} <strong>{r.name}</strong>
                      </span>
                      <small>
                        Lvl {r.minLevel} · {r.xpRequired.toLocaleString()} XP
                      </small>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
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
            <span>
              Today ({stats.todayDone}/{liveGames.length})
            </span>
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
          <div
            className="arc-pcard-kpi"
            title={`Average daily points across ${prog.activeDays} active day${prog.activeDays === 1 ? "" : "s"}`}
          >
            <strong>
              {prog.avgPtsPerDay > 0
                ? prog.avgPtsPerDay.toLocaleString()
                : "—"}
            </strong>
            <span>Avg / Day ({prog.activeDays}d)</span>
          </div>
          <div className="arc-pcard-kpi">
            <strong>{stats.totalPts.toLocaleString()}</strong>
            <span>All-Time Pts</span>
          </div>
        </div>

        {/* 3-Way Tab Toggle */}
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
              className={tab === "trophies" ? "active" : ""}
              style={{ flex: 1 }}
              onClick={() => {
                hapticTap(5);
                setTab("trophies");
              }}
            >
              🏆 Trophies ({prog.unlockedTierCount}/{prog.totalTierCount})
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
              All-Time
            </button>
          </div>
        </div>

        {tab === "today" && anyLockedToday && (
          <div className="arc-pcard-lock-note">
            🔒 Individual scores unlock automatically once you finish that game
            today.
          </div>
        )}

        <div className="arc-pcard-body">
          {tab === "trophies" ? (
            <div className="arc-trophy-pane">
              {/* Top-Score Crowns & Streaks Summary */}
              <div className="arc-crown-grid">
                <div className="arc-crown-box">
                  <div className="arc-crown-val">👑 {prog.dailyCrowns}</div>
                  <div className="arc-crown-lbl">Daily #1 Overall</div>
                  <div className="arc-crown-sub">
                    {prog.bestCrownStreak > 0
                      ? `Best #1 streak: ${prog.bestCrownStreak}d${prog.curCrownStreak > 0 ? ` (Now ${prog.curCrownStreak}d)` : ""}`
                      : prog.leadingOverallToday && canRevealOverallToday
                        ? "Leading today!"
                        : "Ties for #1 count"}
                  </div>
                </div>
                <div className="arc-crown-box">
                  <div className="arc-crown-val">🥇 {prog.totalGameCrowns}</div>
                  <div className="arc-crown-lbl">Game #1 Medals</div>
                  <div className="arc-crown-sub">
                    {prog.bestSingleGameStreak > 0
                      ? `Best streak: ${prog.bestSingleGameStreak}d (${prog.bestSingleGameStreakName})`
                      : "Ties for top score count!"}
                  </div>
                </div>
                <div className="arc-crown-box">
                  <div className="arc-crown-val">🏆 {prog.weeklyTitles}</div>
                  <div className="arc-crown-lbl">Weekly Titles</div>
                  <div className="arc-crown-sub">
                    This wk: {prog.curWeekBest5Pts.toLocaleString()} pts (
                    {prog.curWeekActiveDays}d)
                  </div>
                </div>
                <div className="arc-crown-box">
                  <div className="arc-crown-val">🔥 {prog.playStreak}</div>
                  <div className="arc-crown-lbl">Daily Streak</div>
                  <div className="arc-crown-sub">
                    Best: {prog.bestPlayStreak}d · {prog.cleanSweeps} sweeps
                  </div>
                </div>
              </div>

              {/* Up Next — Closest Milestones Spotlight */}
              {prog.upNextMilestones.length > 0 && (
                <div className="arc-pcard-group">
                  <div className="arc-pcard-group-title">
                    ⚡ Up Next — Closest Milestones
                  </div>
                  <div className="arc-upnext-grid">
                    {prog.upNextMilestones.map((m) => (
                      <div key={m.id} className="arc-upnext-card">
                        <div className="arc-upnext-top">
                          <span>
                            {m.icon} <strong>{m.name}</strong>
                          </span>
                          <span className="arc-xp-reward-tag">
                            +{m.nextTierXp} XP
                          </span>
                        </div>
                        <div className="arc-upnext-sub">
                          {m.value.toLocaleString()} /{" "}
                          {m.nextTarget.toLocaleString()} {m.unit} &rarr;{" "}
                          <strong>{m.nextTierLabel}</strong>
                        </div>
                        <div className="arc-mini-track" aria-hidden="true">
                          <div
                            className="arc-mini-fill"
                            style={{ width: `${m.nextPct}%` }}
                          />
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Collect All 12 Game Crowns Strip */}
              <div className="arc-pcard-group">
                <div className="arc-pcard-group-title">
                  🥇 Game High-Score Collection ({prog.distinctGamesCrowned}/
                  {liveGames.length} Games Crowned)
                </div>
                <div className="arc-game-crown-chips">
                  {liveGames.map((g) => {
                    const gc = prog.gameCrownsByGame[g.id] || {
                      crowns: 0,
                      bestStreak: 0,
                      leadingToday: false,
                    };
                    const unlockedToday =
                      isMe || Boolean(myStatsByGame?.[g.id]?.todayResult);
                    const hasCrown = gc.crowns > 0;
                    const showLead = gc.leadingToday && unlockedToday;
                    return (
                      <div
                        key={g.id}
                        className={`arc-gcrown-chip ${
                          hasCrown ? "is-crowned" : ""
                        } ${showLead ? "is-leading" : ""}`}
                        title={`${g.name}: ${gc.crowns}× Daily #1 High Score${
                          gc.bestStreak > 1
                            ? ` · Best #1 streak: ${gc.bestStreak} days`
                            : ""
                        }${showLead ? " · Leading Today!" : ""}`}
                      >
                        <span className="arc-gcrown-ico">{g.icon}</span>
                        <span className="arc-gcrown-name">{g.short}</span>
                        <span className="arc-gcrown-cnt">
                          {hasCrown
                            ? `🥇×${gc.crowns}`
                            : showLead
                              ? "Lead"
                              : "—"}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* 18 Five-Tier Achievements with Category Filter Pills */}
              <div className="arc-pcard-group">
                <div className="arc-ach-head-row">
                  <div className="arc-pcard-group-title" style={{ margin: 0 }}>
                    🎖️ Milestones ({prog.unlockedCount}/
                    {prog.achievements.length} Badges · {prog.unlockedTierCount}/
                    {prog.totalTierCount} Tiers)
                  </div>
                  {prog.achievementBonusXp > 0 && (
                    <span className="arc-xp-reward-tag">
                      +{prog.achievementBonusXp.toLocaleString()} Bonus XP
                    </span>
                  )}
                </div>

                <div
                  className="arc-ach-cat-pills"
                  role="tablist"
                  aria-label="Achievement categories"
                >
                  <button
                    type="button"
                    role="tab"
                    aria-selected={achCat === "earned"}
                    className={`arc-lb-filter-pill ${
                      achCat === "earned" ? "active" : ""
                    }`}
                    onClick={() => {
                      hapticTap(5);
                      setAchCat("earned");
                    }}
                  >
                    ✓ Earned ({prog.unlockedCount})
                  </button>
                  {ACHIEVEMENT_CATEGORIES.map((c) => (
                    <button
                      key={c.id}
                      type="button"
                      role="tab"
                      aria-selected={achCat === c.id}
                      className={`arc-lb-filter-pill ${
                        achCat === c.id ? "active" : ""
                      }`}
                      onClick={() => {
                        hapticTap(5);
                        setAchCat(c.id);
                      }}
                    >
                      {c.icon} {c.label}
                    </button>
                  ))}
                </div>

                <div className="arc-ach-list">
                  {filteredAchievements.length === 0 && (
                    <div className="sub" style={{ fontSize: 12, padding: "8px 2px" }}>
                      No achievements unlocked yet — finish a daily puzzle to earn your first badge!
                    </div>
                  )}
                  {filteredAchievements.map((a) => (
                    <div
                      key={a.id}
                      className={`arc-ach-card tier-${a.tier}`}
                    >
                      <span className="arc-ach-ico" aria-hidden="true">
                        {a.icon}
                      </span>
                      <div className="arc-ach-main">
                        <div className="arc-ach-top">
                          <strong>{a.name}</strong>
                          <div className="arc-ach-badges-right">
                            {a.nextTierXp > 0 && (
                              <span className="arc-xp-reward-tag">
                                Next +{a.nextTierXp} XP
                              </span>
                            )}
                            <span className={`arc-ach-badge tier-${a.tier}`}>
                              {TIER_LABEL[a.tier]}
                            </span>
                          </div>
                        </div>

                        <div className="arc-ach-desc">{a.desc}</div>

                        {/* 5-Tier Milestone Pips (Bronze -> Immortal) */}
                        <div
                          className="arc-tier-pips"
                          title={`Milestones: ${a.thresholds
                            .map(
                              (t, idx) =>
                                `${ACHIEVEMENT_TIERS[idx].label}: ${t.toLocaleString()}`
                            )
                            .join(" · ")}`}
                        >
                          {a.thresholds.map((thresh, idx) => {
                            const tMeta = ACHIEVEMENT_TIERS[idx];
                            const hit = idx < a.unlockedTiers;
                            const isTarget = idx === a.unlockedTiers;
                            return (
                              <span
                                key={tMeta.key}
                                className={`arc-tier-pip ${
                                  hit ? `is-hit tier-${tMeta.key}` : ""
                                } ${isTarget ? "is-target" : ""}`}
                              >
                                {thresh.toLocaleString()}
                              </span>
                            );
                          })}
                        </div>

                        <div className="arc-ach-prog-row">
                          <span className="arc-ach-prog">
                            {a.nextTarget !== null
                              ? `${a.value.toLocaleString()} / ${a.nextTarget.toLocaleString()} ${a.unit}`
                              : `${a.value.toLocaleString()} ${a.unit} · Immortal Maxed!`}
                          </span>
                          {a.nextTarget !== null && (
                            <span className="arc-ach-pct">{a.nextPct}%</span>
                          )}
                        </div>
                        <div className="arc-mini-track" aria-hidden="true">
                          <div
                            className="arc-mini-fill"
                            style={{
                              width: `${a.nextTarget !== null ? a.nextPct : 100}%`,
                            }}
                          />
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          ) : (
            ARCADE_CATEGORIES.map((cat) => {
              const catGames = liveGames.filter((g) => g.subCat === cat.id);
              return (
                <div key={cat.id} className="arc-pcard-group">
                  <div className="arc-pcard-group-title">
                    {cat.icon} {cat.label}
                  </div>
                  <div className="arc-pcard-rows">
                    {catGames.map((g) => {
                      const st = stats.byGame[g.id];
                      const gc = prog.gameCrownsByGame[g.id];
                      if (tab === "today") {
                        const res = st?.todayResult || null;
                        const unlocked =
                          isMe || Boolean(myStatsByGame?.[g.id]?.todayResult);
                        return (
                          <div key={g.id} className="arc-pcard-row">
                            <div className="arc-pcard-game">
                              <span aria-hidden="true">{g.icon}</span>
                              <span className="arc-pcard-gname">{g.name}</span>
                              {unlocked && gc?.leadingToday && (
                                <span
                                  className="arc-lead-tag"
                                  title="Tied or outright #1 high score today"
                                >
                                  👑 #1
                                </span>
                              )}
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
                            {gc?.crowns > 0 && (
                              <span
                                className="arc-lead-tag"
                                title={`${gc.crowns}× Daily #1 High Score${gc.bestStreak > 1 ? ` · Best #1 streak: ${gc.bestStreak}d` : ""}`}
                              >
                                🥇×{gc.crowns}
                              </span>
                            )}
                          </div>
                          <div className="arc-pcard-val">
                            {played === 0 ? (
                              <span className="sub">—</span>
                            ) : (
                              <>
                                <span className="arc-pcard-summary">
                                  {played}p · avg {st.avgScore}
                                  {gc?.bestStreak > 1
                                    ? ` · ⚡${gc.bestStreak}d #1`
                                    : st.curStreak > 1
                                      ? ` · 🔥${st.curStreak}`
                                      : ""}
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
            })
          )}
        </div>
      </div>
    </div>
  );
}
