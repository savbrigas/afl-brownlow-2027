import { useEffect, useRef, useState } from "react";
import { getClubSwatch } from "../../lib/cardsService";
import {
  playClashRound,
  playClashVictory,
  playUiClick,
} from "../../lib/cardsSoundEngine";
import { hapticTap } from "../../lib/haptics";

/**
 * Interactive Quarter-by-Quarter AFL Match Simulator.
 * Supports single-match (Best 22 Weekly Sim) and multi-match knockout tournaments
 * (Weekly Draft: Quarter-Final -> Semi-Final -> Grand Final).
 *
 * Pauses after every quarter (Q1, Q2, Q3, FT) and at the end of each game so the
 * coach clicks "Play Next Quarter" or "Play Next Game", OR toggles "Auto-Progress".
 */
export function QuarterMatchSimulator({
  matches = [],
  startCompleted = false,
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
  const finishedNotifiedRef = useRef(startCompleted);

  // Reset if a brand-new set of matches arrives (e.g. Replay for Fun)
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
      finishedNotifiedRef.current = startCompleted;
    }
  }, [matchesKey, startCompleted, totalMatches]);

  const currentMatch = safeMatches[matchIdx] || null;
  const quarters = currentMatch?.quarters || [];
  const isAtFullTime = quarterStep >= 4;
  const hasNextMatch = matchIdx < totalMatches - 1;
  const allComplete = totalMatches > 0 && matchIdx === totalMatches - 1 && isAtFullTime;

  // Notify parent once when the final siren of the final match sounds
  useEffect(() => {
    if (allComplete && !finishedNotifiedRef.current) {
      finishedNotifiedRef.current = true;
      onAllFinished?.();
    }
  }, [allComplete, onAllFinished]);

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

  // Auto-progress timer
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
        ? "Q1 COMPLETE"
        : quarterStep === 2
          ? "HALF-TIME"
          : quarterStep === 3
            ? "3QT"
            : "FULL-TIME";

  const wonMatch =
    currentMatch.won !== undefined
      ? Boolean(currentMatch.won)
      : currentMatch.outcome === "win";
  const isDraw = currentMatch.outcome === "draw";

  const nextMatchName = hasNextMatch ? safeMatches[matchIdx + 1]?.name : "";

  const formatDelta = (d) => {
    const n = Number(d) || 0;
    if (n > 0) return `+${n}`;
    if (n < 0) return `${n}`;
    return "";
  };

  return (
    <div className="qsim-card">
      {/* Multi-Match Stage Selector / Progress Bar */}
      {totalMatches > 1 && (
        <div className="qsim-stage-strip">
          {safeMatches.map((m, idx) => {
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
                {done && (
                  <strong>{m.won ? "W" : "L"}</strong>
                )}
              </button>
            );
          })}
        </div>
      )}

      {/* Match Header & Live AFL Scoreboard */}
      <div className="qsim-board">
        <div className="qsim-board-meta">
          <span className="qsim-stage-name">
            {currentMatch.name || "Matchday Sim"}
          </span>
          <span className={`qsim-clock-pill ${isAtFullTime ? "is-ft" : ""}`}>
            {stageLabel}
          </span>
        </div>

        <div className="qsim-scoreboard-row">
          <div className="qsim-team-col">
            <div className="qsim-team-name">
              {currentMatch.userLabel || "Your Squad"}
            </div>
            {Number.isFinite(Number(currentMatch.userAvgOvr)) && (
              <div className="qsim-team-ovr">
                Eff OVR {currentMatch.userAvgOvr}
              </div>
            )}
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
            <div className="qsim-team-name">
              {oppSwatch && (
                <span
                  className="b22-sim-opp-dot"
                  style={{
                    background: `linear-gradient(135deg, ${oppSwatch.primary}, ${oppSwatch.accent})`,
                  }}
                />
              )}
              {currentMatch.oppName || `${currentMatch.oppClub || "AFL"} AI`}
            </div>
            {Number.isFinite(Number(currentMatch.oppAvgOvr)) && (
              <div className="qsim-team-ovr">
                Eff OVR {currentMatch.oppAvgOvr}
              </div>
            )}
            <div className="qsim-score-big">{liveOppDisplay}</div>
          </div>
        </div>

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
                      Term: {q.qUserDisplay} – {q.qOppDisplay}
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

        {/* Best on Ground (for Best 22 Matchday Sim at FT) */}
        {isAtFullTime && Array.isArray(currentMatch.bog) && currentMatch.bog.length > 0 && (
          <div className="b22-sim-bog" style={{ marginTop: 10 }}>
            <span className="b22-sim-bog-lbl">🏅 Best on Ground:</span>
            {currentMatch.bog.map((b) => (
              <span key={b.id} className="b22-sim-bog-chip">
                <strong>{b.votes}v</strong> {b.name} ({b.statLine})
              </span>
            ))}
          </div>
        )}
      </div>

      {/* Controls Bar: Play Next Quarter / Play Next Game / Auto-Progress */}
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
                  ? "🏉 Bounce Ball (Play Q1)"
                  : quarterStep === 3
                    ? "▶ Play Final Quarter (Q4)"
                    : `▶ Play Next Quarter (Q${quarterStep + 1})`}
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
                ▶ Play Next Game ({nextMatchName})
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
              {autoProgress ? "⏸ Pause Auto-Progress" : "⚡ Auto-Progress"}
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
            }}
          >
            🔁 Watch Replay Quarter-by-Quarter
          </button>
        )}
      </div>

      {/* Side-by-Side Lineups: Your Team vs Opponent */}
      {(currentMatch.userLineup?.length > 0 || currentMatch.oppLineup?.length > 0) && (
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
