import { Fragment, useMemo, useState } from "react";
import { clubColor } from "../data/config";
import { formatVotes } from "../lib/consensus";
import { shortPlayerName } from "../lib/format";
import { buildProjectionModel } from "../lib/projectionEngine";
import { ClubBadge } from "./ClubBadge";
import { CollapsibleCard } from "./CollapsibleCard";

export function ProjectionCentreTab({
  predictions,
  ineligible = {},
  onGoFixtures,
  onSeedDemo,
  onOpenPlayer,
  onOpenCompare,
}) {
  // null = auto (Live if < 24 rounds played, or R16 backtest preview if R24 complete)
  const [cutoffChoice, setCutoffChoice] = useState(null);
  const [eligibleOnly, setEligibleOnly] = useState(false);
  const [search, setSearch] = useState("");
  const [expandedPlayer, setExpandedPlayer] = useState(null);

  const probeModel = useMemo(
    () => buildProjectionModel(predictions, ineligible, null),
    [predictions, ineligible]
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
    return buildProjectionModel(predictions, ineligible, activeCutoff);
  }, [probeModel, predictions, ineligible, activeCutoff]);

  const q = search.trim().toLowerCase();
  const visiblePlayers = useMemo(() => {
    if (!model.ready) return [];
    return model.players
      .filter((pl) => {
        if (eligibleOnly && pl.ineligible) return false;
        if (q && !pl.p.toLowerCase().includes(q)) return false;
        return true;
      })
      .slice(0, 25);
  }, [model.ready, model.players, eligibleOnly, q]);

  if (!model.ready) {
    return (
      <section className="tab-pane">
        <div className="head">
          <div>
            <h2>Projection Centre</h2>
            <p className="sub">
              Multi-factor final vote projections blending player form, team
              form, and how similar players from other clubs perform against
              each remaining opponent.
            </p>
          </div>
        </div>

        <div className="card empty-state">
          <h3>No confirmed votes yet</h3>
          <p className="sub">
            Confirm match votes in the Fixtures tab (or load sample season data)
            to unlock realistic Round 24 final vote projections and matchup
            forecasts.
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
      </section>
    );
  }

  const winner = model.projectedWinner;
  const topUpgrade = model.topUpgrades[0] || null;
  const topEasy = model.easiestRun[0] || null;

  return (
    <section className="tab-pane">
      <div className="head">
        <div>
          <h2>Projection Centre</h2>
          <p className="sub">
            Extrapolates final R24 Brownlow totals using player recency form,
            team vote environment, and how similar-tier players from other clubs
            poll against each remaining opponent.
          </p>
        </div>
      </div>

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
    </section>
  );
}
