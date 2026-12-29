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
import { getArcadeShareUrl } from "../../lib/arcadeService";
import { shareResult } from "../../lib/arcadeShare";
import { hapticTap } from "../../lib/haptics";
import { ClubBadge } from "../ClubBadge";
import { FreeKickPrompt } from "./FreeKickPrompt";

const ROUND_COUNT = 10;

let cachedAflCards = null;
let aflPromise = null;
function loadAflHigherLower() {
  if (cachedAflCards) return Promise.resolve(cachedAflCards);
  if (!aflPromise) {
    aflPromise = import("../../data/arcadeHigherLowerData").then((m) => {
      cachedAflCards = m.HIGHER_LOWER_CARDS || [];
      return cachedAflCards;
    });
  }
  return aflPromise;
}

export function HigherLowerGame({
  gameId = "higherlower",
  gameNum = 4,
  title = "AFL Higher or Lower",
  icon = "📈",
  subtitle = "10 rapid-fire AFL stat head-to-heads — tap who has the higher real number.",
  seedSalt = "hl_v1",
  loadCards = loadAflHigherLower,
  currentSeat,
  currentPlayerId = "",
  dateKey,
  todayResult,
  todayCrowdRows = [],
  onCompleteDaily,
  vaultUnlocked = true,
  onRequireVault,
  freeKickAvailable = false,
  onUseFreeKick,
  onToast,
}) {
  const [cards, setCards] = useState(null);
  const [mode, setMode] = useState("daily");
  const [practiceSeed, setPracticeSeed] = useState(1);
  const [pendingMulligan, setPendingMulligan] = useState(false);

  const [dailyAnswers, setDailyAnswers] = useState(() => {
    if (Array.isArray(todayResult?.answers)) return todayResult.answers;
    const draft = readArcadeDraft(currentSeat, gameId, dateKey);
    return Array.isArray(draft?.answers) ? draft.answers : [];
  });
  const [usedFreeKick, setUsedFreeKick] = useState(() => {
    if (todayResult?.usedFreeKick) return true;
    const draft = readArcadeDraft(currentSeat, gameId, dateKey);
    return Boolean(draft?.usedFreeKick);
  });
  const [practiceAnswers, setPracticeAnswers] = useState([]);
  const [revealPause, setRevealPause] = useState(null); // { idx, pickedSide, correct }

  useEffect(() => {
    let active = true;
    loadCards().then((list) => {
      if (active) setCards(list || []);
    });
    return () => {
      active = false;
    };
  }, [loadCards]);

  const deck = useMemo(() => {
    if (!cards?.length) return [];
    const rng = seededRandom(
      mode === "daily" ? `${dateKey}::${seedSalt}` : `prac::${seedSalt}::${practiceSeed}`
    );
    const pool = [...cards];
    const picked = [];
    while (picked.length < Math.min(ROUND_COUNT, pool.length)) {
      const idx = Math.floor(rng() * pool.length);
      picked.push(pool.splice(idx, 1)[0]);
    }
    return picked;
  }, [cards, mode, dateKey, seedSalt, practiceSeed]);

  const activeAnswers = useMemo(() => {
    if (mode !== "daily") return practiceAnswers;
    if (dailyAnswers.length > 0) return dailyAnswers;
    if (Array.isArray(todayResult?.picks) && deck.length > 0) {
      return deck.map((card, i) => {
        const side = todayResult.picks[i];
        const winner = card[2][3] >= card[3][3] ? "A" : "B";
        return { side, ok: side === winner };
      });
    }
    return dailyAnswers;
  }, [mode, practiceAnswers, dailyAnswers, todayResult, deck]);

  const curIdx = activeAnswers.length;
  const isDone =
    !pendingMulligan &&
    ((deck.length > 0 && curIdx >= deck.length) ||
      (mode === "daily" && Boolean(todayResult)));

  const correctCount = activeAnswers.filter((a) => a.ok).length;

  const crowdPickStats = useMemo(() => {
    if (mode !== "daily" || !deck.length) {
      return { sampleSize: 0, byRound: [] };
    }
    const selfPicks =
      Array.isArray(todayResult?.picks) && todayResult.picks.length >= deck.length
        ? todayResult.picks
        : activeAnswers.length >= deck.length
          ? activeAnswers.map((a) => a.side)
          : null;
    const merged = selfPicks
      ? mergeCrowdRowsWithSelf(todayCrowdRows, currentPlayerId, {
          picks: selfPicks,
        })
      : todayCrowdRows;
    return calcPickOptionStats(merged, deck.length, ["A", "B"]);
  }, [mode, deck.length, todayResult, activeAnswers, todayCrowdRows, currentPlayerId]);

  const finalizeHigherLower = (answersArr, fkUsed) => {
    const hits = answersArr.filter((x) => x.ok).length;
    const score = Math.round((hits / Math.max(1, deck.length)) * 100);
    const baseSummary = `${hits}/${deck.length}`;
    onCompleteDaily?.(gameId, {
      won: hits >= 6,
      score,
      hits,
      summary: fkUsed ? `${baseSummary} ❤️` : baseSummary,
      usedFreeKick: Boolean(fkUsed),
      answers: answersArr,
      picks: answersArr.map((x) => x.side),
    });
  };

  const handlePick = (side) => {
    if (isDone || pendingMulligan || revealPause || !deck[curIdx]) return;
    const card = deck[curIdx];
    const [, , optA, optB] = card;
    const winner = optA[3] >= optB[3] ? "A" : "B";
    const ok = side === winner;
    hapticTap(ok ? [8, 16, 10] : 14);

    setRevealPause({ idx: curIdx, pickedSide: side, ok });

    window.setTimeout(() => {
      const next = [...activeAnswers, { side, ok }];
      setRevealPause(null);
      if (mode === "practice") {
        setPracticeAnswers(next);
        return;
      }
      setDailyAnswers(next);
      saveArcadeDraft(currentSeat, gameId, dateKey, {
        answers: next,
        usedFreeKick,
      });

      if (next.length >= deck.length) {
        const hits = next.filter((x) => x.ok).length;
        if (
          hits < deck.length &&
          freeKickAvailable &&
          !usedFreeKick &&
          !todayResult
        ) {
          setPendingMulligan(true);
        } else {
          finalizeHigherLower(next, usedFreeKick);
        }
      }
    }, 950);
  };

  const handleAcceptMulligan = () => {
    onUseFreeKick?.(gameId);
    const next = dailyAnswers.map((a) => ({ ...a }));
    const wrongIdx = next.findLastIndex((a) => !a.ok);
    if (wrongIdx >= 0 && deck[wrongIdx]) {
      const winner = deck[wrongIdx][2][3] >= deck[wrongIdx][3][3] ? "A" : "B";
      next[wrongIdx] = { side: winner, ok: true, mulligan: true };
    }
    setUsedFreeKick(true);
    setDailyAnswers(next);
    saveArcadeDraft(currentSeat, gameId, dateKey, {
      answers: next,
      usedFreeKick: true,
    });
    setPendingMulligan(false);
    onToast?.("❤️ Free Kick Mulligan applied! +10 pts added.");
    finalizeHigherLower(next, true);
  };

  const handleDeclineMulligan = () => {
    setPendingMulligan(false);
    finalizeHigherLower(dailyAnswers, usedFreeKick);
  };

  const recoveredRef = useRef(false);
  useEffect(() => {
    if (
      mode !== "daily" ||
      !deck.length ||
      !isDone ||
      pendingMulligan ||
      todayResult ||
      recoveredRef.current ||
      dailyAnswers.length < deck.length
    ) {
      return;
    }
    recoveredRef.current = true;
    const hits = dailyAnswers.filter((x) => x.ok).length;
    const score = Math.round((hits / Math.max(1, deck.length)) * 100);
    const baseSummary = `${hits}/${deck.length}`;
    onCompleteDaily?.(gameId, {
      won: hits >= 6,
      score,
      hits,
      summary: usedFreeKick ? `${baseSummary} ❤️` : baseSummary,
      usedFreeKick: Boolean(usedFreeKick),
      answers: dailyAnswers,
      picks: dailyAnswers.map((x) => x.side),
    });
  }, [mode, deck.length, isDone, pendingMulligan, todayResult, dailyAnswers, usedFreeKick, gameId, onCompleteDaily]);

  const handleShare = async () => {
    const num = getPuzzleNumber(dateKey);
    const emojis = activeAnswers.map((a) => (a.ok ? "🟩" : "🟥")).join("");
    const heart = usedFreeKick ? " ❤️" : "";
    const text = `${icon} ${title} #${num} (${currentSeat}) — ${correctCount}/${deck.length}${heart}\n${emojis}\nPlay: ${getArcadeShareUrl()}`;
    await shareResult(text, {
      gameId: gameId,
      score: todayResult?.score,
      from: currentSeat,
      onToast,
      copiedMsg: `Copied ${title} result for WhatsApp!`,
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
    setRevealPause(null);
    setMode("practice");
  };

  if (!cards || !deck.length) {
    return (
      <div className="card" style={{ padding: 18 }}>
        <span className="sub">Loading {title} matchups...</span>
      </div>
    );
  }

  const displayIdx = revealPause ? revealPause.idx : Math.min(curIdx, deck.length - 1);
  const activeCard = deck[displayIdx];

  return (
    <div className="arc-game-wrap">
      <div className="arc-game-head card">
        <div>
          <div className="arc-kicker">
            GAME {gameNum} ·{" "}
            {mode === "daily" ? `DAILY #${getPuzzleNumber(dateKey)}` : "PRACTICE"}
          </div>
          <h3 style={{ margin: "2px 0 4px" }}>
            {icon} {title}
          </h3>
          <p className="sub" style={{ margin: 0, fontSize: 12.5 }}>
            {subtitle}
          </p>
        </div>
        <div className="bar-group">
          <div className="seg">
            <button
              type="button"
              className={mode === "daily" ? "active" : ""}
              onClick={() => {
                setRevealPause(null);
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
          <span className="pill p-ok">
            {correctCount}/{deck.length}
          </span>
        </div>
      </div>

      {/* Progress Dots */}
      <div className="hl-dots" aria-label="Round progress">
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

      {/* Daily Free Kick 1-Wrong-Answer Mulligan Prompt */}
      {pendingMulligan && (
        <FreeKickPrompt
          title={`Finished ${correctCount}/${deck.length}!`}
          description={`Use today's 1× Daily Free Kick for a 1-wrong-answer Mulligan to boost your score to ${Math.min(deck.length, correctCount + 1)}/${deck.length} (+10 pts)?`}
          acceptLabel="❤️ Apply Mulligan (+10)"
          declineLabel={`Keep ${correctCount}/${deck.length}`}
          onAccept={handleAcceptMulligan}
          onDecline={handleDeclineMulligan}
        />
      )}

      {/* Active Matchup Card */}
      {!isDone && !pendingMulligan && activeCard && (
        <div className="card hl-stage">
          <div className="hl-prompt-bar">
            <span className="arc-kicker">
              ROUND {displayIdx + 1} OF {deck.length}
            </span>
            <h4 className="hl-prompt-title">{activeCard[0]}?</h4>
          </div>

          <div className="hl-vs-grid">
            {[
              { side: "A", data: activeCard[2], otherVal: activeCard[3][3] },
              { side: "B", data: activeCard[3], otherVal: activeCard[2][3] },
            ].map(({ side, data: opt, otherVal }) => {
              const showVals = Boolean(revealPause);
              const isWinner = opt[3] >= otherVal;
              const isPicked = revealPause?.pickedSide === side;
              const cls = showVals
                ? isWinner
                  ? "is-win"
                  : isPicked
                  ? "is-lose"
                  : ""
                : "";
              return (
                <button
                  key={side}
                  type="button"
                  className={`hl-choice-btn ${cls}`}
                  disabled={Boolean(revealPause)}
                  onClick={() => handlePick(side)}
                >
                  <div className="hl-choice-top">
                    {opt[1] && <ClubBadge code={opt[1]} size="lg" showCode={false} />}
                    <span className="hl-choice-club">{opt[1]}</span>
                  </div>
                  <strong className="hl-choice-name">{opt[0]}</strong>
                  <span className="sub" style={{ fontSize: 12 }}>
                    {opt[2]}
                  </span>
                  {showVals ? (
                    <div className="hl-reveal-val">
                      <strong>{opt[3].toLocaleString()}</strong>{" "}
                      <span>{activeCard[1]}</span>
                      {mode === "daily" &&
                        crowdPickStats.byRound[displayIdx]?.total > 0 && (
                          <div className="arc-hl-crowd-sub">
                            {crowdPickStats.byRound[displayIdx].pcts[side]}%
                            picked this
                          </div>
                        )}
                    </div>
                  ) : (
                    <span className="hl-tap-hint">Tap if Higher &uarr;</span>
                  )}
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Done Summary + Full Recap */}
      {isDone && (
        <>
          <div className={`card arc-result-card ${correctCount >= 6 ? "is-won" : "is-lost"}`}>
            <div className="arc-res-top">
              <div>
                <div className="arc-kicker">
                  {correctCount === deck.length
                    ? "PERFECT 10/10!"
                    : correctCount >= 7
                    ? "SHARP STAT EYE!"
                    : correctCount >= 6
                    ? "PASS MARK!"
                    : "TOUGH DECK TODAY"}
                </div>
                <strong style={{ fontSize: 18 }}>
                  {correctCount} / {deck.length} Correct ·{" "}
                  {Math.round((correctCount / Math.max(1, deck.length)) * 100)} pts
                </strong>
              </div>
              <div className="bar-group">
                {mode === "daily" && (
                  <button type="button" className="btn btn-p btn-sm" onClick={handleShare}>
                    &#128203; Share Result
                  </button>
                )}
                <button type="button" className="btn btn-sm" onClick={startPractice}>
                  Play 10 More &rarr;
                </button>
              </div>
            </div>

          </div>

          <div className="card arc-board-card">
            <div className="arc-crowd-head" style={{ marginBottom: 8 }}>
              <strong style={{ fontSize: 13.5 }}>
                Today&apos;s 10 Matchups Recap
              </strong>
              {mode === "daily" && crowdPickStats.sampleSize > 0 && (
                <span className="sub">
                  Crowd picks ({crowdPickStats.sampleSize} player
                  {crowdPickStats.sampleSize === 1 ? "" : "s"})
                </span>
              )}
            </div>
            <div className="t10-list">
              {deck.map((card, i) => {
                const ans = activeAnswers[i];
                const [pr, unit, a, b] = card;
                const rdCrowd =
                  mode === "daily" ? crowdPickStats.byRound[i] : null;
                const aWins = a[3] >= b[3];
                const rightPct =
                  rdCrowd && rdCrowd.total > 0
                    ? rdCrowd.pcts[aWins ? "A" : "B"]
                    : null;
                return (
                  <div
                    key={i}
                    className={`hl-recap-row ${ans?.ok ? "is-found" : "is-missed"}`}
                  >
                    <div className="arc-hl-recap-top">
                      <span className="sub" style={{ fontSize: 11, fontWeight: 800 }}>
                        {ans?.ok ? "✓" : "✕"} {pr}
                      </span>
                      {rightPct !== null && (
                        <span className="arc-slot-pct">
                          {rightPct}% right
                        </span>
                      )}
                    </div>
                    <div className="hl-recap-pair">
                      <span className={aWins ? "is-hi" : ""}>
                        {a[0]} <strong>{a[3].toLocaleString()}</strong>
                        {rdCrowd && rdCrowd.total > 0 && (
                          <span className="arc-opt-pct">
                            ({rdCrowd.pcts.A}%)
                          </span>
                        )}
                      </span>
                      <span className="sub">vs</span>
                      <span className={!aWins ? "is-hi" : ""}>
                        {b[0]} <strong>{b[3].toLocaleString()}</strong> {unit}
                        {rdCrowd && rdCrowd.total > 0 && (
                          <span className="arc-opt-pct">
                            ({rdCrowd.pcts.B}%)
                          </span>
                        )}
                      </span>
                    </div>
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
