/**
 * Serverless AFL Match Stats Sync endpoint (/api/sync-match-stats)
 * Accessible to ALL users (Gunners, Rags, Jarrod & Niko).
 *
 * Fetches completed match box scores (Disposals, Kicks, Handballs, Tackles,
 * Goals, Behinds, Marks, Clearances, Contested Possessions, Hitouts, Inside 50s,
 * Goal Assists + final scoreboard) from AFL Tables and caches them in Supabase.
 *
 * POST body:
 * {
 *   fixtures: [{ id, r, h, a, v }],
 *   mode: "2027" | "preview2026"
 * }
 */

const TEAM_TEXT_TO_CODE = {
  Adelaide: "ADE",
  "Brisbane Lions": "BRL",
  Carlton: "CAR",
  Collingwood: "COL",
  Essendon: "ESS",
  Fremantle: "FRE",
  Geelong: "GEE",
  "Gold Coast": "GCS",
  "Greater Western Sydney": "GWS",
  Hawthorn: "HAW",
  Melbourne: "MEL",
  "North Melbourne": "NTH",
  "Port Adelaide": "PTA",
  Richmond: "RIC",
  "St Kilda": "STK",
  Sydney: "SYD",
  "West Coast": "WCE",
  "Western Bulldogs": "WBD",
};

const VENUE_CLEAN = {
  "M.C.G.": "MCG",
  "S.C.G.": "SCG",
  "Kardinia Park": "GMHBA Stadium",
  Docklands: "Marvel Stadium",
  "Perth Stadium": "Optus Stadium",
  Carrara: "People First Stadium",
  "Sydney Showground": "ENGIE Stadium",
  "York Park": "UTAS Stadium",
  "Bellerive Oval": "Blundstone Arena",
  "Marrara Oval": "TIO Stadium",
};

const NAME_OVERRIDES = {
  "Bradley Hill|STK": "Brad Hill",
  "Oliver Dempsey|GEE": "Ollie Dempsey",
  "Bailey Williams|WCE": "Bailey J. Williams",
  "Bailey Williams|WBD": "Bailey Williams",
  "Jordan De Goey|COL": "Jordan de Goey",
  "Harry Petty|MEL": "Harrison Petty",
  "Lachlan Ash|GWS": "Lachie Ash",
  "Lachlan Neale|BRL": "Lachie Neale",
  "Lachlan Neale|COL": "Lachie Neale",
  "Lachlan Whitfield|GWS": "Lachie Whitfield",
  "Lachlan Whitfield|CAR": "Lachie Whitfield",
  "Lachlan Schultz|COL": "Lachie Schultz",
  "Matthew Rowell|GCS": "Matt Rowell",
  "Mitchell Georgiades|PTA": "Mitch Georgiades",
  "Mitchell Lewis|HAW": "Mitch Lewis",
  "Mitchell Owens|STK": "Mitch Owens",
  "Joshua Daicos|COL": "Josh Daicos",
  "Joshua Dunkley|BRL": "Josh Dunkley",
  "Joshua Rachele|ADE": "Josh Rachele",
  "Joshua Treacy|FRE": "Josh Treacy",
  "Joshua Ward|HAW": "Josh Ward",
  "Joshua Battle|HAW": "Josh Battle",
  "Nicholas Daicos|COL": "Nick Daicos",
  "Nicholas Blakey|SYD": "Nick Blakey",
  "Nicholas Blakey|NTH": "Nick Blakey",
  "Nicholas Larkey|NTH": "Nick Larkey",
  "Nicholas Watson|HAW": "Nick Watson",
  "Samuel Walsh|CAR": "Sam Walsh",
  "Samuel Berry|ADE": "Sam Berry",
  "Samuel Durham|ESS": "Sam Durham",
  "Samuel Flanders|STK": "Sam Flanders",
  "Thomas Liberatore|WBD": "Tom Liberatore",
  "Thomas Atkins|GEE": "Tom Atkins",
  "Thomas Stewart|GEE": "Tom Stewart",
  "Thomas Papley|SYD": "Tom Papley",
  "Thomas Sparrow|MEL": "Tom Sparrow",
  "Thomas McCartin|SYD": "Tom McCartin",
  "Thomas Barrass|HAW": "Tom Barrass",
  "Timothy Taranto|RIC": "Tim Taranto",
  "Timothy English|WBD": "Tim English",
  "Timothy Membrey|COL": "Tim Membrey",
  "Timothy Kelly|WCE": "Tim Kelly",
  "Edward Richards|WBD": "Ed Richards",
  "Edward Langdon|MEL": "Ed Langdon",
  "Zachary Merrett|ESS": "Zach Merrett",
  "Zachary Merrett|HAW": "Zach Merrett",
  "Zachary Bailey|BRL": "Zac Bailey",
  "William Ashcroft|BRL": "Will Ashcroft",
  "William Day|HAW": "Will Day",
  "Oliver Wines|PTA": "Ollie Wines",
  "Cameron Rayner|BRL": "Cam Rayner",
  "Cameron Mackenzie|HAW": "Cam Mackenzie",
};

function decodeHtml(str) {
  return String(str || "")
    .replace(/<[^>]+>/g, "")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/\s+/g, " ")
    .trim();
}

function normalizePlayerName(raw, club) {
  const parts = raw.split(",");
  const full =
    parts.length === 2
      ? `${parts[1].trim()} ${parts[0].trim()}`
      : raw.trim();
  const key = `${full}|${club}`;
  if (NAME_OVERRIDES[key]) return NAME_OVERRIDES[key];
  return full;
}

function toInt(v) {
  const n = parseInt(String(v || "").trim(), 10);
  return Number.isFinite(n) ? n : 0;
}

function parseScoreString(raw) {
  // e.g. "20.12.132" -> { score: "20.12 (132)", pts: 132 }
  const m = String(raw || "").match(/(\d+)\.(\d+)\.(\d+)/);
  if (!m) return { score: "", pts: 0 };
  return { score: `${m[1]}.${m[2]} (${m[3]})`, pts: parseInt(m[3], 10) };
}

function parseStatTable(tableHtml, clubCode) {
  const rows = [...tableHtml.matchAll(/<tr[^>]*>([\s\S]*?)<\/tr>/gi)];
  let headerIdx = -1;
  let colMap = {};

  for (let i = 0; i < rows.length; i += 1) {
    const cells = [...rows[i][1].matchAll(/<t[hd][^>]*>([\s\S]*?)<\/t[hd]>/gi)].map(
      (c) => decodeHtml(c[1])
    );
    if (cells.includes("Player") && cells.includes("DI")) {
      headerIdx = i;
      cells.forEach((lbl, idx) => {
        colMap[lbl] = idx;
      });
      break;
    }
  }
  if (headerIdx < 0) return [];

  const players = [];
  for (let i = headerIdx + 1; i < rows.length; i += 1) {
    const cells = [...rows[i][1].matchAll(/<t[hd][^>]*>([\s\S]*?)<\/t[hd]>/gi)].map(
      (c) => decodeHtml(c[1])
    );
    const rawName = cells[colMap.Player] || "";
    if (!rawName || !rawName.includes(",")) continue;
    const name = normalizePlayerName(rawName, clubCode);
    const ki = toInt(cells[colMap.KI]);
    const hb = toInt(cells[colMap.HB]);
    const di = colMap.DI != null ? toInt(cells[colMap.DI]) : ki + hb;
    const mk = toInt(cells[colMap.MK]);
    const gl = toInt(cells[colMap.GL]);
    const bh = toInt(cells[colMap.BH]);
    const tk = toInt(cells[colMap.TK]);
    const ho = toInt(cells[colMap.HO]);
    const cl = toInt(cells[colMap.CL]);
    const cp = toInt(cells[colMap.CP]);
    const if50 = toInt(cells[colMap.IF]);
    const ga = toInt(cells[colMap.GA]);

    players.push({
      p: name,
      c: clubCode,
      di,
      ki,
      hb,
      tk,
      gl,
      bh,
      mk,
      cl,
      cp,
      ho,
      if50,
      ga,
    });
  }
  return players;
}

export function parseAflTablesGamePage(htmlText) {
  const tables = [...htmlText.matchAll(/<table[^>]*>([\s\S]*?)<\/table>/gi)].map(
    (m) => m[1]
  );
  if (tables.length < 3) return null;

  // Table 0: round, venue, home team score, away team score
  const t0Rows = [...tables[0].matchAll(/<tr[^>]*>([\s\S]*?)<\/tr>/gi)].map((r) =>
    [...r[1].matchAll(/<t[hd][^>]*>([\s\S]*?)<\/t[hd]>/gi)].map((c) =>
      decodeHtml(c[1])
    )
  );
  if (t0Rows.length < 3) return null;

  const metaLine = t0Rows[0].join(" ");
  const venueM = metaLine.match(/Venue:\s*([^]+?)\s+Date:/i);
  const rawVenue = venueM ? venueM[1].trim() : "";
  const venue = VENUE_CLEAN[rawVenue] || rawVenue;

  const hName = t0Rows[1][0] || "";
  const aName = t0Rows[2][0] || "";
  const hCode = TEAM_TEXT_TO_CODE[hName];
  const aCode = TEAM_TEXT_TO_CODE[aName];
  if (!hCode || !aCode) return null;

  const hFinal = parseScoreString(t0Rows[1][t0Rows[1].length - 1]);
  const aFinal = parseScoreString(t0Rows[2][t0Rows[2].length - 1]);

  // Find the two Match Statistics tables
  const statTables = tables.filter((t) => /Match Statistics/i.test(t));
  let homePlayers = [];
  let awayPlayers = [];

  statTables.forEach((tbl) => {
    const firstRowM = tbl.match(/<tr[^>]*>([\s\S]*?)<\/tr>/i);
    const title = firstRowM ? decodeHtml(firstRowM[1]) : "";
    if (title.startsWith(hName)) {
      homePlayers = parseStatTable(tbl, hCode);
    } else if (title.startsWith(aName)) {
      awayPlayers = parseStatTable(tbl, aCode);
    }
  });

  if (!homePlayers.length && !awayPlayers.length) return null;

  return {
    home_club: hCode,
    away_club: aCode,
    home_score: hFinal.score,
    away_score: aFinal.score,
    home_pts: hFinal.pts,
    away_pts: aFinal.pts,
    venue,
    players: [...homePlayers, ...awayPlayers],
  };
}

/**
 * Parse AFL Tables season index page (e.g. /afl/seas/2027.html or 2026.html)
 * to discover every completed match box-score URL along with its teams & round.
 */
export async function fetchSeasonIndexLinks(year) {
  const res = await fetch(`https://afltables.com/afl/seas/${year}.html`, {
    headers: { "User-Agent": "AFLBrownlowPredictor/1.0" },
  });
  if (!res.ok) return [];
  const htmlText = await res.text();

  // Split by round headers or match tables
  const entries = [];
  let currentRound = 0;
  // Walk sequentially through round banners and game links
  const tokenRe =
    /(?:>Round\s+(\d+)<|>(Opening Round)<|href="\.\.\/(stats\/games\/\d{4}\/\d+\.html)")/gi;
  let m;
  const linkPositions = [];
  while ((m = tokenRe.exec(htmlText)) !== null) {
    if (m[1]) {
      currentRound = parseInt(m[1], 10);
    } else if (m[2]) {
      currentRound = 0;
    } else if (m[3]) {
      linkPositions.push({
        url: `https://afltables.com/afl/${m[3]}`,
        round: currentRound,
        pos: m.index,
      });
    }
  }

  // Extract team names appearing right before each match stats link
  const teamNamesPattern = Object.keys(TEAM_TEXT_TO_CODE)
    .sort((a, b) => b.length - a.length)
    .map((n) => n.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"))
    .join("|");
  const teamRe = new RegExp(`>(${teamNamesPattern})<`, "g");

  linkPositions.forEach((item) => {
    const slice = htmlText.slice(Math.max(0, item.pos - 1600), item.pos);
    const found = [];
    let tm;
    teamRe.lastIndex = 0;
    while ((tm = teamRe.exec(slice)) !== null) {
      const code = TEAM_TEXT_TO_CODE[tm[1]];
      if (code && found[found.length - 1] !== code) {
        found.push(code);
      }
    }
    if (found.length >= 2) {
      const h = found[found.length - 2];
      const a = found[found.length - 1];
      entries.push({ ...item, h, a });
    }
  });

  return entries;
}

export async function cacheInSupabase(records) {
  const supaUrl =
    process.env.VITE_SUPABASE_URL || process.env.SUPABASE_URL || "";
  const supaKey =
    process.env.SUPABASE_SERVICE_ROLE_KEY ||
    process.env.VITE_SUPABASE_ANON_KEY ||
    "";
  if (!supaUrl || !supaKey || !records.length) return false;

  try {
    const res = await fetch(
      `${supaUrl.replace(/\/$/, "")}/rest/v1/match_stats?on_conflict=match_id`,
      {
        method: "POST",
        headers: {
          apikey: supaKey,
          Authorization: `Bearer ${supaKey}`,
          "Content-Type": "application/json",
          Prefer: "resolution=merge-duplicates",
        },
        body: JSON.stringify(records),
      }
    );
    return res.ok;
  } catch {
    return false;
  }
}

export default async function handler(req, res) {
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return res.status(405).json({ error: "Method not allowed" });
  }

  try {
    const body =
      typeof req.body === "string" ? JSON.parse(req.body) : req.body || {};
    const fixtures = Array.isArray(body.fixtures) ? body.fixtures : [];
    const mode = body.mode === "preview2026" ? "preview2026" : "2027";

    if (!fixtures.length) {
      return res.status(400).json({ error: "Missing fixtures array" });
    }

    const targetYear = mode === "preview2026" ? 2026 : 2027;
    const seasonLinks = await fetchSeasonIndexLinks(targetYear);

    if (!seasonLinks.length) {
      return res.status(200).json({
        ok: true,
        season: targetYear,
        available: false,
        syncedCount: 0,
        stats: {},
        message:
          targetYear === 2027
            ? "No completed 2027 AFL matches are available yet."
            : "Could not load AFL Tables season index.",
      });
    }

    // Match requested 2027 fixtures to discovered AFL Tables game links
    const tasks = [];
    const usedUrls = new Set();

    fixtures.forEach((f) => {
      let matchLink = null;
      if (mode === "2027") {
        // Match by teams (prefer exact round match, then H/A match)
        matchLink =
          seasonLinks.find(
            (l) =>
              !usedUrls.has(l.url) &&
              l.h === f.h &&
              l.a === f.a &&
              (l.round === f.r || l.round === f.r + 1)
          ) ||
          seasonLinks.find(
            (l) => !usedUrls.has(l.url) && l.h === f.h && l.a === f.a
          );
      } else {
        // Preview 2026 mode: match exact (h, a) first, then swapped (a, h)
        matchLink =
          seasonLinks.find(
            (l) => !usedUrls.has(l.url) && l.h === f.h && l.a === f.a
          ) ||
          seasonLinks.find(
            (l) => !usedUrls.has(l.url) && l.h === f.a && l.a === f.h
          ) ||
          seasonLinks.find((l) => l.h === f.h && l.a === f.a) ||
          seasonLinks.find((l) => l.h === f.a && l.a === f.h);
      }
      if (matchLink) {
        usedUrls.add(matchLink.url);
        tasks.push({ fixture: f, url: matchLink.url });
      }
    });

    const statsOut = {};
    const dbRecords = [];
    const nowIso = new Date().toISOString();

    // Fetch in batches of 6 to stay fast and polite
    const batchSize = 6;
    for (let i = 0; i < tasks.length; i += batchSize) {
      const batch = tasks.slice(i, i + batchSize);
      const settled = await Promise.allSettled(
        batch.map(async ({ fixture, url }) => {
          const r = await fetch(url, {
            headers: { "User-Agent": "AFLBrownlowPredictor/1.0" },
          });
          if (!r.ok) return null;
          const htmlText = await r.text();
          const parsed = parseAflTablesGamePage(htmlText);
          if (!parsed) return null;

          // If preview2026 matched a swapped H/A game, align scoreboard to 2027 fixture's H/A
          const swapped =
            parsed.home_club === fixture.a && parsed.away_club === fixture.h;
          const record = {
            match_id: fixture.id,
            season: targetYear,
            round: fixture.r,
            home_club: fixture.h,
            away_club: fixture.a,
            home_score: swapped ? parsed.away_score : parsed.home_score,
            away_score: swapped ? parsed.home_score : parsed.away_score,
            home_pts: swapped ? parsed.away_pts : parsed.home_pts,
            away_pts: swapped ? parsed.home_pts : parsed.away_pts,
            venue: parsed.venue || fixture.v || "",
            source: mode === "preview2026" ? "afltables-2026-preview" : "afltables-2027",
            is_preview: mode === "preview2026",
            players: parsed.players,
            synced_at: nowIso,
          };
          return record;
        })
      );

      settled.forEach((resItem) => {
        if (resItem.status === "fulfilled" && resItem.value) {
          const rec = resItem.value;
          statsOut[rec.match_id] = rec;
          dbRecords.push(rec);
        }
      });
    }

    const cloudSynced = await cacheInSupabase(dbRecords);

    return res.status(200).json({
      ok: true,
      season: targetYear,
      available: dbRecords.length > 0,
      isPreview: mode === "preview2026",
      syncedCount: dbRecords.length,
      cloudSynced,
      stats: statsOut,
    });
  } catch (err) {
    return res.status(500).json({
      error: err?.message || "Failed to sync AFL match stats",
    });
  }
}
