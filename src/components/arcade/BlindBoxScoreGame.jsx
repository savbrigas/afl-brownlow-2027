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

const MAX_CLUES = 5;
const SCORE_BY_CLUE = [100, 80, 60, 40, 20];

let cachedData = null;
let dataPromise = null;
function loadBlindBoxData() {
  if (cachedData) return Promise.resolve(cachedData);
  if (!dataPromise) {
    dataPromise = Promise.all([
      import("../../data/arcadeBlindBoxData"),
      import("../../data/arcadeCareerPathData"),
    ]).then(([bb, cp]) => {
      const puzzles = bb.BLIND_BOX_PUZZLES || [];
      const pool = Array.from(
        new Set([...(cp.CAREER_PATH_POOL || []), ...puzzles.map((p) => p[0])])
      ).sort();
      cachedData = { puzzles, pool };
      return cachedData;
    });
  }
  return dataPromise;
}

export function BlindBoxScoreGame({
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
    const draft = readArcadeDraft(currentSeat, "blindbox", dateKey);
    return Array.isArray(draft?.guesses) ? draft.guesses : [];
  });
  const [usedFreeKick, setUsedFreeKick] = useState(() => {
    if (todayResult?.usedFreeKick) return true;
    const draft = readArcadeDraft(currentSeat, "blindbox", dateKey);
    return Boolean(draft?.usedFreeKick);
  });
  const [practiceGuesses, setPracticeGuesses] = useState([]);

  useEffect(() => {
    if (cachedData) return;
    let active = true;
    loadBlindBoxData().then((d) => {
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
    const idx = seededIndex(dateKey, "blindbox_v1", data.puzzles.length);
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

  const finalizeBlindBox = (guessesArr, fkUsed) => {
    const solvedNow = guessesArr.includes(answerName);
    const score = solvedNow ? SCORE_BY_CLUE[guessesArr.length - 1] || 20 : 0;
    const baseSummary = solvedNow
      ? `Clue ${guessesArr.length}/${MAX_CLUES}`
      : `X/${MAX_CLUES}`;
    onCompleteDaily?.("blindbox", {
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
    saveArcadeDraft(currentSeat, "blindbox", dateKey, {
      guesses: next,
      usedFreeKick,
    });

    const solvedNow = guessVal === answerName;
    const failedNow = !solvedNow && next.length >= MAX_CLUES;
    if (solvedNow) {
      finalizeBlindBox(next, usedFreeKick);
    } else if (failedNow) {
      if (freeKickAvailable && !usedFreeKick && !todayResult) {
        setPendingFreeKick(true);
      } else {
        finalizeBlindBox(next, usedFreeKick);
      }
    }
  };

  const handleAcceptFreeKick = () => {
    onUseFreeKick?.("blindbox");
    const trimmed = dailyGuesses.slice(0, -1);
    setUsedFreeKick(true);
    setDailyGuesses(trimmed);
    saveArcadeDraft(currentSeat, "blindbox", dateKey, {
      guesses: trimmed,
      usedFreeKick: true,
    });
    setPendingFreeKick(false);
    onToast?.("❤️ Free Kick used! Last miss undone — take another shot with all 5 clues.");
  };

  const handleDeclineFreeKick = () => {
    setPendingFreeKick(false);
    finalizeBlindBox(dailyGuesses, usedFreeKick);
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
    onCompleteDaily?.("blindbox", {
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
    const text = `📋 Blind Box Score #${num} (${currentSeat}) — ${
      isWon ? `Clue ${activeGuesses.length}/${MAX_CLUES}` : `X/${MAX_CLUES}`
    }${heart}\n${bar}\nPlay: ${getArcadeShareUrl()}`;
    await shareResult(text, {
      gameId: "blindbox",
      score: todayResult?.score,
      from: currentSeat,
      onToast,
      copiedMsg: "Copied Blind Box Score result for WhatsApp!",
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
        <span className="sub">Loading Blind Box Score games...</span>
      </div>
    );
  }

  const [
    ,
    club,
    year,
    round,
    opp,
    venue,
    resStr,
    ki,
    hb,
    di,
    mk,
    gl,
    bh,
    tk,
    cl,
    ho,
    jnum,
    initials,
  ] = puzzle;

  return (
    <div className="arc-game-wrap">
      <div className="arc-game-head card">
        <div>
          <div className="arc-kicker">
            GAME 6 · ICONIC AFL PERFORMANCE ·{" "}
            {mode === "daily" ? `DAILY #${getPuzzleNumber(dateKey)}` : "PRACTICE"}
          </div>
          <h3 style={{ margin: "2px 0 4px" }}>📋 Blind Box Score</h3>
          <p className="sub" style={{ margin: 0, fontSize: 12.5 }}>
            Name the player behind this monster 2016–2026 stat line. Each miss unlocks another match clue.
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

      {/* Clue 1: Stat Line Box Score Card */}
      <div className="card arc-board-card">
        <div className="pm-sec-head" style={{ marginBottom: 10 }}>
          <strong>Clue 1 · The Box Score (100 pts)</strong>
          <span
            className={`pill ${resStr.startsWith("W") ? "p-ok" : "p-warn"}`}
            style={{ fontSize: 11 }}
          >
            Team Result: {resStr}
          </span>
        </div>
        <div className="bb-stat-grid">
          <div className="bb-stat-tile is-hero">
            <span>DI</span>
            <strong>{di}</strong>
          </div>
          <div className="bb-stat-tile">
            <span>KI</span>
            <strong>{ki}</strong>
          </div>
          <div className="bb-stat-tile">
            <span>HB</span>
            <strong>{hb}</strong>
          </div>
          <div className="bb-stat-tile">
            <span>MK</span>
            <strong>{mk}</strong>
          </div>
          <div className="bb-stat-tile is-hero">
            <span>G.B</span>
            <strong>
              {gl}.{bh}
            </strong>
          </div>
          <div className="bb-stat-tile">
            <span>TK</span>
            <strong>{tk}</strong>
          </div>
          <div className="bb-stat-tile">
            <span>CL</span>
            <strong>{cl}</strong>
          </div>
          {ho > 0 && (
            <div className="bb-stat-tile">
              <span>HO</span>
              <strong>{ho}</strong>
            </div>
          )}
        </div>

        {/* Progressive Clues 2–5 */}
        <div className="cp-clues-stack" style={{ marginTop: 12 }}>
          <div className={`cp-clue ${cluesUnlocked >= 2 ? "is-open" : "is-locked"}`}>
            <div className="cp-clue-lbl">Clue 2 · Season &amp; Round (80 pts)</div>
            {cluesUnlocked >= 2 ? (
              <div className="cp-clue-val">
                <strong>
                  {year} {round}
                </strong>
              </div>
            ) : (
              <span className="sub">Unlocks after 1st guess</span>
            )}
          </div>

          <div className={`cp-clue ${cluesUnlocked >= 3 ? "is-open" : "is-locked"}`}>
            <div className="cp-clue-lbl">Clue 3 · Opponent &amp; Venue (60 pts)</div>
            {cluesUnlocked >= 3 ? (
              <div className="cp-clue-val" style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
                <span>vs</span>
                <ClubBadge code={opp} />
                <strong>{clubName(opp)}</strong>
                {venue ? <span className="sub">@ {venue}</span> : null}
              </div>
            ) : (
              <span className="sub">Unlocks after 2nd guess</span>
            )}
          </div>

          <div className={`cp-clue ${cluesUnlocked >= 4 ? "is-open" : "is-locked"}`}>
            <div className="cp-clue-lbl">Clue 4 · Player&apos;s Club (40 pts)</div>
            {cluesUnlocked >= 4 ? (
              <div className="cp-clue-val" style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
                <ClubBadge code={club} />
                <strong>{clubName(club)}</strong>
              </div>
            ) : (
              <span className="sub">Unlocks after 3rd guess</span>
            )}
          </div>

          <div className={`cp-clue ${cluesUnlocked >= 5 ? "is-open" : "is-locked"}`}>
            <div className="cp-clue-lbl">Clue 5 · Jumper # &amp; Initials (20 pts)</div>
            {cluesUnlocked >= 5 ? (
              <div className="cp-clue-val">
                Jumper <strong>#{jnum || "—"}</strong> · Initials{" "}
                <strong>{initials}</strong>
              </div>
            ) : (
              <span className="sub">Final lifeline — unlocks after 4th guess</span>
            )}
          </div>
        </div>
      </div>

      {/* Daily Free Kick Last-Chance Saver */}
      {pendingFreeKick && (
        <FreeKickPrompt
          title="Out of guesses!"
          description="Use today's 1× Daily Free Kick to undo your last miss and take one more shot with all 5 clues?"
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
              placeholder="Guess who dropped this monster game..."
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

      {/* Result Card */}
      {isDone && (
        <div className={`card arc-result-card ${isWon ? "is-won" : "is-lost"}`}>
          <div className="arc-res-top">
            <div>
              <div className="arc-kicker">
                {isWon
                  ? `SOLVED ON CLUE ${activeGuesses.length}! (${SCORE_BY_CLUE[activeGuesses.length - 1] || 20} PTS)`
                  : "PERFORMANCE REVEALED"}
              </div>
              <div className="arc-answer-row">
                <ClubBadge code={club} />
                <button
                  type="button"
                  className="club-link-btn"
                  style={{ fontSize: 18, fontWeight: 900 }}
                  onClick={() => onOpenPlayer?.(answerName)}
                >
                  {answerName}
                </button>
              </div>
              <div className="sub" style={{ fontSize: 12, marginTop: 2 }}>
                {year} {round} · {club} vs {opp} ({resStr}) @ {venue}
              </div>
            </div>
            <div className="bar-group">
              {mode === "daily" && (
                <button type="button" className="btn btn-p btn-sm" onClick={handleShare}>
                  &#128203; Share Result
                </button>
              )}
              <button type="button" className="btn btn-sm" onClick={startPractice}>
                Next Random Game &rarr;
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
