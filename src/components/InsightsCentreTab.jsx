import { Suspense, lazy, useMemo, useState } from "react";
import { ARCADE_GAMES, getMelbourneDateKey } from "../lib/arcadeEngine";
import { calcStandings, formatVotes } from "../lib/consensus";
import { shortPlayerName } from "../lib/format";
import { hapticTap } from "../lib/haptics";
import { ErrorBoundary } from "./ErrorBoundary";

const loadProjectionCentreTab = () =>
  import("./ProjectionCentreTab").then((m) => ({
    default: m.ProjectionCentreTab,
  }));
const loadInsightsTab = () =>
  import("./InsightsTab").then((m) => ({ default: m.InsightsTab }));
const loadBetBuilderTab = () =>
  import("./BetBuilderTab").then((m) => ({ default: m.BetBuilderTab }));
const loadDailyArcadeTab = () =>
  import("./DailyArcadeTab").then((m) => ({ default: m.DailyArcadeTab }));

const ProjectionCentreTab = lazy(loadProjectionCentreTab);
const InsightsTab = lazy(loadInsightsTab);
const BetBuilderTab = lazy(loadBetBuilderTab);
const DailyArcadeTab = lazy(loadDailyArcadeTab);

const INSIGHT_QUICK_LINKS = [
  { id: "scores", label: "★ Brownlow Score Hub" },
  { id: "profiles", label: "Tipster Profiles" },
  { id: "lab", label: "Team & Player Lab" },
  { id: "debates", label: "Debates" },
  { id: "brownlow", label: "Brownlow Night" },
  { id: "past2026", label: "2026 Past" },
];

export function InsightsCentreTab({
  initialSection = "hub",
  initialSubTab = "profiles",
  currentSeat,
  predictions,
  officialVotes,
  matchStats = {},
  syncingMatchStats = false,
  loadingAllMatchStats = false,
  watchlist = [],
  savedMultis = [],
  ineligible = {},
  injuries = {},
  marketOdds = {},
  slipLegs = [],
  onChangeSlipLegs,
  arcadeScores = {},
  onSaveArcadeResult,
  isAdmin = false,
  isCloudMode = false,
  phase2CloudReady = true,
  onSaveMulti,
  onDeleteMulti,
  onSaveMarketOdds,
  onDeleteMarketOdds,
  onSaveOfficialVote,
  onDeleteOfficialVote,
  onEnsureAllMatchStats,
  onSyncMatchStats,
  onOpenMatchStats,
  onGoFixtures,
  onSeedDemo,
  onLoadSimulatedSeason,
  onOpenPlayer,
  onOpenClub,
  onOpenCompare,
  onToast,
}) {
  const [section, setSection] = useState(initialSection || "hub");
  const [insightsSubTab, setInsightsSubTab] = useState(
    initialSubTab || "profiles"
  );
  const [insightsNonce, setInsightsNonce] = useState(0);

  const hubSummary = useMemo(() => {
    const standings = calcStandings(predictions, "Consensus", 1, 24);
    const leader = standings.list[0] || null;
    const officialCount = Object.values(officialVotes || {}).filter(
      (v) => v?.ok
    ).length;
    const todayKey = getMelbourneDateKey();
    const liveGames = ARCADE_GAMES.filter((g) => g.live);
    const arcadeDoneToday = liveGames.filter((g) =>
      Boolean(arcadeScores?.[g.id]?.[todayKey]?.[currentSeat])
    ).length;
    return {
      leader,
      scoredGames: standings.scoredGames || 0,
      lastR: standings.lastR || 0,
      officialCount,
      multisCount: savedMultis.length,
      slipCount: slipLegs.length,
      arcadeDoneToday,
      arcadeLiveCount: liveGames.length,
    };
  }, [
    predictions,
    officialVotes,
    savedMultis.length,
    slipLegs.length,
    arcadeScores,
    currentSeat,
  ]);

  const openSection = (nextSection, subTab = null) => {
    hapticTap(8);
    if (subTab) {
      setInsightsSubTab(subTab);
      setInsightsNonce((n) => n + 1);
    }
    setSection(nextSection);
    if (typeof window !== "undefined") {
      window.scrollTo({ top: 0, behavior: "instant" });
    }
  };

  if (section === "hub") {
    return (
      <section className="tab-pane ic-hub-wrap">
        {/* #6 Broadcast Hero Strip */}
        <div className="bc-hero">
          <div className="bc-hero-main">
            <div className="bc-kicker">2027 ANALYTICS, GAMES &amp; MARKETS</div>
            <h2 className="bc-hero-title">
              INSIGHTS <span>CENTRE</span>
            </h2>
            <p className="bc-hero-sub">
              Season extrapolation models, crew &amp; player analytics, daily AFL
              stat games, and Brownlow value markets — all in one hub.
            </p>
            <div className="bc-hero-stats">
              <span className="bc-stat">
                <strong>R{hubSummary.lastR || 1}</strong> Active
              </span>
              <span className="bc-stat">
                <strong>{hubSummary.scoredGames}</strong> Games Modelled
              </span>
              {hubSummary.leader && (
                <span className="bc-stat is-gold">
                  #1 <strong>{shortPlayerName(hubSummary.leader.p)}</strong> (
                  {formatVotes(hubSummary.leader.tot, true)}v)
                </span>
              )}
              <span className="bc-stat">
                &#127918;{" "}
                <strong>
                  {hubSummary.arcadeDoneToday}/{hubSummary.arcadeLiveCount}
                </strong>{" "}
                Daily Games
              </span>
            </div>
          </div>
        </div>

        {/* #7 2px Colored Top-Border Editorial Cards */}
        <div
          className="ic-hub-grid"
          role="list"
          aria-label="Insights Centre areas"
        >
          {/* 1. Crew & Player Insights (Cyan) */}
          <div className="card ic-hub-card ic-card-insights" role="listitem">
            <button
              type="button"
              className="ic-hub-card-main"
              onClick={() => openSection("insights")}
            >
              <div className="ic-hub-top">
                <span
                  className="ic-hub-icon ic-ico-cyan"
                  aria-hidden="true"
                >
                  &#129504;
                </span>
                <span className="pill p-info">
                  {hubSummary.lastR > 0
                    ? `Through R${hubSummary.lastR}`
                    : "6 Deep-Dives"}
                </span>
              </div>
              <div className="ic-hub-kicker is-cyan">CREW ANALYTICS</div>
              <h3 className="ic-hub-title">Crew &amp; Player Insights</h3>
              <p className="sub ic-hub-desc">
                Brownlow Score Hub (0–100), tipster profiles, Team &amp; Player
                Lab, biggest debates, Brownlow Night &amp; 2026 Past Results.
              </p>
            </button>
            <div
              className="ic-hub-chips"
              aria-label="Quick jump to insights sub-tabs"
            >
              {INSIGHT_QUICK_LINKS.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  className="ic-hub-chip"
                  onClick={() => openSection("insights", item.id)}
                >
                  {item.label}
                </button>
              ))}
            </div>
            <button
              type="button"
              className="ic-hub-cta is-cyan"
              onClick={() => openSection("insights")}
            >
              <span>Open Crew Insights</span>
              <span aria-hidden="true">&rarr;</span>
            </button>
          </div>

          {/* 2. Daily AFL Arcade (Purple/Violet) */}
          <div className="card ic-hub-card ic-card-arcade" role="listitem">
            <button
              type="button"
              className="ic-hub-card-main"
              onClick={() => openSection("arcade")}
            >
              <div className="ic-hub-top">
                <span
                  className="ic-hub-icon ic-ico-purple"
                  aria-hidden="true"
                >
                  &#127918;
                </span>
                <span
                  className={`pill ${
                    hubSummary.arcadeDoneToday >= hubSummary.arcadeLiveCount
                      ? "p-ok"
                      : "p-warn"
                  }`}
                >
                  {hubSummary.arcadeDoneToday}/{hubSummary.arcadeLiveCount} Today
                </span>
              </div>
              <div className="ic-hub-kicker is-purple">DAILY STAT GAMES</div>
              <h3 className="ic-hub-title">Daily AFL Arcade</h3>
              <p className="sub ic-hub-desc">
                Wordle-style Footydle, AFL Top-10 Blitz, 3×3 Footy Grid &amp;
                more — same daily puzzles for all 4 mates with streaks &amp; crew
                leaderboard.
              </p>
            </button>
            <button
              type="button"
              className="ic-hub-cta is-purple"
              onClick={() => openSection("arcade")}
            >
              <span>Play Daily Games</span>
              <span aria-hidden="true">&rarr;</span>
            </button>
          </div>

          {/* 3. Projection Centre (Turf Green) */}
          <div className="card ic-hub-card ic-card-projections" role="listitem">
            <button
              type="button"
              className="ic-hub-card-main"
              onClick={() => openSection("projections")}
            >
              <div className="ic-hub-top">
                <span
                  className="ic-hub-icon ic-ico-green"
                  aria-hidden="true"
                >
                  &#128200;
                </span>
                <span className="pill p-ok">
                  {hubSummary.scoredGames > 0
                    ? `${hubSummary.scoredGames} Games`
                    : "24R Model"}
                </span>
              </div>
              <div className="ic-hub-kicker is-green">SEASON MODEL</div>
              <h3 className="ic-hub-title">Projection Centre</h3>
              <p className="sub ic-hub-desc">
                Extrapolated final 2027 totals combining player &amp; team form,
                remaining opponents, injury deductions &amp; 2027 simulator.
              </p>
            </button>
            <button
              type="button"
              className="ic-hub-cta is-green"
              onClick={() => openSection("projections")}
            >
              <span>Open Projections</span>
              <span aria-hidden="true">&rarr;</span>
            </button>
          </div>

          {/* 4. Bet Builder (Brownlow Gold) */}
          <div className="card ic-hub-card ic-card-bets" role="listitem">
            <button
              type="button"
              className="ic-hub-card-main"
              onClick={() => openSection("bets")}
            >
              <div className="ic-hub-top">
                <span
                  className="ic-hub-icon ic-ico-gold"
                  aria-hidden="true"
                >
                  &#127903;
                </span>
                <span className="pill p-warn">
                  {hubSummary.slipCount > 0
                    ? `${hubSummary.slipCount} in Slip`
                    : hubSummary.multisCount > 0
                    ? `${hubSummary.multisCount} Saved`
                    : "Markets & Slips"}
                </span>
              </div>
              <div className="ic-hub-kicker is-gold">MARKETS &amp; MULTIS</div>
              <h3 className="ic-hub-title">Bet Builder</h3>
              <p className="sub ic-hub-desc">
                Quick multi builder, head-to-head &amp; club markets, model vs
                Sportsbet value edges, and your saved multi tracker.
              </p>
            </button>
            <button
              type="button"
              className="ic-hub-cta is-gold"
              onClick={() => openSection("bets")}
            >
              <span>Open Bet Builder</span>
              <span aria-hidden="true">&rarr;</span>
            </button>
          </div>
        </div>
      </section>
    );
  }

  return (
    <div className="ic-section-shell">
      <div className="ic-subbar" role="navigation" aria-label="Insights Centre switcher">
        <button
          type="button"
          className="btn btn-sm ic-back-btn"
          onClick={() => openSection("hub")}
        >
          &larr; Hub
        </button>
        <div className="seg ic-section-seg">
          <button
            type="button"
            className={section === "insights" ? "active" : ""}
            onClick={() => openSection("insights")}
          >
            Insights
          </button>
          <button
            type="button"
            className={section === "arcade" ? "active" : ""}
            onClick={() => openSection("arcade")}
          >
            Arcade
          </button>
          <button
            type="button"
            className={section === "projections" ? "active" : ""}
            onClick={() => openSection("projections")}
          >
            Projections
          </button>
          <button
            type="button"
            className={section === "bets" ? "active" : ""}
            onClick={() => openSection("bets")}
          >
            Bet Builder
            {hubSummary.slipCount > 0 ? ` (${hubSummary.slipCount})` : ""}
          </button>
        </div>
      </div>

      <ErrorBoundary key={`ic-eb-${section}`}>
        <Suspense
          fallback={
            <div className="skel-wrap" aria-label="Loading section">
              <div className="skel-bar" />
              <div className="grid">
                {[1, 2].map((n) => (
                  <div key={n} className="card skel-card">
                    <div className="skel-line skel-md" />
                    <div className="skel-line skel-full" />
                  </div>
                ))}
              </div>
            </div>
          }
        >
          {section === "arcade" && (
            <DailyArcadeTab
              currentSeat={currentSeat}
              arcadeScores={arcadeScores}
              onSaveArcadeResult={onSaveArcadeResult}
              onOpenPlayer={onOpenPlayer}
              onToast={onToast}
            />
          )}

          {section === "projections" && (
            <ProjectionCentreTab
              predictions={predictions}
              ineligible={ineligible}
              injuries={injuries}
              watchlist={watchlist}
              isAdmin={isAdmin}
              isCloudMode={isCloudMode}
              onGoFixtures={onGoFixtures}
              onSeedDemo={onSeedDemo}
              onLoadSimulatedSeason={onLoadSimulatedSeason}
              onOpenBrownlowNight={() => openSection("insights", "brownlow")}
              onOpenPlayer={onOpenPlayer}
              onOpenClub={onOpenClub}
              onOpenCompare={onOpenCompare}
            />
          )}

          {section === "bets" && (
            <BetBuilderTab
              currentSeat={currentSeat}
              predictions={predictions}
              officialVotes={officialVotes}
              savedMultis={savedMultis}
              ineligible={ineligible}
              marketOdds={marketOdds}
              slipLegs={slipLegs}
              onChangeSlipLegs={onChangeSlipLegs}
              isCloudMode={isCloudMode}
              phase2CloudReady={phase2CloudReady}
              onSaveMulti={onSaveMulti}
              onDeleteMulti={onDeleteMulti}
              onSaveMarketOdds={onSaveMarketOdds}
              onDeleteMarketOdds={onDeleteMarketOdds}
              onOpenPlayer={onOpenPlayer}
              onToast={onToast}
            />
          )}

          {section === "insights" && (
            <InsightsTab
              key={`insights-${insightsNonce}`}
              currentSeat={currentSeat}
              predictions={predictions}
              officialVotes={officialVotes}
              matchStats={matchStats}
              watchlist={watchlist}
              syncingMatchStats={syncingMatchStats}
              loadingAllMatchStats={loadingAllMatchStats}
              savedMultis={savedMultis}
              ineligible={ineligible}
              injuries={injuries}
              initialSubTab={insightsSubTab}
              isCloudMode={isCloudMode}
              phase2CloudReady={phase2CloudReady}
              onSaveOfficialVote={onSaveOfficialVote}
              onDeleteOfficialVote={onDeleteOfficialVote}
              onEnsureAllMatchStats={onEnsureAllMatchStats}
              onSyncMatchStats={onSyncMatchStats}
              onOpenMatchStats={onOpenMatchStats}
              onGoFixtures={onGoFixtures}
              onSeedDemo={onSeedDemo}
              onOpenPlayer={onOpenPlayer}
              onOpenClub={onOpenClub}
              onToast={onToast}
            />
          )}
        </Suspense>
      </ErrorBoundary>
    </div>
  );
}
