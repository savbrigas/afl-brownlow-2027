import { useEffect, useMemo, useState } from "react";
import {
  getPuzzleNumber,
  readArcadeDraft,
  saveArcadeDraft,
  seededRandom,
} from "../../lib/arcadeEngine";
import { shortPlayerName } from "../../lib/format";
import { getArcadeShareUrl } from "../../lib/arcadeService";
import { hapticTap } from "../../lib/haptics";
import { ClubBadge } from "../ClubBadge";

const ROUND_COUNT = 5;
const LABELS = ["Player A", "Player B", "Player C", "Player D"];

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
  dateKey,
  todayResult,
  crewTodayMap = {},
  onCompleteDaily,
  onOpenPlayer,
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
  const [stepReveal, setStepReveal] = useState(null); // { idx, pickedIdx, ok }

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
      mode === "daily" ? `${dateKey}::blind3v_v1` : `prac::b3v::${practiceSeed}`
    );
    const copy = [...roundsPool];
    const picked = [];
    while (picked.length < Math.min(ROUND_COUNT, copy.length)) {
      const idx = Math.floor(rng() * copy.length);
      picked.push(copy.splice(idx, 1)[0]);
    }
    return picked;
  }, [roundsPool, mode, dateKey, practiceSeed]);

  const activeAnswers = mode === "daily" ? dailyAnswers : practiceAnswers;
  const curIdx = activeAnswers.length;
  const isDone =
    (deck.length > 0 && curIdx >= deck.length && !stepReveal) ||
    (mode === "daily" && Boolean(todayResult));

  const correctCount = activeAnswers.filter((a) => a.ok).length;

  const handleChoose = (optIdx) => {
    if (isDone || stepReveal || !deck[curIdx]) return;
    const opts = deck[curIdx][3];
    const chosen = opts[optIdx];
    const ok = chosen[11] === 3;
    hapticTap(ok ? [8, 18, 10] : 14);
    setStepReveal({ idx: curIdx, pickedIdx: optIdx, ok });
  };

  const handleNext = () => {
    if (!stepReveal) return;
    hapticTap(6);
    const next = [...activeAnswers, { pickedIdx: stepReveal.pickedIdx, ok: stepReveal.ok }];
    setStepReveal(null);

    if (mode === "practice") {
      setPracticeAnswers(next);
      return;
    }

    setDailyAnswers(next);
    saveArcadeDraft(currentSeat, "blind3v", dateKey, { answers: next });

    if (next.length >= deck.length) {
      const hits = next.filter((x) => x.ok).length;
      const score = hits * 20;
      onCompleteDaily?.("blind3v", {
        won: hits >= 3,
        score,
        hits,
        summary: `${hits}/${deck.length}`,
        answers: next,
      });
    }
  };

  const handleShare = async () => {
    const num = getPuzzleNumber(dateKey);
    const emojis = activeAnswers.map((a) => (a.ok ? "🏅" : "⬛")).join("");
    const text = `⚖️ Who Polled the 3? #${num} (${currentSeat}) — ${correctCount}/${deck.length}\n${emojis}\nPlay: ${getArcadeShareUrl()}`;
    try {
      await navigator.clipboard.writeText(text);
      onToast?.("Copied 'Who Polled the 3?' result for WhatsApp!");
    } catch {
      onToast?.("Could not access clipboard");
    }
  };

  const startPractice = () => {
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
            GAME 8 · PURE OFFICIAL 3-VOTE READ ·{" "}
            {mode === "daily" ? `DAILY #${getPuzzleNumber(dateKey)}` : "PRACTICE"}
          </div>
          <h3 style={{ margin: "2px 0 4px" }}>⚖️ Who Polled the 3?</h3>
          <p className="sub" style={{ margin: 0, fontSize: 12.5 }}>
            5 real AFL matches, 4 anonymised stat lines each (no names, no clubs). Pick who won the official 3 Brownlow votes.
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
              Practice
            </button>
          </div>
          <span className="pill p-ok">
            {correctCount}/{deck.length}
          </span>
        </div>
      </div>

      {/* Round Progress */}
      <div className="hl-dots">
        {deck.map((_, i) => {
          const ans = activeAnswers[i];
          const isCur = !isDone && i === displayIdx;
          return (
            <span
              key={i}
              className={`hl-dot ${
                ans ? (ans.ok ? "is-ok" : "is-bad") : isCur ? "is-cur" : ""
              }`}
            >
              {ans ? (ans.ok ? "✓" : "✕") : i + 1}
            </span>
          );
        })}
      </div>

      {/* Active 4-Line Card */}
      {!isDone && activeRound && (
        <div className="card hl-stage">
          <div className="pm-sec-head" style={{ marginBottom: 12 }}>
            <div>
              <span className="arc-kicker">
                MATCH {displayIdx + 1} OF {deck.length}
              </span>
              <h4 style={{ margin: "2px 0 0", fontSize: 16 }}>
                {stepReveal
                  ? `${activeRound[0]} ${activeRound[1]} · ${activeRound[2]}`
                  : "Which stat line won the official 3 Brownlow votes?"}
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

          <div className="b3v-grid">
            {activeRound[3].map((opt, idx) => {
              const [pName, club, resTag, di, ki, hb, gl, bh, tk, cl, ho, bv] = opt;
              const isRevealed = Boolean(stepReveal);
              const isWinner = bv === 3;
              const isPicked = stepReveal?.pickedIdx === idx;
              const cardCls = isRevealed
                ? isWinner
                  ? "is-win"
                  : isPicked
                  ? "is-lose"
                  : ""
                : "";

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
                          resTag === "W"
                            ? "p-ok"
                            : resTag === "L"
                            ? "p-err"
                            : "p-info"
                        }`}
                        style={{ fontSize: 10.5, padding: "1px 6px" }}
                      >
                        {resTag === "W" ? "WIN" : resTag === "L" ? "LOSS" : "DRAW"}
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
                      <strong>{cl}</strong> CL
                    </span>
                    <span>
                      <strong>{tk}</strong> TK
                    </span>
                    {ho >= 15 && (
                      <span>
                        <strong>{ho}</strong> HO
                      </span>
                    )}
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Final Results */}
      {isDone && (
        <>
          <div className={`card arc-result-card ${correctCount >= 3 ? "is-won" : "is-lost"}`}>
            <div className="arc-res-top">
              <div>
                <div className="arc-kicker">
                  {correctCount === deck.length
                    ? "5/5 PURE UMPIRE VISION!"
                    : correctCount >= 3
                    ? "SOLID STAT READING!"
                    : "UMPIRES KEPT YOU GUESSING"}
                </div>
                <strong style={{ fontSize: 18 }}>
                  {correctCount}/{deck.length} Correct · {correctCount * 20}/100 pts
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

            {mode === "daily" && Object.keys(crewTodayMap).length > 0 && (
              <div className="arc-crew-strip">
                <span className="sub" style={{ fontSize: 11.5, fontWeight: 700 }}>
                  Today&apos;s Crew:
                </span>
                {Object.entries(crewTodayMap).map(([seat, r]) => (
                  <span
                    key={seat}
                    className={`pill ${r.won ? "p-ok" : "p-warn"}`}
                    style={{ fontSize: 11 }}
                  >
                    {seat}: {r.summary} ({r.score}pts)
                  </span>
                ))}
              </div>
            )}
          </div>

          <div className="card arc-board-card">
            <strong style={{ display: "block", marginBottom: 8, fontSize: 13.5 }}>
              Today&apos;s 5 Official 3-Vote Winners
            </strong>
            <div className="t10-list">
              {deck.map((rd, i) => {
                const ans = activeAnswers[i];
                const winner = rd[3].find((o) => o[11] === 3);
                if (!winner) return null;
                return (
                  <div
                    key={i}
                    className={`hl-recap-row ${ans?.ok ? "is-found" : "is-missed"}`}
                  >
                    <span className="sub" style={{ fontSize: 11, fontWeight: 700 }}>
                      {ans?.ok ? "✓" : "✕"} {rd[0]} {rd[1]} ({rd[2]})
                    </span>
                    <button
                      type="button"
                      className="club-link-btn"
                      style={{
                        display: "inline-flex",
                        alignItems: "center",
                        gap: 6,
                        fontSize: 13,
                      }}
                      onClick={() => onOpenPlayer?.(winner[0])}
                    >
                      <span className="rv-pts rv-3">3</span>
                      <ClubBadge code={winner[1]} showCode={false} />
                      <strong>{winner[0]}</strong>
                      <span className="sub" style={{ fontSize: 11.5 }}>
                        ({winner[3]}D · {winner[6]}.{winner[7]} · {winner[9]}CL · {winner[8]}T)
                      </span>
                    </button>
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
