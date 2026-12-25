import { getMelbourneDateKey } from "./arcadeEngine";

// Active for 3 days: Christmas Day (Dec 25), Boxing Day (Dec 26), and Dec 27, 2026 (Melbourne time).
// Automatically disappears at Melbourne midnight entering Dec 28, 2026.
export const FESTIVE_START = "2026-12-25";
export const FESTIVE_END = "2026-12-27";
export const FESTIVE_GREETING = "Have a Darren Jolly Christmas!";

export function isFestivePeriod(dateKey = getMelbourneDateKey()) {
  const dk = String(dateKey || "");
  return dk >= FESTIVE_START && dk <= FESTIVE_END;
}

export const FESTIVE_GRID_BY_DATE = {
  "2026-12-25": {
    badge: "🎅 Darren Jolly Christmas Grid",
    puzzle: [
      ["c:SYD", "c:COL", "c:MEL"],
      ["m:gf", "m:g200", "x:fn_j"],
      "christmas",
    ],
  },
  "2026-12-26": {
    badge: "🎁 Boxing Day Red & Gold Grid",
    puzzle: [
      ["c:GCS", "c:STK", "c:ESS"],
      ["m:multi", "x:sn_s", "x:sn_b"],
      "christmas",
    ],
  },
  "2026-12-27": {
    badge: "❄️ Winter Holidays Grid",
    puzzle: [
      ["c:SYD", "c:HAW", "c:RIC"],
      ["m:gf", "x:sn_c", "x:sn_m"],
      "christmas",
    ],
  },
};

export const FESTIVE_FOOTYDLE_BY_DATE = {
  "2026-12-25": { name: "Nick Daicos", label: "🎅 St. Nick Christmas Edition" },
  "2026-12-26": { name: "Isaac Heeney", label: "🎁 Boxing Day Red & White Edition" },
  "2026-12-27": { name: "Christian Salem", label: "❄️ Winter Holiday Edition" },
};

export const FESTIVE_TOP10_BY_DATE = {
  "2026-12-25": { id: "gf_goals", label: "🎅 Christmas Grand Final Special" },
  "2026-12-26": { id: "mcg_goals", label: "🎁 Boxing Day at the MCG Special" },
  "2026-12-27": { id: "gf_disp", label: "❄️ Winter Finals Legends Special" },
};
