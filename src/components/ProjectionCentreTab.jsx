import { Fragment, useMemo, useState } from "react";
import { CONFIG, clubColor, clubName } from "../data/config";
import { formatVotes } from "../lib/consensus";
import { shortPlayerName } from "../lib/format";
import { hapticTap } from "../lib/haptics";
import { buildProjectionModel } from "../lib/projectionEngine";
import { simulate2027From2026 } from "../lib/seasonSimulator2026";
import { calcClubStrengths, calcProjectionMovers } from "../lib/venueIntel";
import { ClubBadge } from "./ClubBadge";
import { CollapsibleCard } from "./CollapsibleCard";
import { ModelExplainerStrip } from "./ModelExplainerStrip";

const SIM_VIEWS = [
  { key: "Official", label: "Official (AFL)" },
  { key: "Consensus", label: "Consensus" },
  ...CONFIG.USERS.map((u) => ({ key: u, label: u })),
  { key: CONFIG.AFL, label: "AFL.com.au" },
];

export function ProjectionCentreTab({
  predictions,
  ineligible = {},
  injuries = {},
  watchlist = [],
  isAdmin = false,
  isCloudMode = false,
  onGoFixtures,
  onSeedDemo,
  onLoadSimulatedSeason,
  onOpenBrownlowNight,
  onOpenPlayer,
  onOpenClub,
  onOpenCompare,
}) {
  // "live" = 2027 multi-factor extrapolation | "sim2026" = 2026 Excel -> 2027 Season Simulator
  const [subMode, setSubMode] = useState("sim2026");

  // Live 2027 model state
  const [cutoffChoice, setCutoffChoice] = useState(null);
  const [eligibleOnly, setEligibleOnly] = useState(false);
  const [watchlistOnly, setWatchlistOnly] = useState(false);
  const [search, setSearch] = useState("");
  const [expandedPlayer, setExpandedPlayer] = useState(null);

  const watchSet = useMemo(() => new Set(watchlist || []), [watchlist]);

  // 2026 -> 2027 Simulator state
  const [simRoll, setSimRoll] = useState(0);
  const [simView, setSimView] = useState("Consensus");
  const [respectTransfers, setRespectTransfers] = useState(true);
  const [includeOfficial, setIncludeOfficial] = useState(true);
  const [simSearch, setSimSearch] = useState("");
  const [applyingSim, setApplyingSim] = useState(false);

  const probeModel = useMemo(
    () => buildProjectionModel(predictions, ineligible, null, injuries),
    [predictions, ineligible, injuries]
  );

  const defaultCutoff =
    probeModel.actualLastR >= 24 ? 16 : probeModel.actualLastR;
  const activeCutoff =
    cutoffChoice != null
      ? Math.min(Math.max(1, cutoffChoice), Math.max(1, probeModel.actualLastR))
      : defaultCutoff;

  const model = useMemo(() => {
    if (!probeModel.ready) return probeModel;
    if (activeCutoff === probeModel.actualLastR) return probeModel;
    return buildProjectionModel(predictions, ineligible, activeCutoff, injuries);
  }, [probeModel, predictions, ineligible, activeCutoff, injuries]);

  const clubStrengths = useMemo(
    () => calcClubStrengths(predictions),
    [predictions]
  );

  const liveMovers = useMemo(
    () =>
      model.ready
        ? calcProjectionMovers(predictions, model.cutoffR, null, ineligible)
        : { ready: false, topRisers: [], topFallers: [], fromRound: 1, toRound: 1 },
    [model.ready, model.cutoffR, predictions, ineligible]
  );

  const sim2026 = useMemo(
    () =>
      simulate2027From2026({
        seedRoll: simRoll,
        respect2027Transfers: respectTransfers,
      }),
    [simRoll, respectTransfers]
  );

  const simRows = useMemo(() => {
    const allRows = sim2026.buildComparisonRows(simView);
    const sq = simSearch.trim().toLowerCase();
    return allRows
      .filter((r) => {
        if (watchlistOnly && !watchSet.has(r.p)) return false;
        if (sq && !r.p.toLowerCase().includes(sq)) return false;
        return true;
      })
      .slice(0, 30);
  }, [sim2026, simView, simSearch, watchlistOnly, watchSet]);

  const q = search.trim().toLowerCase();
  const visiblePlayers = useMemo(() => {
    if (!model.ready) return [];
    return model.players
      .filter((pl) => {
        if (eligibleOnly && pl.ineligible) return false;
        if (watchlistOnly && !watchSet.has(pl.p)) return false;
        if (q && !pl.p.toLowerCase().includes(q)) return false;
        return true;
      })
      .slice(0, 25);
  }, [model.ready, model.players, eligibleOnly, watchlistOnly, watchSet, q]);

  const winner = model.projectedWinner;
  const topUpgrade = model.topUpgrades[0] || null;
  const topEasy = model.easiestRun[0] || null;

  const simOfficialWinner = sim2026.buildComparisonRows("Official")[0] || null;
  const simConsWinner = sim2026.buildComparisonRows("Consensus")[0] || null;
  const topAccurate = sim2026.accuracyBoard[0] || null;
  const topMateAccurate =
    sim2026.accuracyBoard.find((r) => !r.isConsensus) || null;
  const biggestRiserFrom2026 = useMemo(() => {
    const list = sim2026.buildComparisonRows("Official").slice(0, 30);
    return [...list].sort((a, b) => b.delta - a.delta)[0] || null;
  }, [sim2026]);

  const canLoadIntoApp = Boolean(
    onLoadSimulatedSeason && (isAdmin || !isCloudMode)
  );

  const handleLoadSim = async (jumpToBrownlow = false) => {
    const withOff = jumpToBrownlow ? true : includeOfficial;
    if (
      !window.confirm(
        withOff
          ? "Load this 2026-modeled 2027 season (1,035 predictions across all 5 predictors) AND all 207 simulated official Brownlow results into the live app? This populates the Brownlow Night dashboard and replaces existing votes."
          : "Load this 2026-modeled 2027 season simulation (207 matches across Gunners, Rags, Jarrod, Niko & AFL.com.au) into the live app? This will replace existing votes."
      )
    ) {
      return;
    }
    setApplyingSim(true);
    try {
      hapticTap([12, 24, 14]);
      await onLoadSimulatedSeason(
        sim2026.predictions,
        withOff ? sim2026.officialVotes : null
      );
      if (jumpToBrownlow) {
        onOpenBrownlowNight?.();
      }
    } finally {
      setApplyingSim(false);
    }
  };

  return (
    <section className="tab-pane">
      <div className="head" style={{ marginBottom: 8 }}>
        <div>
          <div className="bc-kicker">OUR READ ON 2027</div>
          <h2>Projection Centre</h2>
          <p className="sub">
            Simulate the full 2027 fixture &amp; Brownlow Night results from
            your 2026 Excel predictions + official 2026 AFL votes, or
            extrapolate live 2027 votes.
          </p>
        </div>
      </div>

      {/* #4 Warm-Gold Collapsible Model Explainer Strip */}
      <ModelExplainerStrip
        id="projections"
        lead="A prediction, not a result."
        body="Projections combine player & club form, remaining fixture difficulty, real home-ground advantage (neutralising derbies, Gather Round & shared Melbourne clashes), and injury deductions. As real 2027 rounds are tipped, live results replace projections week by week."
      />

      <div className="sticky-subtabs">
        <div className="seg" aria-label="Projection Centre mode">
          <button
            type="button"
            className={subMode === "sim2026" ? "active" : ""}
            onClick={() => {
              setSubMode("sim2026");
              window.scrollTo({ top: 0, behavior: "smooth" });
            }}
          >
            2026 &rarr; 2027 Simulator
          </button>
          <button
            type="button"
            className={subMode === "live" ? "active" : ""}
            onClick={() => {
              setSubMode("live");
              window.scrollTo({ top: 0, behavior: "smooth" });
            }}
          >
            2027 Live Projection
          </button>
        </div>
      </div>

      {/* ============================================================
          MODE 1: 2026 EXCEL + OFFICIAL VOTES -> 2027 SEASON SIMULATOR
          ============================================================ */}
      {subMode === "sim2026" && (
        <>
          <div className="bar proj-bar">
            <div className="proj-cutoff-left">
              <span className="pill p-ok" style={{ fontSize: 11.5 }}>
                {sim2026.stats.exactMatches}/207 Exact 2026 Matchups
              </span>
              <span className="pill p-info" style={{ fontSize: 11.5 }}>
                {sim2026.stats.simulatedDoubleUpCount} Modeled Double-Ups
              </span>
              <label className="elig-toggle" style={{ fontSize: 12 }}>
                <input
                  type="checkbox"
                  checked={respectTransfers}
                  onChange={(e) => setRespectTransfers(e.target.checked)}
                />
                <span>
                  2027 Transfers ({sim2026.stats.transfersCount})
                </span>
              </label>
              {canLoadIntoApp && (
                <label className="elig-toggle" style={{ fontSize: 12 }}>
                  <input
                    type="checkbox"
                    checked={includeOfficial}
                    onChange={(e) => setIncludeOfficial(e.target.checked)}
                  />
                  <span>Include Official Results (207)</span>
                </label>
              )}
            </div>

            <div className="bar-group">
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => {
                  hapticTap(10);
                  setSimRoll((r) => r + 1);
                }}
                title="Keep all 176 exact 2026 matchups fixed and re-simulate the 31 new 2027 double-up games (predictions + official umpires)"
              >
                &#127922; Re-Roll 31 Double-Ups
                {simRoll > 0 ? ` (#${simRoll + 1})` : ""}
              </button>
              {canLoadIntoApp && (
                <button
                  type="button"
                  className="btn btn-sm btn-p"
                  disabled={applyingSim}
                  onClick={() => handleLoadSim(false)}
                >
                  {applyingSim
                    ? "Loading..."
                    : includeOfficial
                    ? "Load Sim + Official"
                    : "Load Sim Only"}
                </button>
              )}
            </div>
          </div>

          {/* Simulator KPI Hero Strip */}
          <div className="kpi-grid kpi-grid-3">
            <div
              className="kpi clickable-row"
              onClick={() =>
                simOfficialWinner && onOpenPlayer?.(simOfficialWinner.p)
              }
            >
              <div className="kpi-lbl">Simulated Official Winner</div>
              <div className="kpi-val" style={{ fontSize: 17 }}>
                {simOfficialWinner ? simOfficialWinner.p : "—"}
              </div>
              <div className="kpi-sub">
                {simOfficialWinner ? (
                  <>
                    <ClubBadge code={simOfficialWinner.c} />{" "}
                    <strong>{simOfficialWinner.v2027}v</strong> official (2026:{" "}
                    {simOfficialWinner.v2026}v)
                    {simConsWinner
                      ? ` · Model: ${formatVotes(simConsWinner.v2027, true)}v`
                      : ""}
                  </>
                ) : (
                  "—"
                )}
              </div>
            </div>

            <div className="kpi">
              <div className="kpi-lbl">Most Accurate Tipster (2027 Sim)</div>
              <div className="kpi-val" style={{ fontSize: 17 }}>
                {topMateAccurate
                  ? `${topMateAccurate.label} (${topMateAccurate.accuracyPct}%)`
                  : "—"}
              </div>
              <div className="kpi-sub">
                {topAccurate && topMateAccurate ? (
                  <>
                    Group <strong>{topAccurate.label}</strong>:{" "}
                    <strong>{topAccurate.accuracyPct}%</strong> (
                    {topAccurate.exactV3} exact 3v) · {topMateAccurate.label}{" "}
                    <strong>{topMateAccurate.points}</strong> pts
                  </>
                ) : (
                  "—"
                )}
              </div>
            </div>

            <div
              className="kpi clickable-row"
              onClick={() =>
                biggestRiserFrom2026 && onOpenPlayer?.(biggestRiserFrom2026.p)
              }
            >
              <div className="kpi-lbl">Biggest 2027 Fixture Winner</div>
              <div className="kpi-val" style={{ fontSize: 17 }}>
                {biggestRiserFrom2026 ? biggestRiserFrom2026.p : "—"}
              </div>
              <div className="kpi-sub">
                {biggestRiserFrom2026 ? (
                  <>
                    <ClubBadge code={biggestRiserFrom2026.c} />{" "}
                    <strong style={{ color: "var(--ok)" }}>
                      +{biggestRiserFrom2026.delta}v
                    </strong>{" "}
                    official ({biggestRiserFrom2026.v2026} &rarr;{" "}
                    {biggestRiserFrom2026.v2027})
                  </>
                ) : (
                  "—"
                )}
              </div>
            </div>
          </div>

          {/* Simulated Brownlow Night Accuracy Scoreboard */}
          <CollapsibleCard
            title="Simulated 2027 Brownlow Night — Tipster Accuracy Scoreboard"
            subtitle="Scored against simulated 2027 official AFL umpire votes (176 exact 2026 official results + 31 modeled umpire double-ups). Exact 3v = 3pts · Exact 2v = 2pts · Exact 1v = 1pt · Wrong slot = 1pt."
            badge={
              topAccurate
                ? `#1 ${topAccurate.label} (${topAccurate.accuracyPct}%)`
                : null
            }
            defaultOpenMobile
            defaultOpenDesktop
            style={{ marginBottom: 16 }}
            headerRight={
              canLoadIntoApp ? (
                <button
                  type="button"
                  className="btn btn-sm btn-p"
                  disabled={applyingSim}
                  onClick={() => handleLoadSim(true)}
                >
                  {applyingSim
                    ? "Loading..."
                    : "Populate Brownlow Night →"}
                </button>
              ) : onOpenBrownlowNight ? (
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={onOpenBrownlowNight}
                >
                  Brownlow Night &rarr;
                </button>
              ) : null
            }
          >
            <div style={{ overflowX: "auto" }}>
              <table className="tbl">
                <thead>
                  <tr>
                    <th>#</th>
                    <th>Tipster</th>
                    <th className="r">Pts</th>
                    <th className="r">2027 Acc</th>
                    <th className="r proj-hide-xs">2026 Actual</th>
                    <th className="r">Exact 3v</th>
                    <th className="r proj-hide-xs">Top-3 %</th>
                    <th className="r proj-hide-sm">Perfect</th>
                  </tr>
                </thead>
                <tbody>
                  {sim2026.accuracyBoard.map((row, idx) => (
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
                      <td className="r">
                        <strong>{row.accuracyPct}%</strong>
                      </td>
                      <td
                        className="r proj-hide-xs"
                        style={{ color: "var(--mut)" }}
                      >
                        {row.acc2026Pct != null ? `${row.acc2026Pct}%` : "—"}
                      </td>
                      <td className="r">
                        {row.exactV3}{" "}
                        <span className="sub" style={{ fontSize: 11 }}>
                          ({row.exactV3Pct}%)
                        </span>
                      </td>
                      <td className="r proj-hide-xs">{row.top3Pct}%</td>
                      <td className="r proj-hide-sm">{row.exactAll}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </CollapsibleCard>

          {/* Simulated 2027 vs Actual 2026 Leaderboard */}
          <div className="card" style={{ marginBottom: 16 }}>
            <div className="ch">
              <div>
                <h3>Simulated 2027 Leaderboard vs 2026 Actuals</h3>
                <p className="sub">
                  Switch between Simulated Official AFL Umpire votes, Consensus,
                  or any individual mate to compare 2026 actual totals vs the
                  simulated 2027 fixture.
                </p>
              </div>
              <div className="bar-group">
                <input
                  type="search"
                  className="inp"
                  style={{ width: 155 }}
                  placeholder="Filter player..."
                  value={simSearch}
                  onChange={(e) => setSimSearch(e.target.value)}
                  aria-label="Filter simulated players"
                />
              </div>
            </div>

            <div className="seg" style={{ marginBottom: 12 }}>
              {SIM_VIEWS.map((v) => (
                <button
                  key={v.key}
                  type="button"
                  className={simView === v.key ? "active" : ""}
                  onClick={() => setSimView(v.key)}
                >
                  {v.label}
                </button>
              ))}
            </div>

            <div style={{ overflowX: "auto" }}>
              <table className="tbl">
                <thead>
                  <tr>
                    <th>#</th>
                    <th>Player</th>
                    <th className="r">2026</th>
                    <th className="r">2027 Sim</th>
                    <th className="r">vs 2026</th>
                    {(simView === "Consensus" || simView === "Official") && (
                      <>
                        <th className="r proj-hide-xs">Exact 176</th>
                        <th className="r proj-hide-xs">31 DUs</th>
                      </>
                    )}
                    <th className="r proj-hide-sm">3-2-1</th>
                  </tr>
                </thead>
                <tbody>
                  {simRows.map((r, idx) => {
                    const dec = simView === "Consensus";
                    const showSplit =
                      simView === "Consensus" || simView === "Official";
                    const rankCls =
                      idx === 0
                        ? "rank-1"
                        : idx === 1
                        ? "rank-2"
                        : idx === 2
                        ? "rank-3"
                        : "";
                    const medalCls =
                      idx === 0
                        ? "row-medal-1"
                        : idx === 1
                        ? "row-medal-2"
                        : idx === 2
                        ? "row-medal-3"
                        : "";
                    return (
                      <tr
                        key={r.p}
                        className={`clickable ${medalCls}`.trim()}
                        onClick={() => onOpenPlayer?.(r.p)}
                      >
                        <td>
                          <span className={`rank-badge ${rankCls}`}>
                            {r.rank}
                          </span>
                        </td>
                        <td>
                          <div className="player-cell">
                            <ClubBadge code={r.c} />
                            <strong title={r.p}>
                              <span className="name-full">{r.p}</span>
                              <span className="name-short">
                                {shortPlayerName(r.p)}
                              </span>
                            </strong>
                          </div>
                        </td>
                        <td className="r" style={{ color: "var(--mut)" }}>
                          {formatVotes(r.v2026, dec)}
                        </td>
                        <td className="r">
                          <strong style={{ fontSize: 14 }}>
                            {formatVotes(r.v2027, dec)}
                          </strong>
                        </td>
                        <td className="r">
                          <span
                            className={`mv-badge ${
                              r.delta >= 1
                                ? "mv-up"
                                : r.delta <= -1
                                ? "mv-down"
                                : "mv-flat"
                            }`}
                          >
                            {r.delta > 0 ? "+" : ""}
                            {formatVotes(r.delta, dec)}
                          </span>
                        </td>
                        {showSplit && (
                          <>
                            <td
                              className="r proj-hide-xs"
                              style={{ color: "var(--mut)" }}
                            >
                              {formatVotes(r.exactV, dec)}
                            </td>
                            <td
                              className="r proj-hide-xs"
                              style={{ color: "var(--brand)", fontWeight: 700 }}
                            >
                              {r.duV > 0 ? `+${formatVotes(r.duV, dec)}` : "—"}
                            </td>
                          </>
                        )}
                        <td
                          className="r proj-hide-sm"
                          style={{ color: "var(--mut)" }}
                        >
                          {formatVotes(r.c3, dec)}/{formatVotes(r.c2, dec)}/
                          {formatVotes(r.c1, dec)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          {/* Learned 2026 Tipping DNA Profiles */}
          <CollapsibleCard
            title="Learned 2026 Tipping DNA (Model Inputs)"
            subtitle="Each predictor's real 2026 Excel agreement rate and top over-weighted players used to simulate double-ups & missing games."
            badge="5 predictors"
            defaultOpenMobile={false}
            defaultOpenDesktop
            style={{ marginBottom: 16 }}
          >
            <div className="sim-dna-grid">
              {[...CONFIG.USERS, CONFIG.AFL].map((seat) => {
                const prof = sim2026.analysis.userProfiles[seat];
                if (!prof) return null;
                return (
                  <div key={seat} className="sim-dna-card">
                    <div className="sim-dna-head">
                      <strong>
                        {seat === CONFIG.AFL ? "AFL.com.au" : seat}
                      </strong>
                      <span className="pill p-info" style={{ fontSize: 10.5 }}>
                        {prof.tippedGames}/207 games · {prof.v3AgreePct}% 3v
                        sync
                      </span>
                    </div>
                    <div className="sub" style={{ fontSize: 11.5 }}>
                      2026 personal leanings (vs group):
                    </div>
                    <div className="pol-mates">
                      {prof.topFavoured.map((f) => (
                        <button
                          key={f.p}
                          type="button"
                          className="pol-chip pol-hi"
                          style={{ cursor: "pointer" }}
                          onClick={() => onOpenPlayer?.(f.p)}
                        >
                          {shortPlayerName(f.p)}{" "}
                          <strong>+{formatVotes(f.delta, true)}v</strong>
                        </button>
                      ))}
                    </div>
                  </div>
                );
              })}
            </div>
          </CollapsibleCard>

          {/* 31 Modeled Extra 2027 Double-Up Matches Inspector */}
          <CollapsibleCard
            title={`31 Modeled Extra 2027 Double-Up Matches`}
            subtitle="These 31 fixtures occur twice in 2027 (vs once in 2026). Each mate's 3-2-1 is predicted from their 2026 tipping patterns + 1st-meeting context."
            badge={`${sim2026.doubleUpDetails.length} games`}
            defaultOpenMobile={false}
            defaultOpenDesktop={false}
          >
            <div className="sim-du-grid">
              {sim2026.doubleUpDetails.map((item) => {
                const m = item.match27;
                const refG = item.refMatch26;
                return (
                  <div key={m.id} className="sim-du-card">
                    <div className="sim-du-head">
                      <div className="match-title" style={{ fontSize: 13 }}>
                        <span
                          className="pill p-info"
                          style={{ fontSize: 10, padding: "1px 6px" }}
                        >
                          R{m.r}
                        </span>
                        <ClubBadge code={m.h} /> {clubName(m.h)}
                        <span className="sub">vs</span>
                        <ClubBadge code={m.a} /> {clubName(m.a)}
                      </div>
                      {refG && (
                        <span className="sub" style={{ fontSize: 11 }}>
                          2026 ref: {refG.id} ({refG.h} vs {refG.a})
                        </span>
                      )}
                    </div>
                    <div className="sim-du-rows">
                      {item.official && (
                        <div
                          className="sim-du-row"
                          style={{
                            paddingBottom: 6,
                            marginBottom: 4,
                            borderBottom: "1px dashed var(--bdr)",
                          }}
                        >
                          <span
                            className="sim-du-who"
                            style={{ color: "var(--gold, #d97706)", fontWeight: 800 }}
                          >
                            Official
                          </span>
                          <div className="reveal-picks">
                            {[
                              { pts: 3, name: item.official.v3, cls: "rv-3" },
                              { pts: 2, name: item.official.v2, cls: "rv-2" },
                              { pts: 1, name: item.official.v1, cls: "rv-1" },
                            ].map((pk) => (
                              <button
                                key={`official-${pk.pts}`}
                                type="button"
                                className={`rv-chip ${pk.cls}`}
                                onClick={() => onOpenPlayer?.(pk.name)}
                              >
                                <span className="rv-pts">{pk.pts}</span>
                                <span>{shortPlayerName(pk.name)}</span>
                              </button>
                            ))}
                          </div>
                        </div>
                      )}
                      {[...CONFIG.USERS, CONFIG.AFL].map((seat) => {
                        const e = item.picksBySeat[seat];
                        if (!e) return null;
                        return (
                          <div key={seat} className="sim-du-row">
                            <span className="sim-du-who">
                              {seat === CONFIG.AFL ? "AFL" : seat}
                            </span>
                            <div className="reveal-picks">
                              {[
                                { pts: 3, name: e.v3, cls: "rv-3" },
                                { pts: 2, name: e.v2, cls: "rv-2" },
                                { pts: 1, name: e.v1, cls: "rv-1" },
                              ].map((pk) => (
                                <button
                                  key={`${seat}-${pk.pts}`}
                                  type="button"
                                  className={`rv-chip ${pk.cls}`}
                                  onClick={() => onOpenPlayer?.(pk.name)}
                                >
                                  <span className="rv-pts">{pk.pts}</span>
                                  <span>{shortPlayerName(pk.name)}</span>
                                </button>
                              ))}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
            </div>
          </CollapsibleCard>
        </>
      )}

      {/* ============================================================
          MODE 2: LIVE 2027 MULTI-FACTOR PROJECTION MODEL
          ============================================================ */}
      {subMode === "live" && !model.ready && (
        <div className="card empty-state">
          <h3>No confirmed 2027 votes yet</h3>
          <p className="sub">
            Confirm match votes in the Fixtures tab (or load the 2026-modeled
            simulation above) to unlock live Round 24 final vote projections and
            matchup forecasts.
          </p>
          <div className="empty-actions">
            <button type="button" className="btn btn-p" onClick={onGoFixtures}>
              Go to Fixtures
            </button>
            <button type="button" className="btn" onClick={() => onSeedDemo(5)}>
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
      )}

      {subMode === "live" && model.ready && (
        <>

      {/* Cutoff / Backtest Control Strip */}
      <div className="bar proj-bar">
        <div className="proj-cutoff-left">
          <span className="pill p-info" style={{ fontSize: 11.5 }}>
            {model.isBacktest
              ? `Backtest: R${model.cutoffR} → R24`
              : `Live: R${model.cutoffR} → R24`}
          </span>
          <span className="sub" style={{ fontSize: 12 }}>
            {model.remainingRoundsCount > 0
              ? `Projecting ${model.remainingRoundsCount} remaining round${
                  model.remainingRoundsCount === 1 ? "" : "s"
                }`
              : "All 24 rounds complete — slide back to backtest model accuracy"}
          </span>
        </div>

        {model.actualLastR >= 4 && (
          <div className="proj-cutoff-ctrl">
            <label htmlFor="projCutoffSlider" className="sub" style={{ fontSize: 11.5, fontWeight: 700 }}>
              Project from R{model.cutoffR}
            </label>
            <input
              id="projCutoffSlider"
              type="range"
              min={Math.min(4, model.actualLastR)}
              max={model.actualLastR}
              value={model.cutoffR}
              onChange={(e) => setCutoffChoice(Number(e.target.value))}
              className="tm-range"
              style={{ maxWidth: 160 }}
            />
            {model.actualLastR >= 24 && model.cutoffR === 24 && (
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => setCutoffChoice(16)}
              >
                Test R16
              </button>
            )}
            {model.cutoffR !== model.actualLastR && (
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => setCutoffChoice(model.actualLastR)}
              >
                Live R{model.actualLastR}
              </button>
            )}
          </div>
        )}
      </div>

      {/* Top 3 Summary KPIs */}
      <div className="kpi-grid kpi-grid-3">
        <div
          className="kpi clickable-row"
          onClick={() => winner && onOpenPlayer?.(winner.p)}
        >
          <div className="kpi-lbl">Projected Brownlow Winner</div>
          <div className="kpi-val" style={{ fontSize: 17 }}>
            {winner ? winner.p : "—"}
          </div>
          <div className="kpi-sub">
            {winner ? (
              <>
                <ClubBadge code={winner.c} />{" "}
                <strong>{formatVotes(winner.projFinal, true)}v</strong>{" "}
                <span>
                  ({formatVotes(winner.lowRange, true)}–
                  {formatVotes(winner.highRange, true)}) ·{" "}
                  <strong>{winner.winProb}%</strong> win
                </span>
              </>
            ) : (
              "—"
            )}
          </div>
        </div>

        <div
          className="kpi clickable-row"
          onClick={() => topUpgrade && onOpenPlayer?.(topUpgrade.p)}
        >
          <div className="kpi-lbl">Biggest Model Upgrade</div>
          <div className="kpi-val" style={{ fontSize: 17 }}>
            {topUpgrade ? topUpgrade.p : "—"}
          </div>
          <div className="kpi-sub">
            {topUpgrade ? (
              <>
                <ClubBadge code={topUpgrade.c} />{" "}
                <strong style={{ color: "var(--ok)" }}>
                  +{formatVotes(topUpgrade.vsPaceDelta, true)}v
                </strong>{" "}
                above raw pace ({formatVotes(topUpgrade.projFinal, true)}v)
              </>
            ) : (
              "Move slider before R24 to project remaining games"
            )}
          </div>
        </div>

        <div
          className="kpi clickable-row"
          onClick={() => topEasy && onOpenPlayer?.(topEasy.p)}
        >
          <div className="kpi-lbl">Best Remaining Matchups</div>
          <div className="kpi-val" style={{ fontSize: 17 }}>
            {topEasy ? topEasy.p : "—"}
          </div>
          <div className="kpi-sub">
            {topEasy ? (
              <>
                <ClubBadge code={topEasy.c} />{" "}
                <strong style={{ color: "var(--ok)" }}>
                  ×{topEasy.avgMatchupMult.toFixed(2)}
                </strong>{" "}
                similar-player draw ({topEasy.remainingCount}g left)
              </>
            ) : (
              "All 24 rounds completed"
            )}
          </div>
        </div>
      </div>

      {/* #8 Risers & Fallers Live Form Movers Strip */}
      {liveMovers.ready && (
        <div
          className="movers-strip"
          aria-label={`Projected risers and fallers R${liveMovers.fromRound} to R${liveMovers.toRound}`}
        >
          <div className="movers-col is-risers">
            <div className="movers-head">
              <span className="movers-kicker is-up">
                ▲ TOP RISERS · R{liveMovers.fromRound}–R{liveMovers.toRound}
              </span>
              <span className="movers-sub">Projected 24R Pace</span>
            </div>
            <div className="movers-list">
              {liveMovers.topRisers.length === 0 ? (
                <div className="sub" style={{ fontSize: 12 }}>
                  No major risers yet.
                </div>
              ) : (
                liveMovers.topRisers.map((m) => (
                  <button
                    key={m.p}
                    type="button"
                    className="mover-row"
                    onClick={() => onOpenPlayer?.(m.p)}
                  >
                    <ClubBadge code={m.c} showCode={false} />
                    <span className="mover-name">
                      <span className="name-full">{m.p}</span>
                      <span className="name-short">
                        {shortPlayerName(m.p)}
                      </span>
                    </span>
                    <span className="mover-pace">{m.curPace}v</span>
                    <span className="mover-delta is-up">+{m.deltaPace}</span>
                  </button>
                ))
              )}
            </div>
          </div>

          <div className="movers-col is-fallers">
            <div className="movers-head">
              <span className="movers-kicker is-dn">
                ▼ COOLING OFF · R{liveMovers.fromRound}–R{liveMovers.toRound}
              </span>
              <span className="movers-sub">Projected 24R Pace</span>
            </div>
            <div className="movers-list">
              {liveMovers.topFallers.length === 0 ? (
                <div className="sub" style={{ fontSize: 12 }}>
                  No major fallers yet.
                </div>
              ) : (
                liveMovers.topFallers.map((m) => (
                  <button
                    key={m.p}
                    type="button"
                    className="mover-row"
                    onClick={() => onOpenPlayer?.(m.p)}
                  >
                    <ClubBadge code={m.c} showCode={false} />
                    <span className="mover-name">
                      <span className="name-full">{m.p}</span>
                      <span className="name-short">
                        {shortPlayerName(m.p)}
                      </span>
                    </span>
                    <span className="mover-pace">{m.curPace}v</span>
                    <span className="mover-delta is-dn">{m.deltaPace}</span>
                  </button>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* #7 2027 Predicted Club Wins & Winning-Team Vote Dominance Ladder */}
      {clubStrengths.hasData && (
        <CollapsibleCard
          title="Predicted 2027 Club Wins & Vote Dominance"
          subtitle="Winning teams historically claim ~75% of Brownlow votes · tap any club for its Depth Chart"
          badge={`${clubStrengths.scoredGames} games`}
          defaultOpenMobile={false}
          defaultOpenDesktop
          style={{ marginBottom: 16 }}
        >
          <div className="st-ladder club-wins-ladder" role="list">
            <div className="st-ladder-head" aria-hidden="true">
              <span className="st-lh-rank">#</span>
              <span className="st-lh-player">CLUB</span>
              <span className="st-lh-right">
                <span className="st-lh-pace">AVG V/G</span>
                <span className="st-lh-votes">EXP WINS</span>
                <span className="st-lh-tier">TIER</span>
              </span>
            </div>
            {clubStrengths.ladder.map((cRec, idx) => {
              const rankCls =
                idx === 0
                  ? "st-rank-1"
                  : idx <= 7
                  ? "st-rank-top5"
                  : "";
              const tierCls =
                cRec.tier === "Contender"
                  ? "p-ok"
                  : cRec.tier === "Top 8"
                  ? "p-info"
                  : cRec.tier === "Mid-Table"
                  ? "p-warn"
                  : "p-no";
              return (
                <div
                  key={cRec.club}
                  role="listitem"
                  tabIndex={0}
                  className="st-row"
                  onClick={() => {
                    hapticTap(6);
                    onOpenClub?.(cRec.club);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      onOpenClub?.(cRec.club);
                    }
                  }}
                >
                  <span className={`st-rank ${rankCls}`}>{idx + 1}</span>
                  <ClubBadge code={cRec.club} showCode={false} />
                  <div className="st-who">
                    <div className="st-name-line">
                      <strong className="st-name">{cRec.name}</strong>
                      <span className="sub" style={{ fontSize: 11 }}>
                        {cRec.voteSharePct}% vote share
                      </span>
                    </div>
                  </div>
                  <div className="st-right">
                    <span className="st-ladder-pace">
                      {cRec.avgVotesPerGame.toFixed(1)}v
                    </span>
                    <div className="st-votes">
                      <strong>{cRec.expWins.toFixed(1)}</strong>
                    </div>
                    <span
                      className={`pill ${tierCls} cw-tier-pill`}
                      style={{ fontSize: 10, padding: "1px 6px" }}
                    >
                      {cRec.tier}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        </CollapsibleCard>
      )}

      {/* Main Projected Final Standings Table */}
      <div className="card" style={{ marginBottom: 16 }}>
        <div className="ch">
          <div>
            <h3>Projected Final Leaderboard (Top 25)</h3>
            <p className="sub">
              Tap any player row to inspect their Player Form, Team Form &amp;
              match-by-match remaining opponent forecast.
            </p>
          </div>
          <div className="bar-group">
            <input
              type="search"
              className="inp"
              style={{ width: 155 }}
              placeholder="Filter player..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              aria-label="Filter projected players"
            />
            <label className="elig-toggle">
              <input
                type="checkbox"
                checked={eligibleOnly}
                onChange={(e) => setEligibleOnly(e.target.checked)}
              />
              <span>Eligible</span>
            </label>
            {watchSet.size > 0 && (
              <button
                type="button"
                className={`btn btn-sm watch-pill-btn ${
                  watchlistOnly ? "active" : ""
                }`}
                onClick={() => {
                  hapticTap(6);
                  setWatchlistOnly((w) => !w);
                }}
              >
                ★ Watchlist ({watchSet.size})
              </button>
            )}
          </div>
        </div>

        <div style={{ overflowX: "auto" }}>
          <table className="tbl proj-tbl">
            <thead>
              <tr>
                <th>#</th>
                <th>Player</th>
                <th className="r">Now</th>
                {model.remainingRoundsCount > 0 && <th className="r">+Rem</th>}
                <th className="r">Proj. Final</th>
                {model.remainingRoundsCount > 0 && (
                  <th className="r proj-hide-xs">vs Pace</th>
                )}
                {model.remainingRoundsCount > 0 && (
                  <th className="r proj-hide-sm">Run Home</th>
                )}
                <th className="r">Win %</th>
                {model.isBacktest && <th className="r">Act R24</th>}
              </tr>
            </thead>
            <tbody>
              {visiblePlayers.map((pl, idx) => {
                const isOpen = expandedPlayer === pl.p;
                const rankCls =
                  idx === 0
                    ? "rank-1"
                    : idx === 1
                    ? "rank-2"
                    : idx === 2
                    ? "rank-3"
                    : "";
                const medalRowCls =
                  idx === 0
                    ? "row-medal-1"
                    : idx === 1
                    ? "row-medal-2"
                    : idx === 2
                    ? "row-medal-3"
                    : "";
                const colSpan =
                  4 +
                  (model.remainingRoundsCount > 0 ? 3 : 0) +
                  (model.isBacktest ? 1 : 0);

                return (
                  <Fragment key={pl.p}>
                    <tr
                      className={`clickable ${medalRowCls} ${
                        pl.ineligible ? "row-inelig" : ""
                      } ${isOpen ? "proj-row-open" : ""}`.trim()}
                      onClick={() =>
                        setExpandedPlayer((cur) => (cur === pl.p ? null : pl.p))
                      }
                    >
                      <td>
                        <span className={`rank-badge ${rankCls}`}>
                          {idx + 1}
                        </span>
                      </td>
                      <td>
                        <div className="player-cell">
                          <ClubBadge code={pl.c} />
                          <div style={{ minWidth: 0 }}>
                            <div className="player-name-line">
                              <strong title={pl.p}>
                                <span className="name-full">{pl.p}</span>
                                <span className="name-short">
                                  {shortPlayerName(pl.p)}
                                </span>
                              </strong>
                              {pl.ineligible && (
                                <span className="inelig-pill">OUT</span>
                              )}
                            </div>
                            <div className="sub" style={{ fontSize: 10.5 }}>
                              {pl.tierLabel} · {isOpen ? "Hide ▲" : "Details ▾"}
                            </div>
                          </div>
                        </div>
                      </td>
                      <td className="r" style={{ color: "var(--mut)" }}>
                        {formatVotes(pl.currentVotes, true)}
                      </td>
                      {model.remainingRoundsCount > 0 && (
                        <td className="r" style={{ color: "var(--mut)" }}>
                          +{formatVotes(pl.projRemaining, true)}
                        </td>
                      )}
                      <td className="r">
                        <strong style={{ fontSize: 14 }}>
                          {formatVotes(pl.projFinal, true)}
                        </strong>
                        {model.remainingRoundsCount > 0 && (
                          <div className="sub" style={{ fontSize: 10 }}>
                            {formatVotes(pl.lowRange, false)}–
                            {formatVotes(pl.highRange, false)}
                          </div>
                        )}
                      </td>
                      {model.remainingRoundsCount > 0 && (
                        <td className="r proj-hide-xs">
                          <span
                            className={`mv-badge ${
                              pl.vsPaceDelta >= 0.4
                                ? "mv-up"
                                : pl.vsPaceDelta <= -0.4
                                ? "mv-down"
                                : "mv-flat"
                            }`}
                          >
                            {pl.vsPaceDelta > 0 ? "+" : ""}
                            {formatVotes(pl.vsPaceDelta, true)}
                          </span>
                        </td>
                      )}
                      {model.remainingRoundsCount > 0 && (
                        <td className="r proj-hide-sm">
                          <span
                            className={`pill ${
                              pl.sosTone === "ok"
                                ? "p-ok"
                                : pl.sosTone === "err"
                                ? "p-err"
                                : "p-no"
                            }`}
                            style={{ fontSize: 10.5, padding: "2px 7px" }}
                          >
                            {pl.sosLabel}
                          </span>
                        </td>
                      )}
                      <td className="r">
                        {pl.ineligible ? (
                          <span className="sub">—</span>
                        ) : (
                          <strong>
                            {pl.winProb >= 1
                              ? `${Math.round(pl.winProb)}%`
                              : pl.winProb > 0
                              ? "<1%"
                              : "0%"}
                          </strong>
                        )}
                      </td>
                      {model.isBacktest && (
                        <td className="r" style={{ color: "var(--mut)" }}>
                          {pl.actualFinal != null
                            ? formatVotes(pl.actualFinal, true)
                            : "—"}
                        </td>
                      )}
                    </tr>

                    {isOpen && (
                      <tr className="proj-detail-row">
                        <td colSpan={colSpan}>
                          <div className="proj-detail-box">
                            <div className="proj-factors-grid">
                              <div className="proj-factor">
                                <span className="proj-f-lbl">
                                  1. Player Form ({pl.tierLabel})
                                </span>
                                <strong>
                                  {pl.playerBaseVpg.toFixed(2)} v/g blended
                                </strong>
                                <span className="sub" style={{ fontSize: 11 }}>
                                  Season {pl.seasonVpg.toFixed(2)}/g · Last 5:{" "}
                                  {pl.recentVpg.toFixed(2)}/g
                                </span>
                              </div>

                              <div className="proj-factor">
                                <span className="proj-f-lbl">
                                  2. Team Form ({pl.c})
                                </span>
                                <strong>
                                  ×{pl.teamFactor.toFixed(2)} env. factor
                                </strong>
                                <span className="sub" style={{ fontSize: 11 }}>
                                  Club recent {pl.teamRecentVpg.toFixed(2)}/6 vs
                                  season {pl.teamSeasonVpg.toFixed(2)}/6
                                </span>
                              </div>

                              <div className="proj-factor">
                                <span className="proj-f-lbl">
                                  3. Similar-Player Matchups
                                </span>
                                <strong>
                                  ×{pl.avgMatchupMult.toFixed(2)} avg draw
                                </strong>
                                <span className="sub" style={{ fontSize: 11 }}>
                                  Top-3 prob: {Math.round(pl.top3Prob)}% ·
                                  Top-5: {Math.round(pl.top5Prob)}%
                                </span>
                              </div>
                            </div>

                            {pl.remainingSchedule.length > 0 && (
                              <div className="proj-sched-wrap">
                                <div className="proj-sched-lbl">
                                  Remaining Match-by-Match Forecast (R
                                  {model.cutoffR + 1}–R24)
                                </div>
                                <div className="proj-sched-grid">
                                  {pl.remainingSchedule.map((g) => {
                                    const toneCls =
                                      g.matchupFactor >= 1.08
                                        ? "proj-g-good"
                                        : g.matchupFactor <= 0.92
                                        ? "proj-g-hard"
                                        : "proj-g-mid";
                                    return (
                                      <div
                                        key={g.id}
                                        className={`proj-g-chip ${toneCls}`}
                                        title={`Round ${g.r} ${
                                          g.isHome ? "vs" : "@"
                                        } ${g.oppName} · Other clubs' ${
                                          pl.tierLabel
                                        }s avg ${g.simOppAvg}v vs ${g.opp} (matchup ×${
                                          g.matchupFactor
                                        })`}
                                      >
                                        <div className="proj-g-top">
                                          <span>
                                            R{g.r} {g.isHome ? "vs" : "@"}{" "}
                                            <strong>{g.opp}</strong>
                                          </span>
                                          <strong className="proj-g-val">
                                            +{g.expV.toFixed(2)}
                                          </strong>
                                        </div>
                                        <div
                                          className="sub"
                                          style={{ fontSize: 10 }}
                                        >
                                          Sim: {g.simOppAvg}v · ×
                                          {g.matchupFactor.toFixed(2)}
                                        </div>
                                      </div>
                                    );
                                  })}
                                </div>
                              </div>
                            )}

                            <div className="proj-detail-actions">
                              <button
                                type="button"
                                className="btn btn-sm btn-p"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  onOpenPlayer?.(pl.p);
                                }}
                              >
                                Full Player Profile
                              </button>
                              {onOpenCompare && (
                                <button
                                  type="button"
                                  className="btn btn-sm"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    onOpenCompare(pl.p);
                                  }}
                                >
                                  Compare H2H
                                </button>
                              )}
                            </div>
                          </div>
                        </td>
                      </tr>
                    )}
                  </Fragment>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Easiest vs Toughest Run Home */}
      {model.remainingRoundsCount > 0 && (
        <div className="prof-grid" style={{ marginBottom: 16 }}>
          <CollapsibleCard
            title="Easiest Run Home (Contenders)"
            subtitle="Top contenders whose remaining opponents concede heavily to similar-tier stars."
            badge={
              model.easiestRun[0]
                ? `×${model.easiestRun[0].avgMatchupMult.toFixed(2)} best`
                : null
            }
            defaultOpenMobile={false}
            defaultOpenDesktop
          >
            <div className="pol-list">
              {model.easiestRun.map((pl) => (
                <div
                  key={pl.p}
                  className="pol-row clickable-row"
                  onClick={() => onOpenPlayer?.(pl.p)}
                >
                  <div className="pol-head">
                    <div className="prof-delta-who">
                      <ClubBadge code={pl.c} />
                      <strong>{pl.p}</strong>
                    </div>
                    <span className="pill p-ok" style={{ fontSize: 11 }}>
                      ×{pl.avgMatchupMult.toFixed(2)} draw · Proj{" "}
                      {formatVotes(pl.projFinal, true)}v
                    </span>
                  </div>
                  <div className="sub" style={{ fontSize: 11.5 }}>
                    Remaining:{" "}
                    {pl.remainingSchedule
                      .slice(0, 6)
                      .map((g) => `${g.isHome ? "" : "@"}${g.opp}`)
                      .join(", ")}
                    {pl.remainingSchedule.length > 6 ? "…" : ""}
                  </div>
                </div>
              ))}
            </div>
          </CollapsibleCard>

          <CollapsibleCard
            title="Toughest Run Home (Contenders)"
            subtitle="Contenders facing clubs that lock down opposing stars."
            badge={
              model.toughestRun[0]
                ? `×${model.toughestRun[0].avgMatchupMult.toFixed(2)} hardest`
                : null
            }
            defaultOpenMobile={false}
            defaultOpenDesktop
          >
            <div className="pol-list">
              {model.toughestRun.map((pl) => (
                <div
                  key={pl.p}
                  className="pol-row clickable-row"
                  onClick={() => onOpenPlayer?.(pl.p)}
                >
                  <div className="pol-head">
                    <div className="prof-delta-who">
                      <ClubBadge code={pl.c} />
                      <strong>{pl.p}</strong>
                    </div>
                    <span className="pill p-err" style={{ fontSize: 11 }}>
                      ×{pl.avgMatchupMult.toFixed(2)} draw · Proj{" "}
                      {formatVotes(pl.projFinal, true)}v
                    </span>
                  </div>
                  <div className="sub" style={{ fontSize: 11.5 }}>
                    Remaining:{" "}
                    {pl.remainingSchedule
                      .slice(0, 6)
                      .map((g) => `${g.isHome ? "" : "@"}${g.opp}`)
                      .join(", ")}
                    {pl.remainingSchedule.length > 6 ? "…" : ""}
                  </div>
                </div>
              ))}
            </div>
          </CollapsibleCard>
        </div>
      )}

      {/* Opponent Vulnerability Board — Similar Players vs Opponent */}
      <CollapsibleCard
        title="Opponent Vulnerability Board (Similar Players vs Club)"
        subtitle="How many votes per game each club concedes to opposing #1 Alpha stars, #2–3 Core players, and total opposition votes."
        badge="18 clubs"
        defaultOpenMobile={false}
        defaultOpenDesktop
      >
        <div style={{ overflowX: "auto" }}>
          <table className="tbl">
            <thead>
              <tr>
                <th>#</th>
                <th>Opponent Club</th>
                <th className="r">vs #1 Stars</th>
                <th className="r">vs #2–3 Core</th>
                <th className="r">Total Conceded</th>
                <th className="r">Rating</th>
              </tr>
            </thead>
            <tbody>
              {model.oppVulnerability.map((item, idx) => (
                <tr key={item.club}>
                  <td>
                    <span className="rank-badge">{idx + 1}</span>
                  </td>
                  <td>
                    <div className="player-cell">
                      <ClubBadge code={item.club} />
                      <div style={{ minWidth: 0, flex: 1 }}>
                        <strong style={{ fontSize: 13 }}>{item.name}</strong>
                        <div className="player-bar-track">
                          <div
                            className="player-bar-fill"
                            style={{
                              width: `${Math.min(
                                100,
                                Math.round((item.alphaVpg / 2.5) * 100)
                              )}%`,
                              background: clubColor(item.club),
                            }}
                          />
                        </div>
                      </div>
                    </div>
                  </td>
                  <td className="r">
                    <strong>{item.alphaVpg.toFixed(2)}</strong>
                    <span className="sub" style={{ fontSize: 10.5 }}>
                      /g
                    </span>
                  </td>
                  <td className="r" style={{ color: "var(--mut)" }}>
                    {item.secVpg.toFixed(2)}/g
                  </td>
                  <td className="r" style={{ color: "var(--mut)" }}>
                    {item.concededVpg.toFixed(2)}/6
                  </td>
                  <td className="r">
                    <span
                      className={`pill ${
                        item.tone === "ok"
                          ? "p-ok"
                          : item.tone === "err"
                          ? "p-err"
                          : "p-no"
                      }`}
                      style={{ fontSize: 10.5, padding: "2px 7px" }}
                    >
                      {item.tag}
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
    </section>
  );
}
