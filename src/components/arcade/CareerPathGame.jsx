import { useEffect, useMemo, useRef, useState } from "react";
import { clubName } from "../../data/config";
import { mergeCrowdRowsWithSelf } from "../../lib/arcadeCrowdStats";
import {
  getPuzzleNumber,
  matchesPlayerQuery,
  readArcadeDraft,
  saveArcadeDraft,
  seededIndex,
} from "../../lib/arcadeEngine";
import { getArcadeShareUrl } from "../../lib/arcadeService";
import { shareResult } from "../../lib/arcadeShare";
import { hapticTap } from "../../lib/haptics";
import { ClubBadge } from "../ClubBadge";
import { StageDistributionCard } from "./ArcadeCrowdStats";
import { FreeKickPrompt } from "./FreeKickPrompt";

const MAX_CLUES = 6;
const ERA_LABEL = "modern AFL era (2010–2026 seasons)";
const SCORE_BY_CLUE = [100, 85, 70, 55, 40, 20];

let cachedData = null;
let dataPromise = null;
function loadCareerData() {
  if (cachedData) return Promise.resolve(cachedData);
  if (!dataPromise) {
    dataPromise = import("../../data/arcadeCareerPathData").then((m) => {
      cachedData = {
        puzzles: m.CAREER_PATH_PUZZLES || [],
        pool: m.CAREER_PATH_POOL || [],
      };
      return cachedData;
    });
  }
  return dataPromise;
}

export function CareerPathGame({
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
  const [data, setData] = useState(() => cachedData);
  const [mode, setMode] = useState("daily");
  const [practiceIdx, setPracticeIdx] = useState(0);
  const [query, setQuery] = useState("");
  const [pendingFreeKick, setPendingFreeKick] = useState(false);

  const [dailyGuesses, setDailyGuesses] = useState(() => {
    if (Array.isArray(todayResult?.guesses)) return todayResult.guesses;
    const draft = readArcadeDraft(currentSeat, "careerpath", dateKey);
    return Array.isArray(draft?.guesses) ? draft.guesses : [];
  });
  const [usedFreeKick, setUsedFreeKick] = useState(() => {
    if (todayResult?.usedFreeKick) return true;
    const draft = readArcadeDraft(currentSeat, "careerpath", dateKey);
    return Boolean(draft?.usedFreeKick);
  });
  const [practiceGuesses, setPracticeGuesses] = useState([]);

  useEffect(() => {
    if (cachedData) return;
    let active = true;
    loadCareerData().then((d) => {
      if (active) setData(d);
    });
    return () => {
      active = false;
    };
  }, []);

  const puzzle = useMemo(() => {
    if (!data?.puzzles?.length) return null;
    if (mode === "practice") {
      return data.puzzles[practiceIdx % data.puzzles.length];
    }
    const idx = seededIndex(dateKey, "careerpath_v1", data.puzzles.length);
    return data.puzzles[idx];
  }, [data, mode, practiceIdx, dateKey]);

  const activeGuesses = mode === "daily" ? dailyGuesses : practiceGuesses;
  const answerName = puzzle?.[0] || "";
  const isWon = Boolean(answerName && activeGuesses.includes(answerName));
  const isLost = Boolean(
    answerName && !isWon && !pendingFreeKick && activeGuesses.length >= MAX_CLUES
  );
  const isDone =
    !pendingFreeKick &&
    (isWon || isLost || (mode === "daily" && Boolean(todayResult)));
  const cluesUnlocked = isDone
    ? MAX_CLUES
    : Math.min(MAX_CLUES, activeGuesses.length + 1 + (mode === "daily" && usedFreeKick ? 1 : 0));

  const suggestions = useMemo(() => {
    if (!data?.pool?.length || !query.trim() || isDone || pendingFreeKick) return [];
    const used = new Set(activeGuesses);
    return data.pool
      .filter((n) => !used.has(n) && matchesPlayerQuery(n, query))
      .slice(0, 8);
  }, [data, query, activeGuesses, isDone, pendingFreeKick]);

  const finalizeCareer = (guessesArr, fkUsed) => {
    const solvedNow = guessesArr.includes(answerName);
    const score = solvedNow ? SCORE_BY_CLUE[guessesArr.length - 1] || 20 : 0;
    const baseSummary = solvedNow
      ? `Clue ${guessesArr.length}/${MAX_CLUES}`
      : `X/${MAX_CLUES}`;
    onCompleteDaily?.("careerpath", {
      won: solvedNow,
      score,
      tries: guessesArr.length,
      summary: fkUsed ? `${baseSummary} ❤️` : baseSummary,
      usedFreeKick: Boolean(fkUsed),
      guesses: guessesArr,
    });
  };

  const commitGuess = (guessVal) => {
    if (!puzzle || isDone || pendingFreeKick) return;
    hapticTap(guessVal === answerName ? [10, 20, 12] : 8);
    const next = [...activeGuesses, guessVal];
    setQuery("");

    if (mode === "practice") {
      setPracticeGuesses(next);
      return;
    }

    setDailyGuesses(next);
    saveArcadeDraft(currentSeat, "careerpath", dateKey, {
      guesses: next,
      usedFreeKick,
    });

    const solvedNow = guessVal === answerName;
    const failedNow = !solvedNow && next.length >= MAX_CLUES;
    if (solvedNow) {
      finalizeCareer(next, usedFreeKick);
    } else if (failedNow) {
      if (freeKickAvailable && !usedFreeKick && !todayResult) {
        setPendingFreeKick(true);
      } else {
        finalizeCareer(next, usedFreeKick);
      }
    }
  };

  const handleAcceptFreeKick = () => {
    onUseFreeKick?.("careerpath");
    const trimmed = dailyGuesses.slice(0, -1);
    setUsedFreeKick(true);
    setDailyGuesses(trimmed);
    saveArcadeDraft(currentSeat, "careerpath", dateKey, {
      guesses: trimmed,
      usedFreeKick: true,
    });
    setPendingFreeKick(false);
    onToast?.("❤️ Free Kick used! Last miss undone — take another shot with all 6 clues.");
  };

  const handleDeclineFreeKick = () => {
    setPendingFreeKick(false);
    finalizeCareer(dailyGuesses, usedFreeKick);
  };

  const recoveredRef = useRef(false);
  useEffect(() => {
    if (
      mode !== "daily" ||
      !answerName ||
      !isDone ||
      pendingFreeKick ||
      todayResult ||
      recoveredRef.current ||
      dailyGuesses.length === 0
    ) {
      return;
    }
    recoveredRef.current = true;
    const solvedNow = dailyGuesses.includes(answerName);
    const score = solvedNow ? SCORE_BY_CLUE[dailyGuesses.length - 1] || 20 : 0;
    const baseSummary = solvedNow
      ? `Clue ${dailyGuesses.length}/${MAX_CLUES}`
      : `X/${MAX_CLUES}`;
    onCompleteDaily?.("careerpath", {
      won: solvedNow,
      score,
      tries: dailyGuesses.length,
      summary: usedFreeKick ? `${baseSummary} ❤️` : baseSummary,
      usedFreeKick: Boolean(usedFreeKick),
      guesses: dailyGuesses,
    });
  }, [mode, answerName, isDone, pendingFreeKick, todayResult, dailyGuesses, usedFreeKick, onCompleteDaily]);

  const handleShare = async () => {
    const num = getPuzzleNumber(dateKey);
    const bar = Array.from({ length: MAX_CLUES }, (_, i) => {
      if (isWon && i === activeGuesses.length - 1) return "🟩";
      if (i < activeGuesses.length) return "⬛";
      return "⬜";
    }).join("");
    const heart = usedFreeKick ? " ❤️" : "";
    const text = `🧭 Career Path #${num} (${currentSeat}) — ${
      isWon ? `Clue ${activeGuesses.length}/${MAX_CLUES}` : `X/${MAX_CLUES}`
    }${heart}\n${bar}\nPlay: ${getArcadeShareUrl()}`;
    await shareResult(text, {
      gameId: "careerpath",
      score: todayResult?.score,
      from: currentSeat,
      onToast,
      copiedMsg: "Copied Career Path result for WhatsApp!",
    });
  };

  const startPractice = () => {
    if (!vaultUnlocked) {
      onRequireVault?.("practice");
      return;
    }
    if (!data?.puzzles?.length) return;
    hapticTap(6);
    setPracticeIdx(Math.floor(Math.random() * data.puzzles.length));
    setPracticeGuesses([]);
    setQuery("");
    setMode("practice");
  };

  if (!data || !puzzle) {
    return (
      <div className="card" style={{ padding: 18 }}>
        <span className="sub">Loading Career Path database...</span>
      </div>
    );
  }

  const [, stints, totals, jumpers, highs, coaches, initials] = puzzle;

  return (
    <div className="arc-game-wrap">
      <div className="arc-game-head card">
        <div>
          <div className="arc-kicker">
            6-CLUE MYSTERY CAREER ·{" "}
            {mode === "daily" ? `DAILY #${getPuzzleNumber(dateKey)}` : "PRACTICE"}
          </div>
          <h3 style={{ margin: "2px 0 4px" }}>🧭 Career Path</h3>
          <p className="sub" style={{ margin: 0, fontSize: 12.5 }}>
            Identify the AFL player from 6 progressive clues. Years stay hidden until Clue 2! (100 → 20 pts)
          </p>
          <p className="sub" style={{ margin: "4px 0 0", fontSize: 12, fontWeight: 700 }}>
            📅 Era: mystery players have played in the {ERA_LABEL}. Retired legends from before then (e.g. Paul Medhurst) won&apos;t appear.
          </p>
        </div>
        <div className="bar-group">
          <div className="seg">
            <button
              type="button"
              className={mode === "daily" ? "active" : ""}
              onClick={() => setMode("daily")}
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
          <span className="pill p-info">
            Clue {cluesUnlocked}/{MAX_CLUES}
          </span>
        </div>
      </div>

      {/* 6 Progressive Clues Stack */}
      <div className="card arc-board-card cp-clues-stack">
        {/* Clue 1: Club(s) & Games Played ONLY (No Year Ranges!) */}
        <div className="cp-clue is-open">
          <div className="cp-clue-lbl">Clue 1 · Club(s) &amp; Games Played (100 pts)</div>
          <div className="cp-stints-row">
            {stints.map((st, idx) => (
              <div key={`${st[0]}-${idx}`} className="cp-stint-chip">
                {idx > 0 && <span className="cp-arrow">&rarr;</span>}
                <ClubBadge code={st[0]} />
                <span>
                  <strong>{clubName(st[0])}</strong>{" "}
                  <span className="sub">({st[3]}g)</span>
                </span>
              </div>
            ))}
          </div>
        </div>

        {/* Clue 2: Year Ranges per Club */}
        <div className={`cp-clue ${cluesUnlocked >= 2 ? "is-open" : "is-locked"}`}>
          <div className="cp-clue-lbl">Clue 2 · Years at Each Club (85 pts)</div>
          {cluesUnlocked >= 2 ? (
            <div className="cp-stints-row">
              {stints.map((st, idx) => (
                <div key={`yr-${st[0]}-${idx}`} className="cp-stint-chip">
                  {idx > 0 && <span className="cp-arrow">&rarr;</span>}
                  <strong>{st[0]}</strong>:{" "}
                  <span>
                    {st[1]}–{st[2]}
                  </span>
                </div>
              ))}
            </div>
          ) : (
            <span className="sub">Unlocks after 1st guess or Next Clue</span>
          )}
        </div>

        {/* Clue 3: Career Total Games & Goals */}
        <div className={`cp-clue ${cluesUnlocked >= 3 ? "is-open" : "is-locked"}`}>
          <div className="cp-clue-lbl">Clue 3 · Career Games &amp; Goals (70 pts)</div>
          {cluesUnlocked >= 3 ? (
            <div className="cp-clue-val">
              <strong>{totals[0]}</strong> AFL Games ·{" "}
              <strong>{totals[1]}</strong> Career Goals
            </div>
          ) : (
            <span className="sub">Unlocks after 2nd guess</span>
          )}
        </div>

        {/* Clue 4: Jumper Numbers */}
        <div className={`cp-clue ${cluesUnlocked >= 4 ? "is-open" : "is-locked"}`}>
          <div className="cp-clue-lbl">Clue 4 · Jumper Number(s) Worn (55 pts)</div>
          {cluesUnlocked >= 4 ? (
            <div className="cp-clue-val">
              {jumpers.length
                ? jumpers.map((j) => `#${j}`).join(" → ")
                : "No jumper record"}
            </div>
          ) : (
            <span className="sub">Unlocks after 3rd guess</span>
          )}
        </div>

        {/* Clue 5: Single-Game Career Highs */}
        <div className={`cp-clue ${cluesUnlocked >= 5 ? "is-open" : "is-locked"}`}>
          <div className="cp-clue-lbl">Clue 5 · Single-Game Career Highs (40 pts)</div>
          {cluesUnlocked >= 5 ? (
            <div className="cp-clue-val">
              Best: <strong>{highs[1]}</strong> Disposals ·{" "}
              <strong>{highs[0]}</strong> Goals ·{" "}
              <strong>{highs[2]}</strong> Marks ·{" "}
              <strong>{highs[3]}</strong> Tackles
            </div>
          ) : (
            <span className="sub">Unlocks after 4th guess</span>
          )}
        </div>

        {/* Clue 6: Coaches & Initials */}
        <div className={`cp-clue ${cluesUnlocked >= 6 ? "is-open" : "is-locked"}`}>
          <div className="cp-clue-lbl">Clue 6 · Coaches &amp; Initials (20 pts)</div>
          {cluesUnlocked >= 6 ? (
            <div className="cp-clue-val">
              Initials: <strong>{initials}</strong>
              {coaches.length > 0 ? ` · Coached by: ${coaches.join(", ")}` : ""}
            </div>
          ) : (
            <span className="sub">Final lifeline — unlocks after 5th guess</span>
          )}
        </div>
      </div>

      {/* Daily Free Kick Last-Chance Saver */}
      {pendingFreeKick && (
        <FreeKickPrompt
          title="Out of guesses!"
          description="Use today's 1× Daily Free Kick to undo your last miss and take one more shot with all 6 clues?"
          acceptLabel="❤️ Use Free Kick"
          declineLabel="Reveal Answer"
          onAccept={handleAcceptFreeKick}
          onDecline={handleDeclineFreeKick}
        />
      )}

      {/* Guess Input */}
      {!isDone && !pendingFreeKick && (
        <div className="arc-search-box card">
          <div style={{ display: "flex", gap: 8 }}>
            <input
              type="search"
              className="inp"
              placeholder="Guess the AFL player..."
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && suggestions.length > 0) {
                  e.preventDefault();
                  commitGuess(suggestions[0]);
                }
              }}
            />
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => commitGuess(`(Skipped Clue ${cluesUnlocked})`)}
            >
              {cluesUnlocked < MAX_CLUES ? "Next Clue →" : "Give Up"}
            </button>
          </div>
          {query.trim().length >= 3 && suggestions.length === 0 && (
            <div className="sub" style={{ fontSize: 12, marginTop: 8 }}>
              No match. Career Path only covers players from the {ERA_LABEL}, so older players won&apos;t be listed.
            </div>
          )}
          {suggestions.length > 0 && (
            <div className="arc-sugg-list" role="listbox">
              {suggestions.map((name) => (
                <button
                  key={name}
                  type="button"
                  className="arc-sugg-item"
                  onClick={() => commitGuess(name)}
                >
                  <strong>{name}</strong>
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Previous Misses */}
      {activeGuesses.filter((g) => g !== answerName).length > 0 && (
        <div className="arc-miss-strip">
          <span className="sub" style={{ fontSize: 11.5, fontWeight: 700 }}>
            Previous guesses:
          </span>
          {activeGuesses
            .filter((g) => g !== answerName)
            .map((g, idx) => (
              <span key={`${g}-${idx}`} className="pill p-err" style={{ fontSize: 11 }}>
                &times; {g}
              </span>
            ))}
        </div>
      )}

      {/* Result Banner */}
      {isDone && (
        <div className={`card arc-result-card ${isWon ? "is-won" : "is-lost"}`}>
          <div className="arc-res-top">
            <div>
              <div className="arc-kicker">
                {isWon
                  ? `SOLVED ON CLUE ${activeGuesses.length}! (${SCORE_BY_CLUE[activeGuesses.length - 1] || 20} PTS)`
                  : "ANSWER REVEALED"}
              </div>
              <div className="arc-answer-row">
                {stints[stints.length - 1]?.[0] && (
                  <ClubBadge code={stints[stints.length - 1][0]} />
                )}
                {onOpenPlayer ? (
                  <button
                    type="button"
                    className="club-link-btn"
                    style={{ fontSize: 18, fontWeight: 900 }}
                    onClick={() => onOpenPlayer(answerName)}
                  >
                    {answerName}
                  </button>
                ) : (
                  <strong style={{ fontSize: 18, fontWeight: 900 }}>
                    {answerName}
                  </strong>
                )}
              </div>
            </div>
            <div className="bar-group">
              {mode === "daily" && (
                <button type="button" className="btn btn-p btn-sm" onClick={handleShare}>
                  &#128203; Share Result
                </button>
              )}
              <button type="button" className="btn btn-sm" onClick={startPractice}>
                Next Random Player &rarr;
              </button>
            </div>
          </div>

        </div>
      )}

      {isDone && mode === "daily" && (
        <StageDistributionCard
          rows={mergeCrowdRowsWithSelf(todayCrowdRows, currentPlayerId, {
            won: isWon,
            tries: activeGuesses.length,
            summary: isWon ? `Clue ${activeGuesses.length}/${MAX_CLUES}` : `X/${MAX_CLUES}`,
          })}
          maxStages={MAX_CLUES}
          mode="clues"
          labelPrefix="Clue"
          missLabel="Missed"
          myStage={isWon ? activeGuesses.length : "miss"}
          title="Solved by Clue Stage"
        />
      )}
    </div>
  );
}
