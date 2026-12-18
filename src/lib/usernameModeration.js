// Username moderation & safety utility for Footy Daily Arcade.
// Blocks profanity, slurs, hate speech, sexual/explicit terms, leetspeak/spaced evasions,
// and spam URLs while whitelisting genuine AFL player/club/Australian names.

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

// Genuine AFL names, suburbs, and common harmless English words that contain short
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
];

// Tier A: Unambiguous profanity, slurs, hate speech, and explicit sexual/violent terms.
// Matched even when embedded inside compound strings (after safe-word masking).
const SUBSTRING_BLOCKLIST = [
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
  "incest",
  "milf",
  "paedo",
  "pedophil",
  "pedophile",
  "rapist",
  "molest",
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
  "retard",
  "spastic",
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
  "autistic",
];

// Tier B: Offensive standalone tokens (word-boundary matched so harmless substrings pass).
const TOKEN_BLOCKLIST = new Set([
  "ass",
  "arse",
  "abo",
  "abos",
  "anal",
  "anus",
  "boob",
  "boobs",
  "chode",
  "clit",
  "cock",
  "cocks",
  "coon",
  "coons",
  "cum",
  "cums",
  "cummy",
  "dick",
  "dicks",
  "dike",
  "dyke",
  "fag",
  "fags",
  "fap",
  "fck",
  "cnt",
  "gash",
  "gtfo",
  "hoe",
  "hoes",
  "jiz",
  "kkk",
  "knob",
  "kys",
  "minge",
  "muff",
  "nonce",
  "nude",
  "nudes",
  "pedo",
  "piss",
  "prick",
  "pube",
  "pubes",
  "pussy",
  "rape",
  "raped",
  "rapes",
  "sex",
  "sexy",
  "slag",
  "smeg",
  "snatch",
  "spaz",
  "sperm",
  "spic",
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
  // Collapse 3+ repeated characters to 1, and also create a full deduped variant (2+ -> 1)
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

function checkVariant(folded) {
  // 1. Token-level checks (catches standalone slurs/profanity like "Big Dick", "Fag99", "KKK")
  const rawTokens = tokenizeNormalized(folded);
  for (const tok of rawTokens) {
    const alphaOnly = tok.replace(/[^a-z]/g, "");
    if (!alphaOnly) continue;
    const dedup = collapseRepeats(alphaOnly);
    const dedup2 = collapseTripleRepeats(alphaOnly);
    if (
      TOKEN_BLOCKLIST.has(alphaOnly) ||
      TOKEN_BLOCKLIST.has(dedup) ||
      TOKEN_BLOCKLIST.has(dedup2)
    ) {
      return true;
    }
  }

  // 2. Mask safe words before doing substring checks so AFL names like MasonCox /
  // IsaacCumming / AlexSexton / ToryDickson / ClassicPies never false-positive.
  const spacePreserved = maskSafeWords(
    folded.replace(/[^a-z]+/g, " ").trim()
  );
  const squished = spacePreserved.replace(/\s+/g, "");
  const squishedDedup = collapseRepeats(squished);
  const squishedDedup2 = collapseTripleRepeats(squished);

  // Also check joined single-letter obfuscations like "f u c k" or "c.u.n.t"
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
    for (const bad of SUBSTRING_BLOCKLIST) {
      if (cand.includes(bad)) return true;
    }
  }

  // Also check if an entire squished single-word name IS a Tier B token (e.g. "c.o.c.k", "a s s", "p.u.s.s.y")
  const wholeAlpha = folded.replace(/[^a-z]/g, "");
  if (
    wholeAlpha &&
    !SAFE_WORDS.includes(wholeAlpha) &&
    (TOKEN_BLOCKLIST.has(wholeAlpha) ||
      TOKEN_BLOCKLIST.has(collapseRepeats(wholeAlpha)))
  ) {
    return true;
  }

  return false;
}

/**
 * Returns true if the supplied username contains profanity, slurs, hate speech,
 * explicit sexual/violent terms, or common obfuscations (leetspeak, spacing, homoglyphs).
 */
export function isOffensiveUsername(name, extraBlockedWords = []) {
  const cleaned = stripInvisible(name).trim();
  if (!cleaned) return false;

  const base = foldHomoglyphs(cleaned);

  // Check custom admin-added blocked words if any
  if (Array.isArray(extraBlockedWords) && extraBlockedWords.length > 0) {
    const compactBase = base.replace(/[^a-z0-9]/g, "");
    for (const word of extraBlockedWords) {
      const w = foldHomoglyphs(stripInvisible(word)).replace(/[^a-z0-9]/g, "");
      if (w && w.length >= 2 && compactBase.includes(w)) return true;
    }
  }

  // Pass 1: Direct letter + homoglyph check (preserving digits as separators first,
  // e.g. "Pies99" or "Bazza10" without turning 9 into g unnecessarily)
  if (checkVariant(base)) return true;

  // Pass 2: Leetspeak with 1 -> i
  const leetI = foldLeet(base, "i");
  if (leetI !== base && checkVariant(leetI)) return true;

  // Pass 3: Leetspeak with 1 -> l (e.g. "s1ut", "b011ocks")
  const leetL = foldLeet(base, "l");
  if (leetL !== leetI && checkVariant(leetL)) return true;

  return false;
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

  // Require at least 2 visible alphanumeric characters (blocks symbol-only / blank spoofing)
  if (cleaned.replace(/[^a-zA-Z0-9]/g, "").length < 2) {
    return {
      ok: false,
      cleaned,
      reason: "Nickname must include at least 2 letters or numbers.",
    };
  }

  // Block links/domains/emails used for spam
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
 * Checks whether an arcade score row should be excluded from public leaderboards.
 * Crew seats are trusted internal accounts and never filtered out.
 */
export function isRowUsernameBlocked(row, extraBlockedWords = []) {
  if (!row) return true;
  if (row.is_crew) return false;
  const name = row.nickname || "";
  if (!name.trim()) return false;
  return isOffensiveUsername(name, extraBlockedWords);
}

/**
 * Filters out rows with inappropriate/offensive nicknames from an arcade rows array.
 */
export function filterSafeArcadeRows(rows = [], extraBlockedWords = []) {
  if (!Array.isArray(rows)) return [];
  return rows.filter((r) => !isRowUsernameBlocked(r, extraBlockedWords));
}
