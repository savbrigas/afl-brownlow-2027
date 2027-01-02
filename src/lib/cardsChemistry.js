/**
 * Client-side mirror of Per-Player OVR Chemistry Engine (matches api/_cardsChemistry.js).
 */
import { PLAYER_CAREER_BL } from "../data/playerCareerBL";
import {
  BEST22_ALL_SLOTS,
  BEST22_FIELD_LINES,
  BEST22_INTERCHANGE_SLOTS,
  CLUB_STATE,
  DRAFT5_SLOTS,
  calcBest22PosDelta,
  evaluateBest22Ratings as evalBest22Core,
  evaluateDraft5Ratings,
  inferPlayerSubRole,
  normBasePos,
} from "../../api/_cardsChemistry.js";

export {
  BEST22_ALL_SLOTS,
  BEST22_FIELD_LINES,
  BEST22_INTERCHANGE_SLOTS,
  CLUB_STATE,
  DRAFT5_SLOTS,
  calcBest22PosDelta,
  evaluateDraft5Ratings,
  inferPlayerSubRole,
  normBasePos,
};

export function getPlayerCareerRole(name) {
  if (!name) return "";
  const tuple = PLAYER_CAREER_BL[name];
  return tuple ? String(tuple[10] || "") : "";
}

export function evaluateBest22Ratings(slotMap = {}, opts = {}) {
  return evalBest22Core(slotMap, {
    ...opts,
    getCareerRole: getPlayerCareerRole,
  });
}
