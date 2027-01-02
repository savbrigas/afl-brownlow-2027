import { useEffect, useMemo, useRef, useState } from "react";
import { getClubSwatch } from "../../lib/cardsService";
import {
  playClashRound,
  playClashVictory,
  playUiClick,
} from "../../lib/cardsSoundEngine";
import { hapticTap } from "../../lib/haptics";

const HALFTIME_MOVES = [
  {
    id: "attack",
    icon: "🔥",
    label: "All-Out Attack",
    short: "Shootout (+attack, higher risk)",
  },
  {
    id: "flood",
    icon: "🛡️",
    label: "Flood Backline",
    short: "Lock down lead (low-scoring)",
  },
  {
    id: "tag",
    icon: "⚡",
    label: "Tag Their Star",
    short: "Clamp opponent's #1 threat",
  },
];

function parseGB(str = "0.0") {
  const [g, b] = String(str || "0.0").split(".").map((n) => Math.max(0, Number(n) || 0));
  return { g, b };
}

function fmtAfl(g, b) {
  return `${g}.${b} (${g * 6 + b})`;
}

/**
 * Applies a live Half-Time Coach's Move to Q3 & Q4 when `allowTacticalShift` is enabled
 * (Friendly Exhibitions & Fun Replays). For official server-recorded matches, preserves
 * exact official scores and adds the tactical commentary badge.
 */
function applyHalfTimeMoveToMatch(match, moveId, allowTacticalShift = false) {
  if (!match || !moveId || !Array.isArray(match.quarters) || match.quarters.length < 4) {
    return match;
  }
  const move = HALFTIME_MOVES.find((m) => m.id === moveId);
  if (!move) return match;

  if (!allowTacticalShift) {
    const qs = match.quarters.map((q, idx) => {
      if (idx === 2) {
        return {
          ...q,
          highlight: `${move.icon} Coach called ${move.label} at HT! ${q.highlight}`,
        };
      }
      return q;
    });
    return { ...match, quarters: qs };
  }

  // Recompute Q3 & Q4 from Q2 cumulative totals with genuine tactical swing
  const q1 = match.quarters[0];
  const q2 = match.quarters[1];
  const q1u = parseGB(q1.qUserDisplay);
  const q1o = parseGB(q1.qOppDisplay);
  const q2u = parseGB(q2.qUserDisplay);
  const q2o = parseGB(q2.qOppDisplay);

  let uG = q1u.g + q2u.g;
  let uB = q1u.b + q2u.b;
  let oG = q1o.g + q2o.g;
  let oB = q1o.b + q2o.b;

  const newQuarters = [q1, q2];
  for (let idx = 2; idx <= 3; idx += 1) {
    const baseQ = match.quarters[idx];
    const bu = parseGB(baseQ.qUserDisplay);
    const bo = parseGB(baseQ.qOppDisplay);
    let qUG = bu.g;
    let qUB = bu.b;
    let qOG = bo.g;
    let qOB = bo.b;

    if (moveId === "attack") {
      qUG = Math.max(0, qUG + 2);
      qOG = Math.max(0, qOG + 1);
      qUB += 1;
    } else if (moveId === "flood") {
      qUG = Math.max(0, qUG - 1);
      qOG = Math.max(0, qOG - 2);
    } else if (moveId === "tag") {
      qOG = Math.max(0, qOG - 1);
      qOB = Math.max(0, qOB - 1);
    }

    uG += qUG;
    uB += qUB;
    oG += qOG;
    oB += qOB;
    const uScore = uG * 6 + uB;
    const oScore = oG * 6 + oB;
    const prefix =
      idx === 2 ? `${move.icon} ${move.label} pays off in Q3! ` : "";
    newQuarters.push({
      ...baseQ,
      qUserDisplay: `${qUG}.${qUB}`,
      qOppDisplay: `${qOG}.${qOB}`,
      userScore: uScore,
      userDisplay: fmtAfl(uG, uB),
      oppScore: oScore,
      oppDisplay: fmtAfl(oG, oB),
      margin: uScore - oScore,
      highlight: `${prefix}${baseQ.highlight}`,
    });
  }

  const finalQ = newQuarters[3];
  const outcome =
    finalQ.userScore > finalQ.oppScore
      ? "win"
      : finalQ.userScore < finalQ.oppScore
        ? "loss"
        : "draw";

  return {
    ...match,
    quarters: newQuarters,
    userScore: finalQ.userScore,
    userDisplay: finalQ.userDisplay,
    oppScore: finalQ.oppScore,
    oppDisplay: finalQ.oppDisplay,
    margin: finalQ.margin,
    won: outcome === "win",
    outcome,
  };
}

/**
 * Clean inline SVG AFL Scoreworm plotting progressive margin from Start (0) -> Q1 -> HT -> 3QT -> FT.
 */
function MatchScoreworm({ shownQuarters = [] }) {
  const points = [
    { label: "0'", margin: 0 },
    ...shownQuarters.map((q) => ({
      label: q.label === "FT" ? "FT" : q.label,
      margin: Number(q.margin) || 0,
    })),
  ];

  const width = 340;
  const height = 84;
  const padX = 24;
  const padY = 16;
  const usableW = width - padX * 2;
  const usableH = height - padY * 2;
  const maxAbs = Math.max(18, ...points.map((p) => Math.abs(p.margin)));

  const toX = (i) => padX + (i / 4) * usableW;
  const toY = (m) => padY + usableH / 2 - (m / maxAbs) * (usableH / 2);
  const midY = toY(0);

  const polyPts = points.map((p, i) => `${toX(i).toFixed(1)},${toY(p.margin).toFixed(1)}`).join(" ");
  const last = points[points.length - 1];
  const lineColor =
    last.margin > 0 ? "#4ade80" : last.margin < 0 ? "#f87171" : "#fbbf24";

  return (
    <div className="qsim-worm-wrap" aria-label="Match Scoreworm">
      <div className="qsim-worm-head">
        <span>📈 Match Scoreworm</span>
        <span className="qsim-worm-margin" style={{ color: lineColor }}>
          {last.margin > 0
            ? `You +${last.margin}`
            : last.margin < 0
              ? `Opp +${Math.abs(last.margin)}`
              : "Scores Level"}
        </span>
      </div>
      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="qsim-worm-svg"
        role="img"
        aria-label="Quarter by quarter margin worm"
      >
        {/* Zero midline */}
        <line
          x1={padX}
          y1={midY}
          x2={width - padX}
          y2={midY}
          stroke="rgba(255,255,255,0.22)"
          strokeDasharray="4 4"
          strokeWidth="1"
        />
        {/* Vertical quarter guide lines */}
        {[1, 2, 3, 4].map((q) => (
          <line
            key={q}
            x1={toX(q)}
            y1={padY - 4}
            x2={toX(q)}
            y2={height - padY + 4}
            stroke="rgba(255,255,255,0.08)"
            strokeWidth="1"
          />
        ))}
        {/* Worm path */}
        {points.length > 1 && (
          <polyline
            fill="none"
            stroke={lineColor}
            strokeWidth="2.5"
            strokeLinecap="round"
            strokeLinejoin="round"
            points={polyPts}
          />
        )}
        {/* Nodes + margin labels */}
        {points.map((p, i) => {
          const cx = toX(i);
          const cy = toY(p.margin);
          const dotColor =
            p.margin > 0 ? "#4ade80" : p.margin < 0 ? "#f87171" : "#fbbf24";
          const lblY = p.margin >= 0 ? Math.max(10, cy - 6) : Math.min(height - 3, cy + 12);
          return (
            <g key={`${p.label}-${i}`}>
              <circle cx={cx} cy={cy} r={i === points.length - 1 ? 4 : 3} fill={dotColor} />
              {i > 0 && (
                <text
                  x={cx}
                  y={lblY}
                  textAnchor="middle"
                  fontSize="9"
                  fontWeight="800"
                  fill="rgba(248,250,252,0.88)"
                >
                  {p.margin > 0 ? `+${p.margin}` : p.margin}
                </text>
              )}
            </g>
          );
        })}
      </svg>
    </div>
  );
}

const GAMEPLAN_META = {
  corridor: { icon: "⚡", label: "Fast Corridor" },
  lockdown: { icon: "🛡️", label: "Lockdown Defence" },
  contested: { icon: "💥", label: "Contested Bull" },
};

/**
 * Interactive Quarter-by-Quarter AFL Broadcast Match Simulator.
 * Features:
 * - #4 Broadcast TV Scorebug (dark glass, club colour sashes, animated quarter pips, gameplan tag)
 * - Live Inline SVG Scoreworm + Quarter Breakdown
 * - Half-Time Coach's Move (All-Out Attack / Flood Backline / Tag Their Star)
 * - Collapsible Side-by-Side Lineups with Effective OVRs (keeps mobile compact)
 * - Pauses every quarter & between games + Auto-Progress toggle
 */
export function QuarterMatchSimulator({
  matches = [],
  startCompleted = false,
  allowTacticalShift = false,
  onAllFinished,
}) {
  const safeMatches = Array.isArray(matches) ? matches : [];
  const totalMatches = safeMatches.length;

  const [matchIdx, setMatchIdx] = useState(
    startCompleted && totalMatches > 0 ? totalMatches - 1 : 0
  );
  // 0 = pre-bounce, 1 = after Q1, 2 = after Q2 (HT), 3 = after Q3 (3QT), 4 = FT
  const [quarterStep, setQuarterStep] = useState(startCompleted ? 4 : 0);
  const [autoProgress, setAutoProgress] = useState(false);
  const [showLineups, setShowLineups] = useState(false);
  // Map matchIdx -> selected halftime move id
  const [htMoves, setHtMoves] = useState({});
  const finishedNotifiedRef = useRef(startCompleted);

  const matchesKey = safeMatches
    .map((m) => `${m.name}:${m.userScore}-${m.oppScore}`)
    .join("|");
  const prevKeyRef = useRef(matchesKey);

  useEffect(() => {
    if (prevKeyRef.current !== matchesKey) {
      prevKeyRef.current = matchesKey;
      setMatchIdx(startCompleted && totalMatches > 0 ? totalMatches - 1 : 0);
      setQuarterStep(startCompleted ? 4 : 0);
      setAutoProgress(false);
      setHtMoves({});
      finishedNotifiedRef.current = startCompleted;
    }
  }, [matchesKey, startCompleted, totalMatches]);

  // Apply chosen Half-Time Coach's Move per match cleanly
  const adjustedMatches = useMemo(
    () =>
      safeMatches.map((m, idx) =>
        applyHalfTimeMoveToMatch(m, htMoves[idx], allowTacticalShift)
      ),
    [safeMatches, htMoves, allowTacticalShift]
  );

  const currentMatch = adjustedMatches[matchIdx] || null;
  const quarters = currentMatch?.quarters || [];
  const isAtFullTime = quarterStep >= 4;
  const hasNextMatch = matchIdx < totalMatches - 1;
  const allComplete = totalMatches > 0 && matchIdx === totalMatches - 1 && isAtFullTime;

  useEffect(() => {
    if (allComplete && !finishedNotifiedRef.current) {
      finishedNotifiedRef.current = true;
      onAllFinished?.(currentMatch);
    }
  }, [allComplete, onAllFinished, currentMatch]);

  const advanceOneStep = () => {
    if (!currentMatch) return;
    if (quarterStep < 4) {
      const nextQ = quarterStep + 1;
      setQuarterStep(nextQ);
      hapticTap(nextQ === 4 ? 12 : 6);
      const qData = quarters[nextQ - 1];
      if (nextQ === 4) {
        const won =
          currentMatch.won !== undefined
            ? Boolean(currentMatch.won)
            : currentMatch.outcome === "win";
        playClashVictory(won);
      } else if (qData) {
        playClashRound(qData.margin > 0 ? "win" : qData.margin < 0 ? "loss" : "draw");
      }
    } else if (hasNextMatch) {
      hapticTap(10);
      playUiClick();
      setMatchIdx((i) => i + 1);
      setQuarterStep(0);
    } else {
      setAutoProgress(false);
    }
  };

  useEffect(() => {
    if (!autoProgress || !currentMatch) return undefined;
    if (allComplete) {
      setAutoProgress(false);
      return undefined;
    }
    const delayMs = isAtFullTime ? 900 : 720;
    const tid = window.setTimeout(() => {
      advanceOneStep();
    }, delayMs);
    return () => window.clearTimeout(tid);
  });

  if (!currentMatch) return null;

  const oppSwatch = currentMatch.oppClub ? getClubSwatch(currentMatch.oppClub) : null;
  const gpMeta = currentMatch.gameplan ? GAMEPLAN_META[currentMatch.gameplan] : null;
  const shownQuarters = quarters.slice(0, quarterStep);
  const latestQuarter = quarterStep > 0 ? quarters[quarterStep - 1] : null;
  const liveUserDisplay = latestQuarter
    ? isAtFullTime && currentMatch.userDisplay
      ? currentMatch.userDisplay
      : latestQuarter.userDisplay
    : "0.0 (0)";
  const liveOppDisplay = latestQuarter
    ? isAtFullTime && currentMatch.oppDisplay
      ? currentMatch.oppDisplay
      : latestQuarter.oppDisplay
    : "0.0 (0)";

  const stageLabel =
    quarterStep === 0
      ? "PRE-GAME"
      : quarterStep === 1
        ? "Q1"
        : quarterStep === 2
          ? "HT"
          : quarterStep === 3
            ? "3QT"
            : "FULL-TIME";

  const wonMatch =
    currentMatch.won !== undefined
      ? Boolean(currentMatch.won)
      : currentMatch.outcome === "win";
  const isDraw = currentMatch.outcome === "draw";
  const nextMatchName = hasNextMatch ? adjustedMatches[matchIdx + 1]?.name : "";
  const selectedHtMove = htMoves[matchIdx] || "";
  const hasLineups = Boolean(
    currentMatch.userLineup?.length > 0 || currentMatch.oppLineup?.length > 0
  );

  const formatDelta = (d) => {
    const n = Number(d) || 0;
    if (n > 0) return `+${n}`;
    if (n < 0) return `${n}`;
    return "";
  };

  return (
    <div className="qsim-card is-broadcast">
      {/* Multi-Match Stage Selector */}
      {totalMatches > 1 && (
        <div className="qsim-stage-strip">
          {adjustedMatches.map((m, idx) => {
            const done = idx < matchIdx || (idx === matchIdx && isAtFullTime);
            const active = idx === matchIdx;
            return (
              <button
                key={m.stage || idx}
                type="button"
                className={`qsim-stage-pill ${active ? "is-active" : ""} ${
                  done ? (m.won ? "is-win" : "is-loss") : ""
                }`}
                disabled={idx > matchIdx && !allComplete}
                onClick={() => {
                  if (idx <= matchIdx || allComplete) {
                    setAutoProgress(false);
                    setMatchIdx(idx);
                    setQuarterStep(4);
                  }
                }}
              >
                <span>{m.name}</span>
                {done && <strong>{m.won ? "W" : "L"}</strong>}
              </button>
            );
          })}
        </div>
      )}

      {/* #4 — AFL Broadcast TV Scorebug */}
      <div className="qsim-board is-scorebug">
        <div className="qsim-bug-topbar">
          <div className="qsim-bug-left">
            <span className={`qsim-live-dot ${isAtFullTime ? "is-ft" : ""}`} />
            <span className="qsim-stage-name">
              {currentMatch.name || "Matchday Broadcast"}
            </span>
            {gpMeta && (
              <span className="qsim-gp-chip">
                {gpMeta.icon} {gpMeta.label}
              </span>
            )}
          </div>
          <div className="qsim-bug-right">
            <div className="qsim-q-pips" aria-label="Quarter progress">
              {[1, 2, 3, 4].map((q) => (
                <span
                  key={q}
                  className={`qsim-q-pip ${
                    quarterStep >= q ? "is-done" : ""
                  } ${quarterStep === q && !isAtFullTime ? "is-now" : ""}`}
                >
                  {q === 4 ? "FT" : `Q${q}`}
                </span>
              ))}
            </div>
            <span className={`qsim-clock-pill ${isAtFullTime ? "is-ft" : ""}`}>
              {stageLabel}
            </span>
          </div>
        </div>

        <div className="qsim-scoreboard-row is-bug">
          <div className="qsim-team-col is-user">
            <span className="qsim-team-sash is-user-sash" aria-hidden="true" />
            <div className="qsim-team-meta">
              <div className="qsim-team-name">
                {currentMatch.userLabel || "Your Squad"}
              </div>
              {Number.isFinite(Number(currentMatch.userAvgOvr)) && (
                <div className="qsim-team-ovr">
                  Eff {currentMatch.userAvgOvr}
                </div>
              )}
            </div>
            <div className="qsim-score-big">{liveUserDisplay}</div>
          </div>

          <div className="qsim-vs-col">
            {isAtFullTime ? (
              <span
                className={`qsim-ft-badge ${
                  wonMatch ? "is-win" : isDraw ? "is-draw" : "is-loss"
                }`}
              >
                {wonMatch ? "WIN" : isDraw ? "DRAW" : "LOSS"}
              </span>
            ) : (
              <span className="qsim-vs-txt">VS</span>
            )}
          </div>

          <div className="qsim-team-col is-opp">
            <span
              className="qsim-team-sash"
              aria-hidden="true"
              style={
                oppSwatch
                  ? {
                      background: `linear-gradient(180deg, ${oppSwatch.primary}, ${oppSwatch.accent || oppSwatch.primary})`,
                    }
                  : undefined
              }
            />
            <div className="qsim-team-meta">
              <div className="qsim-team-name">
                {currentMatch.oppName || `${currentMatch.oppClub || "AFL"} AI`}
              </div>
              {Number.isFinite(Number(currentMatch.oppAvgOvr)) && (
                <div className="qsim-team-ovr">
                  Eff {currentMatch.oppAvgOvr}
                </div>
              )}
            </div>
            <div className="qsim-score-big">{liveOppDisplay}</div>
          </div>
        </div>

        {/* Live SVG Scoreworm */}
        <MatchScoreworm shownQuarters={shownQuarters} />

        {/* Quarter-by-Quarter Strip */}
        <div className="qsim-quarters-grid">
          {[0, 1, 2, 3].map((qIdx) => {
            const q = shownQuarters[qIdx];
            const lbl = qIdx === 3 ? "FT" : `Q${qIdx + 1}`;
            return (
              <div
                key={lbl}
                className={`qsim-q-cell ${q ? "is-played" : "is-pending"} ${
                  qIdx === quarterStep - 1 ? "is-latest" : ""
                }`}
              >
                <span className="qsim-q-lbl">{lbl}</span>
                {q ? (
                  <>
                    <strong>{q.userDisplay}</strong>
                    <small>{q.oppDisplay}</small>
                    <span className="qsim-q-term">
                      {q.qUserDisplay} – {q.qOppDisplay}
                    </span>
                  </>
                ) : (
                  <span className="qsim-q-wait">—</span>
                )}
              </div>
            );
          })}
        </div>

        {/* Latest Quarter Highlight */}
        {latestQuarter?.highlight && (
          <div className="qsim-highlight">
            🎙️ <span>{latestQuarter.highlight}</span>
          </div>
        )}

        {/* Best on Ground */}
        {isAtFullTime && Array.isArray(currentMatch.bog) && currentMatch.bog.length > 0 && (
          <div className="b22-sim-bog" style={{ marginTop: 6 }}>
            <span className="b22-sim-bog-lbl">🏅 Best on Ground:</span>
            {currentMatch.bog.map((b) => (
              <span key={b.id} className="b22-sim-bog-chip">
                <strong>{b.votes}v</strong> {b.name} ({b.statLine})
              </span>
            ))}
          </div>
        )}
      </div>

      {/* Half-Time Coach's Move Panel (shown at Half-Time before Q3) */}
      {quarterStep === 2 && !autoProgress && (
        <div className="qsim-ht-box">
          <div className="qsim-ht-head">
            <strong>📋 Half-Time Coach&apos;s Move</strong>
            <span className="sub" style={{ fontSize: 11 }}>
              {allowTacticalShift
                ? "Pick a 2nd-half tactic — reshapes Q3 & Q4 live!"
                : "Set your 2nd-half coaching emphasis before Q3"}
            </span>
          </div>
          <div className="qsim-ht-grid">
            {HALFTIME_MOVES.map((mv) => {
              const active = selectedHtMove === mv.id;
              return (
                <button
                  key={mv.id}
                  type="button"
                  className={`qsim-ht-btn ${active ? "is-active" : ""}`}
                  onClick={() => {
                    hapticTap(7);
                    playUiClick();
                    setHtMoves((prev) => ({
                      ...prev,
                      [matchIdx]: active ? "" : mv.id,
                    }));
                  }}
                >
                  <strong>
                    {mv.icon} {mv.label}
                  </strong>
                  <small>{mv.short}</small>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Controls Bar */}
      <div className="qsim-controls">
        {!allComplete ? (
          <>
            {!isAtFullTime ? (
              <button
                type="button"
                className="btn btn-sm btn-p"
                onClick={() => {
                  setAutoProgress(false);
                  advanceOneStep();
                }}
              >
                {quarterStep === 0
                  ? "🏉 Bounce Ball (Q1)"
                  : quarterStep === 3
                    ? "▶ Final Quarter (Q4)"
                    : `▶ Next Quarter (Q${quarterStep + 1})`}
              </button>
            ) : hasNextMatch ? (
              <button
                type="button"
                className="btn btn-sm btn-p"
                onClick={() => {
                  setAutoProgress(false);
                  advanceOneStep();
                }}
              >
                ▶ Next Game ({nextMatchName})
              </button>
            ) : null}

            <button
              type="button"
              className={`btn btn-sm ${autoProgress ? "btn-p" : ""}`}
              onClick={() => {
                hapticTap(6);
                setAutoProgress((v) => !v);
              }}
            >
              {autoProgress ? "⏸ Pause" : "⚡ Auto-Progress"}
            </button>
          </>
        ) : (
          <button
            type="button"
            className="btn btn-sm"
            onClick={() => {
              hapticTap(6);
              setAutoProgress(false);
              setMatchIdx(0);
              setQuarterStep(0);
              setHtMoves({});
            }}
          >
            🔁 Replay Quarter-by-Quarter
          </button>
        )}

        {hasLineups && (
          <button
            type="button"
            className={`btn btn-sm ${showLineups ? "btn-p" : ""}`}
            onClick={() => {
              hapticTap(5);
              playUiClick();
              setShowLineups((v) => !v);
            }}
          >
            {showLineups ? "▲ Hide Lineups" : "📋 Match Lineups"}
          </button>
        )}
      </div>

      {/* Collapsible Side-by-Side Lineups */}
      {hasLineups && showLineups && (
        <div className="qsim-lineups-grid">
          {currentMatch.userLineup?.length > 0 && (
            <div className="qsim-lineup-col">
              <div className="qsim-lineup-title">
                {currentMatch.userLabel || "Your Lineup"}
              </div>
              {currentMatch.userLineup.map((p) => {
                const sw = getClubSwatch(p.club);
                const dTxt = formatDelta(p.totalDelta);
                return (
                  <div key={`${p.slot || p.pos}-${p.id}`} className="qsim-lineup-row">
                    <span className="qsim-slot-tag">{p.slot || p.pos}</span>
                    <span
                      className="binder-club-dot"
                      style={{ background: sw.primary }}
                    />
                    <span className="qsim-p-name">{p.name}</span>
                    <span className="qsim-p-club">{p.club}</span>
                    <span className="qsim-p-ovr">
                      <strong>{p.effectiveOvr ?? p.ovr}</strong>
                      {dTxt && (
                        <small
                          className={
                            Number(p.totalDelta) > 0 ? "is-pos" : "is-neg"
                          }
                        >
                          {dTxt}
                        </small>
                      )}
                    </span>
                  </div>
                );
              })}
            </div>
          )}

          {currentMatch.oppLineup?.length > 0 && (
            <div className="qsim-lineup-col">
              <div className="qsim-lineup-title">
                {currentMatch.oppName || `${currentMatch.oppClub || "Opponent"} Lineup`}
              </div>
              {currentMatch.oppLineup.map((p) => {
                const sw = getClubSwatch(p.club);
                const dTxt = formatDelta(p.totalDelta);
                return (
                  <div key={`${p.slot || p.pos}-${p.id}`} className="qsim-lineup-row">
                    <span className="qsim-slot-tag">{p.slot || p.pos}</span>
                    <span
                      className="binder-club-dot"
                      style={{ background: sw.primary }}
                    />
                    <span className="qsim-p-name">{p.name}</span>
                    <span className="qsim-p-club">{p.club}</span>
                    <span className="qsim-p-ovr">
                      <strong>{p.effectiveOvr ?? p.ovr}</strong>
                      {dTxt && (
                        <small
                          className={
                            Number(p.totalDelta) > 0 ? "is-pos" : "is-neg"
                          }
                        >
                          {dTxt}
                        </small>
                      )}
                    </span>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
