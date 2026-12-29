import { useEffect, useMemo, useRef, useState } from "react";
import { shareResult } from "../../lib/arcadeShare";
import { LADDER_PUZZLES } from "../../data/arcadeStatLadderData";
import {
  calcHitMaskStats,
  mergeCrowdRowsWithSelf,
} from "../../lib/arcadeCrowdStats";
import {
  getPuzzleNumber,
  readArcadeDraft,
  saveArcadeDraft,
  seededIndex,
  seededRandom,
} from "../../lib/arcadeEngine";
import { hapticTap } from "../../lib/haptics";
import { ClubBadge } from "../ClubBadge";
import { FreeKickPrompt } from "./FreeKickPrompt";

const LADDER_SIZE = 6;
const MAX_TRIES = 3;
const PEEK_PENALTY = 15;
const SLOTS = [0, 1, 2, 3, 4, 5];

function buildInitialOrder(seedKey) {
  const rng = seededRandom(`${seedKey}::shuffle_v2`);
  const arr = [...SLOTS];
  for (let i = arr.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rng() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  if (arr.every((v, idx) => v === idx)) {
    [arr[0], arr[5]] = [arr[5], arr[0]];
    [arr[1], arr[4]] = [arr[4], arr[1]];
  }
  return arr;
}

// Wordle-pure feedback: exact / within-1 / 2+ away — NO up/down direction arrows!
function evaluateOrder(order) {
  return order.map((trueRank, slotIdx) => {
    const diff = Math.abs(trueRank - slotIdx);
    if (diff === 0) return { status: "exact" };
    return { status: diff === 1 ? "close" : "far" };
  });
}

function emojiForRow(evalRow) {
  return evalRow
    .map((e) => (e.status === "exact" ? "🟩" : e.status === "close" ? "🟨" : "⬜"))
    .join("");
}

function calcLadderScore(isWin, tryCount, greens, usedPeek) {
  const base = isWin
    ? tryCount === 1
      ? 100
      : tryCount === 2
        ? 80
        : 60
    : Math.min(50, greens * 10);
  return Math.max(0, base - (usedPeek ? PEEK_PENALTY : 0));
}

function formatStatVal(val) {
  if (typeof val === "number" && !Number.isInteger(val)) {
    return val.toFixed(val < 10 ? 2 : 1).replace(/\.00$/, "");
  }
  return Number(val || 0).toLocaleString();
}

export function StatLadderGame({
  currentSeat,
  currentPlayerId = "",
  dateKey,
  todayResult,
  todayCrowdRows = [],
  onCompleteDaily,
  onOpenPlayer,
  vaultUnlocked = true,
  onRequireVault,
  freeKickAvailable = false,
  onUseFreeKick,
  onToast,
}) {
  const [practiceOffset, setPracticeOffset] = useState(0);
  const isPractice = practiceOffset > 0;
  const puzzleNum = getPuzzleNumber(dateKey);

  const puzzleIdx = useMemo(() => {
    const base = seededIndex(dateKey, "statladder_v2", LADDER_PUZZLES.length);
    return (base + practiceOffset) % LADDER_PUZZLES.length;
  }, [dateKey, practiceOffset]);

  const puzzle = LADDER_PUZZLES[puzzleIdx];
  const seedId = isPractice ? `prac_${practiceOffset}_${puzzleIdx}` : dateKey;

  const [order, setOrder] = useState(() => {
    const draft = readArcadeDraft(currentSeat, "statladder", dateKey);
    if (Array.isArray(draft?.order) && draft.order.length === LADDER_SIZE) {
      return draft.order;
    }
    return buildInitialOrder(dateKey);
  });
  const [attempts, setAttempts] = useState(() => {
    const draft = readArcadeDraft(currentSeat, "statladder", dateKey);
    if (Array.isArray(draft?.order) && draft.order.length !== LADDER_SIZE) {
      return [];
    }
    return Array.isArray(draft?.attempts) ? draft.attempts : [];
  });
  const [peekedRank, setPeekedRank] = useState(() => {
    const draft = readArcadeDraft(currentSeat, "statladder", dateKey);
    return typeof draft?.peekedRank === "number" ? draft.peekedRank : null;
  });
  const [usedFreeKick, setUsedFreeKick] = useState(() => {
    if (todayResult?.usedFreeKick) return true;
    const draft = readArcadeDraft(currentSeat, "statladder", dateKey);
    return Boolean(draft?.usedFreeKick);
  });
  const [pendingFreeKick, setPendingFreeKick] = useState(false);
  const [peekMode, setPeekMode] = useState(false);
  const [selectedSlot, setSelectedSlot] = useState(null);
  const [dragFrom, setDragFrom] = useState(null);
  const [submitted, setSubmitted] = useState(
    () => Boolean(todayResult) && !isPractice
  );

  useEffect(() => {
    if (isPractice) return;
    saveArcadeDraft(currentSeat, "statladder", dateKey, {
      order,
      attempts,
      peekedRank,
      usedFreeKick,
    });
  }, [order, attempts, peekedRank, usedFreeKick, currentSeat, dateKey, isPractice]);

  const lastAttempt = attempts.length > 0 ? attempts[attempts.length - 1] : null;
  const lockedSlots = useMemo(() => {
    const set = new Set();
    if (lastAttempt) {
      lastAttempt.evals.forEach((ev, idx) => {
        if (ev.status === "exact") set.add(idx);
      });
    }
    return set;
  }, [lastAttempt]);

  const maxTries = MAX_TRIES + (!isPractice && usedFreeKick ? 1 : 0);
  const solved = Boolean(
    lastAttempt &&
      lastAttempt.evals.length === LADDER_SIZE &&
      lastAttempt.evals.every((e) => e.status === "exact")
  );
  const outOfTries = attempts.length >= maxTries && !solved && !pendingFreeKick;
  const isDone =
    !pendingFreeKick &&
    (solved || outOfTries || (submitted && !isPractice));
  const usedPeek = peekedRank !== null;

  const finalScore = useMemo(() => {
    if (todayResult && !isPractice && typeof todayResult.score === "number") {
      return todayResult.score;
    }
    if (solved) {
      return calcLadderScore(true, attempts.length, LADDER_SIZE, usedPeek);
    }
    if (outOfTries && lastAttempt) {
      const greens = lastAttempt.evals.filter((e) => e.status === "exact").length;
      return calcLadderScore(false, attempts.length, greens, usedPeek);
    }
    return 0;
  }, [todayResult, isPractice, solved, outOfTries, attempts.length, lastAttempt, usedPeek]);

  const swapSlots = (a, b) => {
    if (isDone || pendingFreeKick || a === b) return;
    if (lockedSlots.has(a) || lockedSlots.has(b)) return;
    hapticTap(7);
    setOrder((prev) => {
      const next = [...prev];
      [next[a], next[b]] = [next[b], next[a]];
      return next;
    });
    setSelectedSlot(null);
  };

  const nudgeSlot = (slotIdx, delta) => {
    if (isDone || pendingFreeKick || lockedSlots.has(slotIdx)) return;
    let target = slotIdx + delta;
    while (target >= 0 && target < LADDER_SIZE && lockedSlots.has(target)) {
      target += delta;
    }
    if (target < 0 || target >= LADDER_SIZE) return;
    swapSlots(slotIdx, target);
  };

  const handleCardTap = (slotIdx) => {
    if (isDone || pendingFreeKick) return;
    const trueRank = order[slotIdx];
    if (peekMode && !usedPeek) {
      hapticTap([10, 18, 10]);
      setPeekedRank(trueRank);
      setPeekMode(false);
      setSelectedSlot(null);
      const [pName, , pVal] = puzzle.it[trueRank];
      onToast?.(
        `👁️ Peeked ${pName}: ${formatStatVal(pVal)} ${puzzle.u} (-${PEEK_PENALTY} pts)`
      );
      return;
    }
    if (lockedSlots.has(slotIdx)) return;
    if (selectedSlot === null) {
      hapticTap(5);
      setSelectedSlot(slotIdx);
    } else if (selectedSlot === slotIdx) {
      setSelectedSlot(null);
    } else {
      swapSlots(selectedSlot, slotIdx);
    }
  };

  const finalizeLadder = (finalAttempts, finalOrder, fkUsed) => {
    const last = finalAttempts[finalAttempts.length - 1];
    const evals = last?.evals || [];
    const isWin =
      evals.length === LADDER_SIZE && evals.every((e) => e.status === "exact");
    const greens = evals.filter((e) => e.status === "exact").length;
    const score = calcLadderScore(isWin, finalAttempts.length, greens, usedPeek);
    const heart = fkUsed ? " ❤️" : "";
    const summary = isWin
      ? `${LADDER_SIZE}/${LADDER_SIZE} in ${finalAttempts.length}/${MAX_TRIES}${usedPeek ? " (Peek)" : ""}${heart}`
      : `${greens}/${LADDER_SIZE}${heart}`;
    const grid = finalAttempts.map((a) => emojiForRow(a.evals)).join("\n");
    const shareText = `AFL Stat Ladder #${puzzleNum}${heart}\n${puzzle.cat} (${summary})\n${grid}\nScore: ${score}/100`;

    if (!isPractice && !todayResult) {
      const hm = SLOTS.map((rank) => (finalOrder[rank] === rank ? 1 : 0));
      setSubmitted(true);
      onCompleteDaily?.("statladder", {
        won: isWin,
        score,
        summary,
        guesses: finalAttempts.length,
        usedPeek,
        usedFreeKick: Boolean(fkUsed),
        share: shareText,
        hm,
      });
    }
  };

  const handleLockIn = () => {
    if (isDone || pendingFreeKick) return;
    hapticTap(12);
    setPeekMode(false);
    const evals = evaluateOrder(order);
    const nextAttempts = [...attempts, { order: [...order], evals }];
    setAttempts(nextAttempts);
    setSelectedSlot(null);

    const isWin = evals.every((e) => e.status === "exact");
    if (isWin) {
      finalizeLadder(nextAttempts, order, usedFreeKick);
    } else if (nextAttempts.length >= maxTries) {
      if (!isPractice && !todayResult && freeKickAvailable && !usedFreeKick) {
        setPendingFreeKick(true);
      } else {
        finalizeLadder(nextAttempts, order, usedFreeKick);
      }
    }
  };

  const handleAcceptFreeKick = () => {
    onUseFreeKick?.("statladder");
    setUsedFreeKick(true);
    setPendingFreeKick(false);
    onToast?.("❤️ Free Kick used! 4th Bonus Try unlocked.");
  };

  const handleDeclineFreeKick = () => {
    setPendingFreeKick(false);
    finalizeLadder(attempts, order, usedFreeKick);
  };

  const recoveredRef = useRef(false);
  useEffect(() => {
    if (
      isPractice ||
      !isDone ||
      pendingFreeKick ||
      todayResult ||
      recoveredRef.current ||
      attempts.length === 0
    ) {
      return;
    }
    recoveredRef.current = true;
    const last = attempts[attempts.length - 1];
    const evals = last?.evals || [];
    const lastOrder = last?.order || order;
    const isWin =
      evals.length === LADDER_SIZE && evals.every((e) => e.status === "exact");
    const greens = evals.filter((e) => e.status === "exact").length;
    const score = calcLadderScore(isWin, attempts.length, greens, usedPeek);
    const heart = usedFreeKick ? " ❤️" : "";
    const summary = isWin
      ? `${LADDER_SIZE}/${LADDER_SIZE} in ${attempts.length}/${MAX_TRIES}${usedPeek ? " (Peek)" : ""}${heart}`
      : `${greens}/${LADDER_SIZE}${heart}`;
    const grid = attempts.map((a) => emojiForRow(a.evals)).join("\n");
    const shareText = `AFL Stat Ladder #${puzzleNum}${heart}\n${puzzle.cat} (${summary})\n${grid}\nScore: ${score}/100`;
    const hm = SLOTS.map((rank) => (lastOrder[rank] === rank ? 1 : 0));
    setSubmitted(true);
    onCompleteDaily?.("statladder", {
      won: isWin,
      score,
      summary,
      guesses: attempts.length,
      usedPeek,
      usedFreeKick: Boolean(usedFreeKick),
      share: shareText,
      hm,
    });
  }, [isPractice, isDone, pendingFreeKick, todayResult, attempts, order, usedPeek, usedFreeKick, puzzle.cat, puzzleNum, onCompleteDaily]);

  const crowdHitStats = useMemo(() => {
    if (!isDone || isPractice) {
      return { sampleSize: 0, slotCounts: [], slotPcts: [] };
    }
    const selfHm =
      Array.isArray(todayResult?.hm) && todayResult.hm.length >= LADDER_SIZE
        ? todayResult.hm
        : lastAttempt?.order
          ? SLOTS.map((rank) => (lastAttempt.order[rank] === rank ? 1 : 0))
          : solved
            ? SLOTS.map(() => 1)
            : null;
    const merged = selfHm
      ? mergeCrowdRowsWithSelf(todayCrowdRows, currentPlayerId, { hm: selfHm })
      : todayCrowdRows;
    return calcHitMaskStats(merged, LADDER_SIZE);
  }, [isDone, isPractice, todayResult, lastAttempt, solved, todayCrowdRows, currentPlayerId]);

  const handleStartPractice = () => {
    if (!vaultUnlocked) {
      onRequireVault?.("practice");
      return;
    }
    hapticTap(8);
    const nextOff = practiceOffset + 1;
    const base = seededIndex(dateKey, "statladder_v2", LADDER_PUZZLES.length);
    const nextIdx = (base + nextOff) % LADDER_PUZZLES.length;
    setPracticeOffset(nextOff);
    setOrder(buildInitialOrder(`prac_${nextOff}_${nextIdx}`));
    setAttempts([]);
    setPeekedRank(null);
    setPeekMode(false);
    setSelectedSlot(null);
    setSubmitted(false);
  };

  const handleBackToDaily = () => {
    hapticTap(6);
    const draft = readArcadeDraft(currentSeat, "statladder", dateKey);
    setPracticeOffset(0);
    setOrder(
      Array.isArray(draft?.order) && draft.order.length === LADDER_SIZE
        ? draft.order
        : buildInitialOrder(dateKey)
    );
    setAttempts(
      Array.isArray(draft?.order) &&
        draft.order.length === LADDER_SIZE &&
        Array.isArray(draft?.attempts)
        ? draft.attempts
        : []
    );
    setPeekedRank(typeof draft?.peekedRank === "number" ? draft.peekedRank : null);
    setPeekMode(false);
    setSelectedSlot(null);
    setSubmitted(Boolean(todayResult));
  };

  const handleShare = async () => {
    const grid = attempts.map((a) => emojiForRow(a.evals)).join("\n");
    const txt =
      todayResult?.share ||
      `AFL Stat Ladder #${puzzleNum}\n${puzzle.cat}\n${grid}\nScore: ${finalScore}/100`;
    await shareResult(txt, {
      gameId: "statladder",
      score: todayResult?.score,
      from: currentSeat,
      onToast,
      copiedMsg: "Copied Stat Ladder result!",
    });
  };

  // When done, display players in their TRUE #1 -> #6 order with real stat numbers!
  const displayOrder = isDone ? SLOTS : order;

  return (
    <div className="arc-game-wrap" data-seed={seedId}>
      <div className="arc-game-head">
        <div>
          <div className="arc-kicker">
            {isPractice
              ? `PRACTICE LADDER #${practiceOffset}`
              : `DAILY PUZZLE #${puzzleNum} · ${dateKey}`}
          </div>
          <h2 className="arc-game-title">🪜 Stat Ladder — Rank 6</h2>
          <p className="sub" style={{ fontSize: 12.5, margin: "3px 0 0" }}>
            Tap two players to swap (or use ▲ / ▼) from{" "}
            <strong>#1 Highest → #6 Lowest</strong>. Exact{" "}
            <strong>🟩</strong> spots lock in — no direction arrows!
          </p>
        </div>
        <div className="arc-mode-btns">
          {isPractice ? (
            <>
              <button type="button" className="btn btn-sm" onClick={handleBackToDaily}>
                Today&apos;s Daily
              </button>
              <button
                type="button"
                className="btn btn-sm btn-p"
                onClick={handleStartPractice}
              >
                New Ladder 🪜
              </button>
            </>
          ) : (
            <button type="button" className="btn btn-sm" onClick={handleStartPractice}>
              {vaultUnlocked ? "Practice Mode" : "Practice Mode ☕"}
            </button>
          )}
        </div>
      </div>

      {/* Prompt Card */}
      <div className="card sl-prompt-card">
        <div className="sl-prompt-left">
          <span className="pill p-info">{puzzle.cat}</span>
          <strong className="sl-prompt-title">{puzzle.pr}</strong>
        </div>
        <div className="sl-tries-pill">
          Try <strong>{Math.min(MAX_TRIES, attempts.length + (isDone ? 0 : 1))}</strong> /{" "}
          {MAX_TRIES}
        </div>
      </div>

      {peekMode && !isDone && !usedPeek && (
        <div className="sl-peek-banner">
          <span>
            👁️ <strong>Peek Mode:</strong> Tap any player below to reveal their
            exact stat (costs -{PEEK_PENALTY} pts).
          </span>
          <button
            type="button"
            className="btn btn-sm"
            onClick={() => setPeekMode(false)}
          >
            Cancel
          </button>
        </div>
      )}

      {/* Attempt History Dots */}
      {attempts.length > 0 && (
        <div className="sl-history-bar">
          {attempts.map((a, idx) => (
            <span key={idx} className="sl-hist-chip">
              Try {idx + 1}: {emojiForRow(a.evals)}
            </span>
          ))}
        </div>
      )}

      {/* 6-Slot Interactive Ladder */}
      <div className="sl-ladder-list">
        {displayOrder.map((trueRank, slotIdx) => {
          const [name, club, val] = puzzle.it[trueRank];
          const isLocked = !isDone && lockedSlots.has(slotIdx);
          const isSelected = !isDone && selectedSlot === slotIdx;
          const isPeeked = !isDone && peekedRank === trueRank;

          let feedback = null;
          if (!isDone && lastAttempt) {
            const prevPos = lastAttempt.order.indexOf(trueRank);
            if (prevPos === slotIdx) {
              feedback = lastAttempt.evals[prevPos];
            }
          }
          const cardStateClass = isDone
            ? "is-exact"
            : isLocked
              ? "is-exact"
              : feedback?.status === "close"
                ? "is-close"
                : feedback?.status === "far"
                  ? "is-far"
                  : "";

          return (
            <div
              key={`${name}-${trueRank}`}
              className={`sl-row-card ${cardStateClass} ${isSelected ? "is-selected" : ""} ${peekMode && !isDone ? "is-peek-target" : ""}`}
              draggable={!isDone && !isLocked && !peekMode}
              onDragStart={() => setDragFrom(slotIdx)}
              onDragOver={(e) => {
                if (!isDone && !isLocked && !peekMode) e.preventDefault();
              }}
              onDrop={() => {
                if (dragFrom !== null && dragFrom !== slotIdx) {
                  swapSlots(dragFrom, slotIdx);
                }
                setDragFrom(null);
              }}
              onClick={() => handleCardTap(slotIdx)}
            >
              <div className="sl-rank-num">
                #{slotIdx + 1}
                <span className="sl-rank-sub">
                  {slotIdx === 0
                    ? "MOST"
                    : slotIdx === LADDER_SIZE - 1
                      ? "LEAST"
                      : ""}
                </span>
              </div>

              <div className="sl-player-main">
                <ClubBadge code={club} />
                <div style={{ minWidth: 0 }}>
                  {isDone && onOpenPlayer ? (
                    <button
                      type="button"
                      className="link-btn"
                      onClick={(e) => {
                        e.stopPropagation();
                        onOpenPlayer(name);
                      }}
                    >
                      <strong>{name}</strong>
                    </button>
                  ) : (
                    <strong className="sl-player-name">{name}</strong>
                  )}
                  {isPeeked && (
                    <span className="sl-peek-pill">
                      👁️ {formatStatVal(val)} {puzzle.u}
                    </span>
                  )}
                  {isSelected && !peekMode && (
                    <div className="sl-swap-hint">Tap another player to swap</div>
                  )}
                  {!isDone && feedback && (
                    <div className="sl-fb-line">
                      {feedback.status === "exact"
                        ? "🟩 Exact Rank (Locked)"
                        : feedback.status === "close"
                          ? "🟨 Off by 1 spot"
                          : "⬜ 2+ spots away"}
                    </div>
                  )}
                </div>
              </div>

              {isDone ? (
                <div className="sl-stat-reveal">
                  <strong>{formatStatVal(val)}</strong>
                  <span>{puzzle.u}</span>
                  {!isPractice &&
                    crowdHitStats.sampleSize > 0 &&
                    crowdHitStats.slotPcts[trueRank] !== null && (
                      <span
                        className="arc-slot-pct"
                        title={`${crowdHitStats.slotCounts[trueRank]} of ${crowdHitStats.sampleSize} players placed #${slotIdx + 1} right`}
                      >
                        {crowdHitStats.slotPcts[trueRank]}% right
                      </span>
                    )}
                </div>
              ) : isLocked ? (
                <div className="sl-lock-badge" title="Locked in exact rank">
                  🔒
                </div>
              ) : (
                <div
                  className="sl-nudge-btns"
                  onClick={(e) => e.stopPropagation()}
                >
                  <button
                    type="button"
                    className="btn btn-sm"
                    disabled={slotIdx === 0 || peekMode}
                    onClick={() => nudgeSlot(slotIdx, -1)}
                    aria-label={`Move ${name} up`}
                  >
                    ▲
                  </button>
                  <button
                    type="button"
                    className="btn btn-sm"
                    disabled={slotIdx === LADDER_SIZE - 1 || peekMode}
                    onClick={() => nudgeSlot(slotIdx, 1)}
                    aria-label={`Move ${name} down`}
                  >
                    ▼
                  </button>
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* Daily Free Kick Last-Chance Saver */}
      {pendingFreeKick && (
        <FreeKickPrompt
          title="Out of tries!"
          description="Use today's 1× Daily Free Kick for a 4th Bonus Try to crack the ladder?"
          acceptLabel="❤️ 4th Bonus Try"
          declineLabel="Reveal Order"
          onAccept={handleAcceptFreeKick}
          onDecline={handleDeclineFreeKick}
        />
      )}

      {/* Action Footer */}
      {!isDone && !pendingFreeKick ? (
        <div className="sl-actions">
          <button
            type="button"
            className="btn btn-p sl-lock-btn"
            onClick={handleLockIn}
          >
            Lock In Try {attempts.length + 1} of {maxTries}
          </button>
          <button
            type="button"
            className={`btn btn-sm sl-peek-btn ${peekMode ? "is-active" : ""}`}
            disabled={usedPeek}
            onClick={() => {
              hapticTap(6);
              setPeekMode((v) => !v);
              setSelectedSlot(null);
            }}
            title={
              usedPeek
                ? "Stat Peek already used this round"
                : `Reveal 1 player's exact stat (-${PEEK_PENALTY} pts)`
            }
          >
            {usedPeek
              ? "👁️ Peek Used (-15)"
              : peekMode
                ? "Cancel Peek"
                : `👁️ Peek 1 Stat (-${PEEK_PENALTY} pts)`}
          </button>
        </div>
      ) : (
        <div className="card arc-result-card">
          <div className="arc-res-top">
            <div>
              <div className="arc-kicker">
                {solved
                  ? `🪜 CRACKED IN ${attempts.length}/${MAX_TRIES}!`
                  : "🪜 TRUE ORDER REVEALED"}
              </div>
              <strong style={{ fontSize: 16 }}>
                {finalScore} / 100 pts · {puzzle.cat}
                {usedPeek ? " · Peek Used" : ""}
              </strong>
            </div>
            <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
              <button
                type="button"
                className="btn btn-sm btn-p"
                onClick={handleShare}
              >
                Share Result 📋
              </button>
              <button
                type="button"
                className="btn btn-sm"
                onClick={handleStartPractice}
              >
                {vaultUnlocked ? "Play Another 🪜" : "Practice ☕"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
