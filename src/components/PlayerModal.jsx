import { useEffect, useMemo, useState } from "react";
import { CONFIG, clubColor, clubName } from "../data/config";
import {
  calcOpponentStrengthSplits,
  calcPlayerDeepStats,
} from "../lib/analytics";
import { buildSeasonBrownlowRatings } from "../lib/brownlowRatingCore";
import { formatCount, formatVotes } from "../lib/consensus";
import { getPlayerHistoricalProfile } from "../lib/playerHistoryEngine";
import { useSheetDragDismiss } from "../lib/useSheetDragDismiss";
import { ClubBadge } from "./ClubBadge";
import { PlayerHistoryPanel } from "./PlayerHistoryPanel";

export function PlayerModal({
  playerName,
  predictions,
  matchStats = {},
  ineligible,
  injuries = {},
  isWatchlisted = false,
  onToggleWatchlist,
  onToggleIneligible,
  onSetInjury,
  onOpenClub,
  onOpenMatchStats,
  onEnsureAllMatchStats,
  onComparePlayer,
  onClose,
}) {
  const [reason, setReason] = useState("Suspended");
  const [modalTabOverride, setModalTabOverride] = useState(null);
  const [injGames, setInjGames] = useState(3);
  const [injNote, setInjNote] = useState("");
  const sheetRef = useSheetDragDismiss(onClose);

  const seasonBL = useMemo(
    () => buildSeasonBrownlowRatings(matchStats, predictions),
    [matchStats, predictions]
  );
  const playerBL = playerName ? seasonBL.byPlayer[playerName] || null : null;

  useEffect(() => {
    if (playerName && seasonBL.summaryOnlyCount > 0 && onEnsureAllMatchStats) {
      onEnsureAllMatchStats();
    }
  }, [playerName, seasonBL.summaryOnlyCount, onEnsureAllMatchStats]);

  const stats = useMemo(
    () => (playerName ? calcPlayerDeepStats(predictions, playerName) : null),
    [predictions, playerName]
  );

  const oppSplit = useMemo(() => {
    if (!playerName) return null;
    return calcOpponentStrengthSplits(predictions).byPlayer[playerName] || null;
  }, [predictions, playerName]);

  const hist = useMemo(
    () =>
      playerName
        ? getPlayerHistoricalProfile(playerName, stats?.lastR || 0)
        : null,
    [playerName, stats?.lastR]
  );

  if (!playerName || !stats) return null;

  const defaultTab =
    stats.tot <= 0 && !playerBL && hist ? "history" : "season";
  const modalTab = modalTabOverride || defaultTab;

  const { club } = stats;
  const cHex = clubColor(club);
  const ineligInfo = ineligible?.[playerName] || null;
  const injuryInfo = injuries?.[playerName] || null;
  const injOut = Math.max(0, Number(injuryInfo?.gamesOut) || 0);
  const adjPace =
    stats.lastR > 0 && injOut > 0
      ? Math.round(
          (stats.tot / stats.lastR) * Math.max(stats.lastR, 24 - injOut) * 10
        ) / 10
      : stats.pace;
  const sources = [...CONFIG.USERS, CONFIG.AFL];
  const maxMateTot = Math.max(
    1,
    ...stats.mateTotals.map((m) => Number(m.tot) || 0)
  );

  return (
    <div
      className="bd bd-mob-sheet"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        ref={sheetRef}
        className="mod mod-wide mod-mob-sheet mod-with-hero"
        role="dialog"
        aria-modal="true"
        aria-label={`${playerName} vote breakdown`}
      >
        <div
          className="pm-hero-banner"
          style={{
            background: `linear-gradient(135deg, ${cHex} 0%, #0f172a 100%)`,
          }}
        >
          <div className="sheet-handle mob-only-handle" aria-hidden="true" />
          <div className="pm-hero-row">
            <div className="pm-hero-id">
              <div className="pm-hero-guernsey">
                <ClubBadge code={club} size="lg" showCode={false} />
              </div>
              <div style={{ minWidth: 0 }}>
                <div className="pm-hero-tags">
                  {stats.rank && (
                    <span className="pm-hero-pill">#{stats.rank} Overall</span>
                  )}
                  <button
                    type="button"
                    className="pm-hero-club pm-hero-club-btn"
                    onClick={() => {
                      if (onOpenClub) {
                        onClose();
                        onOpenClub(club);
                      }
                    }}
                    title={`Open ${clubName(club)} Club Deep-Dive`}
                  >
                    {clubName(club)} &rarr;
                  </button>
                  {hist?.career?.brownlowWins > 0 && (
                    <span className="pm-hero-pill">
                      &#127941; {hist.career.brownlowWins}&times; Winner
                    </span>
                  )}
                  {injuryInfo && (
                    <span className="pp-hint-pill pp-hint-inj">
                      &#129301; OUT {injOut}G
                    </span>
                  )}
                  {ineligInfo && (
                    <span className="inelig-pill">INELIGIBLE</span>
                  )}
                </div>
                <h3 className="pm-hero-name">{playerName}</h3>
                {stats.lastR > 0 ? (
                  <div className="pm-hero-sub">
                    24R Pace: <strong>{formatVotes(adjPace, true)}</strong>
                    {injOut > 0 ? ` (inj-adj, -${injOut}g)` : ""} votes · Poll
                    rate: {stats.pollRatePct}%
                    {hist?.hasHistory
                      ? ` · Career: ${hist.career.votes}v`
                      : ""}
                  </div>
                ) : hist?.hasHistory ? (
                  <div className="pm-hero-sub">
                    Career: <strong>{hist.career.votes}v</strong> (
                    {hist.career.c3}×3v)
                    {hist.career.vpg > 0
                      ? ` · ${hist.career.vpg.toFixed(2)} v/g`
                      : ""}
                  </div>
                ) : null}
              </div>
            </div>

            <div className="pm-hero-right">
              {playerBL && (
                <div
                  className="pm-hero-stat pm-hero-bl"
                  title={`2027 Season Average Brownlow Match Rating across ${playerBL.games} synced games (Peak: ${playerBL.peakRating}/100)`}
                >
                  <span
                    className={`bl-score-pill tier-${playerBL.avgTier}`}
                    style={{ height: 26, minWidth: 38, fontSize: 13.5 }}
                  >
                    {playerBL.avgRating}
                  </span>
                  <span className="pm-hero-votes-lbl">avg BL</span>
                </div>
              )}
              <div className="pm-hero-stat">
                <span className="pm-hero-votes">
                  {stats.tot > 0
                    ? formatVotes(stats.tot, true)
                    : hist?.hasHistory
                    ? hist.career.votes
                    : "0"}
                </span>
                <span className="pm-hero-votes-lbl">
                  {stats.tot > 0 ? "2027 votes" : "career v"}
                </span>
              </div>
              <div className="pm-hero-btns">
                {onToggleWatchlist && (
                  <button
                    type="button"
                    className={`btn btn-sm pm-hero-btn ${
                      isWatchlisted ? "pm-hero-star-on" : ""
                    }`}
                    onClick={() => onToggleWatchlist(playerName)}
                    title={
                      isWatchlisted
                        ? "Remove from Watchlist"
                        : "Add to ★ Watchlist"
                    }
                    aria-label={
                      isWatchlisted
                        ? `Remove ${playerName} from Watchlist`
                        : `Add ${playerName} to Watchlist`
                    }
                  >
                    {isWatchlisted ? "★" : "☆"}
                  </button>
                )}
                {onComparePlayer && (
                  <button
                    type="button"
                    className="btn btn-sm pm-hero-btn"
                    onClick={() => onComparePlayer(playerName)}
                  >
                    Compare
                  </button>
                )}
                <button
                  type="button"
                  className="btn btn-sm pm-hero-close"
                  onClick={onClose}
                  aria-label="Close"
                >
                  &times;
                </button>
              </div>
            </div>
          </div>
        </div>

        <div className="mod-hero-body">
          {/* Modal View Switcher: 2027 Season vs Career & History */}
          {hist && (
            <div className="seg pm-view-seg" aria-label="Player profile view">
              <button
                type="button"
                className={modalTab === "season" ? "active" : ""}
                onClick={() => setModalTabOverride("season")}
              >
                2027 Season ({formatVotes(stats.tot, true)}v)
              </button>
              <button
                type="button"
                className={modalTab === "history" ? "active" : ""}
                onClick={() => setModalTabOverride("history")}
              >
                Career &amp; History
                {hist.hasHistory ? ` (${hist.career.votes}v)` : ""}
              </button>
            </div>
          )}

          {modalTab === "history" && (
            <PlayerHistoryPanel hist={hist} club={club} />
          )}

          {modalTab === "season" && (
            <>
              {/* 2027 Brownlow Match Rating (0-100) Profile Card */}
              {playerBL && (
                <div className="pm-section bl-summary-card">
                  <div className="pm-sec-head">
                    <div>
                      <strong>2027 Brownlow Match Ratings (0–100)</strong>
                      <div className="sub" style={{ fontSize: 11.5 }}>
                        FotMob-style match impact across {playerBL.games} synced
                        game{playerBL.games === 1 ? "" : "s"} &middot;{" "}
                        {playerBL.avgDi} avg D &middot; {playerBL.totalGoals}G
                      </div>
                    </div>
                    <span className={`bl-score-pill tier-${playerBL.avgTier}`}>
                      Avg {playerBL.avgRating}
                    </span>
                  </div>
                  <div className="bl-mini-kpis">
                    <div className="bl-mini-kpi">
                      <span className="bl-mini-lbl">Avg BL Score</span>
                      <strong className="bl-mini-val">
                        {playerBL.avgRating}
                      </strong>
                    </div>
                    <div className="bl-mini-kpi">
                      <span className="bl-mini-lbl">Season Peak</span>
                      <strong className="bl-mini-val">
                        {playerBL.peakRating}
                      </strong>
                    </div>
                    <div className="bl-mini-kpi">
                      <span className="bl-mini-lbl">Elite (85+)</span>
                      <strong className="bl-mini-val">
                        {playerBL.eliteCount}
                      </strong>
                    </div>
                    <div className="bl-mini-kpi">
                      <span className="bl-mini-lbl">Strong (74+)</span>
                      <strong className="bl-mini-val">
                        {playerBL.strongCount}
                      </strong>
                    </div>
                  </div>
                  <div className="bl-round-log">
                    {playerBL.performances.map((perf) => (
                      <button
                        key={perf.id}
                        type="button"
                        className="bl-round-chip"
                        onClick={() => {
                          if (onOpenMatchStats) {
                            onClose();
                            onOpenMatchStats(perf.match);
                          }
                        }}
                        title={`R${perf.round} ${perf.isHome ? "vs" : "@"} ${perf.opp} (${perf.scoreText}) · ${perf.di}D ${perf.gl}.${perf.bh} ${perf.tk}T · ${perf.breakdown}`}
                      >
                        <span className="bl-rc-rnd">
                          R{perf.round} {perf.isHome ? "v" : "@"} {perf.opp}
                        </span>
                        <span className={`bl-score-pill tier-${perf.tier}`}>
                          {perf.rating}
                        </span>
                        <span className="bl-rc-stat">
                          {perf.di}D{perf.gl > 0 ? ` ${perf.gl}G` : ""}
                        </span>
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {/* Quick Historical Snapshot Banner on 2027 Season view */}
              {hist && (
                <button
                  type="button"
                  className="ph-quick-strip"
                  onClick={() => setModalTabOverride("history")}
                >
                  <div className="ph-quick-pills">
                    {hist.hasHistory && (
                      <span className="pill p-no">
                        Career: <strong>{hist.career.votes}v</strong> (
                        {hist.career.c3}×3v)
                      </span>
                    )}
                    {hist.umpireIndex && (
                      <span
                        className={`pill ${
                          hist.umpireIndex.tone === "ok"
                            ? "p-ok"
                            : hist.umpireIndex.tone === "warn"
                            ? "p-warn"
                            : "p-info"
                        }`}
                      >
                        2026: {hist.umpireIndex.tag} (
                        {hist.umpireIndex.diff > 0 ? "+" : ""}
                        {formatVotes(hist.umpireIndex.diff, true)}v)
                      </span>
                    )}
                    {hist.upcomingBunny && (
                      <span className="pill p-ok">
                        &#127919; R{hist.upcomingBunny.round} vs{" "}
                        {hist.upcomingBunny.opponent} ({hist.upcomingBunny.histVotes}
                        v hist)
                      </span>
                    )}
                  </div>
                  <span className="ph-quick-link">Full History &rarr;</span>
                </button>
              )}

              {onToggleIneligible && (
                <div className={`inelig-bar ${ineligInfo ? "is-flagged" : ""}`}>
                  {ineligInfo ? (
                    <>
                      <div className="inelig-bar-text">
                        <strong>Ineligible for Brownlow Medal</strong>
                        <span className="sub" style={{ fontSize: 12 }}>
                          {" "}
                          · {ineligInfo.reason} (flagged by {ineligInfo.flagged_by})
                        </span>
                      </div>
                      <button
                        type="button"
                        className="btn btn-sm"
                        onClick={() => onToggleIneligible(playerName, false)}
                      >
                        Restore Eligible
                      </button>
                    </>
                  ) : (
                    <>
                      <input
                        type="text"
                        className="inp inelig-reason-inp"
                        value={reason}
                        onChange={(e) => setReason(e.target.value)}
                        placeholder="Reason (e.g. Suspended R6)"
                        aria-label="Ineligibility reason"
                      />
                      <button
                        type="button"
                        className="btn btn-sm btn-danger"
                        onClick={() =>
                          onToggleIneligible(
                            playerName,
                            true,
                            reason.trim() || "Suspended"
                          )
                        }
                      >
                        Flag Ineligible
                      </button>
                    </>
                  )}
                </div>
              )}

              {/* Injury / Missed Games Impact Tracker (#7) */}
              {onSetInjury && (
                <div className={`inelig-bar inj-bar ${injuryInfo ? "is-injured" : ""}`}>
                  {injuryInfo ? (
                    <>
                      <div className="inelig-bar-text">
                        <strong>
                          &#129301; Injured — Out {injOut} game
                          {injOut === 1 ? "" : "s"}
                        </strong>
                        <span className="sub" style={{ fontSize: 12 }}>
                          {injuryInfo.note ? ` · ${injuryInfo.note}` : ""} ·
                          Projections &amp; 24R pace adjusted
                        </span>
                      </div>
                      <button
                        type="button"
                        className="btn btn-sm"
                        onClick={() => onSetInjury(playerName, null)}
                      >
                        Clear Injury
                      </button>
                    </>
                  ) : (
                    <>
                      <div className="bar-group" style={{ flex: 1, gap: 6 }}>
                        <select
                          className="sel"
                          style={{ width: "auto", minWidth: 96 }}
                          value={injGames}
                          onChange={(e) => setInjGames(Number(e.target.value))}
                          aria-label="Expected games missed"
                        >
                          {[1, 2, 3, 4, 5, 6, 8, 10, 12, 16, 20].map((g) => (
                            <option key={g} value={g}>
                              Out {g} {g === 1 ? "game" : "games"}
                            </option>
                          ))}
                        </select>
                        <input
                          type="text"
                          className="inp inelig-reason-inp"
                          value={injNote}
                          onChange={(e) => setInjNote(e.target.value)}
                          placeholder="Injury note (e.g. Hamstring, back R12)"
                          aria-label="Injury note"
                        />
                      </div>
                      <button
                        type="button"
                        className="btn btn-sm"
                        onClick={() => {
                          onSetInjury(playerName, {
                            gamesOut: injGames,
                            note: injNote.trim() || `Out ${injGames}g`,
                          });
                          setInjNote("");
                        }}
                      >
                        &#129301; Tag Injured
                      </button>
                    </>
                  )}
                </div>
              )}

        {/* Scout KPI Strip */}
        <div className="pm-scout-grid">
          <div className="pm-kpi">
            <span className="kpi-lbl">Poll Rate</span>
            <strong>{stats.pollRatePct}%</strong>
            <span className="sub" style={{ fontSize: 11 }}>
              {stats.polledRounds}/{stats.playedRounds} rounds
            </span>
          </div>
          <div className="pm-kpi">
            <span className="kpi-lbl">Poll Streak</span>
            <strong>
              {stats.currentStreak > 0
                ? `${stats.currentStreak} straight`
                : "0 active"}
            </strong>
            <span className="sub" style={{ fontSize: 11 }}>
              Best: {stats.longestStreak} in a row
            </span>
          </div>
          <div className="pm-kpi">
            <span className="kpi-lbl">3-Vote Games</span>
            <strong>{formatCount(stats.c3, true)}</strong>
            <span className="sub" style={{ fontSize: 11 }}>
              {stats.conv3vPct}% of polled games
            </span>
          </div>
          <div className="pm-kpi">
            <span className="kpi-lbl">Home / Away</span>
            <strong>
              {formatVotes(stats.homeVotes, true)} /{" "}
              {formatVotes(stats.awayVotes, true)}
            </strong>
            <span className="sub" style={{ fontSize: 11 }}>
              {stats.homeGames}H · {stats.awayGames}A scored
            </span>
          </div>
        </div>

        {/* 24-Round Visual Heatmap */}
        <div className="pm-section">
          <div className="pm-sec-head">
            <strong>24-Round Vote Heatmap</strong>
            <div className="hm-legend">
              <span>
                <i className="hm-dot hm-v3" /> 3v
              </span>
              <span>
                <i className="hm-dot hm-v2" /> 2v
              </span>
              <span>
                <i className="hm-dot hm-v1" /> 1v
              </span>
              <span>
                <i className="hm-dot hm-zero" /> 0v
              </span>
            </div>
          </div>
          <div className="hm-grid" aria-label="24-round vote heatmap">
            {stats.rounds24.map((cell) => {
              const titleText =
                cell.status === "bye"
                  ? `Round ${cell.r}: Bye`
                  : cell.match
                  ? `Round ${cell.r} ${cell.isHome ? "vs" : "@"} ${cell.opponent}${
                      cell.venue ? ` (${cell.venue})` : ""
                    }: ${
                      cell.played
                        ? `${formatVotes(cell.consV, true)} consensus votes`
                        : "Not yet scored"
                    }`
                  : `Round ${cell.r}`;
              return (
                <div
                  key={cell.r}
                  className={`hm-tile hm-${cell.status}`}
                  title={titleText}
                >
                  <span className="hm-r">R{cell.r}</span>
                  <span className="hm-v">
                    {cell.status === "bye"
                      ? "BYE"
                      : cell.status === "future"
                      ? "—"
                      : cell.consV > 0
                      ? formatVotes(cell.consV, true)
                      : "0"}
                  </span>
                </div>
              );
            })}
          </div>
        </div>

        {/* Top Venues Split */}
        {stats.topVenues.length > 0 && (
          <div className="pm-venues">
            <span className="pm-venues-lbl">Top Grounds:</span>
            {stats.topVenues.map((v) => (
              <span key={v.venue} className="pm-venue-pill">
                <strong>{v.venue}</strong>{" "}
                <span>
                  {formatVotes(v.votes, true)}v ({v.games}g)
                </span>
              </span>
            ))}
          </div>
        )}

        {/* Opponent Strength Split (#7) */}
        {oppSplit && oppSplit.tot > 0 && (
          <div className="pm-section">
            <div className="pm-sec-head">
              <div style={{ display: "flex", alignItems: "center", gap: 7, flexWrap: "wrap" }}>
                <strong>Opponent Strength Split</strong>
                <span
                  className={`pill ${
                    oppSplit.tone === "ok"
                      ? "p-ok"
                      : oppSplit.tone === "warn"
                      ? "p-warn"
                      : "p-info"
                  }`}
                  style={{ fontSize: 10.5, padding: "2px 7px" }}
                >
                  {oppSplit.tag}
                </span>
              </div>
              {oppSplit.bestOpp && (
                <span className="sub" style={{ fontSize: 11.5 }}>
                  Fav opp: <ClubBadge code={oppSplit.bestOpp.club} />{" "}
                  <strong>{formatVotes(oppSplit.bestOpp.votes, true)}v</strong>
                </span>
              )}
            </div>
            <div className="opp-split-grid">
              {[
                {
                  lbl: "vs Top-6 Clubs",
                  votes: oppSplit.top6Votes,
                  games: oppSplit.top6Games,
                  avg: oppSplit.top6Avg,
                  cls: "opp-top",
                },
                {
                  lbl: "vs Mid-6 Clubs",
                  votes: oppSplit.mid6Votes,
                  games: oppSplit.mid6Games,
                  avg: oppSplit.mid6Avg,
                  cls: "opp-mid",
                },
                {
                  lbl: "vs Bottom-6 Clubs",
                  votes: oppSplit.bot6Votes,
                  games: oppSplit.bot6Games,
                  avg: oppSplit.bot6Avg,
                  cls: "opp-bot",
                },
              ].map((tier) => {
                const maxAvg = Math.max(
                  0.5,
                  oppSplit.top6Avg,
                  oppSplit.mid6Avg,
                  oppSplit.bot6Avg
                );
                const pct =
                  tier.avg > 0
                    ? Math.max(10, Math.round((tier.avg / maxAvg) * 100))
                    : 0;
                return (
                  <div key={tier.lbl} className="opp-tier-box">
                    <div className="opp-tier-top">
                      <span className="opp-tier-lbl">{tier.lbl}</span>
                      <strong className="opp-tier-avg">
                        {tier.games > 0 ? `${tier.avg.toFixed(2)}/g` : "—"}
                      </strong>
                    </div>
                    <div className="opp-tier-track">
                      <div
                        className={`opp-tier-fill ${tier.cls}`}
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                    <div className="sub" style={{ fontSize: 11 }}>
                      {formatVotes(tier.votes, true)}v in {tier.games}g
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* Per-Mate Vote Comparison Bars */}
        <div className="pm-section">
          <div className="pm-sec-head">
            <strong>Mate-by-Mate Rating</strong>
            <span className="sub" style={{ fontSize: 11.5 }}>
              Total votes (3s / 2s / 1s)
            </span>
          </div>
          <div className="pm-mate-bars">
            {stats.mateTotals.map((m) => {
              const widthPct =
                m.tot > 0 ? Math.max(6, Math.round((m.tot / maxMateTot) * 100)) : 0;
              return (
                <div key={m.source} className="pm-mate-row">
                  <span className="pm-mate-lbl">{m.label}</span>
                  <div className="pm-mate-track">
                    <div
                      className="pm-mate-fill"
                      style={{ width: `${widthPct}%` }}
                    />
                  </div>
                  <span className="pm-mate-val">
                    <strong>{formatVotes(m.tot, false)}</strong>{" "}
                    <span className="sub" style={{ fontSize: 11 }}>
                      ({formatCount(m.c3, false)}/{formatCount(m.c2, false)}/
                      {formatCount(m.c1, false)})
                    </span>
                  </span>
                </div>
              );
            })}
          </div>
        </div>

        {/* Round-by-Round Match Table */}
        <div
          style={{
            overflowX: "auto",
            border: "1px solid var(--bd)",
            borderRadius: 10,
          }}
        >
          <table className="tbl">
            <thead>
              <tr>
                <th>Rnd</th>
                <th>Match</th>
                <th className="r">Consensus</th>
                {sources.map((s) => (
                  <th key={s} className="r">
                    {s === CONFIG.AFL ? "AFL" : s}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {stats.byRoundTable.length > 0 ? (
                stats.byRoundTable.map((row) => (
                  <tr key={row.m.id}>
                    <td>
                      <strong>R{row.m.r}</strong>
                    </td>
                    <td>
                      <ClubBadge code={row.m.h} /> vs{" "}
                      <ClubBadge code={row.m.a} />
                    </td>
                    <td className="r">
                      <strong>{formatVotes(row.consV, true)}</strong>
                    </td>
                    {sources.map((s) => (
                      <td key={s} className="r">
                        {row.hits[s] ? (
                          <span
                            className={`vc ${
                              row.hits[s] === 3
                                ? "v-hi"
                                : row.hits[s] === 2
                                ? "v-md"
                                : "v-lo"
                            }`}
                          >
                            {row.hits[s]}
                          </span>
                        ) : (
                          <span style={{ color: "var(--bd)" }}>&ndash;</span>
                        )}
                      </td>
                    ))}
                  </tr>
                ))
              ) : (
                <tr>
                  <td
                    colSpan={8}
                    className="sub"
                    style={{ textAlign: "center", padding: 16 }}
                  >
                    No individual confirmed votes recorded yet.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
