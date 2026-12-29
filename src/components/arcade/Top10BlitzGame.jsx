import { useEffect, useMemo, useRef, useState } from "react";
import {
  calcHitMaskStats,
  mergeCrowdRowsWithSelf,
} from "../../lib/arcadeCrowdStats";
import {
  getPuzzleNumber,
  matchesPlayerQuery,
  readArcadeDraft,
  saveArcadeDraft,
  seededIndex,
} from "../../lib/arcadeEngine";
import { getArcadeShareUrl } from "../../lib/arcadeService";
import { shareResult } from "../../lib/arcadeShare";
import { FESTIVE_TOP10_BY_DATE } from "../../lib/festiveTheme";
import { hapticTap } from "../../lib/haptics";
import { ClubBadge } from "../ClubBadge";
import { FreeKickPrompt } from "./FreeKickPrompt";

const MAX_GUESSES = 12;

function normPlayerName(name) {
  return String(name || "")
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");
}

let cachedData = null;
let dataPromise = null;
function loadTop10Data() {
  if (cachedData) return Promise.resolve(cachedData);
  if (!dataPromise) {
    dataPromise = import("../../data/arcadeTop10Data").then((m) => {
      cachedData = {
        prompts: m.TOP10_PROMPTS || [],
        pool: m.TOP10_SEARCH_POOL || [],
      };
      return cachedData;
    });
  }
  return dataPromise;
}

export function Top10BlitzGame({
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

  const [dailyState, setDailyState] = useState(() => {
    if (todayResult?.guesses) {
      return {
        guesses: todayResult.guesses,
        gaveUp: Boolean(todayResult.gaveUp),
        extraGuesses: todayResult.usedFreeKick ? 1 : 0,
        usedFreeKick: Boolean(todayResult.usedFreeKick),
      };
    }
    const draft = readArcadeDraft(currentSeat, "top10", dateKey);
    if (String(dateKey || "") === "2026-12-25" && !draft?.promptId) {
      return { guesses: [], gaveUp: false, extraGuesses: 0, usedFreeKick: false };
    }
    return {
      guesses: Array.isArray(draft?.guesses) ? draft.guesses : [],
      gaveUp: Boolean(draft?.gaveUp),
      extraGuesses: Number(draft?.extraGuesses) || 0,
      usedFreeKick: Boolean(draft?.usedFreeKick),
    };
  });

  const [practiceState, setPracticeState] = useState({
    guesses: [],
    gaveUp: false,
    extraGuesses: 0,
    usedFreeKick: false,
  });

  useEffect(() => {
    if (cachedData) return;
    let active = true;
    loadTop10Data().then((d) => {
      if (active) setData(d);
    });
    return () => {
      active = false;
    };
  }, []);

  const prompt = useMemo(() => {
    if (!data?.prompts?.length) return null;
    if (mode === "practice") {
      return data.prompts[practiceIdx % data.prompts.length];
    }
    const festiveTop = FESTIVE_TOP10_BY_DATE[String(dateKey || "")];
    if (festiveTop?.id) {
      const found = data.prompts.find((p) => p.id === festiveTop.id);
      if (found) return found;
    }
    const idx = seededIndex(dateKey, "top10_v2", data.prompts.length);
    return data.prompts[idx];
  }, [data, mode, practiceIdx, dateKey]);

  const active = mode === "daily" ? dailyState : practiceState;
  const maxGuesses = MAX_GUESSES + (active.extraGuesses || 0);

  const {
    top10Rows,
    validNamesSet,
    canonicalByNorm,
    normalizedGuesses,
    foundSet,
    misses,
  } = useMemo(() => {
    if (!prompt) {
      return {
        top10Rows: [],
        validNamesSet: new Set(),
        canonicalByNorm: new Map(),
        normalizedGuesses: [],
        foundSet: new Set(),
        misses: [],
      };
    }
    // Display top 10 slots; any tied player at #10 is also accepted and shown
    const allRows = prompt.rows || [];
    const valid = new Set(allRows.map((r) => r[0]));
    const byNorm = new Map(allRows.map((r) => [normPlayerName(r[0]), r[0]]));

    // Canonicalize & deduplicate guesses (refunds apostrophe-variant misses automatically)
    const seenNorm = new Set();
    const cleaned = [];
    for (const raw of active.guesses || []) {
      const k = normPlayerName(raw);
      if (!k || seenNorm.has(k)) continue;
      seenNorm.add(k);
      cleaned.push(byNorm.get(k) || raw);
    }

    const found = new Set(cleaned.filter((g) => valid.has(g)));
    const missed = cleaned.filter((g) => !valid.has(g));
    // Build display rows: first 10 + any extra tied player that was guessed
    const display = allRows.slice(0, 10);
    allRows.slice(10).forEach((extra) => {
      if (found.has(extra[0])) display.push(extra);
    });
    return {
      top10Rows: display,
      validNamesSet: valid,
      canonicalByNorm: byNorm,
      normalizedGuesses: cleaned,
      foundSet: found,
      misses: missed,
    };
  }, [prompt, active.guesses]);

  const foundCount = Math.min(10, foundSet.size);
  const swept = foundCount >= 10;
  const outOfGuesses = normalizedGuesses.length >= maxGuesses;
  const isDone =
    !pendingFreeKick &&
    (swept ||
      outOfGuesses ||
      active.gaveUp ||
      (mode === "daily" && Boolean(todayResult)));

  const suggestions = useMemo(() => {
    if (!data?.pool?.length || !query.trim() || isDone || pendingFreeKick) return [];
    const usedNorm = new Set(normalizedGuesses.map(normPlayerName));
    const seenNorm = new Set();
    const out = [];
    for (const name of data.pool) {
      const k = normPlayerName(name);
      if (usedNorm.has(k) || seenNorm.has(k)) continue;
      if (!matchesPlayerQuery(name, query)) continue;
      seenNorm.add(k);
      out.push(name);
      if (out.length >= 8) break;
    }
    return out;
  }, [data, query, normalizedGuesses, isDone, pendingFreeKick]);

  const finalizeDaily = (guesses, gaveUp, fkUsed = Boolean(dailyState.usedFreeKick)) => {
    if (!prompt) return;
    const rows10 = (prompt.rows || []).slice(0, 10);
    const valid = new Set((prompt.rows || []).map((r) => r[0]));
    const byNorm = new Map((prompt.rows || []).map((r) => [normPlayerName(r[0]), r[0]]));
    const seenNorm = new Set();
    const cleaned = [];
    for (const raw of guesses || []) {
      const k = normPlayerName(raw);
      if (!k || seenNorm.has(k)) continue;
      seenNorm.add(k);
      cleaned.push(byNorm.get(k) || raw);
    }
    const hits = Math.min(10, cleaned.filter((g) => valid.has(g)).length);
    const gotFirst = Boolean(prompt.rows?.[0] && cleaned.includes(prompt.rows[0][0]));
    const score = hits * 8 + (gotFirst ? 10 : 0) + (hits >= 10 ? 10 : 0);
    const hm = rows10.map((r) => (cleaned.includes(r[0]) ? 1 : 0));
    onCompleteDaily?.("top10", {
      won: hits >= 6,
      score,
      found: hits,
      summary: fkUsed ? `${hits}/10 ❤️` : `${hits}/10`,
      guesses: cleaned,
      gaveUp,
      usedFreeKick: fkUsed,
      hm,
    });
  };

  const recoveredRef = useRef(false);
  useEffect(() => {
    if (
      mode !== "daily" ||
      !prompt ||
      !isDone ||
      pendingFreeKick ||
      todayResult ||
      recoveredRef.current
    ) {
      return;
    }
    recoveredRef.current = true;
    const rows10 = (prompt.rows || []).slice(0, 10);
    const valid = new Set((prompt.rows || []).map((r) => r[0]));
    const guesses = normalizedGuesses;
    const hits = Math.min(10, guesses.filter((g) => valid.has(g)).length);
    const gotFirst = Boolean(
      prompt.rows?.[0] && guesses.includes(prompt.rows[0][0])
    );
    const score = hits * 8 + (gotFirst ? 10 : 0) + (hits >= 10 ? 10 : 0);
    const hm = rows10.map((r) => (guesses.includes(r[0]) ? 1 : 0));
    const fkUsed = Boolean(dailyState.usedFreeKick);
    onCompleteDaily?.("top10", {
      won: hits >= 6,
      score,
      found: hits,
      summary: fkUsed ? `${hits}/10 ❤️` : `${hits}/10`,
      guesses,
      gaveUp: Boolean(dailyState.gaveUp),
      usedFreeKick: fkUsed,
      hm,
    });
  }, [
    mode,
    prompt,
    isDone,
    pendingFreeKick,
    todayResult,
    dailyState,
    normalizedGuesses,
    onCompleteDaily,
  ]);

  const crowdHitStats = useMemo(() => {
    if (!isDone || mode !== "daily" || !prompt) {
      return { sampleSize: 0, slotCounts: [], slotPcts: [] };
    }
    const selfHm =
      Array.isArray(todayResult?.hm) && todayResult.hm.length >= 10
        ? todayResult.hm
        : top10Rows.slice(0, 10).map((r) => (foundSet.has(r[0]) ? 1 : 0));
    const merged = mergeCrowdRowsWithSelf(todayCrowdRows, currentPlayerId, {
      hm: selfHm,
    });
    return calcHitMaskStats(merged, 10);
  }, [isDone, mode, prompt, todayResult, top10Rows, foundSet, todayCrowdRows, currentPlayerId]);

  const submitGuess = (playerName) => {
    if (!prompt || isDone || pendingFreeKick) return;
    const normKey = normPlayerName(playerName);
    const canonicalName = canonicalByNorm.get(normKey) || playerName;
    if (normalizedGuesses.some((g) => normPlayerName(g) === normKey)) return;
    const hit = validNamesSet.has(canonicalName);
    hapticTap(hit ? [8, 18, 10] : 6);
    const nextGuesses = [...normalizedGuesses, canonicalName];
    setQuery("");

    if (mode === "practice") {
      setPracticeState((prev) => ({ ...prev, guesses: nextGuesses }));
      return;
    }

    const nextState = { ...dailyState, guesses: nextGuesses, promptId: prompt.id };
    setDailyState(nextState);
    saveArcadeDraft(currentSeat, "top10", dateKey, nextState);

    const hitsNow = Math.min(10, nextGuesses.filter((g) => validNamesSet.has(g)).length);
    if (hitsNow >= 10) {
      finalizeDaily(nextGuesses, false, Boolean(nextState.usedFreeKick));
    } else if (nextGuesses.length >= maxGuesses) {
      if (freeKickAvailable && !nextState.usedFreeKick && !todayResult) {
        setPendingFreeKick(true);
      } else {
        finalizeDaily(nextGuesses, false, Boolean(nextState.usedFreeKick));
      }
    }
  };

  const handleAcceptFreeKick = () => {
    onUseFreeKick?.("top10");
    const nextState = {
      ...dailyState,
      extraGuesses: (dailyState.extraGuesses || 0) + 1,
      usedFreeKick: true,
    };
    setDailyState(nextState);
    saveArcadeDraft(currentSeat, "top10", dateKey, nextState);
    setPendingFreeKick(false);
    onToast?.("❤️ Free Kick used! +1 Bonus Guess unlocked.");
  };

  const handleDeclineFreeKick = () => {
    setPendingFreeKick(false);
    finalizeDaily(dailyState.guesses, false, Boolean(dailyState.usedFreeKick));
  };

  const handleGiveUp = () => {
    if (isDone || pendingFreeKick) return;
    hapticTap(8);
    if (mode === "practice") {
      setPracticeState((prev) => ({ ...prev, gaveUp: true }));
      return;
    }
    const nextState = { ...dailyState, gaveUp: true, promptId: prompt?.id || "" };
    setDailyState(nextState);
    saveArcadeDraft(currentSeat, "top10", dateKey, nextState);
    finalizeDaily(nextState.guesses, true, Boolean(nextState.usedFreeKick));
  };

  const handleShare = async () => {
    if (!prompt) return;
    const num = getPuzzleNumber(dateKey);
    const rowEmojis = (prompt.rows || [])
      .slice(0, 10)
      .map((r) => (foundSet.has(r[0]) ? "🟩" : "⬛"))
      .join("");
    const heart = dailyState.usedFreeKick ? " ❤️" : "";
    const text = `🔟 AFL Top-10 Blitz #${num} (${currentSeat}) — ${foundCount}/10${heart}\n${prompt.title}\n${rowEmojis}\nPlay: ${getArcadeShareUrl()}`;
    await shareResult(text, {
      gameId: "top10",
      score: todayResult?.score,
      from: currentSeat,
      onToast,
      copiedMsg: "Copied Top-10 Blitz result for WhatsApp!",
    });
  };

  const startPractice = () => {
    if (!vaultUnlocked) {
      onRequireVault?.("practice");
      return;
    }
    if (!data?.prompts?.length) return;
    hapticTap(6);
    setPracticeIdx(Math.floor(Math.random() * data.prompts.length));
    setPracticeState({ guesses: [], gaveUp: false });
    setQuery("");
    setMode("practice");
  };

  if (!data || !prompt) {
    return (
      <div className="card" style={{ padding: 18 }}>
        <span className="sub">Loading AFL Top-10 Blitz prompts...</span>
      </div>
    );
  }

  return (
    <div className="arc-game-wrap">
      <div className="arc-game-head card">
        <div>
          <div className="arc-kicker">
            GAME 2 · {prompt.cat.toUpperCase()} ·{" "}
            {mode === "daily" ? `DAILY #${getPuzzleNumber(dateKey)}` : "PRACTICE"}
          </div>
          <h3 style={{ margin: "2px 0 4px" }}>🔟 {prompt.title}</h3>
          <p className="sub" style={{ margin: 0, fontSize: 12.5 }}>
            {prompt.sub} · {MAX_GUESSES} guesses to uncover the Top 10 (+10 bonus for #1 &amp; 10/10 sweep)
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
          <span className="pill p-ok">{foundCount}/10</span>
          <span className="pill p-info">
            {Math.max(0, maxGuesses - normalizedGuesses.length)} left
          </span>
        </div>
      </div>

      {/* Daily Free Kick Last-Chance Saver */}
      {pendingFreeKick && (
        <FreeKickPrompt
          title="Out of guesses!"
          description="Use today's 1× Daily Free Kick for +1 Bonus Guess to grab another Top-10 name?"
          acceptLabel="❤️ +1 Bonus Guess"
          declineLabel="Reveal Top 10"
          onAccept={handleAcceptFreeKick}
          onDecline={handleDeclineFreeKick}
        />
      )}

      {/* Search Bar */}
      {!isDone && !pendingFreeKick && (
        <div className="arc-search-box card">
          <div style={{ display: "flex", gap: 8 }}>
            <input
              type="search"
              className="inp"
              placeholder={`Name a player in the Top 10 (${Math.max(0, maxGuesses - normalizedGuesses.length)} guesses left)...`}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && suggestions.length > 0) {
                  e.preventDefault();
                  submitGuess(suggestions[0]);
                }
              }}
            />
            {normalizedGuesses.length > 0 && (
              <button
                type="button"
                className="btn btn-sm"
                onClick={handleGiveUp}
              >
                Reveal
              </button>
            )}
          </div>
          {suggestions.length > 0 && (
            <div className="arc-sugg-list" role="listbox">
              {suggestions.map((name) => (
                <button
                  key={name}
                  type="button"
                  className="arc-sugg-item"
                  onClick={() => submitGuess(name)}
                >
                  <strong>{name}</strong>
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Misses Pill Strip */}
      {misses.length > 0 && (
        <div className="arc-miss-strip">
          <span className="sub" style={{ fontSize: 11.5, fontWeight: 700 }}>
            Misses ({misses.length}):
          </span>
          {misses.map((m) => (
            <span key={m} className="pill p-err" style={{ fontSize: 11 }}>
              &times; {m}
            </span>
          ))}
        </div>
      )}

      {/* Top-10 Reveal Board */}
      <div className="card arc-board-card">
        <div className="t10-list">
          {top10Rows.map((row, idx) => {
            const [pName, club, val, detail] = row;
            const revealed = foundSet.has(pName);
            const showMissed = isDone && !revealed;
            const rankNum = idx < 10 ? idx + 1 : 10;
            return (
              <div
                key={`${pName}-${idx}`}
                className={`t10-row ${
                  revealed ? "is-found" : showMissed ? "is-missed" : "is-hidden"
                }`}
              >
                <span className={`st-rank ${rankNum === 1 ? "st-rank-1" : ""}`}>
                  {rankNum}
                </span>
                {revealed || showMissed ? (
                  <button
                    type="button"
                    className="t10-who club-link-btn"
                    onClick={() => onOpenPlayer?.(pName)}
                  >
                    {club && <ClubBadge code={club} showCode={false} />}
                    <strong>{pName}</strong>
                    {detail && (
                      <span className="sub" style={{ fontSize: 11 }}>
                        ({detail})
                      </span>
                    )}
                  </button>
                ) : (
                  <span className="t10-blank">
                    {club ? (
                      <span className="t10-hint-club">{club}</span>
                    ) : null}
                    <span className="sub">Hidden player</span>
                  </span>
                )}
                <span className="t10-val">
                  <strong>{val}</strong>{" "}
                  <span className="sub" style={{ fontSize: 11 }}>
                    {prompt.unit}
                  </span>
                  {isDone &&
                    mode === "daily" &&
                    idx < 10 &&
                    crowdHitStats.sampleSize > 0 &&
                    crowdHitStats.slotPcts[idx] !== null && (
                      <span
                        className="arc-slot-pct"
                        title={`${crowdHitStats.slotCounts[idx]} of ${crowdHitStats.sampleSize} players got #${rankNum}`}
                      >
                        {crowdHitStats.slotPcts[idx]}%
                      </span>
                    )}
                </span>
              </div>
            );
          })}
        </div>
      </div>

      {/* Result Banner */}
      {isDone && (
        <div className={`card arc-result-card ${foundCount >= 6 ? "is-won" : "is-lost"}`}>
          <div className="arc-res-top">
            <div>
              <div className="arc-kicker">
                {foundCount === 10
                  ? "CLEAN SWEEP 10/10!"
                  : foundCount >= 6
                  ? "SOLID FOOTY BRAIN!"
                  : "TOUGH BOARD TODAY"}
              </div>
              <strong style={{ fontSize: 17 }}>
                You found {foundCount} of 10
              </strong>
              <div className="sub" style={{ fontSize: 12, marginTop: 2 }}>
                Score:{" "}
                {foundCount * 8 +
                  (prompt.rows?.[0] && foundSet.has(prompt.rows[0][0]) ? 10 : 0) +
                  (foundCount >= 10 ? 10 : 0)}
                /100 pts
              </div>
            </div>
            <div className="bar-group">
              {mode === "daily" && (
                <button type="button" className="btn btn-p btn-sm" onClick={handleShare}>
                  &#128203; Share Result
                </button>
              )}
              <button type="button" className="btn btn-sm" onClick={startPractice}>
                Next Random Board &rarr;
              </button>
            </div>
          </div>

        </div>
      )}
    </div>
  );
}
