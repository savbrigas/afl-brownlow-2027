import { CONFIG, clubName } from "../data/config";
import { FIXTURES } from "../data/fixtures";
import { PLAYERS_BY_TEAM } from "../data/players";

function norm(str) {
  return String(str || "")
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

const CLUB_ALIASES = {};
Object.keys(CONFIG.CLUBS).forEach((code) => {
  const full = clubName(code);
  CLUB_ALIASES[norm(code)] = code;
  CLUB_ALIASES[norm(full)] = code;
  const words = norm(full).split(" ");
  words.forEach((w) => {
    if (w.length >= 4 && w !== "west" && w !== "north" && w !== "gold" && w !== "port") {
      CLUB_ALIASES[w] = code;
    }
  });
});
// Common AFL short names / nicknames
Object.assign(CLUB_ALIASES, {
  adelaide: "ADE",
  crows: "ADE",
  brisbane: "BRL",
  lions: "BRL",
  bri: "BRL",
  carlton: "CAR",
  blues: "CAR",
  collingwood: "COL",
  pies: "COL",
  magpies: "COL",
  essendon: "ESS",
  bombers: "ESS",
  dons: "ESS",
  fremantle: "FRE",
  dockers: "FRE",
  freo: "FRE",
  geelong: "GEE",
  cats: "GEE",
  "gold coast": "GCS",
  suns: "GCS",
  gws: "GWS",
  giants: "GWS",
  hawthorn: "HAW",
  hawks: "HAW",
  melbourne: "MEL",
  demons: "MEL",
  dees: "MEL",
  "north melbourne": "NTH",
  kangaroos: "NTH",
  roos: "NTH",
  nor: "NTH",
  "port adelaide": "PTA",
  power: "PTA",
  por: "PTA",
  richmond: "RIC",
  tigers: "RIC",
  "st kilda": "STK",
  saints: "STK",
  sydney: "SYD",
  swans: "SYD",
  "west coast": "WCE",
  eagles: "WCE",
  "western bulldogs": "WBD",
  bulldogs: "WBD",
  dogs: "WBD",
  wb: "WBD",
});

function matchPlayerInRoster(rawName, clubs) {
  const target = norm(rawName);
  if (!target) return null;

  const pool = clubs.flatMap((c) => PLAYERS_BY_TEAM[c] || []);

  // 1. Exact full match
  const exact = pool.find((p) => norm(p) === target);
  if (exact) return exact;

  // 2. Short format "P. Cripps" or "P Cripps"
  const parts = target.split(" ").filter(Boolean);
  if (parts.length >= 2 && parts[0].length === 1) {
    const initial = parts[0];
    const surname = parts.slice(1).join(" ");
    const hit = pool.find((p) => {
      const pp = norm(p).split(" ");
      return pp[0]?.startsWith(initial) && pp.slice(1).join(" ") === surname;
    });
    if (hit) return hit;
  }

  // 3. Surname-only match (if unambiguous in the 2-club match pool)
  const surnameHits = pool.filter((p) => {
    const pp = norm(p).split(" ");
    return pp.slice(1).join(" ") === target || pp[pp.length - 1] === target;
  });
  if (surnameHits.length === 1) return surnameHits[0];

  // 4. Substring contains match (if unambiguous)
  const partial = pool.filter(
    (p) => norm(p).includes(target) || target.includes(norm(p))
  );
  if (partial.length === 1) return partial[0];

  return null;
}

function findMatchForClubs(rawText, roundHint) {
  const t = norm(rawText);
  const foundClubs = [];

  // Check explicit match ID first (e.g. R01G01)
  const idHit = rawText.match(/\b(R\d{2}G\d{2})\b/i);
  if (idHit) {
    const m = FIXTURES.find((f) => f.id.toUpperCase() === idHit[1].toUpperCase());
    if (m) return m;
  }

  // Match club names/codes in order of appearance
  Object.entries(CLUB_ALIASES)
    .sort((a, b) => b[0].length - a[0].length)
    .forEach(([alias, code]) => {
      const re = new RegExp(`\\b${alias.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`);
      const m = t.match(re);
      if (m && !foundClubs.some((x) => x.code === code)) {
        foundClubs.push({ code, idx: m.index });
      }
    });

  foundClubs.sort((a, b) => a.idx - b.idx);
  if (foundClubs.length < 2) return null;

  const c1 = foundClubs[0].code;
  const c2 = foundClubs[1].code;

  const candidates = FIXTURES.filter(
    (f) =>
      (!roundHint || f.r === Number(roundHint)) &&
      ((f.h === c1 && f.a === c2) || (f.h === c2 && f.a === c1))
  );
  return candidates[0] || null;
}

/**
 * Parse pasted text or CSV lines of 3-2-1 votes for a round (or multiple rounds).
 * Accepted formats per line:
 *  - "R01G01, Isaac Heeney, Max Holmes, Errol Gulden"
 *  - "SYD vs GEE: 3 Isaac Heeney, 2 Max Holmes, 1 Errol Gulden"
 *  - "Sydney v Geelong - 3: I. Heeney, 2: M. Holmes, 1: E. Gulden"
 *  - Tab-separated spreadsheet rows: "R01G01\tIsaac Heeney\tMax Holmes\tErrol Gulden"
 */
export function parsePastedVotes(rawText, roundHint = null) {
  const lines = String(rawText || "")
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  const parsed = [];
  const errors = [];

  lines.forEach((line, lineIdx) => {
    // Skip obvious CSV header lines
    if (/^(match|game|round|id)[,\t]/i.test(line)) return;

    let match = findMatchForClubs(line, roundHint);
    let rawV3 = "";
    let rawV2 = "";
    let rawV1 = "";

    // Pattern A: explicit "3 ... 2 ... 1 ..." format
    const explicit = line.match(
      /(?:^|[:\-–,|]\s*)3(?:\s*votes?|\s*v|\s*[:.)-])?\s+([^,;|]+?)\s*[,;|]\s*2(?:\s*votes?|\s*v|\s*[:.)-])?\s+([^,;|]+?)\s*[,;|]\s*1(?:\s*votes?|\s*v|\s*[:.)-])?\s+(.+)$/i
    );
    if (explicit) {
      rawV3 = explicit[1].trim();
      rawV2 = explicit[2].trim();
      rawV1 = explicit[3].trim();
    } else {
      // Pattern B: CSV or tab-separated: Match, v3, v2, v1
      const cols = line.split(/\t|,/).map((c) => c.trim()).filter(Boolean);
      if (cols.length >= 4) {
        if (!match) match = findMatchForClubs(cols[0], roundHint);
        rawV3 = cols[1];
        rawV2 = cols[2];
        rawV1 = cols[3];
      }
    }

    if (!match) {
      errors.push(`Line ${lineIdx + 1}: Could not identify match ("${line.slice(0, 48)}")`);
      return;
    }

    const clubs = [match.h, match.a];
    const v3 = matchPlayerInRoster(rawV3, clubs);
    const v2 = matchPlayerInRoster(rawV2, clubs);
    const v1 = matchPlayerInRoster(rawV1, clubs);

    if (!v3 || !v2 || !v1) {
      const missing = [
        !v3 ? `3v "${rawV3 || "?"}"` : null,
        !v2 ? `2v "${rawV2 || "?"}"` : null,
        !v1 ? `1v "${rawV1 || "?"}"` : null,
      ]
        .filter(Boolean)
        .join(", ");
      errors.push(`Line ${lineIdx + 1} (${match.id}): Unmatched player(s) — ${missing}`);
      return;
    }

    if (v3 === v2 || v3 === v1 || v2 === v1) {
      errors.push(`Line ${lineIdx + 1} (${match.id}): Duplicate players detected`);
      return;
    }

    parsed.push({ match, match_id: match.id, v3, v2, v1, ok: true });
  });

  return { parsed, errors };
}
