import { useEffect, useMemo, useRef, useState } from "react";
import { clubName } from "../../data/config";
import {
  calcGridCellStats,
  mergeCrowdRowsWithSelf,
} from "../../lib/arcadeCrowdStats";
import {
  getPuzzleNumber,
  readArcadeDraft,
  saveArcadeDraft,
  seededIndex,
} from "../../lib/arcadeEngine";
import { shortPlayerName } from "../../lib/format";
import { getArcadeShareUrl } from "../../lib/arcadeService";
import { shareResult } from "../../lib/arcadeShare";
import { FESTIVE_GRID_BY_DATE } from "../../lib/festiveTheme";
import { hapticTap } from "../../lib/haptics";
import { ClubBadge } from "../ClubBadge";
import { FreeKickPrompt } from "./FreeKickPrompt";

const MAX_GUESSES = 9;
// New harder v2 puzzles (Club x Club, Wildcard, Curveballs, Spicy Milestones)
// activate starting tomorrow (2026-12-20 Melbourne time) so today's (2026-12-19)
// already-played daily grids and past archive days remain untouched.
const GRID_V2_START_DATE = "2026-12-20";
const VIC_CLUBS = new Set([
  "CAR",
  "COL",
  "ESS",
  "GEE",
  "HAW",
  "MEL",
  "NTH",
  "RIC",
  "STK",
  "WBD",
]);

const PUZZLE_FORMAT_META = {
  trade: { label: "🔀 Trade Grid", desc: "Club × Club + Milestone" },
  curveball: { label: "🎯 Curveball Grid", desc: "Clubs + Tough Stats & Curveball" },
  clubxclub: { label: "🔥 Pure Club × Club", desc: "All 9 squares are Club Crossovers" },
  wildcard: { label: "⚡ Wildcard Grid", desc: "Milestones & Curveballs on both axes" },
  christmas: { label: "🎅 Christmas Special Grid", desc: "Have a Darren Jolly Christmas!" },
};

let cachedData = null;
let dataPromise = null;
function loadGridData() {
  if (cachedData) return Promise.resolve(cachedData);
  if (!dataPromise) {
    dataPromise = import("../../data/arcadeGridData").then((m) => {
      cachedData = {
        milestones: m.GRID_MILESTONES || {},
        players: m.GRID_PLAYERS || [],
        puzzles: m.GRID_PUZZLES || [],
        puzzlesV1: m.GRID_PUZZLES_V1 || [],
      };
      return cachedData;
    });
  }
  return dataPromise;
}

function getSurnameInitial(name) {
  const parts = String(name || "").trim().split(/\s+/);
  const last = (parts[parts.length - 1] || "").replace(/[^A-Za-z]/g, "");
  return (last[0] || "").toUpperCase();
}

function getFirstInitial(name) {
  const first = String(name || "").trim().replace(/[^A-Za-z]/g, "");
  return (first[0] || "").toUpperCase();
}

function playerMatchesCrit(pl, critId, milestones) {
  if (!pl || !critId) return false;
  if (critId.startsWith("c:")) {
    return pl[1].includes(critId.slice(2));
  }
  if (!critId.includes(":")) {
    return pl[1].includes(critId);
  }
  switch (critId) {
    case "m:clubs3":
      return pl[1].length >= 3;
    case "m:oneclub200":
      return pl[1].length === 1 && (pl[2] & 1) !== 0;
    case "x:ret":
      return (pl[2] & 512) === 0;
    case "x:vic_inter":
      return (
        pl[1].some((c) => VIC_CLUBS.has(c)) &&
        pl[1].some((c) => !VIC_CLUBS.has(c))
      );
    case "x:nonvic":
      return pl[1].length > 0 && pl[1].every((c) => !VIC_CLUBS.has(c));
    case "x:vic_only":
      return pl[1].length > 0 && pl[1].every((c) => VIC_CLUBS.has(c));
    default: {
      if (critId.startsWith("x:sn_")) {
        return getSurnameInitial(pl[0]) === critId.slice(5).toUpperCase();
      }
      if (critId.startsWith("x:fn_")) {
        return getFirstInitial(pl[0]) === critId.slice(5).toUpperCase();
      }
      const meta = milestones[critId];
      if (!meta || !meta.bit) return false;
      return (pl[2] & meta.bit) !== 0;
    }
  }
}

function CritHeader({ critId, milestones }) {
  if (critId.startsWith("c:") || !critId.includes(":")) {
    const code = critId.startsWith("c:") ? critId.slice(2) : critId;
    return (
      <div className="fg-crit">
        <ClubBadge code={code} showCode={false} />
        <span className="fg-crit-lbl">{code}</span>
        <span className="fg-crit-sub">{clubName(code).split(" ")[0]}</span>
      </div>
    );
  }
  const meta = milestones[critId];
  const isCurve = critId.startsWith("x:") || meta?.kind === "curve";
  return (
    <div className={`fg-crit ${isCurve ? "is-curve" : "is-mile"}`}>
      {meta?.sub && <span className="fg-crit-tag">{meta.sub}</span>}
      <span className="fg-crit-lbl">{meta?.label || critId}</span>
    </div>
  );
}

export function FootyGridGame({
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
  const [data, setData] = useState(() => cachedData);
  const [mode, setMode] = useState("daily");
  const [practiceIdx, setPracticeIdx] = useState(0);
  const [activeCell, setActiveCell] = useState(null); // 0..8
  const [inspectCell, setInspectCell] = useState(null); // 0..8 when done
  const [query, setQuery] = useState("");
  const [wrongMsg, setWrongMsg] = useState("");
  const [pendingFreeKick, setPendingFreeKick] = useState(false);

  const [dailyState, setDailyState] = useState(() => {
    if (Array.isArray(todayResult?.cells)) {
      return {
        cells: todayResult.cells
          .slice(0, 9)
          .map((c) => (!c ? null : typeof c === "string" ? { p: c, c: "" } : c)),
        guessesUsed: todayResult.guessesUsed ?? MAX_GUESSES,
        gaveUp: Boolean(todayResult.gaveUp),
        extraGuesses: todayResult.usedFreeKick ? 1 : 0,
        usedFreeKick: Boolean(todayResult.usedFreeKick),
      };
    }
    const draft = readArcadeDraft(currentSeat, "grid", dateKey);
    const cells =
      Array.isArray(draft?.cells) && draft.cells.length === 9
        ? draft.cells
        : Array(9).fill(null);
    const filled = cells.filter(Boolean).length;
    if (String(dateKey || "") === "2026-12-25" && draft && !draft.xmasFix) {
      const refunded = {
        cells,
        guessesUsed: filled,
        gaveUp: false,
        xmasFix: true,
        extraGuesses: 0,
        usedFreeKick: false,
      };
      saveArcadeDraft(currentSeat, "grid", dateKey, refunded);
      return refunded;
    }
    return {
      cells,
      guessesUsed: Number(draft?.guessesUsed) || 0,
      gaveUp: Boolean(draft?.gaveUp),
      xmasFix: Boolean(draft?.xmasFix),
      extraGuesses: Number(draft?.extraGuesses) || 0,
      usedFreeKick: Boolean(draft?.usedFreeKick),
    };
  });

  const [practiceState, setPracticeState] = useState({
    cells: Array(9).fill(null),
    guessesUsed: 0,
    gaveUp: false,
    extraGuesses: 0,
    usedFreeKick: false,
  });

  useEffect(() => {
    if (cachedData) return;
    let active = true;
    loadGridData().then((d) => {
      if (active) setData(d);
    });
    return () => {
      active = false;
    };
  }, []);

  const festiveGrid =
    mode === "daily" ? FESTIVE_GRID_BY_DATE[String(dateKey || "")] || null : null;

  const puzzle = useMemo(() => {
    if (festiveGrid) return festiveGrid.puzzle;
    if (!data?.puzzles?.length) return null;
    if (mode === "practice") {
      return data.puzzles[practiceIdx % data.puzzles.length];
    }
    if (
      String(dateKey || "") < GRID_V2_START_DATE &&
      data.puzzlesV1?.length > 0
    ) {
      const idx = seededIndex(dateKey, "grid_v1", data.puzzlesV1.length);
      return data.puzzlesV1[idx];
    }
    const idx = seededIndex(dateKey, "grid_v2", data.puzzles.length);
    return data.puzzles[idx];
  }, [festiveGrid, data, mode, practiceIdx, dateKey]);

  const active = mode === "daily" ? dailyState : practiceState;
  const maxGuesses = MAX_GUESSES + (active.extraGuesses || 0);
  const filledCount = active.cells.filter(Boolean).length;
  const isDone =
    !pendingFreeKick &&
    (filledCount >= 9 ||
      active.guessesUsed >= maxGuesses ||
      active.gaveUp ||
      (mode === "daily" && Boolean(todayResult)));

  const usedPlayers = useMemo(
    () => new Set(active.cells.filter(Boolean).map((c) => c.p)),
    [active.cells]
  );

  const suggestions = useMemo(() => {
    if (!data?.players?.length || !query.trim() || activeCell == null || isDone || pendingFreeKick) {
      return [];
    }
    const qTokens = query
      .trim()
      .toLowerCase()
      .replace(/['’.()-]/g, "")
      .split(/\s+/)
      .filter(Boolean);
    if (!qTokens.length) return [];
    return data.players
      .filter((pl) => {
        if (usedPlayers.has(pl[0])) return false;
        const hay = pl[0].toLowerCase().replace(/['’.()-]/g, "");
        return qTokens.every((tk) => hay.includes(tk));
      })
      .sort((a, b) => {
        const aAct = (a[2] & 512) ? 1 : 0;
        const bAct = (b[2] & 512) ? 1 : 0;
        if (aAct !== bAct) return bAct - aAct;
        return a[0].localeCompare(b[0]);
      })
      .slice(0, 10);
  }, [data, query, activeCell, isDone, pendingFreeKick, usedPlayers]);

  const finalizeDaily = (cells, guessesUsed, gaveUp, fkUsed = Boolean(dailyState.usedFreeKick)) => {
    const correct = cells.filter(Boolean).length;
    const score = correct * 10 + (correct === 9 ? 10 : 0);
    onCompleteDaily?.("grid", {
      won: correct >= 5,
      score,
      correct,
      summary: fkUsed ? `${correct}/9 ❤️` : `${correct}/9`,
      cells,
      guessesUsed,
      gaveUp,
      usedFreeKick: fkUsed,
    });
  };

  const recoveredRef = useRef(false);
  useEffect(() => {
    if (
      mode !== "daily" ||
      !puzzle ||
      !isDone ||
      pendingFreeKick ||
      todayResult ||
      recoveredRef.current
    ) {
      return;
    }
    recoveredRef.current = true;
    const cells = dailyState.cells || Array(9).fill(null);
    const correct = cells.filter(Boolean).length;
    const score = correct * 10 + (correct === 9 ? 10 : 0);
    const fkUsed = Boolean(dailyState.usedFreeKick);
    onCompleteDaily?.("grid", {
      won: correct >= 5,
      score,
      correct,
      summary: fkUsed ? `${correct}/9 ❤️` : `${correct}/9`,
      cells,
      guessesUsed: Number(dailyState.guessesUsed) || 0,
      gaveUp: Boolean(dailyState.gaveUp),
      usedFreeKick: fkUsed,
    });
  }, [mode, puzzle, isDone, pendingFreeKick, todayResult, dailyState, onCompleteDaily]);

  const handlePickPlayer = (pl) => {
    if (!puzzle || activeCell == null || isDone || pendingFreeKick) return;
    const r = Math.floor(activeCell / 3);
    const c = activeCell % 3;
    const rCrit = puzzle[0][r];
    const cCrit = puzzle[1][c];
    const ok =
      playerMatchesCrit(pl, rCrit, data.milestones) &&
      playerMatchesCrit(pl, cCrit, data.milestones);

    const nextUsed = active.guessesUsed + 1;
    const nextCells = [...active.cells];

    if (ok) {
      hapticTap([8, 18, 10]);
      nextCells[activeCell] = { p: pl[0], c: pl[1][pl[1].length - 1] || "" };
      setWrongMsg("");
      setActiveCell(null);
      setQuery("");
    } else {
      hapticTap(14);
      setWrongMsg(`${pl[0]} doesn't match both criteria! (-1 guess)`);
      setQuery("");
    }

    const nextState = {
      ...active,
      cells: nextCells,
      guessesUsed: nextUsed,
      gaveUp: false,
    };
    if (mode === "practice") {
      setPracticeState(nextState);
      return;
    }

    setDailyState(nextState);
    saveArcadeDraft(currentSeat, "grid", dateKey, nextState);

    const filledNow = nextCells.filter(Boolean).length;
    if (filledNow >= 9) {
      setActiveCell(null);
      finalizeDaily(nextCells, nextUsed, false, Boolean(nextState.usedFreeKick));
    } else if (nextUsed >= maxGuesses) {
      setActiveCell(null);
      if (freeKickAvailable && !nextState.usedFreeKick && !todayResult) {
        setPendingFreeKick(true);
      } else {
        finalizeDaily(nextCells, nextUsed, false, Boolean(nextState.usedFreeKick));
      }
    }
  };

  const handleAcceptFreeKick = () => {
    onUseFreeKick?.("grid");
    const nextState = {
      ...dailyState,
      extraGuesses: (dailyState.extraGuesses || 0) + 1,
      usedFreeKick: true,
    };
    setDailyState(nextState);
    saveArcadeDraft(currentSeat, "grid", dateKey, nextState);
    setPendingFreeKick(false);
    setWrongMsg("");
    onToast?.("❤️ Free Kick used! +1 Bonus Guess unlocked.");
  };

  const handleDeclineFreeKick = () => {
    setPendingFreeKick(false);
    finalizeDaily(
      dailyState.cells,
      dailyState.guessesUsed,
      false,
      Boolean(dailyState.usedFreeKick)
    );
  };

  const handleGiveUp = () => {
    if (isDone || pendingFreeKick) return;
    hapticTap(8);
    setActiveCell(null);
    if (mode === "practice") {
      setPracticeState((prev) => ({ ...prev, gaveUp: true }));
      return;
    }
    const nextState = { ...dailyState, gaveUp: true };
    setDailyState(nextState);
    saveArcadeDraft(currentSeat, "grid", dateKey, nextState);
    finalizeDaily(nextState.cells, nextState.guessesUsed, true, Boolean(nextState.usedFreeKick));
  };

  const inspectAnswers = useMemo(() => {
    if (!isDone || inspectCell == null || !puzzle || !data) return [];
    const r = Math.floor(inspectCell / 3);
    const c = inspectCell % 3;
    return data.players.filter(
      (pl) =>
        playerMatchesCrit(pl, puzzle[0][r], data.milestones) &&
        playerMatchesCrit(pl, puzzle[1][c], data.milestones)
    );
  }, [isDone, inspectCell, puzzle, data]);

  const gridCrowdStats = useMemo(() => {
    if (!isDone || mode !== "daily") {
      return { totalSample: 0, otherPlayersCount: 0, cells: [] };
    }
    const merged = mergeCrowdRowsWithSelf(todayCrowdRows, currentPlayerId, {
      cells: active.cells.map((c) => c?.p || ""),
    });
    return calcGridCellStats(merged, active.cells, currentPlayerId);
  }, [isDone, mode, todayCrowdRows, currentPlayerId, active.cells]);

  const uniqueCrewSquares = useMemo(() => {
    if (!isDone || mode !== "daily" || gridCrowdStats.otherPlayersCount === 0) {
      return 0;
    }
    return gridCrowdStats.cells.filter(
      (cs) => cs.myName && cs.myMatchOthers === 0
    ).length;
  }, [isDone, mode, gridCrowdStats]);

  const handleShare = async () => {
    const num = getPuzzleNumber(dateKey);
    const rows = [0, 1, 2].map((r) =>
      [0, 1, 2]
        .map((c) => (active.cells[r * 3 + c] ? "🟩" : "⬛"))
        .join("")
    );
    const heart = dailyState.usedFreeKick ? " ❤️" : "";
    const text = `🧩 Footy Grid #${num} (${currentSeat}) — ${filledCount}/9${heart}\n${rows.join("\n")}\nPlay: ${getArcadeShareUrl()}`;
    await shareResult(text, {
      gameId: "grid",
      score: todayResult?.score,
      from: currentSeat,
      onToast,
      copiedMsg: "Copied Footy Grid result for WhatsApp!",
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
    setPracticeState({
      cells: Array(9).fill(null),
      guessesUsed: 0,
      gaveUp: false,
      extraGuesses: 0,
      usedFreeKick: false,
    });
    setActiveCell(null);
    setInspectCell(null);
    setQuery("");
    setWrongMsg("");
    setMode("practice");
  };

  if (!data || !puzzle) {
    return (
      <div className="card" style={{ padding: 18 }}>
        <span className="sub">Loading Footy Grid database...</span>
      </div>
    );
  }

  const [rowCrits, colCrits, puzzleFormat] = puzzle;
  const formatMeta = puzzleFormat ? PUZZLE_FORMAT_META[puzzleFormat] : null;

  return (
    <div className="arc-game-wrap">
      <div className="arc-game-head card">
        <div>
          <div className="arc-kicker">
            GAME 3 · AFL IMMACULATE GRID ·{" "}
            {mode === "daily" ? `DAILY #${getPuzzleNumber(dateKey)}` : "PRACTICE"}
          </div>
          <div
            style={{
              display: "flex",
              alignItems: "center",
              gap: 8,
              flexWrap: "wrap",
              margin: "2px 0 4px",
            }}
          >
            <h3 style={{ margin: 0 }}>🧩 Footy Grid 3×3</h3>
            {formatMeta && (
              <span className="fg-format-pill" title={formatMeta.desc}>
                {formatMeta.label}
              </span>
            )}
          </div>
          <p className="sub" style={{ margin: 0, fontSize: 12.5 }}>
            {formatMeta
              ? `${formatMeta.desc} (2010–2026 players). Tap a square to pick a unique player matching both row & column.`
              : "Modern AFL players (2010–2026). Tap a square to pick a unique player matching both row & column."}
          </p>
        </div>
        <div className="bar-group">
          <div className="seg">
            <button
              type="button"
              className={mode === "daily" ? "active" : ""}
              onClick={() => {
                setActiveCell(null);
                setInspectCell(null);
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
          <span className="pill p-ok">{filledCount}/9</span>
          <span className="pill p-info">
            {Math.max(0, maxGuesses - active.guessesUsed)} left
          </span>
        </div>
      </div>

      {/* Daily Free Kick Last-Chance Saver */}
      {pendingFreeKick && (
        <FreeKickPrompt
          title="Out of guesses!"
          description="Use today's 1× Daily Free Kick for +1 Bonus Guess to fill another square?"
          acceptLabel="❤️ +1 Bonus Guess"
          declineLabel="Finish Grid"
          onAccept={handleAcceptFreeKick}
          onDecline={handleDeclineFreeKick}
        />
      )}

      {/* 3x3 Board */}
      <div className="card arc-board-card">
        <div className="fg-matrix">
          <div className="fg-corner">
            {!isDone && active.guessesUsed > 0 && (
              <button
                type="button"
                className="btn btn-sm"
                style={{ fontSize: 10.5, padding: "4px 7px" }}
                onClick={handleGiveUp}
              >
                Give Up
              </button>
            )}
          </div>
          {colCrits.map((cid) => (
            <div key={`col-${cid}`} className="fg-col-head">
              <CritHeader critId={cid} milestones={data.milestones} />
            </div>
          ))}

          {rowCrits.map((rid, rIdx) => (
            <div key={`row-${rid}`} className="fg-row-wrap" style={{ display: "contents" }}>
              <div className="fg-row-head">
                <CritHeader critId={rid} milestones={data.milestones} />
              </div>
              {colCrits.map((cid, cIdx) => {
                const idx = rIdx * 3 + cIdx;
                const filled = active.cells[idx];
                const isSel = activeCell === idx || inspectCell === idx;
                const cellStat =
                  isDone && mode === "daily" ? gridCrowdStats.cells[idx] : null;
                return (
                  <button
                    key={`${rid}-${cid}`}
                    type="button"
                    className={`fg-cell ${filled ? "is-filled" : ""} ${
                      isSel ? "is-selected" : ""
                    }`}
                    onClick={() => {
                      hapticTap(6);
                      if (isDone) {
                        setInspectCell((cur) => (cur === idx ? null : idx));
                      } else if (!filled) {
                        setActiveCell(idx);
                        setWrongMsg("");
                        setQuery("");
                      }
                    }}
                  >
                    {filled ? (
                      <>
                        {filled.c && <ClubBadge code={filled.c} showCode={false} />}
                        <strong className="fg-cell-name">
                          {shortPlayerName(filled.p)}
                        </strong>
                        {cellStat && gridCrowdStats.totalSample > 0 && (
                          <span
                            className={`fg-match-tag ${
                              cellStat.myMatchOthers === 0 ? "is-unique" : ""
                            }`}
                            title={
                              cellStat.myMatchOthers === 0
                                ? `No other player chose ${filled.p} here yet`
                                : `${cellStat.myMatchOthers} other player${
                                    cellStat.myMatchOthers === 1 ? "" : "s"
                                  } also chose ${filled.p} (${cellStat.myPickPct}%)`
                            }
                          >
                            {cellStat.myMatchOthers === 0
                              ? gridCrowdStats.otherPlayersCount > 0
                                ? "Unique!"
                                : "0 others"
                              : `${cellStat.myMatchOthers} ${
                                  cellStat.myMatchOthers === 1 ? "other" : "others"
                                }`}
                          </span>
                        )}
                      </>
                    ) : (
                      <span className="fg-cell-plus">{isDone ? "?" : "+"}</span>
                    )}
                  </button>
                );
              })}
            </div>
          ))}
        </div>
      </div>

      {/* Active Cell Picker */}
      {!isDone && activeCell != null && (
        <div className="arc-search-box card">
          <div className="fg-pick-head">
            <span style={{ fontSize: 12.5, fontWeight: 700 }}>
              Square #{activeCell + 1}:{" "}
              <span style={{ color: "var(--acc)" }}>
                {rowCrits[Math.floor(activeCell / 3)].startsWith("c:")
                  ? clubName(rowCrits[Math.floor(activeCell / 3)].slice(2))
                  : data.milestones[rowCrits[Math.floor(activeCell / 3)]]?.label}
              </span>{" "}
              &times;{" "}
              <span style={{ color: "var(--acc)" }}>
                {colCrits[activeCell % 3].startsWith("c:")
                  ? clubName(colCrits[activeCell % 3].slice(2))
                  : data.milestones[colCrits[activeCell % 3]]?.label}
              </span>
            </span>
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => setActiveCell(null)}
            >
              &times;
            </button>
          </div>
          <input
            type="search"
            className="inp"
            autoFocus
            placeholder="Search AFL player (2010–2026)..."
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && suggestions.length > 0) {
                e.preventDefault();
                handlePickPlayer(suggestions[0]);
              }
            }}
          />
          {wrongMsg && (
            <div className="err" style={{ marginTop: 6 }}>
              {wrongMsg}
            </div>
          )}
          {suggestions.length > 0 && (
            <div className="arc-sugg-list" role="listbox">
              {suggestions.map((pl) => (
                <button
                  key={pl[0]}
                  type="button"
                  className="arc-sugg-item"
                  onClick={() => handlePickPlayer(pl)}
                >
                  <strong>{pl[0]}</strong>
                  <span className="sub" style={{ fontSize: 11 }}>
                    Select &rarr;
                  </span>
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Inspect Valid Answers After Completion */}
      {isDone && inspectCell != null && (
        <div className="card" style={{ padding: 12 }}>
          <div className="fg-pick-head" style={{ marginBottom: 6 }}>
            <strong>
              Square #{inspectCell + 1} Breakdown ({inspectAnswers.length} valid{" "}
              {inspectAnswers.length === 1 ? "player" : "players"})
            </strong>
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => setInspectCell(null)}
            >
              &times;
            </button>
          </div>
          {mode === "daily" &&
            gridCrowdStats.cells[inspectCell]?.topPicks?.length > 0 && (
              <div style={{ marginBottom: 10 }}>
                <div className="sub" style={{ fontSize: 11.5, fontWeight: 700, marginBottom: 5 }}>
                  Most Picked Today ({gridCrowdStats.totalSample} player
                  {gridCrowdStats.totalSample === 1 ? "" : "s"}):
                </div>
                <div className="fg-sample-chips">
                  {gridCrowdStats.cells[inspectCell].topPicks.map((tp) => (
                    <span
                      key={tp.name}
                      className={`pill ${
                        tp.name === active.cells[inspectCell]?.p ? "p-ok" : "p-warn"
                      }`}
                      style={{ fontSize: 11.5 }}
                    >
                      {tp.name} · {tp.count} ({tp.pct}%)
                    </span>
                  ))}
                </div>
              </div>
            )}
          <div className="sub" style={{ fontSize: 11.5, fontWeight: 700, marginBottom: 5 }}>
            Sample Valid Players:
          </div>
          <div className="fg-sample-chips">
            {inspectAnswers.slice(0, 12).map((pl) => (
              <span key={pl[0]} className="pill p-info" style={{ fontSize: 11.5 }}>
                {pl[0]}
              </span>
            ))}
            {inspectAnswers.length > 12 && (
              <span className="sub" style={{ fontSize: 11.5, alignSelf: "center" }}>
                +{inspectAnswers.length - 12} more
              </span>
            )}
          </div>
        </div>
      )}

      {/* Result Banner */}
      {isDone && (
        <div className={`card arc-result-card ${filledCount >= 5 ? "is-won" : "is-lost"}`}>
          <div className="arc-res-top">
            <div>
              <div className="arc-kicker">
                {filledCount === 9
                  ? "IMMACULATE 9/9!"
                  : filledCount >= 5
                  ? "GRID COMPLETE"
                  : "TOUGH GRID TODAY"}
              </div>
              <strong style={{ fontSize: 17 }}>
                {filledCount}/9 Squares · {filledCount * 10 + (filledCount === 9 ? 10 : 0)}/100 pts
              </strong>
              <div className="sub" style={{ fontSize: 12, marginTop: 2 }}>
                Tap any square on the grid above to see sample valid AFL answers.
                {uniqueCrewSquares > 0
                  ? ` ★ ${uniqueCrewSquares} unique crew pick${uniqueCrewSquares === 1 ? "" : "s"}!`
                  : ""}
              </div>
            </div>
            <div className="bar-group">
              {mode === "daily" && (
                <button type="button" className="btn btn-p btn-sm" onClick={handleShare}>
                  &#128203; Share 3×3
                </button>
              )}
              <button type="button" className="btn btn-sm" onClick={startPractice}>
                New Random Grid &rarr;
              </button>
            </div>
          </div>

        </div>
      )}
    </div>
  );
}
