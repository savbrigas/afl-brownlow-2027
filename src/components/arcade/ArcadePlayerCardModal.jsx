import { Suspense, lazy, useMemo, useState } from "react";
import { clubName } from "../../data/config";
import {
  ARCADE_CATEGORIES,
  ARCADE_GAMES,
  calcBestDailyScoreFromRows,
  calcUserStatsFromRows,
} from "../../lib/arcadeEngine";
import {
  ACHIEVEMENT_CATEGORIES,
  XP_REWARDS,
  calcMonthlyTrophies,
  calcPlayerProgression,
  getLevelRoadmap,
} from "../../lib/arcadeProgression";
import { hapticTap } from "../../lib/haptics";
import { ClubBadge } from "../ClubBadge";

const ProfileShowcaseSection = lazy(() =>
  import("../cards/ProfileShowcaseSection").then((m) => ({
    default: m.ProfileShowcaseSection,
  }))
);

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
  isRival = false,
  onToggleRival,
  onEditProfile,
  onOpenSync,
  cardsEnabled = false,
  cardsSummary = null,
  onOpenCardsBinder,
  onCardsSummaryChanged,
  onClose,
}) {
  const isMe = Boolean(player?.playerId && player.playerId === currentPlayerId);
  const liveGames = useMemo(() => ARCADE_GAMES.filter((g) => g.live), []);
  const playerId = player?.playerId || "";
  const hasCardsTab = Boolean(cardsEnabled && isMe && cardsSummary);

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

  const monthlyCabinet = useMemo(
    () =>
      calcMonthlyTrophies(arcadeRows, playerId, todayKey, {
        scope: effectiveScope,
      }),
    [arcadeRows, playerId, todayKey, effectiveScope]
  );

  // #10 — Playtime Flavour Badge (Melbourne local hour of solves)
  const playtimeBadge = useMemo(() => {
    if (!playerId || !Array.isArray(arcadeRows)) return null;
    const buckets = { dawn: 0, smoko: 0, arvo: 0, prime: 0, night: 0 };
    let total = 0;
    const fmt = new Intl.DateTimeFormat("en-AU", {
      timeZone: "Australia/Melbourne",
      hour: "numeric",
      hour12: false,
    });
    for (const r of arcadeRows) {
      if (r?.player_id !== playerId) continue;
      const ts = r.updated_at || r.created_at;
      if (!ts) continue;
      const d = new Date(ts);
      if (Number.isNaN(d.getTime())) continue;
      const h = Number(fmt.format(d)) % 24;
      total += 1;
      if (h >= 5 && h < 9) buckets.dawn += 1;
      else if (h >= 9 && h < 14) buckets.smoko += 1;
      else if (h >= 14 && h < 19) buckets.arvo += 1;
      else if (h >= 19 && h < 23) buckets.prime += 1;
      else buckets.night += 1;
    }
    if (total < 3) return null;
    const META = {
      dawn: { icon: "🌅", label: "Dawn Patrol", desc: "Usually plays 5am–9am AEST" },
      smoko: { icon: "☕", label: "Smoko Solver", desc: "Usually plays 9am–2pm AEST" },
      arvo: { icon: "🌇", label: "Arvo Siren", desc: "Usually plays 2pm–7pm AEST" },
      prime: { icon: "🌙", label: "Prime Time", desc: "Usually plays 7pm–11pm AEST" },
      night: { icon: "🦉", label: "Midnight Siren", desc: "Usually plays late night (11pm–5am)" },
    };
    const topKey = Object.entries(buckets).sort((a, b) => b[1] - a[1])[0][0];
    return {
      ...META[topKey],
      pct: Math.round((buckets[topKey] / total) * 100),
      total,
    };
  }, [arcadeRows, playerId]);

  const [tab, setTab] = useState(() => {
    if (initialTab === "trophies") return "trophies";
    if (initialTab === "alltime") return "alltime";
    if (initialTab === "cards" && hasCardsTab) return "cards";
    return stats.todayDone > 0 ? "today" : "trophies";
  });
  const [trophySub, setTrophySub] = useState("closest"); // closest | earned | all | crowns
  const [achCat, setAchCat] = useState("all");
  const [infoDrawer, setInfoDrawer] = useState(null); // null | "xp" | "ranks"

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

  const sortedTodayGames = [...liveGames].sort((a, b) => {
    const aDone = stats.byGame[a.id]?.todayResult ? 1 : 0;
    const bDone = stats.byGame[b.id]?.todayResult ? 1 : 0;
    if (bDone !== aDone) return bDone - aDone;
    return (
      (stats.byGame[b.id]?.todayResult?.score || 0) -
      (stats.byGame[a.id]?.todayResult?.score || 0)
    );
  });

  const earnedAchievements = [...prog.achievements]
    .filter((a) => a.unlockedTiers > 0)
    .sort((a, b) => b.unlockedTiers - a.unlockedTiers || b.nextPct - a.nextPct);

  const allFilteredAchievements =
    achCat === "all"
      ? prog.achievements
      : prog.achievements.filter((a) => a.cat === achCat);

  const totalTitles = (prog.weeklyTitles || 0) + (prog.dailyCrowns || 0);

  return (
    <div
      className="bd bd-mob-sheet"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose?.();
      }}
    >
      <div
        className="mod mod-mob-sheet arc-pcard-mod is-sleek"
        role="dialog"
        aria-modal="true"
        aria-label={`${player.nickname} arcade career card`}
      >
        {/* 1. Clean Identity Header */}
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
                {prog.leadingOverallToday && canRevealOverallToday
                  ? " · 👑 Leading Today"
                  : ""}
                {playtimeBadge && (
                  <span
                    className="arc-playtime-tag"
                    title={`${playtimeBadge.desc} (${playtimeBadge.pct}% of ${playtimeBadge.total} solves)`}
                  >
                    {" · "}
                    {playtimeBadge.icon} {playtimeBadge.label}
                  </span>
                )}
              </div>
            </div>
          </div>

          <div className="bar-group" style={{ gap: 6 }}>
            {!isMe && onToggleRival && player?.playerId && (
              <button
                type="button"
                className={`btn btn-sm ${isRival ? "arc-rival-btn is-active" : "arc-rival-btn"}`}
                onClick={() => {
                  hapticTap(8);
                  onToggleRival({
                    playerId: player.playerId,
                    nickname: player.nickname,
                    club: player.club || "",
                  });
                }}
              >
                {isRival ? "⚔️ Rival" : "⚔️ Track"}
              </button>
            )}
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
                ✏️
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

        {/* 2. Slim XP Progress Bar + Single ⓘ Info Drawer */}
        <div className="arc-tier-slim">
          <div className="arc-tier-slim-top">
            <div className="arc-lvl-cluster">
              <span className="arc-lvl-pill">LVL {tier.level}</span>
              <span className="arc-tier-title">
                <span aria-hidden="true">{tier.current.icon}</span>{" "}
                <strong>{tier.current.name}</strong>
              </span>
            </div>
            <div className="arc-tier-slim-right">
              <span className="arc-tier-xp-txt">
                <strong>{tier.totalXp.toLocaleString()}</strong> XP ·{" "}
                {tier.xpToNextLevel.toLocaleString()} to Lv {tier.level + 1}
              </span>
              <button
                type="button"
                className={`arc-xp-info-ico ${infoDrawer ? "is-open" : ""}`}
                onClick={() => {
                  hapticTap(5);
                  setInfoDrawer((cur) => (cur ? null : "xp"));
                }}
                title="How XP & Ranks work"
                aria-label="How XP and Ranks work"
                aria-expanded={Boolean(infoDrawer)}
              >
                {infoDrawer ? "×" : "i"}
              </button>
            </div>
          </div>

          <div className="arc-tier-track" aria-hidden="true">
            <div
              className="arc-tier-fill"
              style={{ width: `${tier.progressPct}%` }}
            />
          </div>

          {infoDrawer && (
            <div className="arc-info-drawer">
              <div className="seg" style={{ width: "100%", marginBottom: 8 }}>
                <button
                  type="button"
                  style={{ flex: 1 }}
                  className={infoDrawer === "xp" ? "active" : ""}
                  onClick={() => setInfoDrawer("xp")}
                >
                  XP Breakdown &amp; Rules
                </button>
                <button
                  type="button"
                  style={{ flex: 1 }}
                  className={infoDrawer === "ranks" ? "active" : ""}
                  onClick={() => setInfoDrawer("ranks")}
                >
                  Rank Ladder
                </button>
              </div>

              {infoDrawer === "xp" ? (
                <div className="arc-xp-compact-grid">
                  <div className="arc-xp-ledger">
                    <div className="arc-xp-ledger-row">
                      <span>🏉 Match Score</span>
                      <strong>+{prog.xpBreakdown.matchScoreXp.toLocaleString()}</strong>
                    </div>
                    <div className="arc-xp-ledger-row">
                      <span>💯 Wins &amp; 100s</span>
                      <strong>+{prog.xpBreakdown.winAndPerfectXp.toLocaleString()}</strong>
                    </div>
                    <div className="arc-xp-ledger-row">
                      <span>🧹 12/12 Sweeps</span>
                      <strong>+{prog.xpBreakdown.cleanSweepXp.toLocaleString()}</strong>
                    </div>
                    <div className="arc-xp-ledger-row">
                      <span>🏅 Podiums &amp; Badges</span>
                      <strong>
                        +{(
                          prog.xpBreakdown.podiumXp + prog.xpBreakdown.achievementXp
                        ).toLocaleString()}
                      </strong>
                    </div>
                  </div>
                  <div className="arc-xp-mini-rules">
                    <span>
                      <strong>+1 XP/pt</strong> per game ·{" "}
                      <strong>+{XP_REWARDS.winBonus}</strong> win ·{" "}
                      <strong>+{XP_REWARDS.perfect100Bonus}</strong> for 100 ·{" "}
                      <strong>+{XP_REWARDS.cleanSweepBonus}</strong> for 12/12 sweep.
                    </span>
                    <span>
                      Podium XP (Daily &amp; Weekly Top 3) is awarded retrospectively after each
                      day/week closes.
                    </span>
                  </div>
                </div>
              ) : (
                <div className="arc-roadmap-grid">
                  {roadmap.map((r) => {
                    const reached = tier.level >= r.minLevel;
                    const isCurrent = tier.current.id === r.id;
                    return (
                      <div
                        key={r.id}
                        className={`arc-roadmap-item ${reached ? "is-reached" : ""} ${
                          isCurrent ? "is-current" : ""
                        }`}
                      >
                        <span>
                          {r.icon} <strong>{r.name}</strong>
                        </span>
                        <small>
                          Lv {r.minLevel} · {r.xpRequired.toLocaleString()} XP
                        </small>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </div>

        {/* 3. Sleek 4-Column Hairline Stat Strip */}
        <div className="arc-pcard-hairline">
          <div className="arc-pcard-hl-cell">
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
            className="arc-pcard-hl-cell"
            title={bestDayDateLabel ? `Best day set ${bestDayDateLabel}` : undefined}
          >
            <strong>{stats.bestDailyPts > 0 ? stats.bestDailyPts.toLocaleString() : "—"}</strong>
            <span>Best Day</span>
          </div>
          <div className="arc-pcard-hl-cell">
            <strong>{stats.totalPts.toLocaleString()}</strong>
            <span>All-Time</span>
          </div>
          <div
            className="arc-pcard-hl-cell"
            title={`Best daily streak: ${prog.bestPlayStreak}d · ${prog.cleanSweeps} sweeps`}
          >
            <strong>🔥 {prog.playStreak}d</strong>
            <span>Streak</span>
          </div>
        </div>

        {/* 4. Clean 4-Way Tab Bar (Immediately Above the Fold) */}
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
              🏆 Trophies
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
            {hasCardsTab && (
              <button
                type="button"
                className={tab === "cards" ? "active" : ""}
                style={{ flex: 1 }}
                onClick={() => {
                  hapticTap(5);
                  setTab("cards");
                }}
              >
                🃏 Cards
              </button>
            )}
          </div>
        </div>

        {tab === "today" && anyLockedToday && (
          <div className="arc-pcard-lock-note">
            🔒 Finish a game today to reveal {player.nickname}&apos;s score for it.
          </div>
        )}

        <div className="arc-pcard-body">
          {/* CARDS TAB (Moved here so header stays sleek!) */}
          {tab === "cards" && hasCardsTab ? (
            <Suspense fallback={<div className="sub">Loading collection...</div>}>
              <ProfileShowcaseSection
                playerId={currentPlayerId}
                summary={cardsSummary}
                canEdit={isMe}
                onOpenBinder={() => {
                  onClose?.();
                  onOpenCardsBinder?.();
                }}
                onShowcaseSaved={onCardsSummaryChanged}
              />
            </Suspense>
          ) : tab === "today" ? (
            /* TODAY TAB — Compact 2/3-Column Score Grid */
            <div className="arc-today-compact-grid">
              {sortedTodayGames.map((g) => {
                const st = stats.byGame[g.id];
                const res = st?.todayResult || null;
                const gc = prog.gameCrownsByGame[g.id];
                const unlocked =
                  isMe || Boolean(myStatsByGame?.[g.id]?.todayResult);
                return (
                  <div
                    key={g.id}
                    className={`arc-today-tile ${
                      !res ? "is-unplayed" : res.won ? "is-won" : "is-lost"
                    }`}
                  >
                    <div className="arc-today-tile-left">
                      <span className="arc-today-tile-ico" aria-hidden="true">
                        {g.icon}
                      </span>
                      <div className="arc-today-tile-copy">
                        <strong>{g.short || g.name}</strong>
                        {res && unlocked && res.summary && (
                          <small>{res.summary}</small>
                        )}
                      </div>
                    </div>
                    <div className="arc-today-tile-right">
                      {!res ? (
                        <span className="sub">—</span>
                      ) : !unlocked ? (
                        <span className="arc-lb-pill is-locked">🔒</span>
                      ) : (
                        <span
                          className={`arc-lb-pill ${res.won ? "is-won" : "is-lost"}`}
                        >
                          {gc?.leadingToday ? "👑 " : ""}
                          {res.score}
                        </span>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          ) : tab === "trophies" ? (
            /* TROPHIES TAB — 1 Unified Hardware Bar + Monthly Row + Segmented Sub-View */
            <div className="arc-trophy-pane">
              <div className="arc-hw-strip">
                <div
                  className="arc-hw-pill is-gold"
                  title={`1st Place: ${prog.medals.dailyOverall[0]} daily · ${prog.medals.weeklyOverall[0]} weekly · ${prog.medals.arena[0]} games`}
                >
                  <strong>🥇 {prog.medals.gold}</strong>
                  <span>1st Place</span>
                </div>
                <div className="arc-hw-pill is-silver">
                  <strong>🥈 {prog.medals.silver}</strong>
                  <span>2nd Place</span>
                </div>
                <div className="arc-hw-pill is-bronze">
                  <strong>🥉 {prog.medals.bronze}</strong>
                  <span>3rd Place</span>
                </div>
                <div
                  className="arc-hw-pill"
                  title={`${prog.weeklyTitles} Weekly Titles · ${prog.dailyCrowns} Daily #1s · ${prog.cleanSweeps} Clean Sweeps`}
                >
                  <strong>🏆 {totalTitles}</strong>
                  <span>Crowns</span>
                </div>
              </div>

              {/* Compact Monthly Silverware */}
              <div className="arc-month-slim-row">
                <div className="arc-month-slim-head">
                  <span>🏆 Monthly Silverware</span>
                  {monthlyCabinet.currentMonth?.label && (
                    <span className="arc-month-live-pill">
                      📅 {monthlyCabinet.currentMonth.label}:{" "}
                      {monthlyCabinet.currentMonth.rank
                        ? `#${monthlyCabinet.currentMonth.rank} · ${monthlyCabinet.currentMonth.totalPts.toLocaleString()} pts`
                        : "Unranked"}
                    </span>
                  )}
                </div>
                {monthlyCabinet.trophies.length > 0 && (
                  <div className="arc-month-trophies-grid">
                    {monthlyCabinet.trophies.map((t) => (
                      <div
                        key={t.monthKey}
                        className={`arc-month-trophy-card is-rank-${t.rank}`}
                      >
                        <div className="arc-month-trophy-badge">{t.badge}</div>
                        <div className="arc-month-trophy-lbl">{t.label}</div>
                        <div className="arc-month-trophy-pts">
                          {t.totalPts.toLocaleString()} pts · #{t.rank}/{t.playersCount}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Clean 4-Way Trophy Sub-Toggle */}
              <div className="arc-ach-cat-pills" role="tablist">
                <button
                  type="button"
                  role="tab"
                  aria-selected={trophySub === "closest"}
                  className={`arc-lb-filter-pill ${trophySub === "closest" ? "active" : ""}`}
                  onClick={() => {
                    hapticTap(5);
                    setTrophySub("closest");
                  }}
                >
                  ⚡ Up Next ({prog.upNextMilestones.length})
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={trophySub === "earned"}
                  className={`arc-lb-filter-pill ${trophySub === "earned" ? "active" : ""}`}
                  onClick={() => {
                    hapticTap(5);
                    setTrophySub("earned");
                  }}
                >
                  ✓ Earned ({prog.unlockedCount})
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={trophySub === "all"}
                  className={`arc-lb-filter-pill ${trophySub === "all" ? "active" : ""}`}
                  onClick={() => {
                    hapticTap(5);
                    setTrophySub("all");
                  }}
                >
                  🎖️ All ({prog.achievements.length})
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={trophySub === "crowns"}
                  className={`arc-lb-filter-pill ${trophySub === "crowns" ? "active" : ""}`}
                  onClick={() => {
                    hapticTap(5);
                    setTrophySub("crowns");
                  }}
                >
                  🥇 Crowns ({prog.distinctGamesCrowned}/{liveGames.length})
                </button>
              </div>

              {trophySub === "closest" ? (
                <div className="arc-upnext-grid">
                  {prog.upNextMilestones.length === 0 ? (
                    <div className="sub" style={{ fontSize: 12 }}>
                      All milestones maxed — true Hall of Famer!
                    </div>
                  ) : (
                    prog.upNextMilestones.map((m) => (
                      <div key={m.id} className="arc-upnext-card">
                        <div className="arc-upnext-top">
                          <span>
                            {m.icon} <strong>{m.name}</strong>
                          </span>
                          <span className="arc-xp-reward-tag">+{m.nextTierXp} XP</span>
                        </div>
                        <div className="arc-upnext-sub">
                          {m.value.toLocaleString()} / {m.nextTarget.toLocaleString()} {m.unit}{" "}
                          &rarr; <strong>{m.nextTierLabel}</strong>
                        </div>
                        <div className="arc-mini-track" aria-hidden="true">
                          <div className="arc-mini-fill" style={{ width: `${m.nextPct}%` }} />
                        </div>
                      </div>
                    ))
                  )}
                </div>
              ) : trophySub === "crowns" ? (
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
                        className={`arc-gcrown-chip ${hasCrown ? "is-crowned" : ""} ${
                          showLead ? "is-leading" : ""
                        }`}
                      >
                        <span className="arc-gcrown-ico">{g.icon}</span>
                        <span className="arc-gcrown-name">{g.short}</span>
                        <span className="arc-gcrown-cnt">
                          {hasCrown ? `🥇×${gc.crowns}` : showLead ? "Lead" : "—"}
                        </span>
                      </div>
                    );
                  })}
                </div>
              ) : (
                <>
                  {trophySub === "all" && (
                    <div className="arc-ach-cat-pills" style={{ marginTop: -2 }}>
                      {ACHIEVEMENT_CATEGORIES.map((c) => (
                        <button
                          key={c.id}
                          type="button"
                          className={`arc-lb-filter-pill ${achCat === c.id ? "active" : ""}`}
                          onClick={() => {
                            hapticTap(5);
                            setAchCat(c.id);
                          }}
                        >
                          {c.icon} {c.label}
                        </button>
                      ))}
                    </div>
                  )}
                  <div className="arc-ach-list">
                    {(trophySub === "earned"
                      ? earnedAchievements
                      : allFilteredAchievements
                    ).length === 0 && (
                      <div className="sub" style={{ fontSize: 12, padding: "8px 2px" }}>
                        No badges unlocked yet — finish a daily puzzle to earn your first!
                      </div>
                    )}
                    {(trophySub === "earned"
                      ? earnedAchievements
                      : allFilteredAchievements
                    ).map((a) => (
                      <div key={a.id} className={`arc-ach-card tier-${a.tier}`}>
                        <span className="arc-ach-ico" aria-hidden="true">
                          {a.icon}
                        </span>
                        <div className="arc-ach-main">
                          <div className="arc-ach-top">
                            <strong>{a.name}</strong>
                            <span className={`arc-ach-badge tier-${a.tier}`}>
                              {TIER_LABEL[a.tier]}
                            </span>
                          </div>
                          <div className="arc-ach-desc">{a.desc}</div>
                          <div className="arc-ach-prog-row">
                            <span className="arc-ach-prog">
                              {a.nextTarget !== null
                                ? `${a.value.toLocaleString()} / ${a.nextTarget.toLocaleString()} ${a.unit}`
                                : `${a.value.toLocaleString()} ${a.unit} · Maxed!`}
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
                </>
              )}
            </div>
          ) : (
            /* ALL-TIME TAB — Clean Compact Per-Game Breakdown */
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
                      const played = st?.played || 0;
                      return (
                        <div key={g.id} className="arc-pcard-row">
                          <div className="arc-pcard-game">
                            <span aria-hidden="true">{g.icon}</span>
                            <span className="arc-pcard-gname">{g.name}</span>
                            {gc?.crowns > 0 && (
                              <span className="arc-lead-tag">🥇×{gc.crowns}</span>
                            )}
                          </div>
                          <div className="arc-pcard-val">
                            {played === 0 ? (
                              <span className="sub">—</span>
                            ) : (
                              <>
                                <span className="arc-pcard-summary">
                                  {played}p · avg {st.avgScore}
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
