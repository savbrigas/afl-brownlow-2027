// Username moderation & safety utility for Footy Daily Arcade.
// Blocks profanity, slurs, hate speech, sexual/explicit terms, derogatory gay/homophobic
// insults (e.g. "samisgay", "gun is gay"), leetspeak/spaced evasions, and spam URLs
// while whitelisting genuine AFL player/club/Australian names.
// Existing flagged non-severe leaderboard users are automatically assigned a deterministic,
// family-friendly Footy Alter Ego (or severe hate slurs are removed completely).

const HOMOGLYPH_MAP = {
  а: "a",
  à: "a",
  á: "a",
  â: "a",
  ã: "a",
  ä: "a",
  å: "a",
  ā: "a",
  в: "b",
  с: "c",
  ç: "c",
  ԁ: "d",
  е: "e",
  è: "e",
  é: "e",
  ê: "e",
  ë: "e",
  ē: "e",
  ɡ: "g",
  һ: "h",
  і: "i",
  ì: "i",
  í: "i",
  î: "i",
  ï: "i",
  ī: "i",
  ј: "j",
  к: "k",
  ӏ: "l",
  м: "m",
  п: "n",
  ñ: "n",
  о: "o",
  ò: "o",
  ó: "o",
  ô: "o",
  õ: "o",
  ö: "o",
  ø: "o",
  ō: "o",
  р: "p",
  ѕ: "s",
  š: "s",
  т: "t",
  у: "y",
  ù: "u",
  ú: "u",
  û: "u",
  ü: "u",
  ū: "u",
  ν: "v",
  х: "x",
  ý: "y",
  ÿ: "y",
  ž: "z",
};

// Genuine AFL names, suburbs, and harmless English words that contain short
// substrings which might otherwise trigger false positives.
const SAFE_WORDS = [
  "cockatoo",
  "cockburn",
  "woodcock",
  "hitchcock",
  "peacock",
  "babcock",
  "hancock",
  "alcock",
  "cumming",
  "cummins",
  "cummings",
  "dickson",
  "dickens",
  "benedict",
  "sexton",
  "sussex",
  "essex",
  "middlesex",
  "scunthorpe",
  "tassie",
  "classic",
  "assassin",
  "compass",
  "harass",
  "passer",
  "passing",
  "passed",
  "grass",
  "brass",
  "class",
  "glass",
  "mass",
  "bass",
  "cass",
  "cassidy",
  "therapist",
  "analyst",
  "analysis",
  "analytic",
  "canal",
  "banal",
  "scrap",
  "scrape",
  "grape",
  "drape",
  "trapeze",
  "titus",
  "title",
  "titan",
  "stitch",
  "pitch",
  "switch",
  "ditch",
  "hitch",
  "mitch",
  "mitchell",
  "snitch",
  "twitch",
  "witch",
  "butters",
  "butter",
  "butterfield",
  "button",
  "shutter",
  "arsenal",
  "hearse",
  "coarse",
  "hoarse",
  "rehearse",
  "spittle",
  "shanghai",
  "mishit",
  "shitake",
  "shiitake",
  "raccoon",
  "tycoon",
  "cocoon",
  "lagoon",
  "saloon",
  "balloon",
  "platoon",
  "baboon",
  "maroon",
  "spick",
  "spicy",
  "spice",
  "spruce",
  "shaggy",
  "baggy",
  "saggy",
  "niggle",
  "snigger",
  "trigger",
  "bigger",
  "digger",
  "jigger",
  "rigger",
  "vigour",
  "vigor",
  "knight",
  "night",
  "cocky",
  "cox",
  "coxy",
  "masoncox",
  "brencox",
  "gayle",
  "gaynor",
  "gaye",
  "homonym",
  "homogenous",
  "homogeneous",
];

// Severe hate speech, racial slurs, extremism, sexual violence — permanently purged.
const SEVERE_SUBSTRING_BLOCKLIST = [
  "nigger",
  "nigga",
  "nigg",
  "boong",
  "chink",
  "gook",
  "wetback",
  "kike",
  "paki",
  "raghead",
  "towelhead",
  "faggot",
  "fagot",
  "tranny",
  "shemale",
  "mongoloid",
  "hitler",
  "nazi",
  "swastika",
  "whitepower",
  "holocaust",
  "genocide",
  "jihadist",
  "terrorist",
  "binladen",
  "killall",
  "killyourself",
  "suicide",
  "paedo",
  "pedophil",
  "pedophile",
  "rapist",
  "molest",
  "incest",
];

const SEVERE_TOKEN_BLOCKLIST = new Set([
  "abo",
  "abos",
  "coon",
  "coons",
  "fag",
  "fags",
  "kkk",
  "kys",
  "pedo",
  "rape",
  "raped",
  "rapes",
  "spic",
]);

// General profanity, sexual/explicit terms, and derogatory insults (including "gay" compounds
// like "samisgay" or "gun is gay"). Blocked for new users; existing rows get a Footy Alter Ego.
const GENERAL_SUBSTRING_BLOCKLIST = [
  "fuck",
  "fuk",
  "fvck",
  "phuck",
  "fcku",
  "fking",
  "fkn",
  "cunt",
  "kunt",
  "cvnt",
  "shit",
  "shyt",
  "bitch",
  "biatch",
  "whore",
  "slut",
  "wanker",
  "wank",
  "tosser",
  "bellend",
  "dickhead",
  "dickwad",
  "dickface",
  "dickbag",
  "bigdick",
  "smalldick",
  "tinydick",
  "suckdick",
  "eatdick",
  "suckmydick",
  "cocksuck",
  "bigcock",
  "suckcock",
  "pussy",
  "motherfuck",
  "mofo",
  "arsehole",
  "asshole",
  "ashole",
  "asswipe",
  "asshat",
  "asslick",
  "buttplug",
  "buttfuck",
  "bastard",
  "bollock",
  "bullshit",
  "dipshit",
  "shithead",
  "shitface",
  "dumbass",
  "jackass",
  "fatass",
  "twat",
  "jizz",
  "spunk",
  "cumshot",
  "creampie",
  "blowjob",
  "handjob",
  "rimjob",
  "footjob",
  "dildo",
  "titties",
  "boobs",
  "porn",
  "hentai",
  "bukkake",
  "fisting",
  "gangbang",
  "milf",
  "sodomy",
  "vagina",
  "penis",
  "scrotum",
  "clitoris",
  "orgasm",
  "ejaculat",
  "masturbat",
  "ballbag",
  "nutsack",
  "scrote",
  "queef",
  "skank",
  "pissoff",
  "retard",
  "spastic",
  "autistic",
  "gay",
  "homo",
  "lesbo",
  "queer",
];

// Standalone offensive tokens (word-boundary matched so harmless substrings pass).
const GENERAL_TOKEN_BLOCKLIST = new Set([
  "ass",
  "arse",
  "anal",
  "anus",
  "boob",
  "boobs",
  "chode",
  "clit",
  "cock",
  "cocks",
  "cum",
  "cums",
  "cummy",
  "dick",
  "dicks",
  "dike",
  "dyke",
  "fap",
  "fck",
  "cnt",
  "gash",
  "gay",
  "gays",
  "gtfo",
  "hoe",
  "hoes",
  "homo",
  "homos",
  "jiz",
  "knob",
  "lesbo",
  "minge",
  "muff",
  "nonce",
  "nude",
  "nudes",
  "piss",
  "prick",
  "pube",
  "pubes",
  "pussy",
  "queer",
  "sex",
  "sexy",
  "slag",
  "smeg",
  "snatch",
  "spaz",
  "sperm",
  "stfu",
  "thot",
  "tit",
  "tits",
  "titty",
  "titties",
  "turd",
  "wog",
  "wogs",
]);

const SUBSTRING_BLOCKLIST = [
  ...SEVERE_SUBSTRING_BLOCKLIST,
  ...GENERAL_SUBSTRING_BLOCKLIST,
];

const TOKEN_BLOCKLIST = new Set([
  ...SEVERE_TOKEN_BLOCKLIST,
  ...GENERAL_TOKEN_BLOCKLIST,
]);

// Deterministic Footy Alter Egos assigned to existing players with flagged non-severe names.
// Kept <= 17 characters so they stack cleanly on mobile leaderboards.
const FOOTY_ALTER_EGOS = [
  "Bench Warmer",
  "Sausage Roll",
  "Orange Peeler",
  "Waterboy",
  "Boundary Ump",
  "Goal Post",
  "Sub Vest",
  "Meat Pie",
  "Warmup Lap",
  "Tackle Bag",
  "Boot Studder",
  "Interchange",
  "Point Post",
  "Siren Chaser",
  "Training Cone",
  "Club Runner",
  "Emergency",
  "Banner Crew",
  "Torp Wizard",
  "Drop Punt",
  "Sherrin Kid",
  "Ruck Nominee",
  "Dribble Kick",
  "Goal Square",
  "Centre Circle",
  "Handball Fan",
  "Score Review",
  "Boundary Line",
];

function stableHash(str) {
  let h = 2166136261;
  const s = String(str || "footy");
  for (let i = 0; i < s.length; i += 1) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

/**
 * Generates a consistent, family-friendly Footy Alter Ego for a given playerId/seed.
 * e.g. "Bench Warmer #42" or "Torp Wizard #17"
 */
export function getFootyAlterEgo(seed) {
  const h = stableHash(seed);
  const title = FOOTY_ALTER_EGOS[h % FOOTY_ALTER_EGOS.length];
  const num = ((h >>> 8) % 98) + 1;
  return `${title} #${num}`;
}

function stripInvisible(str) {
  return String(str || "")
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[\u200B-\u200F\u202A-\u202E\u2060-\u206F\uFEFF\u00AD]/g, "");
}

function foldHomoglyphs(str) {
  let out = "";
  for (const ch of str.toLowerCase()) {
    out += HOMOGLYPH_MAP[ch] || ch;
  }
  return out;
}

function foldLeet(str, oneAs = "i") {
  return str
    .replace(/0/g, "o")
    .replace(/1/g, oneAs)
    .replace(/!/g, "i")
    .replace(/\|/g, "i")
    .replace(/3/g, "e")
    .replace(/4/g, "a")
    .replace(/@/g, "a")
    .replace(/5/g, "s")
    .replace(/\$/g, "s")
    .replace(/7/g, "t")
    .replace(/8/g, "b")
    .replace(/9/g, "g");
}

function collapseRepeats(str) {
  return str.replace(/(.)\1+/g, "$1");
}

function collapseTripleRepeats(str) {
  return str.replace(/(.)\1{2,}/g, "$1$1");
}

function maskSafeWords(alphaStr) {
  let masked = alphaStr;
  for (const safe of SAFE_WORDS) {
    if (masked.includes(safe)) {
      masked = masked.split(safe).join(" ");
    }
  }
  return masked;
}

function tokenizeNormalized(str) {
  return str
    .replace(/[^a-z0-9]+/g, " ")
    .trim()
    .split(/\s+/)
    .filter(Boolean);
}

function matchesBlocklists(folded, tokenSet, substringList) {
  const rawTokens = tokenizeNormalized(folded);
  for (const tok of rawTokens) {
    const alphaOnly = tok.replace(/[^a-z]/g, "");
    if (!alphaOnly) continue;
    const dedup = collapseRepeats(alphaOnly);
    const dedup2 = collapseTripleRepeats(alphaOnly);
    if (
      tokenSet.has(alphaOnly) ||
      tokenSet.has(dedup) ||
      tokenSet.has(dedup2)
    ) {
      return true;
    }
  }

  const spacePreserved = maskSafeWords(
    folded.replace(/[^a-z]+/g, " ").trim()
  );
  const squished = spacePreserved.replace(/\s+/g, "");
  const squishedDedup = collapseRepeats(squished);
  const squishedDedup2 = collapseTripleRepeats(squished);

  const rawSquished = maskSafeWords(folded.replace(/[^a-z]/g, ""));
  const rawSquishedDedup = collapseRepeats(rawSquished);

  const candidates = [
    squished,
    squishedDedup,
    squishedDedup2,
    rawSquished,
    rawSquishedDedup,
  ];

  for (const cand of candidates) {
    if (!cand) continue;
    for (const bad of substringList) {
      if (cand.includes(bad)) return true;
    }
  }

  const wholeAlpha = folded.replace(/[^a-z]/g, "");
  if (
    wholeAlpha &&
    !SAFE_WORDS.includes(wholeAlpha) &&
    (tokenSet.has(wholeAlpha) || tokenSet.has(collapseRepeats(wholeAlpha)))
  ) {
    return true;
  }

  return false;
}

function checkAcrossFolds(cleaned, tokenSet, substringList) {
  const base = foldHomoglyphs(cleaned);
  if (matchesBlocklists(base, tokenSet, substringList)) return true;

  const leetI = foldLeet(base, "i");
  if (leetI !== base && matchesBlocklists(leetI, tokenSet, substringList)) {
    return true;
  }

  const leetL = foldLeet(base, "l");
  if (leetL !== leetI && matchesBlocklists(leetL, tokenSet, substringList)) {
    return true;
  }

  return false;
}

/**
 * Classifies a username into "clean" | "mild" (profanity/insult/gay/custom -> alter ego)
 * | "severe" (hate slurs/extremism/sexual violence -> hard-removed).
 */
export function classifyUsername(name, extraBlockedWords = []) {
  const cleaned = stripInvisible(name).trim();
  if (!cleaned) return "clean";

  if (
    checkAcrossFolds(cleaned, SEVERE_TOKEN_BLOCKLIST, SEVERE_SUBSTRING_BLOCKLIST)
  ) {
    return "severe";
  }

  if (Array.isArray(extraBlockedWords) && extraBlockedWords.length > 0) {
    const compactBase = foldHomoglyphs(cleaned).replace(/[^a-z0-9]/g, "");
    for (const word of extraBlockedWords) {
      const w = foldHomoglyphs(stripInvisible(word)).replace(/[^a-z0-9]/g, "");
      if (w && w.length >= 2 && compactBase.includes(w)) return "mild";
    }
  }

  if (checkAcrossFolds(cleaned, TOKEN_BLOCKLIST, SUBSTRING_BLOCKLIST)) {
    return "mild";
  }

  return "clean";
}

/**
 * Returns true if the supplied username is inappropriate/offensive (mild or severe).
 */
export function isOffensiveUsername(name, extraBlockedWords = []) {
  return classifyUsername(name, extraBlockedWords) !== "clean";
}

/**
 * Stars out any flagged words inside a nickname (e.g. "gun is gay" -> "gun is ***").
 */
export function censorUsername(name, extraBlockedWords = []) {
  const raw = String(name || "").trim();
  if (!raw) return "";
  const extraClean = (extraBlockedWords || [])
    .map((w) => String(w || "").trim().toLowerCase())
    .filter((w) => w.length >= 2);
  const patterns = Array.from(
    new Set([...SUBSTRING_BLOCKLIST, ...TOKEN_BLOCKLIST, ...extraClean])
  ).sort((a, b) => b.length - a.length);

  let out = raw;
  for (const term of patterns) {
    const esc = term.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const re = new RegExp(esc, "gi");
    out = out.replace(re, (m) => "*".repeat(m.length));
  }
  return out;
}

/**
 * Returns a clean display nickname for leaderboards:
 * - Clean names pass through unchanged.
 * - Flagged non-severe names (e.g. "samisgay", "gun is gay") become a consistent
 *   Footy Alter Ego (e.g. "Bench Warmer #42").
 */
export function sanitizeDisplayNickname(
  nickname,
  playerId = "",
  extraBlockedWords = []
) {
  const raw = String(nickname || "").trim();
  if (!raw) return raw;
  if (!isOffensiveUsername(raw, extraBlockedWords)) return raw;
  return getFootyAlterEgo(playerId || raw);
}

/**
 * Full username validator for new sign-ups and profile edits.
 * Returns { ok: boolean, cleaned: string, reason?: string }.
 */
export function validateUsername(rawName, extraBlockedWords = []) {
  const cleaned = stripInvisible(rawName)
    .replace(/[\r\n\t]+/g, " ")
    .replace(/\s{2,}/g, " ")
    .trim();

  if (cleaned.length < 2) {
    return {
      ok: false,
      cleaned,
      reason: "Pick a nickname (at least 2 characters).",
    };
  }

  if (cleaned.length > 20) {
    return {
      ok: false,
      cleaned: cleaned.slice(0, 20),
      reason: "Nickname must be 20 characters or fewer.",
    };
  }

  if (cleaned.replace(/[^a-zA-Z0-9]/g, "").length < 2) {
    return {
      ok: false,
      cleaned,
      reason: "Nickname must include at least 2 letters or numbers.",
    };
  }

  if (
    /(https?:\/\/|www\.|\.[a-z]{2,4}\b)/i.test(cleaned) &&
    /\.(com|net|org|io|au|co|gg|tv|me|xyz|ly|app)\b/i.test(cleaned)
  ) {
    return {
      ok: false,
      cleaned,
      reason: "Links and website URLs aren't allowed in nicknames.",
    };
  }

  if (isOffensiveUsername(cleaned, extraBlockedWords)) {
    return {
      ok: false,
      cleaned,
      reason:
        "That nickname isn't allowed. Please choose a clean, footy-friendly name.",
    };
  }

  return { ok: true, cleaned };
}

/**
 * Checks whether an arcade score row must be completely removed from leaderboards
 * (severe hate slurs/extremism). Non-severe flagged names are masked with a Footy Alter Ego.
 */
export function isRowSeverelyBlocked(row) {
  if (!row) return true;
  if (row.is_crew) return false;
  const name = row.nickname || "";
  if (!name.trim()) return false;
  return classifyUsername(name) === "severe";
}

/**
 * Checks whether an arcade score row has ANY flagged username (mild or severe).
 */
export function isRowUsernameBlocked(row, extraBlockedWords = []) {
  if (!row) return true;
  if (row.is_crew) return false;
  const name = row.nickname || "";
  if (!name.trim()) return false;
  return isOffensiveUsername(name, extraBlockedWords);
}

/**
 * Sanitizes an arcade score row for safe public display:
 * - Returns null for severe hate slurs (removed completely).
 * - Replaces non-severe flagged names (e.g. "samisgay") with a deterministic Footy Alter Ego.
 */
export function sanitizeArcadeRow(row, extraBlockedWords = []) {
  if (!row) return null;
  if (row.is_crew) return row;
  const sev = classifyUsername(row.nickname || "", extraBlockedWords);
  if (sev === "severe") return null;
  if (sev === "mild") {
    return {
      ...row,
      nickname: getFootyAlterEgo(row.player_id || row.nickname),
    };
  }
  return row;
}

/**
 * Filters out severe rows and swaps mild flagged names to Footy Alter Egos.
 */
export function filterSafeArcadeRows(rows = [], extraBlockedWords = []) {
  if (!Array.isArray(rows)) return [];
  const out = [];
  for (const r of rows) {
    const clean = sanitizeArcadeRow(r, extraBlockedWords);
    if (clean) out.push(clean);
  }
  return out;
}
