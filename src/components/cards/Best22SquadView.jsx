import React, { useEffect, useMemo, useState } from "react";
import {
  fetchBest22SimPreview,
  getClubSwatch,
  playBest22Sim,
  saveBest22Squad,
} from "../../lib/cardsService.js";
import {
  playClashVictory,
  playSquadSlot,
} from "../../lib/cardsSoundEngine.js";

// Authentic AFL Best 22 formation: 6 on-field lines (18) + 4 Interchange (22 total)
const FIELD_LINES = [
  {
    id: "backs",
    label: "Full Backs",
    slots: [
      { id: "bp1", code: "BP", pos: "DEF" },
      { id: "fb", code: "FB", pos: "DEF" },
      { id: "bp2", code: "BP", pos: "DEF" },
    ],
  },
  {
    id: "halfbacks",
    label: "Half Backs",
    slots: [
      { id: "hbf1", code: "HBF", pos: "DEF" },
      { id: "chb", code: "CHB", pos: "DEF" },
      { id: "hbf2", code: "HBF", pos: "DEF" },
    ],
  },
  {
    id: "centre",
    label: "Centre",
    slots: [
      { id: "w1", code: "W", pos: "MID" },
      { id: "c", code: "C", pos: "MID" },
      { id: "w2", code: "W", pos: "MID" },
    ],
  },
  {
    id: "followers",
    label: "Followers",
    slots: [
      { id: "ruc", code: "RUC", pos: "RUC" },
      { id: "rr", code: "RR", pos: "MID" },
      { id: "rov", code: "ROV", pos: "MID" },
    ],
  },
  {
    id: "halfforwards",
    label: "Half Forwards",
    slots: [
      { id: "hff1", code: "HFF", pos: "FWD" },
      { id: "chf", code: "CHF", pos: "FWD" },
      { id: "hff2", code: "HFF", pos: "FWD" },
    ],
  },
  {
    id: "forwards",
    label: "Full Forwards",
    slots: [
      { id: "fp1", code: "FP", pos: "FWD" },
      { id: "ff", code: "FF", pos: "FWD" },
      { id: "fp2", code: "FP", pos: "FWD" },
    ],
  },
];

const INTERCHANGE_SLOTS = [
  { id: "int1", code: "INT", pos: "ANY" },
  { id: "int2", code: "INT", pos: "ANY" },
  { id: "int3", code: "INT", pos: "ANY" },
  { id: "int4", code: "INT", pos: "ANY" },
];

const ALL_SLOTS = [
  ...FIELD_LINES.flatMap((line) => line.slots),
  ...INTERCHANGE_SLOTS,
];

const CLUB_STATE = {
  CAR: "VIC",
  COL: "VIC",
  ESS: "VIC",
  GEE: "VIC",
  HAW: "VIC",
  MEL: "VIC",
  NTH: "VIC",
  RIC: "VIC",
  STK: "VIC",
  WBD: "VIC",
  ADE: "SA",
  PTA: "SA",
  FRE: "WA",
  WCE: "WA",
  GWS: "NSW",
  SYD: "NSW",
  BRL: "QLD",
  GCS: "QLD",
};

function getStorageKey(playerId) {
  return `fda_cards_best22_v1_${playerId || "guest"}`;
}

function getLeadersStorageKey(playerId) {
  return `fda_cards_best22_leaders_v1_${playerId || "guest"}`;
}

function shortSurname(fullName) {
  const parts = String(fullName || "").trim().split(/\s+/);
  if (parts.length <= 1) return parts[0] || "";
  return parts[parts.length - 1];
}

function normalisePos(pos) {
  const p = String(pos || "").toUpperCase();
  if (p.includes("RUC")) return "RUC";
  if (p.includes("DEF")) return "DEF";
  if (p.includes("FWD")) return "FWD";
  if (p.includes("MID")) return "MID";
  return "MID";
}

function hapticTap(pattern = 8) {
  try {
    if (typeof navigator !== "undefined" && typeof navigator.vibrate === "function") {
      navigator.vibrate(pattern);
    }
  } catch {
    // ignore
  }
}

export default function Best22SquadView({
  playerId,
  rosterPlayers = [],
  collection = {},
  onSimComplete,
  onOpenBest22Ladder,
  onOpenPacks,
  onToast,
}) {
  const storageKey = getStorageKey(playerId);
  const [simPreview, setSimPreview] = useState(null);
  const [simBusy, setSimBusy] = useState(false);
  const [syncBusy, setSyncBusy] = useState(false);
  const [simResult, setSimResult] = useState(null);
  const [simExpanded, setSimExpanded] = useState(false);

  useEffect(() => {
    let active = true;
    if (!playerId) return undefined;
    fetchBest22SimPreview(playerId)
      .then((res) => {
        if (!active) return;
        setSimPreview(res);
        if (res?.lastResult) setSimResult(res.lastResult);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [playerId]);

  const ownedPlayers = useMemo(() => {
    return rosterPlayers
      .filter((p) => collection?.[p.id]?.totalPulled >= 1)
      .map((p) => ({
        ...p,
        posNorm: normalisePos(p.pos),
        variant: collection[p.id]?.variant || "base",
        totalPulled: collection[p.id]?.totalPulled || 1,
      }))
      .sort((a, b) => (b.ovr || 0) - (a.ovr || 0) || a.name.localeCompare(b.name));
  }, [rosterPlayers, collection]);

  const ownedById = useMemo(
    () => new Map(ownedPlayers.map((p) => [p.id, p])),
    [ownedPlayers]
  );

  // Map of slotId -> playerId
  const [squad, setSquad] = useState(() => {
    if (typeof window === "undefined") return {};
    try {
      const raw = window.localStorage.getItem(storageKey);
      const parsed = raw ? JSON.parse(raw) : {};
      return parsed && typeof parsed === "object" ? parsed : {};
    } catch {
      return {};
    }
  });

  // Persist changes
  useEffect(() => {
    if (typeof window === "undefined") return;
    try {
      window.localStorage.setItem(storageKey, JSON.stringify(squad));
    } catch {
      // ignore
    }
  }, [storageKey, squad]);

  const leadersStorageKey = getLeadersStorageKey(playerId);
  const [leaders, setLeaders] = useState(() => {
    if (typeof window === "undefined") return { captainId: "", viceCaptainId: "" };
    try {
      const raw = window.localStorage.getItem(leadersStorageKey);
      const parsed = raw ? JSON.parse(raw) : {};
      return {
        captainId: String(parsed?.captainId || ""),
        viceCaptainId: String(parsed?.viceCaptainId || ""),
      };
    } catch {
      return { captainId: "", viceCaptainId: "" };
    }
  });

  useEffect(() => {
    if (typeof window === "undefined") return;
    try {
      window.localStorage.setItem(leadersStorageKey, JSON.stringify(leaders));
    } catch {
      // ignore
    }
  }, [leadersStorageKey, leaders]);

  // Clean out any playerIds no longer owned
  const cleanSquad = useMemo(() => {
    const out = {};
    for (const slot of ALL_SLOTS) {
      const pid = squad[slot.id];
      if (pid && ownedById.has(pid)) {
        out[slot.id] = pid;
      }
    }
    return out;
  }, [squad, ownedById]);

  const slotByPlayerId = useMemo(() => {
    const map = new Map();
    for (const [slotId, pid] of Object.entries(cleanSquad)) {
      map.set(pid, slotId);
    }
    return map;
  }, [cleanSquad]);

  const effectiveCaptainId =
    leaders.captainId && slotByPlayerId.has(leaders.captainId)
      ? leaders.captainId
      : "";
  const effectiveViceCaptainId =
    leaders.viceCaptainId &&
    leaders.viceCaptainId !== effectiveCaptainId &&
    slotByPlayerId.has(leaders.viceCaptainId)
      ? leaders.viceCaptainId
      : "";

  // Picker modal state
  const [pickingSlot, setPickingSlot] = useState(null);
  const [pickerSearch, setPickerSearch] = useState("");
  const [showAllPositions, setShowAllPositions] = useState(false);

  // Live Team OVR, Line Ratings & Expanded Chemistry (#2 State Links + #3 C/VC)
  const stats = useMemo(() => {
    const filledEntries = ALL_SLOTS.map((s) => ({
      slot: s,
      player: cleanSquad[s.id] ? ownedById.get(cleanSquad[s.id]) : null,
    })).filter((x) => x.player);

    const filledCount = filledEntries.length;
    const avgOvr =
      filledCount > 0
        ? Math.round(
            filledEntries.reduce((sum, x) => sum + (x.player.ovr || 0), 0) /
              filledCount
          )
        : 0;

    const lineAvg = (posFilter) => {
      const group = filledEntries.filter((x) => posFilter(x.slot));
      if (!group.length) return "—";
      return Math.round(
        group.reduce((sum, x) => sum + (x.player.ovr || 0), 0) / group.length
      );
    };

    const foilCount = filledEntries.filter(
      (x) =>
        x.player.variant === "silver_foil" || x.player.variant === "gold_holo"
    ).length;

    // Expanded Team Chemistry (0-100):
    // 1) Position Fit (up to 58)
    // 2) Same-Club Links (up to 18)
    // 3) State-of-Origin Soft Links (up to 12)
    // 4) Captain (C) & Vice-Captain (VC) Leadership (up to 12)
    let posPts = 0;
    let inPosCount = 0;
    const clubCounts = {};
    const stateCounts = {};
    for (const x of filledEntries) {
      if (x.slot.pos === "ANY") {
        posPts += 2;
      } else if (x.player.posNorm === x.slot.pos) {
        posPts += 50 / 18;
        inPosCount += 1;
      } else {
        posPts += 1;
      }
      const cCode = String(x.player.club || "").toUpperCase();
      if (cCode) {
        clubCounts[cCode] = (clubCounts[cCode] || 0) + 1;
        const st = CLUB_STATE[cCode];
        if (st) stateCounts[st] = (stateCounts[st] || 0) + 1;
      }
    }

    let clubPts = 0;
    let linkedClubs = 0;
    for (const cnt of Object.values(clubCounts)) {
      if (cnt >= 5) {
        clubPts += 10;
        linkedClubs += 1;
      } else if (cnt >= 3) {
        clubPts += 6;
        linkedClubs += 1;
      } else if (cnt === 2) {
        clubPts += 3;
        linkedClubs += 1;
      }
    }
    clubPts = Math.min(18, clubPts);

    let statePts = 0;
    const activeStates = [];
    for (const [st, cnt] of Object.entries(stateCounts)) {
      if (cnt >= 6) {
        statePts += 4;
        activeStates.push(`${st}×${cnt}`);
      } else if (cnt >= 3) {
        statePts += 2;
        activeStates.push(`${st}×${cnt}`);
      }
    }
    statePts = Math.min(12, statePts);

    let leaderPts = 0;
    const isStar = (p) =>
      p &&
      (p.rarity === "legendary" ||
        p.rarity === "epic" ||
        p.variant === "silver_foil" ||
        p.variant === "gold_holo");
    if (effectiveCaptainId) {
      const cap = ownedById.get(effectiveCaptainId);
      leaderPts += isStar(cap) ? 7 : 5;
    }
    if (effectiveViceCaptainId) {
      const vc = ownedById.get(effectiveViceCaptainId);
      leaderPts += isStar(vc) ? 5 : 3;
    }
    leaderPts = Math.min(12, leaderPts);

    const chemistry = Math.min(
      100,
      Math.round(posPts + clubPts + statePts + leaderPts)
    );

    return {
      filledCount,
      avgOvr,
      defAvg: lineAvg((s) => s.pos === "DEF"),
      midAvg: lineAvg((s) => s.pos === "MID" || s.pos === "RUC"),
      fwdAvg: lineAvg((s) => s.pos === "FWD"),
      foilCount,
      chemistry,
      inPosCount,
      linkedClubs,
      statePts,
      activeStates,
      leaderPts,
    };
  }, [cleanSquad, ownedById, effectiveCaptainId, effectiveViceCaptainId]);

  const handleAutoFill = () => {
    if (!ownedPlayers.length) {
      onToast?.("Open some packs first to build your Best 22!", "info");
      return;
    }
    hapticTap(10);
    playSquadSlot();
    const used = new Set();
    const next = {};

    // Pass 1: Match exact preferred position for all 18 on-field slots
    for (const slot of FIELD_LINES.flatMap((l) => l.slots)) {
      const bestMatch = ownedPlayers.find(
        (p) => !used.has(p.id) && p.posNorm === slot.pos
      );
      if (bestMatch) {
        next[slot.id] = bestMatch.id;
        used.add(bestMatch.id);
      }
    }
    // Pass 2: Fill any remaining on-field + interchange slots with highest OVR remaining
    for (const slot of ALL_SLOTS) {
      if (next[slot.id]) continue;
      const bestAny = ownedPlayers.find((p) => !used.has(p.id));
      if (bestAny) {
        next[slot.id] = bestAny.id;
        used.add(bestAny.id);
      }
    }
    setSquad(next);
    onToast?.(
      `Auto-filled your top ${Object.keys(next).length} owned cards!`,
      "ok"
    );
  };

  const handleClear = () => {
    hapticTap(6);
    setSquad({});
    onToast?.("Cleared Best 22 squad.", "info");
  };

  const handleAssignPlayer = (slotId, targetPlayerId) => {
    hapticTap(8);
    playSquadSlot();
    setSquad((prev) => {
      const next = { ...prev };
      // If player is already in another slot, swap cleanly
      const existingSlot = Object.keys(next).find(
        (k) => next[k] === targetPlayerId
      );
      const displacedPlayer = next[slotId];
      if (existingSlot && existingSlot !== slotId) {
        if (displacedPlayer) {
          next[existingSlot] = displacedPlayer;
        } else {
          delete next[existingSlot];
        }
      }
      next[slotId] = targetPlayerId;
      return next;
    });
    setPickingSlot(null);
    setPickerSearch("");
  };

  const handleRemoveFromSlot = (slotId) => {
    hapticTap(6);
    setSquad((prev) => {
      const next = { ...prev };
      delete next[slotId];
      return next;
    });
    setPickingSlot(null);
  };

  const handleShareSquad = async () => {
    if (stats.filledCount === 0) {
      onToast?.("Add players or tap Auto-Fill Best 22 first!", "info");
      return;
    }
    hapticTap(8);
    const fmtPlayer = (slot) => {
      const pid = cleanSquad[slot.id];
      const p = pid ? ownedById.get(pid) : null;
      if (!p) return "—";
      const badge =
        p.variant === "gold_holo"
          ? "✨"
          : p.variant === "silver_foil"
            ? "✦"
            : "";
      return `${shortSurname(p.name)} (${p.ovr}${badge})`;
    };

    const linesText = FIELD_LINES.map(
      (line) => `${line.label.toUpperCase()}: ${line.slots.map(fmtPlayer).join(" · ")}`
    );
    const benchText = `INT: ${INTERCHANGE_SLOTS.map(fmtPlayer).join(" · ")}`;

    const text = [
      `🏟️ My 2027 Footy Daily Arcade Best 22`,
      `⭐ Team OVR: ${stats.avgOvr} (${stats.filledCount}/22 filled · DEF ${stats.defAvg} / MID ${stats.midAvg} / FWD ${stats.fwdAvg})`,
      "",
      ...linesText,
      benchText,
      "",
      "Build yours at footy-daily-arcade.vercel.app/my-collection/squad",
    ].join("\n");

    try {
      if (navigator.share && window.innerWidth <= 720) {
        await navigator.share({ title: "My 2027 Best 22 Squad", text });
        return;
      }
    } catch {
      // fall through to clipboard
    }

    try {
      await navigator.clipboard.writeText(text);
      onToast?.("Best 22 team sheet copied to clipboard!", "ok");
    } catch {
      onToast?.("Could not copy automatically — try again.", "err");
    }
  };

  const pickerCandidates = useMemo(() => {
    if (!pickingSlot) return [];
    const q = pickerSearch.trim().toLowerCase();
    return ownedPlayers.filter((p) => {
      if (
        !showAllPositions &&
        pickingSlot.pos !== "ANY" &&
        p.posNorm !== pickingSlot.pos
      ) {
        return false;
      }
      if (q) {
        const hay = `${p.name} ${p.club} ${p.pos} ${p.guernsey}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [pickingSlot, ownedPlayers, pickerSearch, showAllPositions]);

  const renderSlotTile = (slot, isBench = false) => {
    const pid = cleanSquad[slot.id];
    const p = pid ? ownedById.get(pid) : null;
    const swatch = p ? getClubSwatch(p.club) : null;
    const variantCls =
      p?.variant === "gold_holo"
        ? "is-gold-holo"
        : p?.variant === "silver_foil"
          ? "is-silver-foil"
          : "";
    const outOfPos =
      p && slot.pos !== "ANY" && p.posNorm !== slot.pos;
    const isCaptain = Boolean(p && p.id === effectiveCaptainId);
    const isViceCaptain = Boolean(p && p.id === effectiveViceCaptainId);

    return (
      <button
        key={slot.id}
        type="button"
        className={`b22-slot ${p ? "is-filled" : "is-empty"} ${
          isBench ? "is-bench" : ""
        } ${variantCls}`}
        onClick={() => {
          hapticTap(5);
          setShowAllPositions(slot.pos === "ANY");
          setPickerSearch("");
          setPickingSlot(slot);
        }}
        title={
          p
            ? `${p.name} (${p.club}, ${p.ovr} OVR ${p.posNorm})${isCaptain ? " · CAPTAIN" : isViceCaptain ? " · VICE-CAPTAIN" : ""} — tap to swap or set C/VC`
            : `Tap to assign ${slot.code} (${slot.pos})`
        }
      >
        <span className="b22-slot-pos">
          {slot.code}
          {outOfPos ? "*" : ""}
        </span>
        {isCaptain && (
          <span className="b22-leader-badge is-cap" title="Team Captain">
            C
          </span>
        )}
        {isViceCaptain && (
          <span className="b22-leader-badge is-vc" title="Vice-Captain">
            VC
          </span>
        )}
        {p ? (
          <>
            <span
              className="b22-slot-clubbar"
              style={{
                background: `linear-gradient(90deg, ${swatch.primary}, ${swatch.accent})`,
              }}
            />
            <span className="b22-slot-ovr">{p.ovr}</span>
            <span className="b22-slot-name">{shortSurname(p.name)}</span>
            <span className="b22-slot-meta">
              #{p.guernsey} · {p.club.slice(0, 3).toUpperCase()}
            </span>
          </>
        ) : (
          <>
            <span className="b22-slot-plus">+</span>
            <span className="b22-slot-hint">{slot.pos === "ANY" ? "Bench" : slot.pos}</span>
          </>
        )}
      </button>
    );
  };

  const handleRunWeeklySim = async () => {
    if (simBusy || !playerId) return;
    setSimBusy(true);
    hapticTap(10);
    try {
      const squadIds = ALL_SLOTS.map((s) => cleanSquad[s.id]).filter(Boolean);
      const res = await playBest22Sim(playerId, squadIds, stats.chemistry);
      setSimResult(res.result);
      setSimExpanded(true);
      setSimPreview((prev) => ({
        ...(prev || {}),
        playedThisWeek: true,
        lastResult: res.result,
      }));
      if (res.result?.outcome === "win") {
        playClashVictory();
        onToast?.(
          `🏆 Best 22 Victory! +${res.result.tokensEarned} 🪙 & 1 Small Standard Pack!`,
          "ok"
        );
      } else {
        playClashVictory(false);
        onToast?.(
          `🏟️ Matchday complete! +${res.result?.tokensEarned || 10} 🪙 earned.`,
          "info"
        );
      }
      await onSimComplete?.();
    } catch (err) {
      onToast?.(err?.message || "Could not simulate matchday.", "err");
    } finally {
      setSimBusy(false);
    }
  };

  const handlePublishSquad = async () => {
    if (syncBusy || !playerId || stats.filledCount < 18) return;
    setSyncBusy(true);
    hapticTap(8);
    try {
      const squadIds = ALL_SLOTS.map((s) => cleanSquad[s.id]).filter(Boolean);
      await saveBest22Squad(
        playerId,
        squadIds,
        stats.chemistry,
        effectiveCaptainId,
        effectiveViceCaptainId
      );
      await onSimComplete?.();
      onToast?.("🏟️ Best 22 published to the Live Community Ladder!", "ok");
    } catch (err) {
      onToast?.(err?.message || "Could not publish Best 22.", "err");
    } finally {
      setSyncBusy(false);
    }
  };

  const oppSwatch = simPreview?.opponent?.club
    ? getClubSwatch(simPreview.opponent.club)
    : null;
  const canSim =
    Boolean(playerId) &&
    !simPreview?.playedThisWeek &&
    ownedPlayers.length >= (simPreview?.minSquad || 18);

  return (
    <div className="b22-wrap">
      {/* Top Team OVR & Actions Bar */}
      <div className="b22-header-card">
        <div className="b22-ovr-block">
          <div className="b22-ovr-circle">
            <span className="b22-ovr-num">{stats.avgOvr || "—"}</span>
            <span className="b22-ovr-lbl">TEAM OVR</span>
          </div>
          <div className="b22-line-stats">
            <div className="b22-title-row">
              <strong>My 2027 Best 22</strong>
              <span className="b22-filled-pill">{stats.filledCount}/22</span>
              <span
                className="b22-chem-pill"
                title={`Team Chemistry ${stats.chemistry}/100 · Pos Fit ${stats.inPosCount}/18 · ${stats.linkedClubs} Club Links · State Soft Links +${stats.statePts} (${stats.activeStates.join(", ") || "none"}) · C/VC Leadership +${stats.leaderPts}/12. Boosts Weekly Matchday Sim by up to +3.5 OVR!`}
              >
                🧪 {stats.chemistry} CHEM
              </span>
            </div>
            <div className="b22-line-pills">
              <span>DEF <strong>{stats.defAvg}</strong></span>
              <span>MID <strong>{stats.midAvg}</strong></span>
              <span>FWD <strong>{stats.fwdAvg}</strong></span>
              {stats.foilCount > 0 && (
                <span className="is-foil">✨ {stats.foilCount} Foil</span>
              )}
            </div>
          </div>
        </div>

        <div className="b22-actions">
          <button
            type="button"
            className="btn btn-sm btn-p"
            onClick={handleAutoFill}
            disabled={ownedPlayers.length === 0}
          >
            ⚡ Auto-Fill
          </button>
          {stats.filledCount >= 18 && (
            <button
              type="button"
              className="btn btn-sm"
              onClick={handlePublishSquad}
              disabled={syncBusy}
              title="Publish your current Best 22 & Chemistry to the live Community Ladder"
            >
              {syncBusy ? "Saving..." : "☁️ Publish"}
            </button>
          )}
          {onOpenBest22Ladder && (
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => {
                hapticTap(6);
                onOpenBest22Ladder();
              }}
              title="View the Live Best 22 Community Ladder"
            >
              🏆 Ladder
            </button>
          )}
          <button
            type="button"
            className="btn btn-sm"
            onClick={handleShareSquad}
            disabled={stats.filledCount === 0}
          >
            📤 Share
          </button>
          {stats.filledCount > 0 && (
            <button
              type="button"
              className="btn btn-sm"
              onClick={handleClear}
              title="Clear all 22 slots"
            >
              Clear
            </button>
          )}
        </div>
      </div>

      {/* #11 — Weekly Best 22 Simulated Matchday Bar */}
      {simPreview && (
        <div className="b22-sim-card">
          <div className="b22-sim-top">
            <div className="b22-sim-info">
              <div className="b22-sim-kicker">
                🏟️ WEEKLY MATCHDAY SIM · 1 PER WEEK
              </div>
              <div className="b22-sim-matchup">
                <span>Your Best 22</span>
                <span className="b22-sim-vs">vs</span>
                {oppSwatch && (
                  <span
                    className="b22-sim-opp-dot"
                    style={{
                      background: `linear-gradient(135deg, ${oppSwatch.primary}, ${oppSwatch.accent})`,
                    }}
                  />
                )}
                <strong>
                  {simPreview.opponent?.club || "AFL"} AI Best 22
                </strong>
                <small>(Avg {simPreview.opponent?.avgOvr} OVR)</small>
              </div>
              <div className="b22-sim-sub">
                {simResult
                  ? `Final: You ${simResult.userDisplay} vs ${simResult.opponentClub} ${simResult.oppDisplay} · +${simResult.tokensEarned} 🪙${simResult.bonusPackGranted ? " + 1 Small Pack" : ""}`
                  : ownedPlayers.length < (simPreview.minSquad || 18)
                    ? `Collect ${simPreview.minSquad || 18} cards to play (${ownedPlayers.length}/${simPreview.minSquad || 18})`
                    : "Win: +15 🪙 + Small Standard Pack · Draw: +15 🪙 · Loss: +10 🪙"}
              </div>
            </div>

            <div className="b22-sim-ctas">
              {simResult ? (
                <>
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={() => setSimExpanded((v) => !v)}
                  >
                    {simExpanded ? "Hide Scoreboard" : "View Scoreboard"}
                  </button>
                  {simResult.bonusPackGranted && onOpenPacks && (
                    <button
                      type="button"
                      className="btn btn-sm btn-p"
                      onClick={onOpenPacks}
                    >
                      🃏 Open Pack
                    </button>
                  )}
                </>
              ) : (
                <button
                  type="button"
                  className="btn btn-sm btn-p"
                  disabled={!canSim || simBusy}
                  onClick={handleRunWeeklySim}
                >
                  {simBusy ? "Simulating..." : "🏉 Bounce the Ball"}
                </button>
              )}
            </div>
          </div>

          {simResult && simExpanded && (
            <div className="b22-sim-board">
              <div className="b22-sim-quarters">
                {(simResult.quarters || []).map((q) => (
                  <div
                    key={q.quarter}
                    className={`b22-sim-q ${q.label === "FT" ? "is-ft" : ""}`}
                  >
                    <span className="b22-sim-qlbl">{q.label}</span>
                    <strong>{q.userDisplay}</strong>
                    <small>{q.oppDisplay}</small>
                  </div>
                ))}
              </div>
              {Array.isArray(simResult.bog) && simResult.bog.length > 0 && (
                <div className="b22-sim-bog">
                  <span className="b22-sim-bog-lbl">🏅 Best on Ground:</span>
                  {simResult.bog.map((b) => (
                    <span key={b.id} className="b22-sim-bog-chip">
                      <strong>{b.votes}v</strong> {b.name} ({b.statLine})
                    </span>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* AFL Footy Oval Pitch */}
      <div className="b22-oval" role="region" aria-label="Best 22 AFL Footy Oval">
        <div className="b22-oval-markings" aria-hidden="true">
          <div className="b22-arc is-top" />
          <div className="b22-centre-square">
            <div className="b22-centre-circle" />
          </div>
          <div className="b22-arc is-bottom" />
        </div>

        <div className="b22-pitch-lines">
          {FIELD_LINES.map((line) => (
            <div key={line.id} className="b22-line">
              <div className="b22-line-label">{line.label}</div>
              <div className="b22-line-slots">
                {line.slots.map((slot) => renderSlotTile(slot, false))}
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* 4-Player Interchange Bench */}
      <div className="b22-bench-card">
        <div className="b22-bench-head">
          <strong>Interchange Bench (4)</strong>
          <span className="sub">Any position · tap any slot to assign or swap</span>
        </div>
        <div className="b22-bench-slots">
          {INTERCHANGE_SLOTS.map((slot) => renderSlotTile(slot, true))}
        </div>
      </div>

      {/* Slot Picker Modal */}
      {pickingSlot && (
        <div
          className="cards-modal-backdrop"
          style={{ zIndex: 1450 }}
          onClick={(e) => {
            if (e.target === e.currentTarget) setPickingSlot(null);
          }}
        >
          <div
            className="cards-modal-card b22-picker-modal"
            role="dialog"
            aria-modal="true"
            aria-label={`Select player for ${pickingSlot.code}`}
          >
            <div className="cards-modal-head">
              <div>
                <h3 style={{ margin: 0, fontSize: 16 }}>
                  Assign {pickingSlot.code}{" "}
                  {pickingSlot.pos !== "ANY" ? `(${pickingSlot.pos})` : "(Bench)"}
                </h3>
                <div className="sub" style={{ fontSize: 12 }}>
                  Choose from your {ownedPlayers.length} owned cards
                </div>
              </div>
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => setPickingSlot(null)}
                aria-label="Close"
              >
                &times;
              </button>
            </div>

            {cleanSquad[pickingSlot.id] && (() => {
              const curPid = cleanSquad[pickingSlot.id];
              const curPlayer = ownedById.get(curPid);
              const isCap = curPid === effectiveCaptainId;
              const isVc = curPid === effectiveViceCaptainId;
              return curPlayer ? (
                <div className="b22-leader-picker-bar">
                  <span style={{ fontSize: 12, fontWeight: 800 }}>
                    {curPlayer.name}
                  </span>
                  <div style={{ display: "flex", gap: 6 }}>
                    <button
                      type="button"
                      className={`btn btn-sm ${isCap ? "btn-p" : ""}`}
                      onClick={() => {
                        hapticTap(7);
                        setLeaders((prev) => ({
                          captainId: isCap ? "" : curPid,
                          viceCaptainId:
                            prev.viceCaptainId === curPid ? "" : prev.viceCaptainId,
                        }));
                        onToast?.(
                          isCap
                            ? `Removed Captaincy from ${curPlayer.name}`
                            : `👑 ${curPlayer.name} named Best 22 Captain!`,
                          "ok"
                        );
                      }}
                    >
                      {isCap ? "✓ Captain (C)" : "👑 Set Captain (C)"}
                    </button>
                    <button
                      type="button"
                      className={`btn btn-sm ${isVc ? "btn-p" : ""}`}
                      onClick={() => {
                        hapticTap(7);
                        setLeaders((prev) => ({
                          captainId: prev.captainId === curPid ? "" : prev.captainId,
                          viceCaptainId: isVc ? "" : curPid,
                        }));
                        onToast?.(
                          isVc
                            ? `Removed Vice-Captaincy from ${curPlayer.name}`
                            : `⭐ ${curPlayer.name} named Vice-Captain!`,
                          "ok"
                        );
                      }}
                    >
                      {isVc ? "✓ Vice-Captain (VC)" : "⭐ Set VC"}
                    </button>
                  </div>
                </div>
              ) : null;
            })()}

            <div className="b22-picker-controls">
              <input
                type="search"
                className="binder-search"
                placeholder="Search owned players or club…"
                value={pickerSearch}
                onChange={(e) => setPickerSearch(e.target.value)}
                autoFocus
              />
              <div className="b22-picker-toggles">
                {pickingSlot.pos !== "ANY" && (
                  <button
                    type="button"
                    className={`binder-chip ${!showAllPositions ? "is-active" : ""}`}
                    onClick={() => setShowAllPositions((v) => !v)}
                  >
                    {showAllPositions
                      ? `Showing All Positions`
                      : `${pickingSlot.pos} Only · Show All`}
                  </button>
                )}
                {cleanSquad[pickingSlot.id] && (
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={() => handleRemoveFromSlot(pickingSlot.id)}
                  >
                    Remove Current
                  </button>
                )}
              </div>
            </div>

            <div className="b22-picker-list">
              {pickerCandidates.length === 0 ? (
                <div className="cards-empty" style={{ padding: "24px 12px" }}>
                  No matching owned cards found.{" "}
                  {!showAllPositions && pickingSlot.pos !== "ANY" && (
                    <button
                      type="button"
                      className="btn btn-sm"
                      style={{ marginTop: 8 }}
                      onClick={() => setShowAllPositions(true)}
                    >
                      Show all positions
                    </button>
                  )}
                </div>
              ) : (
                pickerCandidates.slice(0, 120).map((p) => {
                  const swatch = getClubSwatch(p.club);
                  const assignedSlotId = slotByPlayerId.get(p.id);
                  const isHere = assignedSlotId === pickingSlot.id;
                  const assignedSlotCode = assignedSlotId
                    ? ALL_SLOTS.find((s) => s.id === assignedSlotId)?.code
                    : null;
                  return (
                    <button
                      key={p.id}
                      type="button"
                      className={`b22-picker-row ${isHere ? "is-current" : ""} ${
                        assignedSlotId && !isHere ? "is-assigned" : ""
                      }`}
                      onClick={() => handleAssignPlayer(pickingSlot.id, p.id)}
                    >
                      <span
                        className="b22-picker-swatch"
                        style={{
                          background: `linear-gradient(135deg, ${swatch.primary}, ${swatch.accent})`,
                        }}
                      />
                      <span className="b22-picker-ovr">{p.ovr}</span>
                      <span className="b22-picker-info">
                        <strong>
                          {p.name}
                          {p.variant === "gold_holo"
                            ? " ✨"
                            : p.variant === "silver_foil"
                              ? " ✦"
                              : ""}
                        </strong>
                        <span className="sub">
                          {p.club} · #{p.guernsey} · {p.posNorm}
                        </span>
                      </span>
                      <span className="b22-picker-action">
                        {isHere
                          ? "Selected"
                          : assignedSlotCode
                            ? `Swap (${assignedSlotCode})`
                            : "Select"}
                      </span>
                    </button>
                  );
                })
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
