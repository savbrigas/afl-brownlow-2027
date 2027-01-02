import React, { useEffect, useMemo, useState } from "react";
import {
  BEST22_ALL_SLOTS as ALL_SLOTS,
  BEST22_FIELD_LINES as FIELD_LINES,
  BEST22_INTERCHANGE_SLOTS as INTERCHANGE_SLOTS,
  calcBest22PosDelta,
  CLUB_STATE,
  evaluateBest22Ratings,
  getPlayerCareerRole,
  normBasePos as normalisePos,
} from "../../lib/cardsChemistry.js";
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
import { MiniGuernseyIcon } from "./MiniGuernseyCard.jsx";
import { QuarterMatchSimulator } from "./QuarterMatchSimulator.jsx";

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
  const [simJustPlayed, setSimJustPlayed] = useState(false);
  const [simExpanded, setSimExpanded] = useState(false);
  const [showGuide, setShowGuide] = useState(false);

  useEffect(() => {
    let active = true;
    if (!playerId) return undefined;
    fetchBest22SimPreview(playerId)
      .then((res) => {
        if (!active) return;
        setSimPreview(res);
        if (res?.lastResult) {
          setSimResult(res.lastResult);
          setSimJustPlayed(false);
        }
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
  const [hoveredSlotId, setHoveredSlotId] = useState("");
  const [scoutExpanded, setScoutExpanded] = useState(false);

  // Per-Player Live Effective OVR Ratings (replaces standalone Team Chemistry marker)
  const ratings = useMemo(() => {
    const slotPlayers = {};
    for (const slot of ALL_SLOTS) {
      const pid = cleanSquad[slot.id];
      if (pid && ownedById.has(pid)) {
        slotPlayers[slot.id] = ownedById.get(pid);
      }
    }
    return evaluateBest22Ratings(slotPlayers, {
      captainId: effectiveCaptainId,
      viceCaptainId: effectiveViceCaptainId,
    });
  }, [cleanSquad, ownedById, effectiveCaptainId, effectiveViceCaptainId]);

  const stats = useMemo(() => {
    const entries = Object.values(ratings.bySlot);
    const lineAvg = (posFilter) => {
      const group = entries.filter((x) => posFilter(x.slot));
      if (!group.length) return "—";
      return Math.round(
        group.reduce((sum, x) => sum + x.effectiveOvr, 0) / group.length
      );
    };
    const foilCount = entries.filter(
      (x) =>
        x.player.variant === "silver_foil" || x.player.variant === "gold_holo"
    ).length;
    const netDelta =
      ratings.filledCount > 0
        ? Math.round((ratings.effectiveAvgOvr - ratings.baseAvgOvr) * 10) / 10
        : 0;
    const outOfPosCount = entries.filter((x) => x.posDelta < 0).length;
    return {
      filledCount: ratings.filledCount,
      baseAvgOvr: ratings.baseAvgOvr,
      avgOvr: ratings.effectiveAvgOvr,
      netDelta,
      outOfPosCount,
      defAvg: lineAvg((s) => s.pos === "DEF"),
      midAvg: lineAvg((s) => s.pos === "MID" || s.pos === "RUC"),
      fwdAvg: lineAvg((s) => s.pos === "FWD"),
      foilCount,
    };
  }, [ratings]);

  const handleAutoFill = () => {
    if (!ownedPlayers.length) {
      onToast?.("Open some packs first to build your Best 22!", "info");
      return;
    }
    hapticTap(10);
    playSquadSlot();
    const used = new Set();
    const next = {};
    const fieldSlots = FIELD_LINES.flatMap((l) => l.slots);

    // Pass 1: Match exact sub-role (0 penalty)
    for (const slot of fieldSlots) {
      const exactMatch = ownedPlayers.find(
        (p) =>
          !used.has(p.id) &&
          calcBest22PosDelta(p, slot, getPlayerCareerRole(p.name)) === 0
      );
      if (exactMatch) {
        next[slot.id] = exactMatch.id;
        used.add(exactMatch.id);
      }
    }
    // Pass 2: Match primary position (-3 max)
    for (const slot of fieldSlots) {
      if (next[slot.id]) continue;
      const posMatch = ownedPlayers.find(
        (p) => !used.has(p.id) && p.posNorm === slot.pos
      );
      if (posMatch) {
        next[slot.id] = posMatch.id;
        used.add(posMatch.id);
      }
    }
    // Pass 3: Fill remaining slots (bench + leftover) with highest OVR remaining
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
      `Auto-filled your top ${Object.keys(next).length} owned cards for optimal OVR!`,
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
      const rated = ratings.bySlot[slot.id];
      if (!rated) return "—";
      const p = rated.player;
      const badge =
        p.variant === "gold_holo"
          ? "✨"
          : p.variant === "silver_foil"
            ? "✦"
            : "";
      return `${shortSurname(p.name)} (${rated.effectiveOvr}${badge})`;
    };

    const linesText = FIELD_LINES.map(
      (line) => `${line.label.toUpperCase()}: ${line.slots.map(fmtPlayer).join(" · ")}`
    );
    const benchText = `INT: ${INTERCHANGE_SLOTS.map(fmtPlayer).join(" · ")}`;

    const text = [
      `🏟️ My 2027 Footy Daily Arcade Best 22`,
      `⭐ Effective Team OVR: ${stats.avgOvr} (${stats.filledCount}/22 · DEF ${stats.defAvg} / MID ${stats.midAvg} / FWD ${stats.fwdAvg})`,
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

  // #6 — Live Chemistry Link Map when hovering/focusing a filled slot on the oval
  const linkedSlotMap = useMemo(() => {
    const map = {};
    if (!hoveredSlotId || !ratings.bySlot[hoveredSlotId]) return map;
    const focus = ratings.bySlot[hoveredSlotId];
    const focusClub = String(focus.player?.club || "").toUpperCase();
    const focusState = CLUB_STATE[focusClub] || "";
    const focusLine = focus.slot?.lineIdx;
    for (const [sid, entry] of Object.entries(ratings.bySlot)) {
      if (sid === hoveredSlotId) continue;
      const c = String(entry.player?.club || "").toUpperCase();
      const s = CLUB_STATE[c] || "";
      const sameLine = focusLine != null && entry.slot?.lineIdx === focusLine;
      const adjLine =
        focusLine != null &&
        entry.slot?.lineIdx != null &&
        Math.abs(entry.slot.lineIdx - focusLine) === 1;
      if (focusClub && c === focusClub && (sameLine || adjLine)) {
        map[sid] = "club";
      } else if (focusState && s === focusState && sameLine) {
        map[sid] = "state";
      }
    }
    return map;
  }, [hoveredSlotId, ratings.bySlot]);

  const pickerCandidates = useMemo(() => {
    if (!pickingSlot) return [];
    const q = pickerSearch.trim().toLowerCase();
    const targetLineIdx = pickingSlot.lineIdx;

    // Collect clubs & states currently on the same or adjacent line (excluding pickingSlot)
    const sameLineClubs = new Set();
    const adjLineClubs = new Set();
    const sameLineStates = new Set();
    if (targetLineIdx != null) {
      for (const [sid, entry] of Object.entries(ratings.bySlot)) {
        if (sid === pickingSlot.id) continue;
        const c = String(entry.player?.club || "").toUpperCase();
        const st = CLUB_STATE[c] || "";
        if (entry.slot?.lineIdx === targetLineIdx) {
          if (c) sameLineClubs.add(c);
          if (st) sameLineStates.add(st);
        } else if (
          entry.slot?.lineIdx != null &&
          Math.abs(entry.slot.lineIdx - targetLineIdx) === 1
        ) {
          if (c) adjLineClubs.add(c);
        }
      }
    }

    return ownedPlayers
      .filter((p) => {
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
      })
      .map((p) => {
        const previewPosDelta = calcBest22PosDelta(
          p,
          pickingSlot,
          getPlayerCareerRole(p.name)
        );
        const c = String(p.club || "").toUpperCase();
        const st = CLUB_STATE[c] || "";
        const previewClubDelta =
          sameLineClubs.has(c) ? 1 : adjLineClubs.has(c) ? 1 : 0;
        const previewStateDelta = sameLineStates.has(st) ? 1 : 0;
        const previewFoilDelta =
          p.variant === "gold_holo" ? 4 : p.variant === "silver_foil" ? 2 : 0;
        const previewNetDelta =
          previewPosDelta + previewClubDelta + previewStateDelta + previewFoilDelta;
        return {
          ...p,
          previewPosDelta,
          previewClubDelta,
          previewStateDelta,
          previewNetDelta,
          previewEffOvr: Math.max(40, p.ovr + previewNetDelta),
        };
      })
      .sort(
        (a, b) =>
          b.previewEffOvr - a.previewEffOvr ||
          b.ovr - a.ovr
      );
  }, [pickingSlot, ownedPlayers, pickerSearch, showAllPositions, ratings.bySlot]);

  const renderSlotTile = (slot, isBench = false) => {
    const rated = ratings.bySlot[slot.id] || null;
    const p = rated?.player || null;
    const swatch = p ? getClubSwatch(p.club) : null;
    const variantCls =
      p?.variant === "gold_holo"
        ? "is-gold-holo"
        : p?.variant === "silver_foil"
          ? "is-silver-foil"
          : "";
    const isCaptain = Boolean(p && p.id === effectiveCaptainId);
    const isViceCaptain = Boolean(p && p.id === effectiveViceCaptainId);

    const delta = rated?.totalDelta || 0;
    const deltaLabel = delta > 0 ? `+${delta}` : delta < 0 ? `${delta}` : "";
    const isChemFocus = hoveredSlotId === slot.id;
    const chemLinkType = linkedSlotMap[slot.id] || "";

    const breakdownParts = [];
    if (rated) {
      breakdownParts.push(`Base ${rated.baseOvr}`);
      if (rated.posDelta !== 0) breakdownParts.push(`Pos ${rated.posDelta}`);
      if (rated.clubDelta > 0) breakdownParts.push(`Club +${rated.clubDelta}`);
      if (rated.stateDelta > 0) breakdownParts.push(`State +${rated.stateDelta}`);
      if (rated.leaderDelta > 0)
        breakdownParts.push(
          `${isCaptain ? "C" : "VC"} +${rated.leaderDelta}`
        );
      if (rated.foilDelta > 0) breakdownParts.push(`Foil +${rated.foilDelta}`);
    }

    return (
      <button
        key={slot.id}
        type="button"
        className={`b22-slot ${p ? "is-filled" : "is-empty"} ${
          isBench ? "is-bench" : ""
        } ${variantCls} ${rated && rated.posDelta <= -10 ? "is-oop-severe" : ""} ${
          isChemFocus ? "is-chem-focus" : ""
        } ${chemLinkType ? `is-chem-linked is-link-${chemLinkType}` : ""}`}
        onMouseEnter={() => {
          if (p) setHoveredSlotId(slot.id);
        }}
        onMouseLeave={() => {
          if (hoveredSlotId === slot.id) setHoveredSlotId("");
        }}
        onFocus={() => {
          if (p) setHoveredSlotId(slot.id);
        }}
        onBlur={() => {
          if (hoveredSlotId === slot.id) setHoveredSlotId("");
        }}
        onClick={() => {
          hapticTap(5);
          setShowAllPositions(slot.pos === "ANY");
          setPickerSearch("");
          setPickingSlot(slot);
        }}
        title={
          p
            ? `${p.name} (${p.club} ${p.posNorm}) · Eff OVR ${rated.effectiveOvr} (${breakdownParts.join(" · ")}) — tap to swap or set C/VC`
            : `Tap to assign ${slot.code} (${slot.pos})`
        }
      >
        <span className="b22-slot-pos">{slot.code}</span>
        {chemLinkType && (
          <span
            className={`b22-chem-link-dot is-${chemLinkType}`}
            title={chemLinkType === "club" ? "Same Club Link" : "Same State Link"}
          >
            🔗
          </span>
        )}
        {isCaptain && (
          <span className="b22-leader-badge is-cap" title="Team Captain (+2 OVR)">
            C
          </span>
        )}
        {isViceCaptain && (
          <span className="b22-leader-badge is-vc" title="Vice-Captain (+1 OVR)">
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
            <span className="b22-slot-ovr-row">
              <span className="b22-slot-ovr">{rated.effectiveOvr}</span>
              {deltaLabel && (
                <span
                  className={`b22-slot-delta ${delta > 0 ? "is-pos" : "is-neg"}`}
                >
                  {deltaLabel}
                </span>
              )}
            </span>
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
      const res = await playBest22Sim(playerId, {
        squadIds,
        slotMap: cleanSquad,
        captainId: effectiveCaptainId,
        viceCaptainId: effectiveViceCaptainId,
      });
      setSimResult(res.result);
      setSimJustPlayed(true);
      setSimExpanded(true);
      setSimPreview((prev) => ({
        ...(prev || {}),
        playedToday: true,
        playedThisWeek: true,
        lastResult: res.result,
      }));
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
      await saveBest22Squad(playerId, {
        squadIds,
        slotMap: cleanSquad,
        captainId: effectiveCaptainId,
        viceCaptainId: effectiveViceCaptainId,
      });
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
  const playedToday = Boolean(simPreview?.playedToday || simPreview?.playedThisWeek);
  const canSim =
    Boolean(playerId) &&
    !playedToday &&
    ownedPlayers.length >= (simPreview?.minSquad || 18);

  const simMatchPayload = useMemo(() => {
    if (!simResult) return [];
    const oppTitle =
      simResult.opponentTitle || `${simResult.opponentClub || "AFL"} Historical Best 22`;
    return [
      {
        stage: 1,
        name: `Daily Historical Matchday · vs ${oppTitle}`,
        userLabel: "Your Best 22",
        oppClub: simResult.opponentClub,
        oppName: oppTitle,
        userAvgOvr: simResult.userAvgPower,
        oppAvgOvr: simResult.opponentAvgOvr,
        userLineup: simResult.userTopStars || [],
        oppLineup: simResult.opponentTopStars || [],
        quarters: simResult.quarters || [],
        userDisplay: simResult.userDisplay,
        oppDisplay: simResult.oppDisplay,
        userScore: simResult.userScore,
        oppScore: simResult.oppScore,
        margin: simResult.margin,
        outcome: simResult.outcome,
        bog: simResult.bog || [],
      },
    ];
  }, [simResult]);

  return (
    <div className="b22-wrap">
      {/* Top Team OVR & Actions Bar */}
      <div className="b22-header-card">
        <div className="b22-ovr-block">
          <div className="b22-ovr-circle">
            <span className="b22-ovr-num">{stats.avgOvr || "—"}</span>
            <span className="b22-ovr-lbl">EFF OVR</span>
          </div>
          <div className="b22-line-stats">
            <div className="b22-title-row">
              <strong>My 2027 Best 22</strong>
              <span className="b22-filled-pill">{stats.filledCount}/22</span>
              {stats.filledCount > 0 && stats.netDelta !== 0 && (
                <span
                  className={`b22-delta-pill ${stats.netDelta > 0 ? "is-pos" : "is-neg"}`}
                  title={`Base Avg OVR: ${stats.baseAvgOvr} → Effective OVR: ${stats.avgOvr}`}
                >
                  {stats.netDelta > 0 ? `+${stats.netDelta}` : stats.netDelta} OVR
                </span>
              )}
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
          <button
            type="button"
            className={`btn btn-sm ${showGuide ? "btn-p" : ""}`}
            onClick={() => {
              hapticTap(5);
              setShowGuide((v) => !v);
            }}
            title="How Best 22 Per-Player OVR Chemistry works"
          >
            ⓘ Chemistry Guide
          </button>
          {stats.filledCount >= 18 && (
            <button
              type="button"
              className="btn btn-sm"
              onClick={handlePublishSquad}
              disabled={syncBusy}
              title="Publish your Best 22 Effective OVR to the live Community Ladder"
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

      {/* Expandable Best 22 Chemistry & OVR Guide */}
      {showGuide && (
        <div className="chem-guide-box">
          <div className="chem-guide-head">
            <strong>ⓘ Best 22 Chemistry &amp; Effective OVR Guide</strong>
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => setShowGuide(false)}
            >
              Hide
            </button>
          </div>
          <p className="chem-guide-intro">
            Chemistry modifies <strong>each player&apos;s individual Effective OVR</strong> directly on
            the field — and your Team OVR &amp; Community Ladder rank roll up from all 22 effective ratings.
          </p>
          <div className="chem-guide-grid">
            <div className="chem-guide-item">
              <strong className="is-neg">Position Penalties (Max −20)</strong>
              <ul>
                <li>Natural slot or Interchange: <strong>0</strong></li>
                <li>Same line, adjacent role (e.g. FB in BP, FF in FP, Mid on Wing): <strong>−3 OVR</strong></li>
                <li>Adjacent line (DEF ↔ MID, MID ↔ FWD): <strong>−10 OVR</strong></li>
                <li>Opposite end (DEF ↔ FWD, non-ruck in RUC): <strong>−20 OVR</strong></li>
              </ul>
            </div>
            <div className="chem-guide-item">
              <strong className="is-pos">Line &amp; Leader Boosts</strong>
              <ul>
                <li>Same Club on same line: <strong>+1</strong> (2), <strong>+2</strong> (3), plus <strong>+1</strong> adjacent-line link (<strong>max +3</strong>)</li>
                <li>Same Home State on same line (VIC/SA/WA/NSW/QLD): <strong>+1 OVR max</strong></li>
                <li>Captain (C): <strong>+2 OVR</strong> · Vice-Captain (VC): <strong>+1 OVR</strong></li>
                <li>Silver Foil: <strong>+2 OVR</strong> · Gold Holo: <strong>+4 OVR</strong></li>
              </ul>
            </div>
          </div>
        </div>
      )}

      {/* #5 — Compact Daily Historical Matchday Strip + Collapsible Scouting */}
      {simPreview && (
        <div className="b22-sim-card is-compact">
          <div className="b22-sim-top">
            <div className="b22-sim-info">
              <div className="b22-sim-matchup">
                <span className="b22-sim-tag">DAILY SIM</span>
                {oppSwatch && (
                  <span
                    className="b22-sim-opp-dot"
                    style={{
                      background: `linear-gradient(135deg, ${oppSwatch.primary}, ${oppSwatch.accent})`,
                    }}
                  />
                )}
                <strong>
                  vs{" "}
                  {simPreview.opponent?.title ||
                    `${simPreview.opponent?.club || "AFL"} Historical Best 22`}
                </strong>
                <small className="b22-sim-ovr-pill">
                  Avg {simPreview.opponent?.avgOvr} OVR
                </small>
                {simResult && !simJustPlayed && (
                  <span
                    className={`b22-sim-res-pill is-${simResult.outcome || "loss"}`}
                  >
                    {simResult.outcome === "win"
                      ? "W"
                      : simResult.outcome === "draw"
                        ? "D"
                        : "L"}{" "}
                    {simResult.userDisplay} – {simResult.oppDisplay}
                  </span>
                )}
              </div>
              {ownedPlayers.length < (simPreview.minSquad || 18) && !simResult && (
                <div className="b22-sim-sub">
                  Collect {simPreview.minSquad || 18} cards to enter ({ownedPlayers.length}/
                  {simPreview.minSquad || 18})
                </div>
              )}
            </div>

            <div className="b22-sim-ctas">
              <button
                type="button"
                className={`btn btn-sm ${scoutExpanded ? "btn-p" : ""}`}
                onClick={() => {
                  hapticTap(5);
                  setScoutExpanded((v) => !v);
                }}
              >
                {scoutExpanded ? "▲ Scout" : "👀 Scout 22"}
              </button>
              {simResult ? (
                <>
                  <button
                    type="button"
                    className="btn btn-sm btn-p"
                    onClick={() => setSimExpanded((v) => !v)}
                  >
                    {simExpanded ? "Hide Sim" : "📺 Broadcast"}
                  </button>
                  {simResult.bonusPackGranted && onOpenPacks && (
                    <button
                      type="button"
                      className="btn btn-sm btn-p"
                      onClick={onOpenPacks}
                    >
                      🃏 Pack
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
                  {simBusy ? "Loading…" : "🏉 Kick Off Sim"}
                </button>
              )}
            </div>
          </div>

          {scoutExpanded && (
            <div className="b22-scout-drawer">
              <div className="b22-scout-meta">
                {simPreview.opponent?.blurb && (
                  <span className="b22-hist-era-pill">
                    {simPreview.opponent.blurb}
                  </span>
                )}
                <span className="sub" style={{ fontSize: 11.5 }}>
                  Win: +15 🪙 + Small Pack · Draw: +15 🪙 · Loss: +10 🪙 · New club tomorrow
                </span>
              </div>
              {Array.isArray(simPreview.opponent?.topStars) &&
                simPreview.opponent.topStars.length > 0 && (
                  <div className="b22-hist-stars-row">
                    <span>⭐ Key Legends:</span>
                    {simPreview.opponent.topStars.slice(0, 6).map((s) => (
                      <span key={s.id || s.name} className="b22-hist-star-chip">
                        {s.name} <strong>({s.ovr})</strong>
                      </span>
                    ))}
                  </div>
                )}
            </div>
          )}

          {simResult && simExpanded && (
            <div style={{ marginTop: 10 }}>
              <QuarterMatchSimulator
                matches={simMatchPayload}
                startCompleted={!simJustPlayed}
                onAllFinished={() => {
                  if (!simJustPlayed) return;
                  setSimJustPlayed(false);
                  if (simResult.outcome === "win") {
                    playClashVictory();
                    onToast?.(
                      `🏆 Best 22 Victory! +${simResult.tokensEarned} 🪙 & 1 Small Standard Pack!`,
                      "ok"
                    );
                  } else {
                    playClashVictory(false);
                    onToast?.(
                      `🏟️ Matchday complete! +${simResult.tokensEarned || 10} 🪙 earned.`,
                      "info"
                    );
                  }
                }}
              />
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
          <span className="sub">Any position (0 pos penalty) · tap any slot to assign or swap</span>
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
                  Choose from your {ownedPlayers.length} owned cards · shows positional OVR impact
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
                            : `👑 ${curPlayer.name} named Captain (+2 OVR)!`,
                          "ok"
                        );
                      }}
                    >
                      {isCap ? "✓ Captain (+2)" : "👑 Set Captain (+2)"}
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
                            : `⭐ ${curPlayer.name} named Vice-Captain (+1 OVR)!`,
                          "ok"
                        );
                      }}
                    >
                      {isVc ? "✓ Vice-Captain (+1)" : "⭐ Set VC (+1)"}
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
                  const assignedSlotId = slotByPlayerId.get(p.id);
                  const isHere = assignedSlotId === pickingSlot.id;
                  const assignedSlotCode = assignedSlotId
                    ? ALL_SLOTS.find((s) => s.id === assignedSlotId)?.code
                    : null;
                  const fitTags = [];
                  if (p.previewClubDelta > 0) fitTags.push(`+${p.previewClubDelta} Club`);
                  if (p.previewStateDelta > 0) fitTags.push(`+${p.previewStateDelta} State`);
                  if (p.previewPosDelta < 0) fitTags.push(`${p.previewPosDelta} Pos`);
                  return (
                    <button
                      key={p.id}
                      type="button"
                      className={`b22-picker-row ${isHere ? "is-current" : ""} ${
                        assignedSlotId && !isHere ? "is-assigned" : ""
                      }`}
                      onClick={() => handleAssignPlayer(pickingSlot.id, p.id)}
                    >
                      <MiniGuernseyIcon club={p.club} guernsey={p.guernsey} size={30} />
                      <span className="b22-picker-ovr">
                        {p.previewEffOvr}
                        {p.previewNetDelta !== 0 && (
                          <small
                            className={`b22-picker-delta ${
                              p.previewNetDelta > 0 ? "is-pos" : "is-neg"
                            }`}
                          >
                            {p.previewNetDelta > 0
                              ? `+${p.previewNetDelta}`
                              : p.previewNetDelta}
                          </small>
                        )}
                      </span>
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
                          {p.club} · {p.posNorm} · Base {p.ovr}
                          {fitTags.length > 0 && (
                            <span className="b22-picker-fit-tags">
                              {" "}· {fitTags.join(" · ")}
                            </span>
                          )}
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

