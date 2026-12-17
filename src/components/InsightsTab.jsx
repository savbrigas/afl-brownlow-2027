import { Suspense, lazy, useEffect, useMemo, useState } from "react";
import { CONFIG, clubColor, clubName } from "../data/config";
import { FIXTURES, ROUNDS } from "../data/fixtures";
import { buildSeasonBrownlowRatings } from "../lib/brownlowRatingCore";
import { calcStandings, formatVotes } from "../lib/consensus";
import {
  buildTipsterProfileShareText,
  calcAgreementMatrix,
  calcClubPowerRankings,
  calcConsensusSensitivity,
  calcCrewSpeedStats,
  calcDynamicDuos,
  calcLeaderTimeline,
  calcMatchDebates,
  calcMomentumSwings,
  calcMultiSeasonMatrix,
  calcOfficialStandings,
  calcOpponentStrengthSplits,
  calcPolarisingPlayers,
  calcTipsterAccuracy,
  calcTipsterProfile,
  evaluateMultiOfficial,
} from "../lib/analytics";
import {
  describeLeg,
  formatMoney,
  formatOdds,
} from "../lib/betBuilder";
import { shortPlayerName } from "../lib/format";
import { buildClubRunHomeMatrix } from "../lib/scheduleAndBleedEngine";
import { ClubBadge } from "./ClubBadge";
import { CollapsibleCard } from "./CollapsibleCard";
import { CrewRivalrySection } from "./CrewRivalrySection";
import { PlayerPicker } from "./PlayerPicker";

const PastResults2026Section = lazy(() =>
  import("./PastResults2026Section").then((m) => ({
    default: m.PastResults2026Section,
  }))
);

const BrownlowScoreHubSection = lazy(() =>
  import("./BrownlowScoreHubSection").then((m) => ({
    default: m.BrownlowScoreHubSection,
  }))
);

const LabBreakoutAndRoleSection = lazy(() =>
  import("./LabBreakoutAndRoleSection").then((m) => ({
    default: m.LabBreakoutAndRoleSection,
  }))
);

function DeltaBarList({ items, positive, onOpenPlayer, onOpenClub, isClub = false }) {
  if (!items.length) {
    return (
      <p className="sub" style={{ padding: "8px 0" }}>
        Not enough shared rounds yet to measure bias.
      </p>
    );
  }
  const maxAbs = Math.max(...items.map((x) => Math.abs(x.delta)), 1);

  return (
    <div className="prof-delta-list">
      {items.map((item) => {
        const pct = Math.max(8, Math.round((Math.abs(item.delta) / maxAbs) * 100));
        const sign = item.delta > 0 ? "+" : "";
        return (
          <div
            key={isClub ? item.c : item.p}
            className="prof-delta-row clickable-row"
            onClick={() =>
              isClub ? onOpenClub?.(item.c) : onOpenPlayer?.(item.p)
            }
          >
            <div className="prof-delta-head">
              <div className="prof-delta-who">
                <ClubBadge code={item.c} />
                <strong>{isClub ? item.name : item.p}</strong>
              </div>
              <div className="prof-delta-nums">
                <span className="sub" style={{ fontSize: 11.5 }}>
                  You {formatVotes(item.userV, false)}v vs Group{" "}
                  {formatVotes(item.consV, true)}v
                </span>
                <span
                  className={`mv-badge ${positive ? "mv-up" : "mv-down"}`}
                >
                  {sign}
                  {formatVotes(item.delta, true)}v
                </span>
              </div>
            </div>
            <div className="prof-bar-track">
              <div
                className={`prof-bar-fill ${positive ? "bar-pos" : "bar-neg"}`}
                style={{
                  width: `${pct}%`,
                  background: isClub ? clubColor(item.c) : undefined,
                }}
              />
            </div>
          </div>
        );
      })}
    </div>
  );
}

export function InsightsTab({
  currentSeat,
  predictions,
  matchStats = {},
  officialVotes = {},
  watchlist = [],
  savedMultis = [],
  ineligible = {},
  injuries = {},
  initialSubTab = "profiles",
  isCloudMode,
  phase2CloudReady,
  syncingMatchStats = false,
  loadingAllMatchStats = false,
  onEnsureAllMatchStats,
  onSyncMatchStats,
  onOpenMatchStats,
  onSaveOfficialVote,
  onDeleteOfficialVote,
  onGoFixtures,
  onSeedDemo,
  onOpenPlayer,
  onOpenClub,
  onToast,
}) {
  const defaultSeat = CONFIG.USERS.includes(currentSeat)
    ? currentSeat
    : CONFIG.USERS[0];
  const [subTab, setSubTab] = useState(initialSubTab || "profiles");
  const [selectedMate, setSelectedMate] = useState(defaultSeat);
  const [runHomeWindow, setRunHomeWindow] = useState(5); // 5 | 8 | "all"

  const seasonBL = useMemo(
    () => buildSeasonBrownlowRatings(matchStats, predictions),
    [matchStats, predictions]
  );

  const runHomeMatrix = useMemo(
    () => buildClubRunHomeMatrix(predictions, matchStats, runHomeWindow),
    [predictions, matchStats, runHomeWindow]
  );

  useEffect(() => {
    if (
      (subTab === "lab" || subTab === "scores" || subTab === "profiles") &&
      seasonBL.summaryOnlyCount > 0 &&
      onEnsureAllMatchStats
    ) {
      onEnsureAllMatchStats();
    }
  }, [subTab, seasonBL.summaryOnlyCount, onEnsureAllMatchStats]);

  // Debates filters
  const [debateRound, setDebateRound] = useState("ALL");
  const [debateCat, setDebateCat] = useState("all");
  const [debateSort, setDebateSort] = useState("controversy");

  // Brownlow Night official entry round
  const [officialRound, setOfficialRound] = useState(ROUNDS[0] || 1);

  const profile = useMemo(
    () => calcTipsterProfile(predictions, selectedMate),
    [predictions, selectedMate]
  );

  // #12 Tipster Bias & Blindspot Fingerprint (Win Bias, Goal-Kicker Bias, Avg BL of 3v, Club Loyalty, Contrarian Index)
  const tipsterFingerprint = useMemo(() => {
    const perfByMatchPlayer = {};
    seasonBL.performances.forEach((p) => {
      perfByMatchPlayer[`${p.matchId}|${p.player}`] = p;
    });

    let v3Synced = 0;
    let v3Win = 0;
    let v3Goals = 0;
    let v3BLSum = 0;
    let crewV3Goals = 0;
    let crewV3Count = 0;

    const mateEntries = predictions?.[selectedMate] || {};
    Object.entries(mateEntries).forEach(([matchId, entry]) => {
      if (!entry?.ok || !entry.v3) return;
      const perf = perfByMatchPlayer[`${matchId}|${entry.v3}`];
      if (!perf) return;
      v3Synced += 1;
      if (perf.isWinner) v3Win += 1;
      v3Goals += perf.gl;
      v3BLSum += perf.ratingExact;
    });

    CONFIG.USERS.forEach((u) => {
      Object.entries(predictions?.[u] || {}).forEach(([matchId, entry]) => {
        if (!entry?.ok || !entry.v3) return;
        const perf = perfByMatchPlayer[`${matchId}|${entry.v3}`];
        if (!perf) return;
        crewV3Count += 1;
        crewV3Goals += perf.gl;
      });
    });

    const winBiasPct = v3Synced > 0 ? Math.round((v3Win / v3Synced) * 100) : null;
    const avgGoals3v = v3Synced > 0 ? Number((v3Goals / v3Synced).toFixed(2)) : null;
    const crewAvgGoals3v =
      crewV3Count > 0 ? Number((crewV3Goals / crewV3Count).toFixed(2)) : null;
    const avgBL3v = v3Synced > 0 ? Math.round(v3BLSum / v3Synced) : null;
    const contrarianPct =
      profile.sharedGames > 0 ? Math.max(0, 100 - profile.v3AgreementPct) : 0;
    const loyalClub = profile.clubLove?.[0] || null;

    return {
      v3Synced,
      winBiasPct,
      avgGoals3v,
      crewAvgGoals3v,
      avgBL3v,
      contrarianPct,
      loyalClub,
    };
  }, [predictions, selectedMate, seasonBL.performances, profile]);

  const matrix = useMemo(() => calcAgreementMatrix(predictions), [predictions]);

  const debates = useMemo(
    () => calcMatchDebates(predictions, debateRound),
    [predictions, debateRound]
  );

  const officialStandings = useMemo(
    () => calcOfficialStandings(officialVotes),
    [officialVotes]
  );

  const accuracyBoard = useMemo(
    () => calcTipsterAccuracy(predictions, officialVotes),
    [predictions, officialVotes]
  );

  const clubPower = useMemo(
    () => calcClubPowerRankings(predictions),
    [predictions]
  );

  const dynamicDuos = useMemo(
    () => calcDynamicDuos(predictions),
    [predictions]
  );

  const polarisingData = useMemo(
    () => calcPolarisingPlayers(predictions),
    [predictions]
  );

  const oppSplits = useMemo(
    () => calcOpponentStrengthSplits(predictions, clubPower.clubTierMap),
    [predictions, clubPower.clubTierMap]
  );

  const leaderTimeline = useMemo(
    () => calcLeaderTimeline(predictions),
    [predictions]
  );

  const momentumSwings = useMemo(
    () => calcMomentumSwings(predictions),
    [predictions]
  );

  const sensitivity = useMemo(
    () => calcConsensusSensitivity(predictions),
    [predictions]
  );

  const multiSeasonMatrix = useMemo(
    () => calcMultiSeasonMatrix(predictions, injuries),
    [predictions, injuries]
  );

  const crewSpeed = useMemo(
    () => calcCrewSpeedStats(predictions),
    [predictions]
  );

  const consensusAll = useMemo(
    () => calcStandings(predictions, "Consensus", 1, 24),
    [predictions]
  );

  const hotPlayersByClub = useMemo(() => {
    const byClub = {};
    consensusAll.list.forEach((rec) => {
      if (!byClub[rec.c]) byClub[rec.c] = [];
      byClub[rec.c].push(rec);
    });
    return byClub;
  }, [consensusAll]);

  const filteredDebates = useMemo(() => {
    let list = debates.games;
    if (debateCat === "split") list = list.filter((g) => g.category === "split");
    if (debateCat === "lock") list = list.filter((g) => g.category === "lock");
    if (debateSort === "controversy") {
      return [...list].sort(
        (a, b) =>
          b.controversy - a.controversy ||
          b.uniqueV3 - a.uniqueV3 ||
          b.match.r - a.match.r
      );
    }
    return [...list].sort(
      (a, b) => a.match.r - b.match.r || a.match.id.localeCompare(b.match.id)
    );
  }, [debates.games, debateCat, debateSort]);

  const handleCopyProfile = async () => {
    const text = buildTipsterProfileShareText(profile);
    if (!text) return;
    try {
      await navigator.clipboard.writeText(text);
      onToast?.(`Copied ${profile.seat}'s tipster profile`);
    } catch {
      onToast?.("Could not access clipboard on this browser");
    }
  };

  const officialRoundGames = useMemo(
    () => FIXTURES.filter((m) => m.r === officialRound),
    [officialRound]
  );

  const settledMultis = useMemo(
    () =>
      savedMultis.map((m) => ({
        multi: m,
        res: evaluateMultiOfficial(m, officialStandings, ineligible),
      })),
    [savedMultis, officialStandings, ineligible]
  );

  const officialEligibleLeader = useMemo(
    () => officialStandings.list.find((p) => !ineligible?.[p.p]) || null,
    [officialStandings.list, ineligible]
  );

  const styleToneCls =
    profile.style.tone === "ok"
      ? "p-ok"
      : profile.style.tone === "warn"
      ? "p-warn"
      : profile.style.tone === "err"
      ? "p-err"
      : profile.style.tone === "info"
      ? "p-info"
      : "p-no";

  const handleSwitchSubTab = (next) => {
    setSubTab(next);
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  return (
    <section>
      <div className="head" style={{ marginBottom: 8 }}>
        <div>
          <h2>Tipster Insights &amp; Breakdowns</h2>
          <p className="sub">
            Inspect personal biases, club vote power rankings, teammate duos,
            polarising players, match debates &amp; Brownlow Night accuracy.
          </p>
        </div>
      </div>

      <div className="sticky-subtabs">
        <div className="seg" aria-label="Insights sub-navigation">
          <button
            type="button"
            className={subTab === "scores" ? "active" : ""}
            onClick={() => handleSwitchSubTab("scores")}
          >
            &#9733; Brownlow Score Hub
          </button>
          <button
            type="button"
            className={subTab === "profiles" ? "active" : ""}
            onClick={() => handleSwitchSubTab("profiles")}
          >
            Tipster Profiles
          </button>
          <button
            type="button"
            className={subTab === "lab" ? "active" : ""}
            onClick={() => handleSwitchSubTab("lab")}
          >
            Team &amp; Player Lab
          </button>
          <button
            type="button"
            className={subTab === "debates" ? "active" : ""}
            onClick={() => handleSwitchSubTab("debates")}
          >
            Match Debates
          </button>
          <button
            type="button"
            className={subTab === "brownlow" ? "active" : ""}
            onClick={() => handleSwitchSubTab("brownlow")}
          >
            Brownlow Night
            {officialStandings.scoredGames > 0
              ? ` (${officialStandings.scoredGames})`
              : ""}
          </button>
          <button
            type="button"
            className={subTab === "past2026" ? "active" : ""}
            onClick={() => handleSwitchSubTab("past2026")}
          >
            Past Results (2026)
          </button>
        </div>
      </div>

      {/* ============================================================
          SUB-TAB 0: BROWNLOW SCORE HUB (0-100 PERFORMANCES & CLUB BL)
          ============================================================ */}
      {subTab === "scores" && (
        <Suspense
          fallback={
            <div className="card empty-state">
              <p className="sub">Loading Brownlow Score Hub...</p>
            </div>
          }
        >
          <BrownlowScoreHubSection
            matchStats={matchStats}
            predictions={predictions}
            watchlist={watchlist}
            syncingMatchStats={syncingMatchStats}
            loadingAllMatchStats={loadingAllMatchStats}
            onEnsureAllMatchStats={onEnsureAllMatchStats}
            onSyncMatchStats={onSyncMatchStats}
            onOpenPlayer={onOpenPlayer}
            onOpenClub={onOpenClub}
            onOpenMatchStats={onOpenMatchStats}
            onGoFixtures={onGoFixtures}
          />
        </Suspense>
      )}

      {/* ============================================================
          SUB-TAB 1B: TEAM & PLAYER LAB (#1, #2, #3, #7)
          ============================================================ */}
      {subTab === "lab" && (
        <>
          {!clubPower.hasData ? (
            <div className="card empty-state">
              <h3>No confirmed votes yet</h3>
              <p className="sub">
                Confirm match votes in the Fixtures tab (or load sample data) to
                unlock Club Power Rankings, Dynamic Duos, Polarising Players,
                and Opponent Strength Splits.
              </p>
              <div className="empty-actions">
                <button
                  type="button"
                  className="btn btn-p"
                  onClick={onGoFixtures}
                >
                  Go to Fixtures
                </button>
                <button
                  type="button"
                  className="btn"
                  onClick={() => onSeedDemo(5)}
                >
                  Load Sample (R1&ndash;R5)
                </button>
                <button
                  type="button"
                  className="btn"
                  onClick={() => onSeedDemo(24)}
                >
                  Load Full Season (R1&ndash;R24)
                </button>
              </div>
            </div>
          ) : (
            <>
              {/* #1 Club Vote Power Rankings (All 18 Clubs) */}
              <CollapsibleCard
                title="Club Vote Power Rankings &amp; Club BL Score"
                subtitle="All 18 AFL clubs ranked by consensus votes &amp; votes/game, plus each club's aggregated 0–100 Brownlow Match Rating and squad average player BL."
                badge={`#1 ${clubPower.clubs[0]?.club || ""}`}
                defaultOpenMobile
                defaultOpenDesktop
                style={{ marginBottom: 16 }}
              >
                <div style={{ overflowX: "auto" }}>
                  <table className="tbl">
                    <thead>
                      <tr>
                        <th>#</th>
                        <th>Club</th>
                        {seasonBL.hasData && (
                          <>
                            <th className="r" title="Club Aggregated Brownlow Match Rating (0-100)">
                              Club BL
                            </th>
                            <th className="r proj-hide-xs" title="Average Player Brownlow Score (0-100)">
                              Avg BL
                            </th>
                          </>
                        )}
                        <th className="r">Votes</th>
                        <th className="r">V/Game</th>
                        <th className="r">Pollers</th>
                        <th>#1 Star (% Share)</th>
                        <th className="r">Spread</th>
                      </tr>
                    </thead>
                    <tbody>
                      {clubPower.clubs.map((c, idx) => {
                        const cBl = seasonBL.byClub[c.club] || null;
                        const barPct = Math.max(
                          4,
                          Math.round((c.totalVotes / clubPower.maxVotes) * 100)
                        );
                        const tierCls =
                          idx < 6
                            ? "club-tier-top"
                            : idx >= 12
                            ? "club-tier-bot"
                            : "";
                        const toneCls =
                          c.tone === "ok"
                            ? "p-ok"
                            : c.tone === "warn"
                            ? "p-warn"
                            : c.tone === "info"
                            ? "p-info"
                            : "p-no";
                        return (
                          <tr key={c.club} className={tierCls}>
                            <td>
                              <span
                                className={`rank-badge ${
                                  idx === 0
                                    ? "rank-1"
                                    : idx === 1
                                    ? "rank-2"
                                    : idx === 2
                                    ? "rank-3"
                                    : ""
                                }`}
                              >
                                {idx + 1}
                              </span>
                            </td>
                            <td>
                              <button
                                type="button"
                                className="player-cell"
                                style={{
                                  background: "transparent",
                                  border: 0,
                                  padding: 0,
                                  width: "100%",
                                  color: "inherit",
                                  textAlign: "left",
                                  cursor: "pointer",
                                }}
                                onClick={() => onOpenClub?.(c.club)}
                                title={`Open ${c.name} Club Vote Depth Chart & BL Ratings`}
                              >
                                <ClubBadge code={c.club} />
                                <div style={{ minWidth: 0, flex: 1 }}>
                                  <strong style={{ fontSize: 13 }}>
                                    {c.name}
                                  </strong>
                                  <div className="player-bar-track">
                                    <div
                                      className="player-bar-fill"
                                      style={{
                                        width: `${barPct}%`,
                                        background: clubColor(c.club),
                                      }}
                                    />
                                  </div>
                                </div>
                              </button>
                            </td>
                            {seasonBL.hasData && (
                              <>
                                <td className="r">
                                  {cBl ? (
                                    <span
                                      className={`bl-score-pill tier-${cBl.aggTier}`}
                                      title={`Club Aggregated BL: ${cBl.aggClubRating}/100 · Top-5 Avg ${cBl.top5AvgRating} · ${cBl.eliteCount} Elite games`}
                                    >
                                      {cBl.aggClubRating}
                                    </span>
                                  ) : (
                                    <span style={{ color: "var(--mut)" }}>
                                      —
                                    </span>
                                  )}
                                </td>
                                <td
                                  className="r proj-hide-xs"
                                  style={{ color: "var(--mut)" }}
                                >
                                  {cBl ? cBl.avgPlayerRating : "—"}
                                </td>
                              </>
                            )}
                            <td className="r">
                              <strong>{formatVotes(c.totalVotes, true)}</strong>
                            </td>
                            <td className="r" style={{ color: "var(--mut)" }}>
                              {c.gamesPlayed > 0
                                ? c.votesPerGame.toFixed(2)
                                : "—"}
                            </td>
                            <td className="r" style={{ color: "var(--mut)" }}>
                              {c.uniquePlayers}
                            </td>
                            <td>
                              {c.leader ? (
                                <button
                                  type="button"
                                  className="link-btn"
                                  style={{ fontSize: 12.5, fontWeight: 700 }}
                                  onClick={() => onOpenPlayer?.(c.leader.p)}
                                >
                                  <span className="name-full">
                                    {c.leader.p}
                                  </span>
                                  <span className="name-short">
                                    {shortPlayerName(c.leader.p)}
                                  </span>{" "}
                                  <span
                                    className="sub"
                                    style={{ fontSize: 11, fontWeight: 600 }}
                                  >
                                    ({c.top1SharePct}%)
                                  </span>
                                </button>
                              ) : (
                                <span className="sub">—</span>
                              )}
                            </td>
                            <td className="r">
                              <span
                                className={`pill ${toneCls}`}
                                style={{ fontSize: 10.5, padding: "2px 7px" }}
                              >
                                {c.profile}
                              </span>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </CollapsibleCard>

              {/* #2 Teammate Co-Polling Pairs ("Dynamic Duos") */}
              <CollapsibleCard
                title="Teammate Co-Polling Pairs (Dynamic Duos)"
                subtitle="Teammates who poll in the exact same match most often — and who takes the higher votes when both fire."
                badge={
                  dynamicDuos.length ? `${dynamicDuos.length} pairs` : null
                }
                defaultOpenMobile={false}
                defaultOpenDesktop
                style={{ marginBottom: 16 }}
              >
                {dynamicDuos.length === 0 ? (
                  <p className="sub" style={{ padding: "8px 0" }}>
                    No co-polling teammate pairs recorded yet.
                  </p>
                ) : (
                  <div className="duo-grid">
                    {dynamicDuos.map((d) => (
                      <div key={d.key} className="duo-card">
                        <div className="duo-head">
                          <div className="duo-club">
                            <ClubBadge code={d.club} />
                            <span className="sub" style={{ fontSize: 11.5 }}>
                              {d.clubName}
                            </span>
                          </div>
                          <span className="pill p-info" style={{ fontSize: 10.5 }}>
                            {d.sharedGames} shared game
                            {d.sharedGames === 1 ? "" : "s"}
                          </span>
                        </div>

                        <div className="duo-names">
                          <button
                            type="button"
                            className="link-btn duo-name-btn"
                            onClick={() => onOpenPlayer?.(d.playerA)}
                          >
                            <strong>{shortPlayerName(d.playerA)}</strong>
                            <span className="sub" style={{ fontSize: 11 }}>
                              {d.aLed}× led · {formatVotes(d.aVotes, true)}v
                            </span>
                          </button>
                          <button
                            type="button"
                            className="link-btn duo-name-btn duo-name-r"
                            onClick={() => onOpenPlayer?.(d.playerB)}
                          >
                            <strong>{shortPlayerName(d.playerB)}</strong>
                            <span className="sub" style={{ fontSize: 11 }}>
                              {d.bLed}× led · {formatVotes(d.bVotes, true)}v
                            </span>
                          </button>
                        </div>

                        <div
                          className="duo-tug-track"
                          title={`${d.playerA} led ${d.aLed}x vs ${d.playerB} led ${d.bLed}x${
                            d.tied ? ` (${d.tied} tied)` : ""
                          }`}
                        >
                          <div
                            className="duo-tug-a"
                            style={{
                              width: `${Math.max(12, Math.min(88, d.aWinPct))}%`,
                              background: clubColor(d.club),
                            }}
                          />
                        </div>
                        <div className="duo-meta sub">
                          <span>
                            Combined {formatVotes(d.combinedSharedVotes, true)}v
                            together
                          </span>
                          <span>
                            R{d.rounds.slice(0, 6).join(", R")}
                            {d.rounds.length > 6 ? "…" : ""}
                          </span>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </CollapsibleCard>

              {/* #3 Most Polarising Players vs Unanimous Darlings */}
              <div className="prof-grid" style={{ marginBottom: 16 }}>
                <CollapsibleCard
                  title="Most Polarising Players"
                  subtitle="Biggest season-long total vote gaps between the boys."
                  badge={
                    polarisingData.polarising[0]
                      ? `${formatVotes(
                          polarisingData.polarising[0].spread,
                          false
                        )}v max gap`
                      : null
                  }
                  defaultOpenMobile={false}
                  defaultOpenDesktop
                >
                  {polarisingData.polarising.length === 0 ? (
                    <p className="sub" style={{ padding: "8px 0" }}>
                      Need at least 2 mates with confirmed tips to measure
                      season-long player disagreements.
                    </p>
                  ) : (
                    <div className="pol-list">
                      {polarisingData.polarising.map((item) => (
                        <div
                          key={item.p}
                          className="pol-row clickable-row"
                          onClick={() => onOpenPlayer?.(item.p)}
                        >
                          <div className="pol-head">
                            <div className="prof-delta-who">
                              <ClubBadge code={item.c} />
                              <strong>{item.p}</strong>
                            </div>
                            <span className="pill p-err" style={{ fontSize: 11 }}>
                              {formatVotes(item.spread, false)}v gap
                            </span>
                          </div>
                          <div className="pol-mates">
                            {item.scores.map((s) => {
                              const isHi = s.mate === item.high.mate;
                              const isLo = s.mate === item.low.mate;
                              return (
                                <span
                                  key={s.mate}
                                  className={`pol-chip ${
                                    isHi ? "pol-hi" : isLo ? "pol-lo" : ""
                                  }`}
                                >
                                  {s.mate}:{" "}
                                  <strong>{formatVotes(s.tot, false)}</strong>
                                </span>
                              );
                            })}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </CollapsibleCard>

                <CollapsibleCard
                  title="Unanimous Darlings"
                  subtitle="Contenders where all mates are tightly aligned."
                  badge={
                    polarisingData.unanimous.length
                      ? `${polarisingData.unanimous.length} locks`
                      : null
                  }
                  defaultOpenMobile={false}
                  defaultOpenDesktop
                >
                  {polarisingData.unanimous.length === 0 ? (
                    <p className="sub" style={{ padding: "8px 0" }}>
                      Need at least 2 mates with confirmed tips to measure
                      consensus alignment.
                    </p>
                  ) : (
                    <div className="pol-list">
                      {polarisingData.unanimous.map((item) => (
                        <div
                          key={item.p}
                          className="pol-row clickable-row"
                          onClick={() => onOpenPlayer?.(item.p)}
                        >
                          <div className="pol-head">
                            <div className="prof-delta-who">
                              <ClubBadge code={item.c} />
                              <strong>{item.p}</strong>
                            </div>
                            <span className="pill p-ok" style={{ fontSize: 11 }}>
                              ±{formatVotes(item.spread, false)}v ·{" "}
                              {formatVotes(item.consTot, true)}v avg
                            </span>
                          </div>
                          <div className="pol-mates">
                            {item.scores.map((s) => (
                              <span key={s.mate} className="pol-chip">
                                {s.mate}:{" "}
                                <strong>{formatVotes(s.tot, false)}</strong>
                              </span>
                            ))}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </CollapsibleCard>
              </div>

              {/* #7 Big-Game Pollers vs Flat-Track Bullies */}
              <div className="prof-grid">
                <CollapsibleCard
                  title="Big-Game Pollers (vs Top-6 Clubs)"
                  subtitle="Players averaging the most votes per game against the Top-6 vote-polling clubs."
                  badge={
                    oppSplits.bigGamePollers[0]
                      ? `${oppSplits.bigGamePollers[0].top6Avg.toFixed(2)}/g`
                      : null
                  }
                  defaultOpenMobile={false}
                  defaultOpenDesktop
                >
                  {oppSplits.bigGamePollers.length === 0 ? (
                    <p className="sub" style={{ padding: "8px 0" }}>
                      More rounds needed to compare vs Top-6 clubs.
                    </p>
                  ) : (
                    <div className="pol-list">
                      {oppSplits.bigGamePollers.map((item) => (
                        <div
                          key={item.p}
                          className="pol-row clickable-row"
                          onClick={() => onOpenPlayer?.(item.p)}
                        >
                          <div className="pol-head">
                            <div className="prof-delta-who">
                              <ClubBadge code={item.c} />
                              <strong>{item.p}</strong>
                            </div>
                            <span className="pill p-ok" style={{ fontSize: 11 }}>
                              {item.top6Avg.toFixed(2)}v/g vs Top-6
                            </span>
                          </div>
                          <div className="sub" style={{ fontSize: 11.5 }}>
                            Top-6: <strong>{formatVotes(item.top6Votes, true)}v</strong>{" "}
                            ({item.top6Games}g) · Bot-6:{" "}
                            <strong>{formatVotes(item.bot6Votes, true)}v</strong>{" "}
                            ({item.bot6Games}g)
                            {item.bestOpp
                              ? ` · Fav: ${item.bestOpp.club} (${formatVotes(
                                  item.bestOpp.votes,
                                  true
                                )}v)`
                              : ""}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </CollapsibleCard>

                <CollapsibleCard
                  title="Flat-Track Bullies (vs Bottom-6 Clubs)"
                  subtitle="Players feasting on Bottom-6 clubs relative to their Top-6 output."
                  badge={
                    oppSplits.flatTrackBullies[0]
                      ? `${oppSplits.flatTrackBullies[0].bot6Avg.toFixed(2)}/g`
                      : null
                  }
                  defaultOpenMobile={false}
                  defaultOpenDesktop
                >
                  {oppSplits.flatTrackBullies.length === 0 ? (
                    <p className="sub" style={{ padding: "8px 0" }}>
                      More rounds needed to compare vs Bottom-6 clubs.
                    </p>
                  ) : (
                    <div className="pol-list">
                      {oppSplits.flatTrackBullies.map((item) => (
                        <div
                          key={item.p}
                          className="pol-row clickable-row"
                          onClick={() => onOpenPlayer?.(item.p)}
                        >
                          <div className="pol-head">
                            <div className="prof-delta-who">
                              <ClubBadge code={item.c} />
                              <strong>{item.p}</strong>
                            </div>
                            <span
                              className="pill p-warn"
                              style={{ fontSize: 11 }}
                            >
                              {item.bot6Avg.toFixed(2)}v/g vs Bot-6
                            </span>
                          </div>
                          <div className="sub" style={{ fontSize: 11.5 }}>
                            Bot-6: <strong>{formatVotes(item.bot6Votes, true)}v</strong>{" "}
                            ({item.bot6Games}g) · Top-6:{" "}
                            <strong>{formatVotes(item.top6Votes, true)}v</strong>{" "}
                            ({item.top6Games}g)
                            {item.bestOpp
                              ? ` · Fav: ${item.bestOpp.club} (${formatVotes(
                                  item.bestOpp.votes,
                                  true
                                )}v)`
                              : ""}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </CollapsibleCard>
              </div>

              {/* #1 Round-by-Round #1 Leader Timeline */}
              {leaderTimeline.timeline.length > 0 && (
                <CollapsibleCard
                  title="#1 Leader Timeline (Who Wore the Medal)"
                  subtitle="Who held #1 overall on the Consensus leaderboard after every single round."
                  badge={`${leaderTimeline.leadChanges} lead change${
                    leaderTimeline.leadChanges === 1 ? "" : "s"
                  }`}
                  defaultOpenMobile={false}
                  defaultOpenDesktop
                  style={{ marginTop: 16, marginBottom: 16 }}
                >
                  <div className="lt-summary">
                    {leaderTimeline.weeksLed.map((w, i) => (
                      <button
                        key={w.p}
                        type="button"
                        className={`lt-weeks-pill ${i === 0 ? "is-top" : ""}`}
                        onClick={() => onOpenPlayer?.(w.p)}
                      >
                        <ClubBadge code={w.c} />
                        <strong>{shortPlayerName(w.p)}</strong>
                        <span className="lt-weeks-cnt">
                          {w.rounds} rd{w.rounds === 1 ? "" : "s"} at #1
                        </span>
                      </button>
                    ))}
                  </div>

                  <div className="lt-strip" aria-label="Round by round medal leader timeline">
                    {leaderTimeline.timeline.map((step) => (
                      <button
                        key={step.r}
                        type="button"
                        className={`lt-step ${step.changed ? "is-change" : ""}`}
                        style={{
                          borderTopColor: clubColor(step.club),
                        }}
                        onClick={() => onOpenPlayer?.(step.leader)}
                        title={`Round ${step.r}: ${step.leader} (${formatVotes(
                          step.votes,
                          true
                        )}v, +${formatVotes(step.margin, true)}v clear)${
                          step.changed ? " — NEW LEADER" : ""
                        }`}
                      >
                        <span className="lt-r">
                          R{step.r}
                          {step.changed ? " 👑" : ""}
                        </span>
                        <span className="lt-who">
                          {shortPlayerName(step.leader)}
                        </span>
                        <span className="lt-v">
                          {formatVotes(step.votes, true)}v
                        </span>
                      </button>
                    ))}
                  </div>
                </CollapsibleCard>
              )}

              {/* #2 Season Momentum Swings (Surgers vs Faders) */}
              {momentumSwings.ready && (
                <div className="prof-grid" style={{ marginTop: 16 }}>
                  <CollapsibleCard
                    title={`Biggest Surgers (Last ${momentumSwings.windowSize} vs Early)`}
                    subtitle={`Players whose vote rate in R${
                      momentumSwings.splitR + 1
                    }–R${momentumSwings.lastR} jumped most over R1–R${
                      momentumSwings.splitR
                    }.`}
                    badge={
                      momentumSwings.surgers[0]
                        ? `+${momentumSwings.surgers[0].swing.toFixed(2)}/g`
                        : null
                    }
                    defaultOpenMobile={false}
                    defaultOpenDesktop
                  >
                    {momentumSwings.surgers.length === 0 ? (
                      <p className="sub" style={{ padding: "8px 0" }}>
                        No major upward swings yet.
                      </p>
                    ) : (
                      <div className="pol-list">
                        {momentumSwings.surgers.map((item) => (
                          <div
                            key={item.p}
                            className="pol-row clickable-row"
                            onClick={() => onOpenPlayer?.(item.p)}
                          >
                            <div className="pol-head">
                              <div className="prof-delta-who">
                                <ClubBadge code={item.c} />
                                <strong>{item.p}</strong>
                              </div>
                              <span
                                className="pill p-ok"
                                style={{ fontSize: 11 }}
                              >
                                +{item.swing.toFixed(2)}v/g surge
                              </span>
                            </div>
                            <div className="sub" style={{ fontSize: 11.5 }}>
                              Early: <strong>{item.earlyAvg.toFixed(2)}/g</strong>{" "}
                              ({formatVotes(item.earlyVotes, true)}v) &rarr;
                              Last {momentumSwings.windowSize}:{" "}
                              <strong style={{ color: "var(--ok)" }}>
                                {item.recentAvg.toFixed(2)}/g
                              </strong>{" "}
                              ({formatVotes(item.recentVotes, true)}v)
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </CollapsibleCard>

                  <CollapsibleCard
                    title={`Biggest Faders (Last ${momentumSwings.windowSize} vs Early)`}
                    subtitle={`Early-season flyers whose vote rate cooled off in R${
                      momentumSwings.splitR + 1
                    }–R${momentumSwings.lastR}.`}
                    badge={
                      momentumSwings.faders[0]
                        ? `${momentumSwings.faders[0].swing.toFixed(2)}/g`
                        : null
                    }
                    defaultOpenMobile={false}
                    defaultOpenDesktop
                  >
                    {momentumSwings.faders.length === 0 ? (
                      <p className="sub" style={{ padding: "8px 0" }}>
                        No major late-season drop-offs yet.
                      </p>
                    ) : (
                      <div className="pol-list">
                        {momentumSwings.faders.map((item) => (
                          <div
                            key={item.p}
                            className="pol-row clickable-row"
                            onClick={() => onOpenPlayer?.(item.p)}
                          >
                            <div className="pol-head">
                              <div className="prof-delta-who">
                                <ClubBadge code={item.c} />
                                <strong>{item.p}</strong>
                              </div>
                              <span
                                className="pill p-err"
                                style={{ fontSize: 11 }}
                              >
                                {item.swing.toFixed(2)}v/g drop
                              </span>
                            </div>
                            <div className="sub" style={{ fontSize: 11.5 }}>
                              Early: <strong>{item.earlyAvg.toFixed(2)}/g</strong>{" "}
                              ({formatVotes(item.earlyVotes, true)}v) &rarr;
                              Last {momentumSwings.windowSize}:{" "}
                              <strong style={{ color: "var(--err)" }}>
                                {item.recentAvg.toFixed(2)}/g
                              </strong>{" "}
                              ({formatVotes(item.recentVotes, true)}v)
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </CollapsibleCard>
                </div>
              )}
            </>
          )}

          {/* #10 Multi-Season Player Consistency Matrix (2022–2027 Pace) */}
          {multiSeasonMatrix.rows.length > 0 && (
            <CollapsibleCard
              title="Multi-Season Consistency Matrix (2022–2027)"
              subtitle="Official Brownlow votes (2022–2026) alongside 2027 injury-adjusted 24R pace"
              badge={`Top ${multiSeasonMatrix.rows.length}`}
              defaultOpenMobile={false}
              defaultOpenDesktop
              style={{ marginTop: 14 }}
            >
              <div style={{ overflowX: "auto" }}>
                <table className="tbl msm-tbl">
                  <thead>
                    <tr>
                      <th>Player</th>
                      {multiSeasonMatrix.years.map((y) => (
                        <th key={y} className="r">
                          {String(y).slice(2)}
                        </th>
                      ))}
                      <th className="r">5Y Avg</th>
                      <th className="r">
                        {multiSeasonMatrix.lastR > 0 ? "27 Pace" : "Career"}
                      </th>
                      <th>Trend</th>
                    </tr>
                  </thead>
                  <tbody>
                    {multiSeasonMatrix.rows.map((row) => (
                      <tr
                        key={row.p}
                        className="clickable"
                        onClick={() => onOpenPlayer?.(row.p)}
                      >
                        <td>
                          <div className="player-cell">
                            <ClubBadge code={row.c} />
                            <strong style={{ fontSize: 12.5 }}>
                              <span className="name-full">{row.p}</span>
                              <span className="name-short">
                                {shortPlayerName(row.p)}
                              </span>
                            </strong>
                          </div>
                        </td>
                        {multiSeasonMatrix.years.map((y) => {
                          const v = row.byYear[y] || 0;
                          const heatCls =
                            v >= 25
                              ? "msm-h4"
                              : v >= 18
                              ? "msm-h3"
                              : v >= 10
                              ? "msm-h2"
                              : v >= 4
                              ? "msm-h1"
                              : "msm-h0";
                          return (
                            <td key={y} className="r">
                              <span className={`msm-cell ${heatCls}`}>
                                {v > 0 ? v : "–"}
                              </span>
                            </td>
                          );
                        })}
                        <td className="r" style={{ color: "var(--mut)", fontWeight: 600 }}>
                          {row.avg5.toFixed(1)}
                        </td>
                        <td className="r">
                          <strong>
                            {multiSeasonMatrix.lastR > 0
                              ? row.pace2027 != null
                                ? row.pace2027.toFixed(1)
                                : "0.0"
                              : `${row.careerTot}v`}
                          </strong>
                        </td>
                        <td>
                          <span
                            className={`pill ${
                              row.trendTone === "ok"
                                ? "p-ok"
                                : row.trendTone === "info"
                                ? "p-info"
                                : row.trendTone === "warn"
                                ? "p-warn"
                                : "p-no"
                            }`}
                            style={{ fontSize: 10, padding: "1px 6px", whiteSpace: "nowrap" }}
                          >
                            {row.trend}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </CollapsibleCard>
          )}

          {/* #7 Club "Run Home" Schedule Difficulty Matrix */}
          <CollapsibleCard
            title="Club Run Home Schedule Difficulty Matrix"
            subtitle={`From Round ${runHomeMatrix.startR} onwards — Green = soft vote-bleed matchup, Red = lockdown opponent`}
            badge={
              runHomeWindow === "all"
                ? `R${runHomeMatrix.startR}–R24`
                : `Next ${runHomeWindow} Rds`
            }
            defaultOpenMobile={false}
            defaultOpenDesktop
            style={{ marginTop: 14 }}
          >
            <div className="bar" style={{ marginBottom: 10 }}>
              <div className="seg" aria-label="Schedule difficulty window">
                {[
                  { id: 5, label: "Next 5" },
                  { id: 8, label: "Next 8" },
                  { id: "all", label: "Full Run Home" },
                ].map((opt) => (
                  <button
                    key={String(opt.id)}
                    type="button"
                    className={runHomeWindow === opt.id ? "active" : ""}
                    onClick={() => setRunHomeWindow(opt.id)}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
              <div className="rh-legend">
                <span className="rh-chip is-easy">Soft</span>
                <span className="rh-chip is-med">Medium</span>
                <span className="rh-chip is-hard">Tough</span>
              </div>
            </div>

            <div className="rh-matrix">
              {runHomeMatrix.list.map((c, idx) => (
                <div key={c.club} className="rh-row">
                  <button
                    type="button"
                    className="rh-club-btn"
                    onClick={() => onOpenClub?.(c.club)}
                    title={`Open ${c.name} Club Deep-Dive`}
                  >
                    <span className="st-rank" style={{ minWidth: 18 }}>
                      {idx + 1}
                    </span>
                    <ClubBadge code={c.club} />
                  </button>

                  <div className="rh-chips rh-chips-scroll">
                    {c.games.map((g) => (
                      <span
                        key={g.matchId}
                        className={`rh-chip is-${g.diff}`}
                        title={`R${g.round} ${g.isHome ? "vs" : "@"} ${g.oppName} (${g.venue || "TBA"}) · Opp concedes ${g.oppVotesPg}v/g (${g.diffLabel})`}
                      >
                        R{g.round} {g.isHome ? "v" : "@"} {g.opp}
                      </span>
                    ))}
                  </div>

                  <div className="rh-score-col">
                    <span className={`pill p-${c.tone}`} style={{ fontSize: 10.5, padding: "2px 7px" }}>
                      {c.avgEase}/100
                    </span>
                    <span className="sub" style={{ fontSize: 10.5 }}>
                      {c.voteBoost >= 0 ? `+${c.voteBoost}` : c.voteBoost}v est
                    </span>
                  </div>
                </div>
              ))}
            </div>
          </CollapsibleCard>

          {/* #8 "Vote Bleed" — Clubs That Concede the Most Brownlow Votes */}
          <CollapsibleCard
            title="Vote Bleed — Clubs That Concede the Most Votes"
            subtitle={
              runHomeMatrix.bleed.liveScoredMatches > 0
                ? `Blends live 2027 consensus (${runHomeMatrix.bleed.liveScoredMatches} games) with 2023–2026 official AFL baseline`
                : "2023–2026 official AFL baseline — which opponents surrender the most Brownlow votes & highest rival BL scores"
            }
            badge="18 Clubs"
            defaultOpenMobile={false}
            defaultOpenDesktop
            style={{ marginTop: 14 }}
          >
            <div className="tbl-wrap">
              <table className="tbl">
                <thead>
                  <tr>
                    <th style={{ width: 28 }}>#</th>
                    <th>Opponent</th>
                    <th className="r">Opp v/g</th>
                    <th className="r">Opp 3v%</th>
                    <th className="r">Rival #1 BL</th>
                    <th className="r proj-hide-xs">Mid / Fwd</th>
                    <th className="r">Target</th>
                  </tr>
                </thead>
                <tbody>
                  {runHomeMatrix.bleed.list.map((b, idx) => (
                    <tr
                      key={b.club}
                      className="clickable-row"
                      onClick={() => onOpenClub?.(b.club)}
                    >
                      <td className="num">{idx + 1}</td>
                      <td>
                        <div className="player-cell">
                          <ClubBadge code={b.club} />
                          <strong style={{ fontSize: 12.5 }}>{b.name}</strong>
                        </div>
                      </td>
                      <td className="r">
                        <strong>{b.blendedVotesPg.toFixed(2)}</strong>
                      </td>
                      <td className="r num">{b.blended3vPct}%</td>
                      <td className="r">
                        <span
                          className={`bl-score-pill tier-${
                            b.oppTop1BL >= 82
                              ? "strong"
                              : b.oppTop1BL >= 76
                              ? "solid"
                              : "quiet"
                          }`}
                        >
                          {b.oppTop1BL}
                        </span>
                      </td>
                      <td className="r proj-hide-xs" style={{ fontSize: 11.5, color: "var(--mut)" }}>
                        {b.midBleedPct}% / {b.fwdBleedPct}%
                      </td>
                      <td className="r">
                        <span
                          className={`pill p-${b.tone}`}
                          style={{ fontSize: 10.5, padding: "2px 7px" }}
                        >
                          {b.tier}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </CollapsibleCard>

          {/* #7 Breakout Young Gun Surge Radar & #10 Mid-Season Role Shift Detector */}
          <Suspense
            fallback={
              <div className="card" style={{ marginTop: 14, padding: 14 }}>
                <span className="sub">Loading Breakout &amp; Role Shift Lab...</span>
              </div>
            }
          >
            <LabBreakoutAndRoleSection
              consensusList={consensusAll.list}
              lastR={consensusAll.lastR || 1}
              seasonBL={seasonBL}
              matchStats={matchStats}
              onOpenPlayer={onOpenPlayer}
            />
          </Suspense>
        </>
      )}

      {/* ============================================================
          SUB-TAB 1: TIPSTER PROFILES
          ============================================================ */}
      {subTab === "profiles" && (
        <>
          <div className="bar">
            <div className="seg">
              {CONFIG.USERS.map((u) => (
                <button
                  key={u}
                  type="button"
                  className={selectedMate === u ? "active" : ""}
                  onClick={() => setSelectedMate(u)}
                >
                  {u}
                  {u === currentSeat ? " (You)" : ""}
                </button>
              ))}
            </div>
            <button
              type="button"
              className="btn btn-sm"
              disabled={!profile.confirmedGames}
              onClick={handleCopyProfile}
            >
              Copy {selectedMate}&apos;s Profile
            </button>
          </div>

          {!profile.confirmedGames ? (
            <div className="card empty-state">
              <h3>No confirmed tips for {selectedMate} yet</h3>
              <p className="sub">
                Confirm match votes in the Fixtures tab (or load sample R1–R5
                data) to unlock {selectedMate}&apos;s personal profile insights.
              </p>
              <div className="empty-actions">
                <button
                  type="button"
                  className="btn btn-p"
                  onClick={onGoFixtures}
                >
                  Go to Fixtures
                </button>
                <button
                  type="button"
                  className="btn"
                  onClick={() => onSeedDemo(5)}
                >
                  Load Sample (R1&ndash;R5)
                </button>
                <button
                  type="button"
                  className="btn"
                  onClick={() => onSeedDemo(24)}
                >
                  Load Full Season (R1&ndash;R24)
                </button>
              </div>
            </div>
          ) : (
            <>
              {/* Style & Risky vs Safe Contrarian Card */}
              <div className="card prof-hero">
                <div className="prof-hero-top">
                  <div className="prof-hero-id">
                    <span className="av prof-av">{profile.seat[0]}</span>
                    <div>
                      <div className="prof-hero-name">
                        <h3>{profile.seat}&apos;s Tipping DNA</h3>
                        <span className={`pill ${styleToneCls}`}>
                          {profile.style.label}
                        </span>
                      </div>
                      <p className="sub">{profile.style.blurb}</p>
                    </div>
                  </div>
                  <div className="prof-risk-num">
                    <span className="sub">Risk Score</span>
                    <strong>{profile.riskScore} / 100</strong>
                  </div>
                </div>

                <div className="risk-meter-wrap">
                  <div className="risk-meter-labels">
                    <span>Safe · Consensus Anchor</span>
                    <span>Balanced</span>
                    <span>Risky · Rogue Contrarian</span>
                  </div>
                  <div className="risk-meter-track">
                    <div
                      className="risk-meter-pin"
                      style={{ left: `${profile.riskScore}%` }}
                      title={`Risk Score: ${profile.riskScore}/100`}
                    />
                  </div>
                </div>

                <div className="kpi-grid" style={{ marginTop: 14, marginBottom: 0 }}>
                  <div className="kpi">
                    <div className="kpi-lbl">3-Vote Group Match</div>
                    <div className="kpi-val">{profile.v3AgreementPct}%</div>
                    <div className="kpi-sub">
                      Across {profile.sharedGames} shared games
                    </div>
                  </div>
                  <div className="kpi">
                    <div className="kpi-lbl">Lone Wolf 3v Calls</div>
                    <div className="kpi-val">{profile.loneWolfCalls}</div>
                    <div className="kpi-sub">
                      3-vote picks no other mate backed
                    </div>
                  </div>
                  <div className="kpi">
                    <div className="kpi-lbl">3-Vote Specialist</div>
                    <div className="kpi-val" style={{ fontSize: 16 }}>
                      {profile.top3VotePlayer ? profile.top3VotePlayer.p : "—"}
                    </div>
                    <div className="kpi-sub">
                      {profile.top3VotePlayer ? (
                        <>
                          <ClubBadge code={profile.top3VotePlayer.c} />{" "}
                          {profile.top3VotePlayer.count}x best-on-ground
                        </>
                      ) : (
                        "No 3-vote calls yet"
                      )}
                    </div>
                  </div>
                  <div className="kpi">
                    <div className="kpi-lbl">Closest Tipping Twin</div>
                    <div className="kpi-val" style={{ fontSize: 17 }}>
                      {profile.mateSimilarity[0]?.shared
                        ? profile.mateSimilarity[0].mate
                        : "—"}
                    </div>
                    <div className="kpi-sub">
                      {profile.mateSimilarity[0]?.shared
                        ? `${profile.mateSimilarity[0].top3Pct}% top-3 overlap · ${profile.mateSimilarity[0].exactV3Pct}% exact 3v`
                        : "Waiting on mates' tips"}
                    </div>
                  </div>
                </div>
              </div>

              {/* #12 Tipster Bias & Blindspot Fingerprint */}
              <div className="card fp-card" style={{ marginBottom: 14 }}>
                <div className="ch" style={{ marginBottom: 8 }}>
                  <div>
                    <div className="bc-kicker" style={{ marginBottom: 2 }}>
                      VOTING HABITS &amp; BLINDSPOTS
                    </div>
                    <h3>{profile.seat}&apos;s Bias &amp; Blindspot Fingerprint</h3>
                    <p className="sub">
                      Hidden tipping patterns measured across confirmed picks
                      {tipsterFingerprint.v3Synced > 0
                        ? ` and ${tipsterFingerprint.v3Synced} synced match box scores`
                        : " (sync match stats to unlock Winning-Team, Goal-Kicker & 3v BL metrics)"}
                      .
                    </p>
                  </div>
                </div>

                <div className="fp-grid">
                  <div className="fp-tile">
                    <span className="fp-lbl">Contrarian Index</span>
                    <strong className="fp-val">
                      {tipsterFingerprint.contrarianPct}%
                    </strong>
                    <span className="sub" style={{ fontSize: 11 }}>
                      Disagrees with crew 3v BOG
                    </span>
                  </div>

                  <div className="fp-tile">
                    <span className="fp-lbl">Club Loyalty Bias</span>
                    <strong className="fp-val">
                      {tipsterFingerprint.loyalClub ? (
                        <span style={{ display: "inline-flex", alignItems: "center", gap: 5 }}>
                          <ClubBadge code={tipsterFingerprint.loyalClub.c} />
                          <span>+{formatVotes(tipsterFingerprint.loyalClub.delta, true)}v</span>
                        </span>
                      ) : (
                        "Neutral"
                      )}
                    </strong>
                    <span className="sub" style={{ fontSize: 11 }}>
                      Biggest club tilt vs crew
                    </span>
                  </div>

                  <div className="fp-tile">
                    <span className="fp-lbl">Winning-Team Bias</span>
                    <strong className="fp-val">
                      {tipsterFingerprint.winBiasPct != null
                        ? `${tipsterFingerprint.winBiasPct}%`
                        : "—"}
                    </strong>
                    <span className="sub" style={{ fontSize: 11 }}>
                      3v picks on winning side
                    </span>
                  </div>

                  <div className="fp-tile">
                    <span className="fp-lbl">Goal-Kicker Bias</span>
                    <strong className="fp-val">
                      {tipsterFingerprint.avgGoals3v != null
                        ? `${tipsterFingerprint.avgGoals3v} G`
                        : "—"}
                    </strong>
                    <span className="sub" style={{ fontSize: 11 }}>
                      {tipsterFingerprint.crewAvgGoals3v != null
                        ? `Crew avg ${tipsterFingerprint.crewAvgGoals3v} G per 3v`
                        : "Avg goals of your 3v picks"}
                    </span>
                  </div>

                  <div className="fp-tile">
                    <span className="fp-lbl">Avg BL of 3v Picks</span>
                    <strong className="fp-val">
                      {tipsterFingerprint.avgBL3v != null ? (
                        <span
                          className={`bl-score-pill tier-${
                            tipsterFingerprint.avgBL3v >= 85
                              ? "elite"
                              : tipsterFingerprint.avgBL3v >= 74
                              ? "strong"
                              : "solid"
                          }`}
                        >
                          {tipsterFingerprint.avgBL3v}
                        </span>
                      ) : (
                        "—"
                      )}
                    </strong>
                    <span className="sub" style={{ fontSize: 11 }}>
                      Eye test vs 0–100 BL model
                    </span>
                  </div>
                </div>
              </div>

              {/* Players You Favour vs Cold On */}
              <div className="prof-grid">
                <CollapsibleCard
                  title={`Players ${profile.seat} Favours`}
                  subtitle="Biggest positive vote difference vs Group Consensus"
                  badge={
                    profile.favouredPlayers.length
                      ? `${profile.favouredPlayers.length} players`
                      : null
                  }
                  defaultOpenMobile={false}
                  defaultOpenDesktop
                >
                  <DeltaBarList
                    items={profile.favouredPlayers}
                    positive
                    onOpenPlayer={onOpenPlayer}
                  />
                </CollapsibleCard>

                <CollapsibleCard
                  title={`Players ${profile.seat} Is Cold On`}
                  subtitle="Biggest negative vote difference vs Group Consensus"
                  badge={
                    profile.coldPlayers.length
                      ? `${profile.coldPlayers.length} players`
                      : null
                  }
                  defaultOpenMobile={false}
                  defaultOpenDesktop
                >
                  <DeltaBarList
                    items={profile.coldPlayers}
                    positive={false}
                    onOpenPlayer={onOpenPlayer}
                  />
                </CollapsibleCard>
              </div>

              {/* Clubs You Favour & Agreement Matrix */}
              <div className="prof-grid">
                <CollapsibleCard
                  title={`Clubs ${profile.seat} Favours`}
                  subtitle={`Clubs receiving more votes from ${profile.seat} than the group average`}
                  badge={
                    profile.favouredClubs.length
                      ? `${profile.favouredClubs.length} clubs`
                      : null
                  }
                  defaultOpenMobile={false}
                  defaultOpenDesktop
                >
                  <DeltaBarList
                    items={profile.favouredClubs}
                    positive
                    isClub
                    onOpenClub={onOpenClub}
                  />
                </CollapsibleCard>

                <CollapsibleCard
                  title="Mate Agreement Matrix"
                  subtitle="Average top-3 vote overlap % across shared matches"
                  defaultOpenMobile={false}
                  defaultOpenDesktop
                >
                  <div style={{ overflowX: "auto" }}>
                    <table className="tbl mat-tbl">
                      <thead>
                        <tr>
                          <th>Mate</th>
                          {CONFIG.USERS.map((u) => (
                            <th key={u} className="r">
                              {u}
                            </th>
                          ))}
                        </tr>
                      </thead>
                      <tbody>
                        {CONFIG.USERS.map((rowU) => (
                          <tr key={rowU}>
                            <td>
                              <strong>{rowU}</strong>
                            </td>
                            {CONFIG.USERS.map((colU) => {
                              const cell = matrix[rowU]?.[colU];
                              if (cell?.self) {
                                return (
                                  <td key={colU} className="r mat-self">
                                    —
                                  </td>
                                );
                              }
                              const pct = cell?.pct;
                              const cls =
                                pct == null
                                  ? ""
                                  : pct >= 70
                                  ? "mat-hi"
                                  : pct >= 50
                                  ? "mat-md"
                                  : "mat-lo";
                              return (
                                <td
                                  key={colU}
                                  className="r"
                                  title={
                                    cell?.shared
                                      ? `${cell.shared} shared matches`
                                      : "No shared matches yet"
                                  }
                                >
                                  {pct != null ? (
                                    <span className={`mat-pill ${cls}`}>
                                      {pct}%
                                    </span>
                                  ) : (
                                    <span style={{ color: "var(--mut)" }}>
                                      —
                                    </span>
                                  )}
                                </td>
                              );
                            })}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </CollapsibleCard>
              </div>
            </>
          )}

          {/* #17 Crew Rivalry Head-to-Head Mode */}
          <CrewRivalrySection
            predictions={predictions}
            defaultMateA={selectedMate}
            onOpenPlayer={onOpenPlayer}
            onOpenMatchStats={onOpenMatchStats}
          />

          {/* #9 "Who Would Win Without [Mate]?" Consensus Sensitivity Check */}
          {sensitivity.ready && (
            <CollapsibleCard
              title="Consensus Sensitivity: Who Wins Without [Mate]?"
              subtitle={`Baseline #1: ${sensitivity.baseLeader.p} (${sensitivity.baseLeader.tot}v) — see if any single tipster swings the medal`}
              badge={
                sensitivity.scenarios.some((s) => s.leaderChanged)
                  ? "Leader Shifts!"
                  : "Unanimous #1"
              }
              defaultOpenMobile={false}
              defaultOpenDesktop
              style={{ marginTop: 14 }}
            >
              <div className="sens-grid">
                {sensitivity.scenarios.map((sc) => (
                  <div
                    key={sc.excluded}
                    className={`sens-card ${sc.leaderChanged ? "is-flip" : ""}`}
                  >
                    <div className="sens-top">
                      <span className="kpi-lbl" style={{ margin: 0 }}>
                        Without {sc.label}
                      </span>
                      <span
                        className={`pill ${
                          sc.leaderChanged ? "p-warn" : "p-ok"
                        }`}
                        style={{ fontSize: 10, padding: "1px 6px" }}
                      >
                        {sc.leaderChanged ? "⚡ New #1" : "Same #1"}
                      </span>
                    </div>
                    {sc.leader ? (
                      <button
                        type="button"
                        className="sens-winner"
                        onClick={() => onOpenPlayer?.(sc.leader.p)}
                      >
                        <ClubBadge code={sc.leader.c} />
                        <strong>{shortPlayerName(sc.leader.p)}</strong>
                        <span className="sub" style={{ marginLeft: "auto", fontSize: 11.5 }}>
                          <strong>{sc.leader.tot}v</strong>
                          {sc.margin > 0 ? ` (+${sc.margin})` : " (tie)"}
                        </span>
                      </button>
                    ) : (
                      <div className="sub" style={{ fontSize: 12 }}>No data</div>
                    )}
                    {sc.runnerUp && (
                      <div className="sub" style={{ fontSize: 11, marginTop: 4 }}>
                        #2 {shortPlayerName(sc.runnerUp.p)} ({sc.runnerUp.tot}v)
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </CollapsibleCard>
          )}

          {/* #17 Weekly Tipping Streak & Speed ("Early Bird") Crew Leaderboard */}
          <CollapsibleCard
            title="Crew Tipping Streak & Early Bird Leaderboard"
            subtitle="Completed rounds, active weekly streak, season %, and fastest round finishes"
            badge={
              crewSpeed.latestActiveRound > 0
                ? `Through R${crewSpeed.latestActiveRound}`
                : "Ready"
            }
            defaultOpenMobile={false}
            defaultOpenDesktop
            style={{ marginTop: 14 }}
          >
            <div style={{ overflowX: "auto" }}>
              <table className="tbl">
                <thead>
                  <tr>
                    <th>#</th>
                    <th>Tipster</th>
                    <th className="r">Rounds</th>
                    <th className="r">Streak</th>
                    <th className="r">Early Birds</th>
                    <th className="r">Season %</th>
                  </tr>
                </thead>
                <tbody>
                  {crewSpeed.rows.map((row, idx) => (
                    <tr
                      key={row.seat}
                      className={row.seat === selectedMate ? "row-medal-1" : ""}
                      onClick={() => setSelectedMate(row.seat)}
                      style={{ cursor: "pointer" }}
                    >
                      <td>
                        <span
                          className={`rank-badge ${
                            idx === 0
                              ? "rank-1"
                              : idx === 1
                              ? "rank-2"
                              : idx === 2
                              ? "rank-3"
                              : ""
                          }`}
                        >
                          {idx + 1}
                        </span>
                      </td>
                      <td>
                        <strong>{row.seat}</strong>
                        {row.seat === currentSeat && (
                          <span
                            className="pill p-info"
                            style={{ fontSize: 9.5, padding: "0 5px", marginLeft: 6 }}
                          >
                            You
                          </span>
                        )}
                      </td>
                      <td className="r">
                        <strong>{row.completedRounds}</strong>
                        <span className="sub" style={{ fontSize: 11 }}>
                          /24
                        </span>
                      </td>
                      <td className="r">
                        {row.currentStreak > 0 ? (
                          <span className="pill p-ok" style={{ fontSize: 11, padding: "1px 7px" }}>
                            &#128293; {row.currentStreak}R
                          </span>
                        ) : (
                          <span className="sub">0R</span>
                        )}
                      </td>
                      <td className="r">
                        {row.earlyBirdWins > 0 ? (
                          <span className="pill p-info" style={{ fontSize: 11, padding: "1px 7px" }}>
                            &#128038; {row.earlyBirdWins}&times; 1st
                          </span>
                        ) : row.avgFinishRank ? (
                          <span className="sub" style={{ fontSize: 11.5 }}>
                            Avg #{row.avgFinishRank}
                          </span>
                        ) : (
                          <span className="sub">—</span>
                        )}
                      </td>
                      <td className="r">
                        <strong>{row.seasonPct}%</strong>
                        <span className="sub" style={{ fontSize: 11, marginLeft: 4 }}>
                          ({row.confirmedGames})
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </CollapsibleCard>
        </>
      )}

      {/* ============================================================
          SUB-TAB 2: MATCH DEBATES (CONSENSUS LOCKS vs BIGGEST SPLITS)
          ============================================================ */}
      {subTab === "debates" && (
        <>
          <div className="kpi-grid">
            <div className="kpi">
              <div className="kpi-lbl">Matches Compared</div>
              <div className="kpi-val">{debates.games.length}</div>
              <div className="kpi-sub">With 2+ mates confirmed</div>
            </div>
            <div className="kpi">
              <div className="kpi-lbl">Unanimous Locks</div>
              <div className="kpi-val" style={{ color: "var(--ok)" }}>
                {debates.locksCount}
              </div>
              <div className="kpi-sub">All mates agreed on 3v</div>
            </div>
            <div className="kpi">
              <div className="kpi-lbl">Biggest Splits</div>
              <div className="kpi-val" style={{ color: "var(--err)" }}>
                {debates.splitsCount}
              </div>
              <div className="kpi-sub">Major group disagreements</div>
            </div>
            <div className="kpi">
              <div className="kpi-lbl">Avg Group Agreement</div>
              <div className="kpi-val">{debates.avgAgreement}%</div>
              <div className="kpi-sub">Pairwise vote alignment</div>
            </div>
          </div>

          <div className="bar">
            <div className="bar-group">
              <select
                className="sel"
                style={{ width: "auto", minWidth: 140 }}
                value={debateRound}
                onChange={(e) => setDebateRound(e.target.value)}
                aria-label="Filter debates by round"
              >
                <option value="ALL">All Rounds</option>
                {ROUNDS.map((r) => (
                  <option key={r} value={String(r)}>
                    Round {r}
                  </option>
                ))}
              </select>

              <div className="seg">
                {[
                  { id: "all", label: "All" },
                  { id: "split", label: "Biggest Splits" },
                  { id: "lock", label: "Unanimous Locks" },
                ].map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    className={debateCat === c.id ? "active" : ""}
                    onClick={() => setDebateCat(c.id)}
                  >
                    {c.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="seg">
              <button
                type="button"
                className={debateSort === "controversy" ? "active" : ""}
                onClick={() => setDebateSort("controversy")}
              >
                Most Divided
              </button>
              <button
                type="button"
                className={debateSort === "round" ? "active" : ""}
                onClick={() => setDebateSort("round")}
              >
                By Round
              </button>
            </div>
          </div>

          {filteredDebates.length === 0 ? (
            <div className="card empty-state">
              <p className="sub">
                No matches match this filter yet (at least 2 mates must confirm
                a game to compare votes).
              </p>
            </div>
          ) : (
            <div className="grid">
              {filteredDebates.map((item) => {
                const toneCls =
                  item.tone === "ok"
                    ? "p-ok"
                    : item.tone === "err"
                    ? "p-err"
                    : item.tone === "warn"
                    ? "p-warn"
                    : "p-info";
                return (
                  <article key={item.match.id} className="card">
                    <div className="mh">
                      <div>
                        <div className="match-title">
                          <span>
                            <ClubBadge code={item.match.h} />{" "}
                            {clubName(item.match.h)}
                          </span>
                          <span
                            style={{
                              color: "var(--mut)",
                              fontWeight: 600,
                              fontSize: 12,
                            }}
                          >
                            vs
                          </span>
                          <span>
                            <ClubBadge code={item.match.a} />{" "}
                            {clubName(item.match.a)}
                          </span>
                        </div>
                        <div className="match-meta">
                          Round {item.match.r} · {item.agreementPct}% agreement
                          · {item.totalUniquePlayers} players polled
                        </div>
                      </div>
                      <span className={`pill ${toneCls}`}>{item.label}</span>
                    </div>

                    <div className="reveal-body" style={{ padding: 0, borderTop: 0 }}>
                      {item.matePicks.map((p) => (
                        <div key={p.seat} className="reveal-row">
                          <div className="reveal-who">{p.seat}</div>
                          <div className="reveal-picks">
                            {[
                              { pts: 3, name: p.v3, cls: "rv-3" },
                              { pts: 2, name: p.v2, cls: "rv-2" },
                              { pts: 1, name: p.v1, cls: "rv-1" },
                            ].map((pk) => (
                              <button
                                key={`${p.seat}-${pk.pts}`}
                                type="button"
                                className={`rv-chip ${pk.cls}`}
                                onClick={() => onOpenPlayer?.(pk.name)}
                                title={`${p.seat}: ${pk.pts}v — ${pk.name}`}
                              >
                                <span className="rv-pts">{pk.pts}</span>
                                <span>{pk.name.split(" ").slice(-1)[0]}</span>
                              </button>
                            ))}
                          </div>
                        </div>
                      ))}
                      {item.aflPick && (
                        <div className="reveal-row">
                          <div className="reveal-who" style={{ color: "var(--mut)" }}>
                            AFL.com.au
                          </div>
                          <div className="reveal-picks">
                            {[
                              { pts: 3, name: item.aflPick.v3, cls: "rv-3" },
                              { pts: 2, name: item.aflPick.v2, cls: "rv-2" },
                              { pts: 1, name: item.aflPick.v1, cls: "rv-1" },
                            ].map((pk) => (
                              <button
                                key={`afl-${pk.pts}`}
                                type="button"
                                className={`rv-chip ${pk.cls}`}
                                onClick={() => onOpenPlayer?.(pk.name)}
                              >
                                <span className="rv-pts">{pk.pts}</span>
                                <span>{pk.name.split(" ").slice(-1)[0]}</span>
                              </button>
                            ))}
                          </div>
                        </div>
                      )}
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </>
      )}

      {/* ============================================================
          SUB-TAB 3: BROWNLOW NIGHT OFFICIAL COUNT & ACCURACY
          ============================================================ */}
      {subTab === "brownlow" && (
        <>
          {isCloudMode && !phase2CloudReady && (
            <div className="notice-banner">
              <span>
                Official Brownlow Night votes are currently saved locally on
                this device. Run the updated <code>supabase/schema.sql</code> in
                Supabase SQL Editor for live multi-device sync on Brownlow
                Night.
              </span>
            </div>
          )}

          <div className="kpi-grid">
            <div className="kpi">
              <div className="kpi-lbl">Official Medal Leader</div>
              <div className="kpi-val" style={{ fontSize: 17 }}>
                {officialEligibleLeader ? officialEligibleLeader.p : "—"}
              </div>
              <div className="kpi-sub">
                {officialEligibleLeader ? (
                  <>
                    <ClubBadge code={officialEligibleLeader.c} />{" "}
                    <strong>{officialEligibleLeader.tot}</strong> official votes
                  </>
                ) : (
                  "Enter official votes below"
                )}
              </div>
            </div>
            <div className="kpi">
              <div className="kpi-lbl">Official Count Progress</div>
              <div className="kpi-val">
                {officialStandings.scoredGames}{" "}
                <span
                  style={{ fontSize: 13, fontWeight: 600, color: "var(--mut)" }}
                >
                  / {officialStandings.totalGames}
                </span>
              </div>
              <div className="kpi-sub">
                {officialStandings.lastR
                  ? `Through Round ${officialStandings.lastR}`
                  : "Waiting for Round 1 read-out"}
              </div>
            </div>
            <div className="kpi">
              <div className="kpi-lbl">Most Accurate Tipster</div>
              <div className="kpi-val" style={{ fontSize: 17 }}>
                {accuracyBoard[0] ? accuracyBoard[0].label : "—"}
              </div>
              <div className="kpi-sub">
                {accuracyBoard[0]
                  ? `${accuracyBoard[0].points} pts (${accuracyBoard[0].accuracyPct}% accuracy)`
                  : "Ranked once official games are entered"}
              </div>
            </div>
            <div className="kpi">
              <div className="kpi-lbl">Saved Multis Settled</div>
              <div className="kpi-val">
                {settledMultis.filter((x) => x.res.status === "won").length}W -{" "}
                {settledMultis.filter((x) => x.res.status === "lost").length}L
              </div>
              <div className="kpi-sub">
                {settledMultis.filter((x) => x.res.status === "live").length}{" "}
                still live
              </div>
            </div>
          </div>

          <div className="rd-top">
            {/* Tipster Accuracy Scoreboard */}
            <CollapsibleCard
              title="2027 Tipster Accuracy Scoreboard"
              subtitle="Scoring: Exact 3v = 3pts · Exact 2v = 2pts · Exact 1v = 1pt · Right player wrong slot = 1pt (max 6/game)"
              badge={
                accuracyBoard[0] ? `#1 ${accuracyBoard[0].label}` : null
              }
              defaultOpenMobile={false}
              defaultOpenDesktop
            >
              {accuracyBoard.length === 0 ? (
                <p className="sub" style={{ padding: "12px 0" }}>
                  Enter official AFL 3-2-1 votes below on Brownlow Night to
                  score Gunners, Rags, Niko, Jarrod, AFL.com.au &amp; Consensus
                  live!
                </p>
              ) : (
                <div style={{ overflowX: "auto" }}>
                  <table className="tbl">
                    <thead>
                      <tr>
                        <th>#</th>
                        <th>Tipster</th>
                        <th className="r">Pts</th>
                        <th className="r">Acc %</th>
                        <th className="r">Exact 3v</th>
                        <th className="r">Top-3 %</th>
                        <th className="r">Perfect</th>
                      </tr>
                    </thead>
                    <tbody>
                      {accuracyBoard.map((row, idx) => (
                        <tr
                          key={row.name}
                          className={row.isConsensus ? "acc-cons-row" : ""}
                        >
                          <td>
                            <span
                              className={`rank-badge ${
                                idx === 0
                                  ? "rank-1"
                                  : idx === 1
                                  ? "rank-2"
                                  : idx === 2
                                  ? "rank-3"
                                  : ""
                              }`}
                            >
                              {idx + 1}
                            </span>
                          </td>
                          <td>
                            <strong>{row.label}</strong>
                            <div className="sub" style={{ fontSize: 11 }}>
                              {row.gamesScored} games
                            </div>
                          </td>
                          <td className="r">
                            <strong>{row.points}</strong>
                          </td>
                          <td className="r">{row.accuracyPct}%</td>
                          <td className="r">
                            {row.exactV3} ({row.exactV3Pct}%)
                          </td>
                          <td className="r">{row.top3Pct}%</td>
                          <td className="r">{row.exactAll}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </CollapsibleCard>

            {/* Official Brownlow Top 10 */}
            <div className="card">
              <div className="ch">
                <div>
                  <h3>Official Count Top 10</h3>
                  <p className="sub">Live official AFL votes entered</p>
                </div>
              </div>
              {officialStandings.list.length === 0 ? (
                <p className="sub" style={{ padding: "12px 0" }}>
                  No official votes entered yet.
                </p>
              ) : (
                <div style={{ overflowX: "auto" }}>
                  <table className="tbl">
                    <thead>
                      <tr>
                        <th>#</th>
                        <th>Player</th>
                        <th className="r">3-2-1</th>
                        <th className="r">Votes</th>
                      </tr>
                    </thead>
                    <tbody>
                      {officialStandings.list.slice(0, 10).map((r, i) => (
                        <tr
                          key={r.p}
                          className="clickable"
                          onClick={() => onOpenPlayer?.(r.p)}
                        >
                          <td>
                            <span
                              className={`rank-badge ${
                                i === 0
                                  ? "rank-1"
                                  : i === 1
                                  ? "rank-2"
                                  : i === 2
                                  ? "rank-3"
                                  : ""
                              }`}
                            >
                              {i + 1}
                            </span>
                          </td>
                          <td>
                            <div className="player-cell">
                              <ClubBadge code={r.c} />
                              <strong>{r.p}</strong>
                              {ineligible?.[r.p] && (
                                <span className="inelig-pill">INELIGIBLE</span>
                              )}
                            </div>
                          </td>
                          <td className="r" style={{ color: "var(--mut)" }}>
                            {r.c3}/{r.c2}/{r.c1}
                          </td>
                          <td className="r">
                            <strong>{r.tot}</strong>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>

          {/* Auto-Settled Bet Builder Multis */}
          {settledMultis.length > 0 && (
            <CollapsibleCard
              title="Bet Builder Multi Settlement (Official Count)"
              subtitle="Automatically settles Over/Under legs early and grades full multis Won/Lost on official votes."
              badge={`${settledMultis.length} multis`}
              defaultOpenMobile={false}
              defaultOpenDesktop
              style={{ marginBottom: 16 }}
            >
              <div className="bb-saved-grid">
                {settledMultis.map(({ multi, res }) => {
                  const pillCls =
                    res.status === "won"
                      ? "p-ok"
                      : res.status === "lost"
                      ? "p-err"
                      : "p-info";
                  const statusLabel =
                    res.status === "won"
                      ? `WON +${formatMoney(res.netProfit)}`
                      : res.status === "lost"
                      ? `LOST (${formatMoney(res.netProfit)})`
                      : "LIVE";
                  return (
                    <div key={multi.id} className="bb-saved-card">
                      <div className="bb-saved-head">
                        <div>
                          <div className="bb-saved-title">{multi.name}</div>
                          <div className="sub" style={{ fontSize: 12 }}>
                            {multi.created_by} · {formatOdds(res.combinedOdds)}{" "}
                            · Stake {formatMoney(res.stake)}
                          </div>
                        </div>
                        <span className={`pill ${pillCls}`}>{statusLabel}</span>
                      </div>
                      <div className="bb-saved-legs">
                        {res.legResults.map(({ leg, live, settled }, idx) => (
                          <div key={leg.id || idx} className="bb-saved-leg">
                            <div className="bb-saved-leg-top">
                              <strong style={{ fontSize: 12.5 }}>
                                {describeLeg(leg)}
                              </strong>
                              <span
                                className={`pill ${
                                  settled === "won"
                                    ? "p-ok"
                                    : settled === "lost"
                                    ? "p-err"
                                    : `bb-pill-${live.state}`
                                }`}
                                style={{ fontSize: 11, padding: "2px 7px" }}
                              >
                                {settled === "won"
                                  ? "✓ WON"
                                  : settled === "lost"
                                  ? "✕ LOST"
                                  : live.badge}
                              </span>
                            </div>
                            <div className="sub" style={{ fontSize: 11.5 }}>
                              {live.detail}
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  );
                })}
              </div>
            </CollapsibleCard>
          )}

          {/* Official Round Entry Panel */}
          <div className="card">
            <div className="ch">
              <div>
                <h3>Enter Official AFL Votes (Live Brownlow Night)</h3>
                <p className="sub">
                  Punch in the official 3-2-1 votes round-by-round to update the
                  accuracy scoreboard and settle multis live.
                </p>
              </div>
              <div className="bar-group">
                <button
                  type="button"
                  className="btn btn-sm"
                  disabled={officialRound <= ROUNDS[0]}
                  onClick={() => setOfficialRound((r) => Math.max(ROUNDS[0], r - 1))}
                >
                  &larr;
                </button>
                <select
                  className="sel"
                  style={{ width: "auto", minWidth: 150, fontWeight: 700 }}
                  value={officialRound}
                  onChange={(e) => setOfficialRound(Number(e.target.value))}
                  aria-label="Official count round"
                >
                  {ROUNDS.map((r) => {
                    const rGames = FIXTURES.filter((m) => m.r === r);
                    const done = rGames.filter(
                      (m) => officialVotes[m.id]?.ok
                    ).length;
                    return (
                      <option key={r} value={r}>
                        Round {r} ({done}/{rGames.length})
                      </option>
                    );
                  })}
                </select>
                <button
                  type="button"
                  className="btn btn-sm"
                  disabled={officialRound >= ROUNDS[ROUNDS.length - 1]}
                  onClick={() =>
                    setOfficialRound((r) =>
                      Math.min(ROUNDS[ROUNDS.length - 1], r + 1)
                    )
                  }
                >
                  &rarr;
                </button>
              </div>
            </div>

            <div className="grid">
              {officialRoundGames.map((match) => {
                const entry = officialVotes[match.id] || {
                  v3: "",
                  v2: "",
                  v1: "",
                  ok: false,
                };
                const any = Boolean(entry.v3 || entry.v2 || entry.v1);
                const all = Boolean(entry.v3 && entry.v2 && entry.v1);
                const dup =
                  all &&
                  (entry.v3 === entry.v2 ||
                    entry.v3 === entry.v1 ||
                    entry.v2 === entry.v1);
                const isOk = Boolean(entry.ok && all && !dup);

                const update = (field, val) => {
                  onSaveOfficialVote?.(match.id, {
                    ...entry,
                    [field]: val,
                    ok: false,
                  });
                };

                return (
                  <article
                    key={match.id}
                    className={`card ${isOk ? "match-ok" : ""}`}
                    style={{ background: "var(--sub)" }}
                  >
                    <div className="mh">
                      <div className="match-title">
                        <span>
                          <ClubBadge code={match.h} /> {clubName(match.h)}
                        </span>
                        <span
                          style={{
                            color: "var(--mut)",
                            fontWeight: 600,
                            fontSize: 12,
                          }}
                        >
                          vs
                        </span>
                        <span>
                          <ClubBadge code={match.a} /> {clubName(match.a)}
                        </span>
                      </div>
                      <span className={`pill ${isOk ? "p-ok" : "p-no"}`}>
                        {isOk ? "✓ Official" : "Pending"}
                      </span>
                    </div>

                    <div className="vr">
                      <span className="vl vl-3">3 Votes</span>
                      <PlayerPicker
                        match={match}
                        value={entry.v3}
                        other1={entry.v2}
                        other2={entry.v1}
                        label={`Official 3 votes for ${match.id}`}
                        hotPlayersByClub={hotPlayersByClub}
                        onChange={(v) => update("v3", v)}
                      />
                    </div>
                    <div className="vr">
                      <span className="vl vl-2">2 Votes</span>
                      <PlayerPicker
                        match={match}
                        value={entry.v2}
                        other1={entry.v3}
                        other2={entry.v1}
                        label={`Official 2 votes for ${match.id}`}
                        hotPlayersByClub={hotPlayersByClub}
                        onChange={(v) => update("v2", v)}
                      />
                    </div>
                    <div className="vr">
                      <span className="vl vl-1">1 Vote</span>
                      <PlayerPicker
                        match={match}
                        value={entry.v1}
                        other1={entry.v3}
                        other2={entry.v2}
                        label={`Official 1 vote for ${match.id}`}
                        hotPlayersByClub={hotPlayersByClub}
                        onChange={(v) => update("v1", v)}
                      />
                    </div>

                    {dup && (
                      <div className="err">
                        Pick 3 different players before locking official votes.
                      </div>
                    )}

                    <div className="card-actions">
                      <button
                        type="button"
                        className="btn btn-sm"
                        disabled={!any}
                        onClick={() => onDeleteOfficialVote?.(match.id)}
                      >
                        Clear
                      </button>
                      <button
                        type="button"
                        className={`btn btn-sm ${isOk ? "btn-ok" : "btn-p"}`}
                        disabled={!all || dup}
                        onClick={() =>
                          onSaveOfficialVote?.(
                            match.id,
                            { ...entry, ok: true },
                            `Official ${match.id} votes locked`
                          )
                        }
                      >
                        {isOk ? "✓ Locked" : "Lock Official"}
                      </button>
                    </div>
                  </article>
                );
              })}
            </div>
          </div>
        </>
      )}

      {/* ============================================================
          SUB-TAB 5: PAST RESULTS (2026 ARCHIVE)
          ============================================================ */}
      {subTab === "past2026" && (
        <Suspense
          fallback={
            <div className="card empty-state">
              <p className="sub">Loading 2026 Brownlow archive...</p>
            </div>
          }
        >
          <PastResults2026Section onOpenPlayer={onOpenPlayer} />
        </Suspense>
      )}
    </section>
  );
}
