/**
 * Shared Per-Player OVR Chemistry Engine for Best 22 & 5-Card Draft Modes.
 * Replaces standalone "Team Chemistry" markers by modifying each player's live Effective OVR.
 */

export const CLUB_STATE = Object.freeze({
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
});

export const BEST22_FIELD_LINES = Object.freeze([
  {
    id: "backs",
    label: "Full Backs",
    lineOrder: 0,
    slots: [
      { id: "bp1", code: "BP", pos: "DEF", role: "SDEF" },
      { id: "fb", code: "FB", pos: "DEF", role: "KPD" },
      { id: "bp2", code: "BP", pos: "DEF", role: "SDEF" },
    ],
  },
  {
    id: "halfbacks",
    label: "Half Backs",
    lineOrder: 1,
    slots: [
      { id: "hbf1", code: "HBF", pos: "DEF", role: "SDEF" },
      { id: "chb", code: "CHB", pos: "DEF", role: "KPD" },
      { id: "hbf2", code: "HBF", pos: "DEF", role: "SDEF" },
    ],
  },
  {
    id: "centre",
    label: "Centre",
    lineOrder: 2,
    slots: [
      { id: "w1", code: "W", pos: "MID", role: "WING" },
      { id: "c", code: "C", pos: "MID", role: "INMID" },
      { id: "w2", code: "W", pos: "MID", role: "WING" },
    ],
  },
  {
    id: "followers",
    label: "Followers",
    lineOrder: 3,
    slots: [
      { id: "ruc", code: "RUC", pos: "RUC", role: "RUC" },
      { id: "rr", code: "RR", pos: "MID", role: "INMID" },
      { id: "rov", code: "ROV", pos: "MID", role: "INMID" },
    ],
  },
  {
    id: "halfforwards",
    label: "Half Forwards",
    lineOrder: 4,
    slots: [
      { id: "hff1", code: "HFF", pos: "FWD", role: "SFWD" },
      { id: "chf", code: "CHF", pos: "FWD", role: "KPF" },
      { id: "hff2", code: "HFF", pos: "FWD", role: "SFWD" },
    ],
  },
  {
    id: "forwards",
    label: "Full Forwards",
    lineOrder: 5,
    slots: [
      { id: "fp1", code: "FP", pos: "FWD", role: "SFWD" },
      { id: "ff", code: "FF", pos: "FWD", role: "KPF" },
      { id: "fp2", code: "FP", pos: "FWD", role: "SFWD" },
    ],
  },
]);

export const BEST22_INTERCHANGE_SLOTS = Object.freeze([
  { id: "int1", code: "INT", pos: "ANY", role: "ANY" },
  { id: "int2", code: "INT", pos: "ANY", role: "ANY" },
  { id: "int3", code: "INT", pos: "ANY", role: "ANY" },
  { id: "int4", code: "INT", pos: "ANY", role: "ANY" },
]);

export const BEST22_ALL_SLOTS = Object.freeze([
  ...BEST22_FIELD_LINES.flatMap((line) =>
    line.slots.map((s) => ({ ...s, lineId: line.id, lineOrder: line.lineOrder }))
  ),
  ...BEST22_INTERCHANGE_SLOTS.map((s) => ({ ...s, lineId: "bench", lineOrder: -1 })),
]);

export function normBasePos(pos) {
  const p = String(pos || "MID").trim().toUpperCase();
  if (p.includes("RUC")) return "RUC";
  if (p.includes("DEF")) return "DEF";
  if (p.includes("FWD")) return "FWD";
  return "MID";
}

function stableHash(str) {
  let h = 2166136261;
  const s = String(str || "");
  for (let i = 0; i < s.length; i += 1) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h >>> 0;
}

/**
 * Infers a player's natural sub-position role (KPD/SDEF, INMID/WING, KPF/SFWD, RUC).
 * Uses explicit careerRole ('K' | 'S' | 'M' | 'D' | 'R') when available, otherwise deterministic hash.
 */
export function inferPlayerSubRole(card, careerRole = "") {
  const base = normBasePos(card?.pos);
  if (base === "RUC") return "RUC";
  const r = String(careerRole || "").toUpperCase();
  if (base === "FWD") {
    if (r === "K") return "KPF";
    if (r === "S") return "SFWD";
    return stableHash(card?.id || card?.name) % 3 === 0 ? "KPF" : "SFWD";
  }
  if (base === "DEF") {
    if (r === "K") return "KPD";
    return stableHash(card?.id || card?.name) % 3 === 0 ? "KPD" : "SDEF";
  }
  // MID
  if (r === "M") return "INMID";
  return stableHash(card?.id || card?.name) % 3 === 0 ? "WING" : "INMID";
}

/**
 * Graduated Best 22 Out-of-Position OVR Penalty (Max -20 OVR):
 * - Interchange (ANY) or exact natural slot/sub-role: 0
 * - Same line, adjacent role (e.g. FB in BP, FF in FP, Inside Mid on Wing): -3
 * - Adjacent line (DEF <-> MID, MID <-> FWD, RUC in KPF/KPD): -10
 * - Opposite end of ground (DEF <-> FWD, non-ruck in RUC, RUC on wing/pocket): -20
 */
export function calcBest22PosDelta(card, slot, careerRole = "") {
  if (!card || !slot || slot.pos === "ANY") return 0;
  const base = normBasePos(card.pos);
  const subRole = inferPlayerSubRole(card, careerRole);
  const slotPos = slot.pos;
  const slotRole = slot.role || slotPos;

  if (slotPos === "RUC") {
    if (base === "RUC") return 0;
    if (subRole === "KPF" || subRole === "KPD") return -10;
    return -20;
  }

  if (base === "RUC") {
    if (slotRole === "KPF" || slotRole === "KPD") return -10;
    return -20;
  }

  if (base === slotPos) {
    if (!slotRole || slotRole === slotPos || subRole === slotRole) return 0;
    // Same primary position, adjacent role (e.g. FB playing BP, FF playing FP, MID playing W)
    return -3;
  }

  // Opposite ends: DEF <-> FWD
  if (
    (base === "DEF" && slotPos === "FWD") ||
    (base === "FWD" && slotPos === "DEF")
  ) {
    return -20;
  }

  // Adjacent line: DEF <-> MID or MID <-> FWD
  return -10;
}

/**
 * Evaluates full Best 22 per-player Effective OVRs:
 * - Graduated positional penalty (0, -3, -10, -20 max)
 * - Same Club on same line (+1 for 2, +2 for 3; +1 adjacent line; max +3)
 * - Same State on same line (+1 max when 2+ share state on that line)
 * - Captain (+2 OVR) & Vice-Captain (+1 OVR)
 * - Prestige Foil (+2 Silver Foil, +4 Gold Holo)
 */
export function evaluateBest22Ratings(
  slotMap = {},
  {
    captainId = "",
    viceCaptainId = "",
    getCareerRole = null,
  } = {}
) {
  const bySlot = {};
  const lineClubCounts = {};
  const lineStateCounts = {};

  for (const slot of BEST22_ALL_SLOTS) {
    const p = slotMap[slot.id];
    if (!p) continue;
    const lid = slot.lineId;
    if (lid !== "bench") {
      if (!lineClubCounts[lid]) lineClubCounts[lid] = {};
      if (!lineStateCounts[lid]) lineStateCounts[lid] = {};
      const club = String(p.club || "").toUpperCase();
      if (club) {
        lineClubCounts[lid][club] = (lineClubCounts[lid][club] || 0) + 1;
        const st = CLUB_STATE[club];
        if (st) {
          lineStateCounts[lid][st] = (lineStateCounts[lid][st] || 0) + 1;
        }
      }
    }
  }

  const lineIdsByOrder = BEST22_FIELD_LINES.map((l) => l.id);
  let baseSum = 0;
  let effSum = 0;
  let filledCount = 0;

  for (const slot of BEST22_ALL_SLOTS) {
    const p = slotMap[slot.id];
    if (!p) continue;
    filledCount += 1;

    const baseOvr = Number(p.ovr) || 70;
    const cRole = typeof getCareerRole === "function" ? getCareerRole(p.name) : "";
    const posDelta = calcBest22PosDelta(p, slot, cRole);

    const club = String(p.club || "").toUpperCase();
    const st = CLUB_STATE[club] || "";
    let clubDelta = 0;
    let stateDelta = 0;

    if (slot.lineId !== "bench" && club) {
      const sameLineClub = lineClubCounts[slot.lineId]?.[club] || 0;
      if (sameLineClub >= 3) clubDelta += 2;
      else if (sameLineClub === 2) clubDelta += 1;

      // Minor adjacent-line club link (+1 if teammate sits on neighbouring line, capped at +3 total)
      const ord = slot.lineOrder;
      const prevLine = ord > 0 ? lineIdsByOrder[ord - 1] : null;
      const nextLine = ord < lineIdsByOrder.length - 1 ? lineIdsByOrder[ord + 1] : null;
      const hasAdjClub =
        (prevLine && (lineClubCounts[prevLine]?.[club] || 0) > 0) ||
        (nextLine && (lineClubCounts[nextLine]?.[club] || 0) > 0);
      if (hasAdjClub) clubDelta += 1;
      clubDelta = Math.min(3, clubDelta);

      const sameLineState = st ? lineStateCounts[slot.lineId]?.[st] || 0 : 0;
      if (sameLineState >= 2) stateDelta = 1;
    }

    const leaderDelta =
      captainId && p.id === captainId
        ? 2
        : viceCaptainId && p.id === viceCaptainId
          ? 1
          : 0;

    const foilDelta =
      p.variant === "gold_holo" ? 4 : p.variant === "silver_foil" ? 2 : 0;

    const totalDelta = posDelta + clubDelta + stateDelta + leaderDelta + foilDelta;
    const effectiveOvr = Math.max(40, Math.min(99, baseOvr + totalDelta));

    baseSum += baseOvr;
    effSum += effectiveOvr;

    bySlot[slot.id] = {
      slot,
      player: p,
      subRole: inferPlayerSubRole(p, cRole),
      baseOvr,
      posDelta,
      clubDelta,
      stateDelta,
      leaderDelta,
      foilDelta,
      totalDelta,
      effectiveOvr,
    };
  }

  return {
    bySlot,
    filledCount,
    baseAvgOvr: filledCount > 0 ? Math.round((baseSum / filledCount) * 10) / 10 : 0,
    effectiveAvgOvr: filledCount > 0 ? Math.round((effSum / filledCount) * 10) / 10 : 0,
  };
}

/**
 * Evaluates 5-Card Draft Chemistry (Weekly Draft & Chase 23-0):
 * - Set positions: DEF, MID, RUC, FWD, UTL
 * - Positional modifier: +1 natural position, 0 UTL, -2 wrong position
 * - Club boost: +1 (2 same club), +2 (3 same club), +3 max (4+ same club)
 * - State boost: +1 max (2+ same home state)
 */
export const DRAFT5_SLOTS = Object.freeze([
  { id: "DEF", label: "Defender", pos: "DEF" },
  { id: "MID", label: "Midfielder", pos: "MID" },
  { id: "RUC", label: "Ruck", pos: "RUC" },
  { id: "FWD", label: "Forward", pos: "FWD" },
  { id: "UTL", label: "Utility", pos: "UTL" },
]);

export function evaluateDraft5Ratings(slotEntries = []) {
  const clubCounts = {};
  const stateCounts = {};
  for (const item of slotEntries) {
    const p = item?.player || item;
    if (!p) continue;
    const c = String(p.club || "").toUpperCase();
    if (c) {
      clubCounts[c] = (clubCounts[c] || 0) + 1;
      const st = CLUB_STATE[c];
      if (st) stateCounts[st] = (stateCounts[st] || 0) + 1;
    }
  }

  let totalBase = 0;
  let totalEffective = 0;
  const rated = slotEntries.map((item) => {
    const slotId = String(item?.slot || "UTL").toUpperCase();
    const p = item?.player || item;
    if (!p) return null;
    const baseOvr = Number(p.ovr) || 70;
    const pPos = normBasePos(p.pos);

    let posDelta = 0;
    if (slotId !== "UTL") {
      posDelta = pPos === slotId ? 1 : -2;
    }

    const c = String(p.club || "").toUpperCase();
    const sameClub = c ? clubCounts[c] || 0 : 0;
    const clubDelta =
      sameClub >= 4 ? 3 : sameClub === 3 ? 2 : sameClub === 2 ? 1 : 0;

    const st = CLUB_STATE[c] || "";
    const sameState = st ? stateCounts[st] || 0 : 0;
    const stateDelta = sameState >= 2 ? 1 : 0;

    const totalDelta = posDelta + clubDelta + stateDelta;
    const effectiveOvr = Math.max(40, Math.min(99, baseOvr + totalDelta));
    totalBase += baseOvr;
    totalEffective += effectiveOvr;

    return {
      slot: slotId,
      id: p.id,
      name: p.name,
      club: p.club,
      pos: p.pos,
      guernsey: p.guernsey,
      rarity: p.rarity,
      ovr: baseOvr,
      posDelta,
      clubDelta,
      stateDelta,
      totalDelta,
      effectiveOvr,
    };
  }).filter(Boolean);

  return {
    players: rated,
    totalBase,
    totalEffective,
    avgEffectiveOvr:
      rated.length > 0 ? Math.round((totalEffective / rated.length) * 10) / 10 : 0,
  };
}
