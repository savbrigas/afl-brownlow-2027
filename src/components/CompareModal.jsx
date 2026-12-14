import { useMemo, useState } from "react";
import { clubColor, clubName } from "../data/config";
import { PLAYERS_BY_TEAM, PLAYER_TO_CLUB } from "../data/players";
import { calcPlayerDeepStats, calcVoteStealers } from "../lib/analytics";
import { LEG_TYPES, formatOdds, makeLegId } from "../lib/betBuilder";
import { calcStandings, formatCount, formatVotes } from "../lib/consensus";
import { shortPlayerName } from "../lib/format";
import { buildOddsModel, calcLegModelOdds } from "../lib/oddsModel";
import { useSheetDragDismiss } from "../lib/useSheetDragDismiss";
import { ClubBadge } from "./ClubBadge";

const ALL_PLAYERS_SORTED = Object.values(PLAYERS_BY_TEAM)
  .flat()
  .sort((a, b) => a.localeCompare(b));

function CompareChart({ statsA, statsB, colorA, colorB }) {
  const maxR = Math.max(statsA?.lastR || 0, statsB?.lastR || 0);
  if (maxR < 1) return null;

  const seriesA = statsA?.cumulative || [];
  const seriesB = statsB?.cumulative || [];
  const maxV = Math.max(
    6,
    seriesA[seriesA.length - 1]?.cum || 0,
    seriesB[seriesB.length - 1]?.cum || 0
  );
  const yMax = Math.ceil(maxV / 5) * 5;

  const W = 580;
  const H = 190;
  const padL = 34;
  const padR = 16;
  const padT = 14;
  const padB = 26;
  const plotW = W - padL - padR;
  const plotH = H - padT - padB;

  const xPos = (r) =>
    maxR <= 1 ? padL + plotW / 2 : padL + ((r - 1) / (maxR - 1)) * plotW;
  const yPos = (v) => padT + plotH - (v / yMax) * plotH;

  const makePath = (arr) =>
    arr
      .map(
        (pt, idx) =>
          `${idx === 0 ? "M" : "L"}${xPos(pt.r).toFixed(1)},${yPos(pt.cum).toFixed(1)}`
      )
      .join(" ");

  const ticksY = [0, Math.round(yMax / 2), yMax];
  const xStep = maxR <= 8 ? 1 : maxR <= 16 ? 2 : 4;
  const ticksX = [];
  for (let r = 1; r <= maxR; r += xStep) ticksX.push(r);
  if (!ticksX.includes(maxR)) ticksX.push(maxR);

  return (
    <div className="cmp-chart-wrap">
      <div className="cmp-chart-legend">
        <span className="cmp-leg-item">
          <i className="cmp-leg-swatch" style={{ background: colorA }} />
          <strong>{statsA.player}</strong> ({formatVotes(statsA.tot, true)}v)
        </span>
        <span className="cmp-leg-item">
          <i className="cmp-leg-swatch" style={{ background: colorB }} />
          <strong>{statsB.player}</strong> ({formatVotes(statsB.tot, true)}v)
        </span>
      </div>
      <svg
        viewBox={`0 0 ${W} ${H}`}
        className="cmp-svg"
        role="img"
        aria-label={`Cumulative votes race: ${statsA.player} vs ${statsB.player}`}
      >
        {ticksY.map((tv) => (
          <g key={tv}>
            <line
              x1={padL}
              x2={W - padR}
              y1={yPos(tv)}
              y2={yPos(tv)}
              stroke="var(--bd)"
              strokeDasharray={tv === 0 ? undefined : "3 3"}
            />
            <text
              x={padL - 6}
              y={yPos(tv) + 4}
              textAnchor="end"
              fontSize="10"
              fill="var(--mut)"
            >
              {tv}
            </text>
          </g>
        ))}

        {ticksX.map((r) => (
          <text
            key={r}
            x={xPos(r)}
            y={H - 6}
            textAnchor="middle"
            fontSize="10"
            fill="var(--mut)"
          >
            R{r}
          </text>
        ))}

        {seriesA.length > 0 && (
          <path
            d={makePath(seriesA)}
            fill="none"
            stroke={colorA}
            strokeWidth="2.8"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        )}
        {seriesB.length > 0 && (
          <path
            d={makePath(seriesB)}
            fill="none"
            stroke={colorB}
            strokeWidth="2.8"
            strokeDasharray="6 3"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        )}

        {seriesA.length > 0 && (
          <circle
            cx={xPos(seriesA[seriesA.length - 1].r)}
            cy={yPos(seriesA[seriesA.length - 1].cum)}
            r="4"
            fill={colorA}
          />
        )}
        {seriesB.length > 0 && (
          <circle
            cx={xPos(seriesB[seriesB.length - 1].r)}
            cy={yPos(seriesB[seriesB.length - 1].cum)}
            r="4"
            fill={colorB}
          />
        )}
      </svg>
    </div>
  );
}

export function CompareModal({
  initialPlayerA = "",
  predictions,
  ineligible = {},
  onAddH2HLeg,
  onClose,
}) {
  const sheetRef = useSheetDragDismiss(onClose);
  const standings = useMemo(
    () => calcStandings(predictions, "Consensus", 1, 24),
    [predictions]
  );

  const playerOptions = useMemo(() => {
    const polled = standings.list.map((r) => ({
      p: r.p,
      c: r.c,
      tot: r.tot,
    }));
    const polledSet = new Set(polled.map((x) => x.p));
    const rest = ALL_PLAYERS_SORTED.filter((p) => !polledSet.has(p)).map(
      (p) => ({
        p,
        c: PLAYER_TO_CLUB[p] || "",
        tot: 0,
      })
    );
    return [...polled, ...rest];
  }, [standings.list]);

  const defaultA = initialPlayerA || playerOptions[0]?.p || "";
  const defaultB =
    playerOptions.find((x) => x.p !== defaultA)?.p || playerOptions[1]?.p || "";

  const [playerA, setPlayerA] = useState(defaultA);
  const [playerB, setPlayerB] = useState(defaultB);

  const statsA = useMemo(
    () => (playerA ? calcPlayerDeepStats(predictions, playerA) : null),
    [predictions, playerA]
  );
  const statsB = useMemo(
    () => (playerB ? calcPlayerDeepStats(predictions, playerB) : null),
    [predictions, playerB]
  );

  const stealersByClub = useMemo(() => {
    const map = {};
    calcVoteStealers(standings.list).forEach((s) => {
      map[s.club] = s;
    });
    return map;
  }, [standings.list]);

  const model = useMemo(
    () => buildOddsModel(predictions, "Consensus", ineligible),
    [predictions, ineligible]
  );

  const h2hOddsA = useMemo(() => {
    if (!model.ready || !playerA || !playerB || playerA === playerB) return null;
    return calcLegModelOdds(
      {
        type: LEG_TYPES.H2H,
        clubA: PLAYER_TO_CLUB[playerA] || "",
        playerA,
        clubB: PLAYER_TO_CLUB[playerB] || "",
        playerB,
        pick: "A",
      },
      model
    );
  }, [model, playerA, playerB]);

  const h2hOddsB = useMemo(() => {
    if (!model.ready || !playerA || !playerB || playerA === playerB) return null;
    return calcLegModelOdds(
      {
        type: LEG_TYPES.H2H,
        clubA: PLAYER_TO_CLUB[playerA] || "",
        playerA,
        clubB: PLAYER_TO_CLUB[playerB] || "",
        playerB,
        pick: "B",
      },
      model
    );
  }, [model, playerA, playerB]);

  const colorA = statsA?.club ? clubColor(statsA.club) : "#eab308";
  const rawColorB = statsB?.club ? clubColor(statsB.club) : "#38bdf8";
  const colorB = rawColorB === colorA ? "#38bdf8" : rawColorB;

  const stealerA = statsA?.club ? stealersByClub[statsA.club] : null;
  const stealerB = statsB?.club ? stealersByClub[statsB.club] : null;

  const handlePickH2H = (pick) => {
    if (!onAddH2HLeg || !playerA || !playerB || playerA === playerB) return;
    const mOdds = pick === "A" ? h2hOddsA : h2hOddsB;
    onAddH2HLeg({
      id: makeLegId(),
      type: LEG_TYPES.H2H,
      clubA: PLAYER_TO_CLUB[playerA] || "",
      playerA,
      clubB: PLAYER_TO_CLUB[playerB] || "",
      playerB,
      pick,
      odds: mOdds?.fairOdds || 1.9,
    });
    onClose();
  };

  const rows =
    statsA && statsB
      ? [
          {
            label: "Consensus Total",
            aVal: formatVotes(statsA.tot, true),
            bVal: formatVotes(statsB.tot, true),
            win: statsA.tot > statsB.tot ? "A" : statsB.tot > statsA.tot ? "B" : null,
          },
          {
            label: "24-Round Pace",
            aVal: formatVotes(statsA.pace, true),
            bVal: formatVotes(statsB.pace, true),
            win: statsA.pace > statsB.pace ? "A" : statsB.pace > statsA.pace ? "B" : null,
          },
          {
            label: "3-Vote Games",
            aVal: formatCount(statsA.c3, true),
            bVal: formatCount(statsB.c3, true),
            win: statsA.c3 > statsB.c3 ? "A" : statsB.c3 > statsA.c3 ? "B" : null,
          },
          {
            label: "Poll Consistency",
            aVal: `${statsA.pollRatePct}% (${statsA.polledRounds}/${statsA.playedRounds})`,
            bVal: `${statsB.pollRatePct}% (${statsB.polledRounds}/${statsB.playedRounds})`,
            win:
              statsA.pollRatePct > statsB.pollRatePct
                ? "A"
                : statsB.pollRatePct > statsA.pollRatePct
                ? "B"
                : null,
          },
          {
            label: "Best Poll Streak",
            aVal: `${statsA.longestStreak} rds`,
            bVal: `${statsB.longestStreak} rds`,
            win:
              statsA.longestStreak > statsB.longestStreak
                ? "A"
                : statsB.longestStreak > statsA.longestStreak
                ? "B"
                : null,
          },
          {
            label: "Club Vote-Steal Risk",
            aVal: stealerA ? stealerA.tag : "—",
            bVal: stealerB ? stealerB.tag : "—",
            win: null,
          },
        ]
      : [];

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
        aria-label="Head-to-head player comparison"
      >
        <div
          className="cmp-hero-banner"
          style={{
            background: `linear-gradient(112deg, ${colorA} 0%, ${colorA} 44%, #0f172a 50%, ${colorB} 56%, ${colorB} 100%)`,
          }}
        >
          <div className="sheet-handle mob-only-handle" aria-hidden="true" />
          <div className="cmp-hero-top">
            <span className="pm-hero-pill">Head-to-Head</span>
            <button
              type="button"
              className="btn btn-sm pm-hero-close"
              onClick={onClose}
              aria-label="Close"
            >
              &times;
            </button>
          </div>
          <div className="cmp-hero-vs">
            <div className="cmp-hero-side">
              <div className="pm-hero-guernsey">
                <ClubBadge code={statsA?.club || ""} size="lg" showCode={false} />
              </div>
              <div style={{ minWidth: 0 }}>
                <div className="cmp-hero-pname">
                  {playerA ? shortPlayerName(playerA) : "Player A"}
                </div>
                <div className="cmp-hero-pvotes">
                  {statsA ? `${formatVotes(statsA.tot, true)}v` : "—"}
                  {statsA?.rank ? ` · #${statsA.rank}` : ""}
                </div>
              </div>
            </div>
            <span className="cmp-hero-badge">VS</span>
            <div className="cmp-hero-side cmp-hero-side-r">
              <div style={{ minWidth: 0, textAlign: "right" }}>
                <div className="cmp-hero-pname">
                  {playerB ? shortPlayerName(playerB) : "Player B"}
                </div>
                <div className="cmp-hero-pvotes">
                  {statsB ? `${formatVotes(statsB.tot, true)}v` : "—"}
                  {statsB?.rank ? ` · #${statsB.rank}` : ""}
                </div>
              </div>
              <div className="pm-hero-guernsey">
                <ClubBadge code={statsB?.club || ""} size="lg" showCode={false} />
              </div>
            </div>
          </div>
        </div>

        <div className="mod-hero-body">

        {/* Player A vs Player B Selectors */}
        <div className="cmp-pick-bar">
          <div className="cmp-pick-side">
            <label htmlFor="cmpSelA">Player A</label>
            <select
              id="cmpSelA"
              className="sel"
              value={playerA}
              onChange={(e) => setPlayerA(e.target.value)}
            >
              {playerOptions.map((opt) => (
                <option key={`a-${opt.p}`} value={opt.p}>
                  {opt.p} ({opt.c})
                  {opt.tot > 0 ? ` — ${formatVotes(opt.tot, true)}v` : ""}
                </option>
              ))}
            </select>
          </div>

          <button
            type="button"
            className="btn btn-sm cmp-swap-btn"
            title="Swap players"
            onClick={() => {
              setPlayerA(playerB);
              setPlayerB(playerA);
            }}
          >
            &#8646;
          </button>

          <div className="cmp-pick-side">
            <label htmlFor="cmpSelB">Player B</label>
            <select
              id="cmpSelB"
              className="sel"
              value={playerB}
              onChange={(e) => setPlayerB(e.target.value)}
            >
              {playerOptions.map((opt) => (
                <option key={`b-${opt.p}`} value={opt.p}>
                  {opt.p} ({opt.c})
                  {opt.tot > 0 ? ` — ${formatVotes(opt.tot, true)}v` : ""}
                </option>
              ))}
            </select>
          </div>
        </div>

        {playerA === playerB ? (
          <div className="empty-state" style={{ padding: 20 }}>
            <p className="sub">Select two different players to compare.</p>
          </div>
        ) : (
          statsA &&
          statsB && (
            <>
              {/* Hero Matchup Banner */}
              <div className="cmp-hero">
                <div className="cmp-hero-col">
                  <div className="cmp-hero-who">
                    <ClubBadge code={statsA.club} />
                    <strong>
                      <span className="name-full">{statsA.player}</span>
                      <span className="name-short">
                        {shortPlayerName(statsA.player)}
                      </span>
                    </strong>
                    {ineligible?.[statsA.player] && (
                      <span className="inelig-pill">OUT</span>
                    )}
                  </div>
                  <div className="sub" style={{ fontSize: 11.5 }}>
                    {clubName(statsA.club)}
                    {statsA.rank ? ` · #${statsA.rank}` : ""}
                  </div>
                </div>

                <span className="cmp-vs-pill">VS</span>

                <div className="cmp-hero-col cmp-hero-right">
                  <div className="cmp-hero-who">
                    {ineligible?.[statsB.player] && (
                      <span className="inelig-pill">OUT</span>
                    )}
                    <strong>
                      <span className="name-full">{statsB.player}</span>
                      <span className="name-short">
                        {shortPlayerName(statsB.player)}
                      </span>
                    </strong>
                    <ClubBadge code={statsB.club} />
                  </div>
                  <div className="sub" style={{ fontSize: 11.5 }}>
                    {clubName(statsB.club)}
                    {statsB.rank ? ` · #${statsB.rank}` : ""}
                  </div>
                </div>
              </div>

              {/* Cumulative Vote Race Chart */}
              <CompareChart
                statsA={statsA}
                statsB={statsB}
                colorA={colorA}
                colorB={colorB}
              />

              {/* Model H2H Fair Odds + 1-Tap Bet Builder CTA */}
              {h2hOddsA && h2hOddsB && (
                <div className="cmp-odds-box">
                  <div className="cmp-odds-side">
                    <div className="sub" style={{ fontSize: 11 }}>
                      Model H2H Fair Odds
                    </div>
                    <div className="cmp-odds-val">
                      <strong>{formatOdds(h2hOddsA.fairOdds)}</strong>{" "}
                      <span className="sub">
                        ({Math.round(h2hOddsA.prob * 100)}%)
                      </span>
                    </div>
                    {onAddH2HLeg && (
                      <button
                        type="button"
                        className="btn btn-p btn-sm"
                        onClick={() => handlePickH2H("A")}
                      >
                        + Back {shortPlayerName(playerA)} in Multi
                      </button>
                    )}
                  </div>

                  <div className="cmp-odds-side cmp-odds-right">
                    <div className="sub" style={{ fontSize: 11 }}>
                      Model H2H Fair Odds
                    </div>
                    <div className="cmp-odds-val">
                      <strong>{formatOdds(h2hOddsB.fairOdds)}</strong>{" "}
                      <span className="sub">
                        ({Math.round(h2hOddsB.prob * 100)}%)
                      </span>
                    </div>
                    {onAddH2HLeg && (
                      <button
                        type="button"
                        className="btn btn-p btn-sm"
                        onClick={() => handlePickH2H("B")}
                      >
                        + Back {shortPlayerName(playerB)} in Multi
                      </button>
                    )}
                  </div>
                </div>
              )}

              {/* Side-by-Side Stat Strip */}
              <div className="cmp-stats-list">
                {rows.map((r) => (
                  <div key={r.label} className="cmp-stat-row">
                    <span
                      className={`cmp-val ${r.win === "A" ? "cmp-win" : ""}`}
                    >
                      {r.aVal}
                    </span>
                    <span className="cmp-lbl">{r.label}</span>
                    <span
                      className={`cmp-val cmp-val-r ${
                        r.win === "B" ? "cmp-win" : ""
                      }`}
                    >
                      {r.bVal}
                    </span>
                  </div>
                ))}
              </div>

              {/* Per-Mate Breakdown */}
              <div className="pm-section" style={{ marginBottom: 0 }}>
                <div className="pm-sec-head">
                  <strong>Mate-by-Mate H2H Backing</strong>
                  <span className="sub" style={{ fontSize: 11.5 }}>
                    Who each tipster backs
                  </span>
                </div>
                <div className="cmp-stats-list">
                  {statsA.mateTotals.map((mA, idx) => {
                    const mB = statsB.mateTotals[idx];
                    const diff = mA.tot - mB.tot;
                    return (
                      <div key={mA.source} className="cmp-stat-row">
                        <span
                          className={`cmp-val ${diff > 0 ? "cmp-win" : ""}`}
                        >
                          {formatVotes(mA.tot, false)}v
                        </span>
                        <span className="cmp-lbl">{mA.label}</span>
                        <span
                          className={`cmp-val cmp-val-r ${
                            diff < 0 ? "cmp-win" : ""
                          }`}
                        >
                          {formatVotes(mB.tot, false)}v
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>
            </>
          )
        )}
        </div>
      </div>
    </div>
  );
}
