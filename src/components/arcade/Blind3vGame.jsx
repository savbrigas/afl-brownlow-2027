import { useEffect, useMemo, useRef, useState } from "react";
import {
  calcPickOptionStats,
  mergeCrowdRowsWithSelf,
} from "../../lib/arcadeCrowdStats";
import {
  getPuzzleNumber,
  readArcadeDraft,
  saveArcadeDraft,
  seededRandom,
} from "../../lib/arcadeEngine";
import { shortPlayerName } from "../../lib/format";
import { getArcadeShareUrl } from "../../lib/arcadeService";
import { shareResult } from "../../lib/arcadeShare";
import { hapticTap } from "../../lib/haptics";
import { ClubBadge } from "../ClubBadge";

const ROUND_COUNT = 5;
const LABELS = ["Player A", "Player B", "Player C"];

let cachedData = null;
let dataPromise = null;
function loadBlind3vData() {
  if (cachedData) return Promise.resolve(cachedData);
  if (!dataPromise) {
    dataPromise = import("../../data/arcadeBlind3vData").then((m) => {
      cachedData = m.BLIND_3V_ROUNDS || [];
      return cachedData;
    });
  }
  return dataPromise;
}

export function Blind3vGame({
  currentSeat,
  currentPlayerId = "",
  dateKey,
  todayResult,
  todayCrowdRows = [],
  onCompleteDaily,
  onOpenPlayer,
  vaultUnlocked = true,
  onRequireVault,
  onToast,
}) {
  const [roundsPool, setRoundsPool] = useState(() => cachedData);
  const [mode, setMode] = useState("daily");
  const [practiceSeed, setPracticeSeed] = useState(1);

  const [dailyAnswers, setDailyAnswers] = useState(() => {
    if (Array.isArray(todayResult?.answers)) return todayResult.answers;
    const draft = readArcadeDraft(currentSeat, "blind3v", dateKey);
    return Array.isArray(draft?.answers) ? draft.answers : [];
  });
  const [practiceAnswers, setPracticeAnswers] = useState([]);
  const [stepReveal, setStepReveal] = useState(null); // { idx, pickedIdx, bv, pts }

  useEffect(() => {
    if (cachedData) return;
    let active = true;
    loadBlind3vData().then((list) => {
      if (active) setRoundsPool(list);
    });
    return () => {
      active = false;
    };
  }, []);

  const deck = useMemo(() => {
    if (!roundsPool?.length) return [];
    const rng = seededRandom(
      mode === "daily" ? `${dateKey}::blind3v_v2` : `prac::b3v2::${practiceSeed}`
    );
    const copy = [...roundsPool];
    const picked = [];
    while (picked.length < Math.min(ROUND_COUNT, copy.length)) {
      const idx = Math.floor(rng() * copy.length);
      picked.push(copy.splice(idx, 1)[0]);
    }
    return picked;
  }, [roundsPool, mode, dateKey, practiceSeed]);

  const activeAnswers = useMemo(() => {
    if (mode !== "daily") return practiceAnswers;
    if (dailyAnswers.length > 0) return dailyAnswers;
    if (Array.isArray(todayResult?.picks) && deck.length > 0) {
      return deck.map((rd, i) => {
        const pickedIdx = Number(todayResult.picks[i]);
        const chosen = rd[3][pickedIdx];
        const bv = Number(chosen?.[13]) || 0;
        const pts = bv === 3 ? 20 : bv === 2 ? 10 : 0;
        return { pickedIdx, ok: pts === 20, pts, bv };
      });
    }
    return dailyAnswers;
  }, [mode, practiceAnswers, dailyAnswers, todayResult, deck]);

  const curIdx = activeAnswers.length;
  const isDone =
    (deck.length > 0 && curIdx >= deck.length && !stepReveal) ||
    (mode === "daily" && Boolean(todayResult));

  const totalPts = activeAnswers.reduce(
    (sum, a) => sum + (Number(a.pts) || (a.ok ? 20 : 0)),
    0
  );
  const exactCount = activeAnswers.filter((a) => a.ok || a.pts === 20).length;

  const crowdPickStats = useMemo(() => {
    if (mode !== "daily" || !deck.length) {
      return { sampleSize: 0, byRound: [] };
    }
    const selfPicks =
      Array.isArray(todayResult?.picks) && todayResult.picks.length >= deck.length
        ? todayResult.picks
        : activeAnswers.length >= deck.length
          ? activeAnswers.map((a) => a.pickedIdx)
          : null;
    const merged = selfPicks
      ? mergeCrowdRowsWithSelf(todayCrowdRows, currentPlayerId, {
          picks: selfPicks,
        })
      : todayCrowdRows;
    return calcPickOptionStats(merged, deck.length, [0, 1, 2]);
  }, [mode, deck.length, todayResult, activeAnswers, todayCrowdRows, currentPlayerId]);

  const handleChoose = (optIdx) => {
    if (isDone || stepReveal || !deck[curIdx]) return;
    const opts = deck[curIdx][3];
    const chosen = opts[optIdx];
    const bv = Number(chosen[13]) || 0;
    const pts = bv === 3 ? 20 : bv === 2 ? 10 : 0;
    hapticTap(pts === 20 ? [8, 18, 10] : pts === 10 ? 8 : 14);
    setStepReveal({ idx: curIdx, pickedIdx: optIdx, bv, pts });
  };

  const handleNext = () => {
    if (!stepReveal) return;
    hapticTap(6);
    const next = [
      ...activeAnswers,
      {
        pickedIdx: stepReveal.pickedIdx,
        ok: stepReveal.pts === 20,
        pts: stepReveal.pts,
        bv: stepReveal.bv,
      },
    ];
    setStepReveal(null);

    if (mode === "practice") {
      setPracticeAnswers(next);
      return;
    }

    setDailyAnswers(next);
    saveArcadeDraft(currentSeat, "blind3v", dateKey, { answers: next });

    if (next.length >= deck.length) {
      const score = next.reduce((s, x) => s + (Number(x.pts) || 0), 0);
      const exact = next.filter((x) => x.ok).length;
      onCompleteDaily?.("blind3v", {
        won: score >= 60,
        score,
        hits: exact,
        summary: `${score}/100 (${exact}/5 3v)`,
        answers: next,
        picks: next.map((x) => x.pickedIdx),
      });
    }
  };

  const recoveredRef = useRef(false);
  useEffect(() => {
    if (
      mode !== "daily" ||
      !deck.length ||
      !isDone ||
      todayResult ||
      recoveredRef.current ||
      dailyAnswers.length < deck.length
    ) {
      return;
    }
    recoveredRef.current = true;
    const score = dailyAnswers.reduce((s, x) => s + (Number(x.pts) || 0), 0);
    const exact = dailyAnswers.filter((x) => x.ok).length;
    onCompleteDaily?.("blind3v", {
      won: score >= 60,
      score,
      hits: exact,
      summary: `${score}/100 (${exact}/5 3v)`,
      answers: dailyAnswers,
      picks: dailyAnswers.map((x) => x.pickedIdx),
    });
  }, [mode, deck.length, isDone, todayResult, dailyAnswers, onCompleteDaily]);

  const handleShare = async () => {
    const num = getPuzzleNumber(dateKey);
    const emojis = activeAnswers
      .map((a) => (a.pts === 20 || a.ok ? "🏅" : a.pts === 10 ? "🟨" : "⬛"))
      .join("");
    const text = `⚖️ Who Polled the 3? #${num} (${currentSeat}) — ${totalPts}/100\n${emojis}\nPlay: ${getArcadeShareUrl()}`;
    await shareResult(text, {
      gameId: "blind3v",
      score: todayResult?.score,
      from: currentSeat,
      onToast,
      copiedMsg: "Copied 'Who Polled the 3?' result for WhatsApp!",
    });
  };

  const startPractice = () => {
    if (!vaultUnlocked) {
      onRequireVault?.("practice");
      return;
    }
    hapticTap(6);
    setPracticeSeed((s) => s + Math.floor(Math.random() * 999 + 1));
    setPracticeAnswers([]);
    setStepReveal(null);
    setMode("practice");
  };

  if (!roundsPool || !deck.length) {
    return (
      <div className="card" style={{ padding: 18 }}>
        <span className="sub">Loading anonymised 3-vote showdowns...</span>
      </div>
    );
  }

  const displayIdx = stepReveal ? stepReveal.idx : Math.min(curIdx, deck.length - 1);
  const activeRound = deck[displayIdx];

  return (
    <div className="arc-game-wrap">
      <div className="arc-game-head card">
        <div>
          <div className="arc-kicker">
            OFFICIAL 3-VOTE READ ·{" "}
            {mode === "daily" ? `DAILY #${getPuzzleNumber(dateKey)}` : "PRACTICE"}
          </div>
          <h3 style={{ margin: "2px 0 4px" }}>⚖️ Who Polled the 3?</h3>
          <p className="sub" style={{ margin: 0, fontSize: 12.5 }}>
            5 real matches, 3 anonymised stat lines each (with margin, marks &amp; contested ball). <strong>20 pts</strong> for 3v · <strong>10 pts</strong> for 2v runner-up!
          </p>
        </div>
        <div className="bar-group">
          <div className="seg">
            <button
              type="button"
              className={mode === "daily" ? "active" : ""}
              onClick={() => {
                setStepReveal(null);
                setMode("daily");
              }}
            >
              Daily
            </button>
            <button
              type="button"
              className={mode === "practice" ? "active" : ""}
              onClick={startPractice}
            >
              {vaultUnlocked ? "Practice" : "Practice ☕"}
            </button>
          </div>
          <span className="pill p-ok">{totalPts} pts</span>
        </div>
      </div>

      {/* Round Progress */}
      <div className="hl-dots">
        {deck.map((_, i) => {
          const ans = activeAnswers[i];
          const isCur = !isDone && i === displayIdx;
          const cls = ans
            ? ans.pts === 20 || ans.ok
              ? "is-ok"
              : ans.pts === 10
              ? "is-close"
              : "is-bad"
            : isCur
            ? "is-cur"
            : "";
          return (
            <span key={i} className={`hl-dot ${cls}`}>
              {ans ? (ans.pts === 20 || ans.ok ? "3" : ans.pts === 10 ? "2" : "✕") : i + 1}
            </span>
          );
        })}
      </div>

      {/* Active 3-Line Card */}
      {!isDone && activeRound && (
        <div className="card hl-stage">
          <div className="pm-sec-head" style={{ marginBottom: 12 }}>
            <div>
              <span className="arc-kicker">
                MATCH {displayIdx + 1} OF {deck.length}
              </span>
              <h4 style={{ margin: "2px 0 0", fontSize: 16 }}>
                {stepReveal
                  ? `${activeRound[0]} ${activeRound[1]} · ${activeRound[2]} (${
                      stepReveal.pts === 20
                        ? "Nailed 3v! +20"
                        : stepReveal.pts === 10
                        ? "Close — 2v runner-up! +10"
                        : "0v decoy"
                    })`
                  : "Which of these 3 stat lines won the official 3 Brownlow votes?"}
              </h4>
            </div>
            {stepReveal && (
              <button
                type="button"
                className="btn btn-p btn-sm"
                onClick={handleNext}
              >
                {displayIdx + 1 < deck.length ? "Next Match →" : "See Final Score →"}
              </button>
            )}
          </div>

          <div className="b3v-grid b3v-grid-3">
            {activeRound[3].map((opt, idx) => {
              const [pName, club, marginTag, di, ki, hb, mk, gl, bh, tk, cl, cp, ho, bv] = opt;
              const isRevealed = Boolean(stepReveal);
              const isWinner = bv === 3;
              const isRunnerUp = bv === 2;
              const isPicked = stepReveal?.pickedIdx === idx;
              const cardCls = isRevealed
                ? isWinner
                  ? "is-win"
                  : isPicked && isRunnerUp
                  ? "is-close"
                  : isPicked
                  ? "is-lose"
                  : ""
                : "";
              const isWinTag = String(marginTag).startsWith("W");
              const isLossTag = String(marginTag).startsWith("L");

              return (
                <button
                  key={idx}
                  type="button"
                  className={`b3v-card ${cardCls}`}
                  disabled={isRevealed}
                  onClick={() => handleChoose(idx)}
                >
                  <div className="b3v-top">
                    {isRevealed ? (
                      <span className="b3v-who">
                        <ClubBadge code={club} showCode={false} />
                        <strong>{shortPlayerName(pName)}</strong>
                      </span>
                    ) : (
                      <strong>{LABELS[idx]}</strong>
                    )}
                    <div className="bar-group" style={{ gap: 5 }}>
                      <span
                        className={`pill ${
                          isWinTag ? "p-ok" : isLossTag ? "p-err" : "p-info"
                        }`}
                        style={{ fontSize: 10.5, padding: "1px 6px" }}
                      >
                        {marginTag}
                      </span>
                      {isRevealed && (
                        <span
                          className={`rv-pts ${
                            bv > 0 ? `rv-${bv}` : "b3v-zero"
                          }`}
                        >
                          {bv}v
                        </span>
                      )}
                    </div>
                  </div>
                  <div className="b3v-stats">
                    <span>
                      <strong>{di}</strong> DI <small>({ki}K {hb}H)</small>
                    </span>
                    <span>
                      <strong>
                        {gl}.{bh}
                      </strong>{" "}
                      G.B
                    </span>
                    <span>
                      <strong>{cp}</strong> CP
                    </span>
                    <span>
                      <strong>{cl}</strong> CL
                    </span>
                    <span>
                      <strong>{tk}</strong> TK
                    </span>
                    <span>
                      <strong>{mk}</strong> MK
                    </span>
                    {ho >= 15 && (
                      <span>
                        <strong>{ho}</strong> HO
                      </span>
                    )}
                  </div>
                  {isRevealed &&
                    mode === "daily" &&
                    crowdPickStats.byRound[displayIdx]?.total > 0 && (
                      <div className="arc-b3v-pct-bar">
                        <span>
                          {crowdPickStats.byRound[displayIdx].pcts[String(idx)]}%
                          chose this
                        </span>
                      </div>
                    )}
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Final Results */}
      {isDone && (
        <>
          <div className={`card arc-result-card ${totalPts >= 60 ? "is-won" : "is-lost"}`}>
            <div className="arc-res-top">
              <div>
                <div className="arc-kicker">
                  {totalPts === 100
                    ? "PERFECT 100/100 UMPIRE VISION!"
                    : totalPts >= 60
                    ? "SOLID STAT READING!"
                    : "UMPIRES KEPT YOU GUESSING"}
                </div>
                <strong style={{ fontSize: 18 }}>
                  {totalPts}/100 pts · {exactCount}/{deck.length} Exact 3-Vote Picks
                </strong>
              </div>
              <div className="bar-group">
                {mode === "daily" && (
                  <button type="button" className="btn btn-p btn-sm" onClick={handleShare}>
                    &#128203; Share Result
                  </button>
                )}
                <button type="button" className="btn btn-sm" onClick={startPractice}>
                  Play 5 More &rarr;
                </button>
              </div>
            </div>

          </div>

          <div className="card arc-board-card">
            <div className="arc-crowd-head" style={{ marginBottom: 8 }}>
              <strong style={{ fontSize: 13.5 }}>
                Today&apos;s 5 Official 3-Vote Winners
              </strong>
              {mode === "daily" && crowdPickStats.sampleSize > 0 && (
                <span className="sub">
                  Crowd picks ({crowdPickStats.sampleSize} player
                  {crowdPickStats.sampleSize === 1 ? "" : "s"})
                </span>
              )}
            </div>
            <div className="t10-list">
              {deck.map((rd, i) => {
                const ans = activeAnswers[i];
                const winner = rd[3].find((o) => o[13] === 3);
                if (!winner) return null;
                const badge = ans?.pts === 20 || ans?.ok ? "✓ +20" : ans?.pts === 10 ? "~ +10" : "✕ 0";
                const rdCrowd =
                  mode === "daily" ? crowdPickStats.byRound[i] : null;
                return (
                  <div
                    key={i}
                    className={`hl-recap-row ${
                      ans?.pts === 20 || ans?.ok ? "is-found" : "is-missed"
                    }`}
                  >
                    <span className="sub" style={{ fontSize: 11, fontWeight: 700 }}>
                      {badge} · {rd[0]} {rd[1]} ({rd[2]})
                    </span>
                    <div
                      style={{
                        display: "inline-flex",
                        alignItems: "center",
                        gap: 6,
                        fontSize: 13,
                        flexWrap: "wrap",
                      }}
                    >
                      <span className="rv-pts rv-3">3</span>
                      <ClubBadge code={winner[1]} showCode={false} />
                      {onOpenPlayer ? (
                        <button
                          type="button"
                          className="club-link-btn"
                          onClick={() => onOpenPlayer(winner[0])}
                        >
                          <strong>{winner[0]}</strong>
                        </button>
                      ) : (
                        <strong>{winner[0]}</strong>
                      )}
                      <span className="sub" style={{ fontSize: 11.5 }}>
                        ({winner[2]} · {winner[3]}D · {winner[7]}.{winner[8]} · {winner[11]}CP · {winner[10]}CL)
                      </span>
                    </div>
                    {rdCrowd && rdCrowd.total > 0 && (
                      <div className="arc-b3v-recap-opts">
                        {rd[3].map((opt, oIdx) => {
                          const optPct = rdCrowd.pcts[String(oIdx)] ?? 0;
                          const isOptWinner = opt[13] === 3;
                          const isMyOpt = ans?.pickedIdx === oIdx;
                          return (
                            <span
                              key={oIdx}
                              className={`arc-b3v-opt-chip ${
                                isOptWinner ? "is-win" : ""
                              } ${isMyOpt ? "is-mine" : ""}`}
                            >
                              <span>
                                {shortPlayerName(opt[0])} ({opt[13]}v)
                              </span>
                              <strong>{optPct}%</strong>
                            </span>
                          );
                        })}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </>
      )}
    </div>
  );
}
