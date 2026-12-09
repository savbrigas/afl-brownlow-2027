/**
 * Automated Match Stats Sync (/api/auto-sync-matches) — Feature #20
 * Tied specifically to 5 hours post scheduled match start time!
 *
 * How it works:
 * 1. Fetches the live AFL 2027 schedule from the public AFL v2 API
 *    (https://aflapi.afl.com.au/afl/v2/matches) to read each match's exact `utcStartTime`.
 * 2. Filters to matches where `Date.now() >= Date.parse(utcStartTime) + 5 hours`
 *    (5 * 3600 * 1000 ms post scheduled match start time) AND not yet cached in `match_stats`.
 * 3. Fetches live 2027 AFL Tables box scores for those newly-eligible matches and
 *    caches them in Supabase `match_stats` (which updates all connected users via Realtime).
 * 4. Sends a "Match Stats Ready" Web Push notification to seats that have not muted
 *    `matchStatsReady` in their Smart Push Preferences (#19).
 *
 * Triggered automatically via:
 * - Vercel Daily Cron (`0 13 * * *` in vercel.json)
 * - Automatic throttled background check on app open (`App.jsx`, max once per 30 mins)
 * - Manual "Check 5h Auto-Sync Now" trigger in AdminTab
 */
import { FIXTURES } from "../src/data/fixtures.js";
import { sendPushToSeats } from "./_pushHelper.js";
import {
  cacheInSupabase,
  fetchSeasonIndexLinks,
  parseAflTablesGamePage,
} from "./sync-match-stats.js";

const FIVE_HOURS_MS = 5 * 60 * 60 * 1000;

const AFL_API_ABBR_MAP = {
  ADEL: "ADE",
  ADE: "ADE",
  BL: "BRL",
  BRL: "BRL",
  CARL: "CAR",
  CAR: "CAR",
  COLL: "COL",
  COL: "COL",
  ESS: "ESS",
  FRE: "FRE",
  GEEL: "GEE",
  GEE: "GEE",
  GCFC: "GCS",
  GCS: "GCS",
  GWS: "GWS",
  HAW: "HAW",
  MELB: "MEL",
  MEL: "MEL",
  NMFC: "NTH",
  NTH: "NTH",
  PORT: "PTA",
  PTA: "PTA",
  RICH: "RIC",
  RIC: "RIC",
  STK: "STK",
  SYD: "SYD",
  WCE: "WCE",
  WB: "WBD",
  WBD: "WBD",
};

function mapTeamCode(teamObj) {
  const abbr = String(teamObj?.abbreviation || "").toUpperCase();
  if (AFL_API_ABBR_MAP[abbr]) return AFL_API_ABBR_MAP[abbr];
  const name = String(teamObj?.name || "").toLowerCase();
  if (name.includes("adelaide") && !name.includes("port")) return "ADE";
  if (name.includes("brisbane")) return "BRL";
  if (name.includes("carlton")) return "CAR";
  if (name.includes("collingwood")) return "COL";
  if (name.includes("essendon")) return "ESS";
  if (name.includes("fremantle")) return "FRE";
  if (name.includes("geelong")) return "GEE";
  if (name.includes("gold coast")) return "GCS";
  if (name.includes("greater western") || name.includes("giants")) return "GWS";
  if (name.includes("hawthorn")) return "HAW";
  if (name.includes("melbourne") && !name.includes("north")) return "MEL";
  if (name.includes("north melbourne")) return "NTH";
  if (name.includes("port adelaide")) return "PTA";
  if (name.includes("richmond")) return "RIC";
  if (name.includes("st kilda")) return "STK";
  if (name.includes("sydney")) return "SYD";
  if (name.includes("west coast")) return "WCE";
  if (name.includes("bulldogs")) return "WBD";
  return "";
}

async function fetchLiveAfl2027Schedule() {
  try {
    const seasonsRes = await fetch(
      "https://aflapi.afl.com.au/afl/v2/competitions/1/compseasons?pageSize=20",
      { headers: { "User-Agent": "AFLBrownlowPredictor/1.0" } }
    );
    if (!seasonsRes.ok) return [];
    const seasonsJson = await seasonsRes.json();
    const seasons = seasonsJson?.compSeasons || [];
    const season2027 = seasons.find(
      (s) =>
        Number(s.year) === 2027 || String(s.name || "").includes("2027")
    );
    if (!season2027?.id) return [];

    const matchRes = await fetch(
      `https://aflapi.afl.com.au/afl/v2/matches?competitionId=1&compSeasonId=${season2027.id}&pageSize=250`,
      { headers: { "User-Agent": "AFLBrownlowPredictor/1.0" } }
    );
    if (!matchRes.ok) return [];
    const matchJson = await matchRes.json();
    return Array.isArray(matchJson?.matches) ? matchJson.matches : [];
  } catch {
    return [];
  }
}

async function fetchCachedMatchIds(supaUrl, supaKey) {
  if (!supaUrl || !supaKey) return new Set();
  try {
    const res = await fetch(
      `${supaUrl.replace(/\/$/, "")}/rest/v1/match_stats?select=match_id,is_preview`,
      {
        headers: {
          apikey: supaKey,
          Authorization: `Bearer ${supaKey}`,
        },
      }
    );
    if (!res.ok) return new Set();
    const rows = await res.json();
    const set = new Set();
    (rows || []).forEach((r) => {
      // Only treat real 2027 stats (non-preview) as already synced
      if (r?.match_id && !r.is_preview) set.add(r.match_id);
    });
    return set;
  } catch {
    return new Set();
  }
}

const ALL_SEATS = ["Gunners", "Rags", "Niko", "Jarrod"];

async function sendStatsReadyPush(supaUrl, supaKey, syncedRecords) {
  if (!supaUrl || !supaKey || !syncedRecords.length) return 0;

  try {
    // Check per-seat push preferences (#19)
    const settingsRes = await fetch(
      `${supaUrl.replace(/\/$/, "")}/rest/v1/app_settings?id=eq.global&select=theme`,
      { headers: { apikey: supaKey, Authorization: `Bearer ${supaKey}` } }
    );
    const settingsRows = settingsRes.ok ? await settingsRes.json() : [];
    const pushPrefs = settingsRows?.[0]?.theme?.pushPrefs || {};

    const targetSeats = ALL_SEATS.filter(
      (seat) => pushPrefs?.[seat]?.matchStatsReady !== false
    );
    if (!targetSeats.length) return 0;

    const first = syncedRecords[0];
    const count = syncedRecords.length;
    const title = `Match Stats Ready! 📊`;
    const body =
      count === 1
        ? `R${first.round} ${first.home_club} vs ${first.away_club} box score is synced (5h post-match) — open to lock your 3-2-1!`
        : `${count} new R${first.round} box scores (${first.home_club} v ${first.away_club} + ${count - 1} more) synced 5h post-match!`;

    const res = await sendPushToSeats({
      title,
      body,
      targetSeats,
      url: "/",
      tag: `auto-stats-r${first.round}-${count}`,
    });
    return Number(res?.sent) || 0;
  } catch {
    return 0;
  }
}

export default async function handler(req, res) {
  if (req.method !== "GET" && req.method !== "POST") {
    res.setHeader("Allow", "GET, POST");
    return res.status(405).json({ error: "Method not allowed" });
  }

  try {
    const supaUrl =
      process.env.VITE_SUPABASE_URL || process.env.SUPABASE_URL || "";
    const supaKey =
      process.env.SUPABASE_SERVICE_ROLE_KEY ||
      process.env.VITE_SUPABASE_ANON_KEY ||
      "";

    const nowMs = Date.now();
    const [liveSchedule, cachedIds] = await Promise.all([
      fetchLiveAfl2027Schedule(),
      fetchCachedMatchIds(supaUrl, supaKey),
    ]);

    if (!liveSchedule.length) {
      return res.status(200).json({
        ok: true,
        policy: "5_hours_post_scheduled_start",
        seasonAvailable: false,
        eligibleCount: 0,
        syncedCount: 0,
        stats: {},
        message: "2027 AFL live schedule not yet published by AFL API.",
      });
    }

    // Match AFL v2 live matches that are >= 5 hours past scheduled start time
    const eligibleFixtures = [];
    const seenFixtureIds = new Set();

    liveSchedule.forEach((m) => {
      const startMs = m?.utcStartTime ? Date.parse(m.utcStartTime) : NaN;
      if (Number.isNaN(startMs)) return;
      if (nowMs < startMs + FIVE_HOURS_MS) return; // Not yet 5h post scheduled match start!

      const h = mapTeamCode(m?.home?.team);
      const a = mapTeamCode(m?.away?.team);
      const rNum = Number(m?.round?.roundNumber) || 0;
      if (!h || !a) return;

      // Map onto our 2027 FIXTURES entry
      const fixture =
        FIXTURES.find(
          (f) =>
            !seenFixtureIds.has(f.id) &&
            f.h === h &&
            f.a === a &&
            (f.r === rNum || Math.abs(f.r - rNum) <= 1)
        ) ||
        FIXTURES.find(
          (f) => !seenFixtureIds.has(f.id) && f.h === h && f.a === a
        );

      if (!fixture || cachedIds.has(fixture.id)) return;
      seenFixtureIds.add(fixture.id);
      eligibleFixtures.push({
        fixture,
        utcStartTime: m.utcStartTime,
      });
    });

    if (!eligibleFixtures.length) {
      return res.status(200).json({
        ok: true,
        policy: "5_hours_post_scheduled_start",
        seasonAvailable: true,
        eligibleCount: 0,
        syncedCount: 0,
        stats: {},
        message: "All matches past the 5-hour post-start mark are already synced.",
      });
    }

    const seasonLinks = await fetchSeasonIndexLinks(2027);
    if (!seasonLinks.length) {
      return res.status(200).json({
        ok: true,
        policy: "5_hours_post_scheduled_start",
        seasonAvailable: true,
        eligibleCount: eligibleFixtures.length,
        syncedCount: 0,
        stats: {},
        message: "AFL Tables 2027 index not yet populated for eligible games.",
      });
    }

    const nowIso = new Date().toISOString();
    const usedUrls = new Set();
    const dbRecords = [];
    const statsOut = {};

    // Sync up to 12 newly-eligible matches per invocation
    const slice = eligibleFixtures.slice(0, 12);
    for (const { fixture } of slice) {
      const link =
        seasonLinks.find(
          (l) =>
            !usedUrls.has(l.url) &&
            l.h === fixture.h &&
            l.a === fixture.a &&
            (l.round === fixture.r || l.round === fixture.r + 1)
        ) ||
        seasonLinks.find(
          (l) => !usedUrls.has(l.url) && l.h === fixture.h && l.a === fixture.a
        );
      if (!link) continue;
      usedUrls.add(link.url);

      try {
        const r = await fetch(link.url, {
          headers: { "User-Agent": "AFLBrownlowPredictor/1.0" },
        });
        if (!r.ok) continue;
        const parsed = parseAflTablesGamePage(await r.text());
        if (!parsed) continue;

        const rec = {
          match_id: fixture.id,
          season: 2027,
          round: fixture.r,
          home_club: fixture.h,
          away_club: fixture.a,
          home_score: parsed.home_score,
          away_score: parsed.away_score,
          home_pts: parsed.home_pts,
          away_pts: parsed.away_pts,
          venue: parsed.venue || fixture.v || "",
          source: "auto-5h-afltables-2027",
          is_preview: false,
          players: parsed.players,
          synced_at: nowIso,
        };
        dbRecords.push(rec);
        statsOut[rec.match_id] = rec;
      } catch {
        // skip single failed game
      }
    }

    const cloudSynced = await cacheInSupabase(dbRecords);
    const pushSent =
      dbRecords.length > 0
        ? await sendStatsReadyPush(supaUrl, supaKey, dbRecords)
        : 0;

    return res.status(200).json({
      ok: true,
      policy: "5_hours_post_scheduled_start",
      seasonAvailable: true,
      eligibleCount: eligibleFixtures.length,
      syncedCount: dbRecords.length,
      cloudSynced,
      pushSent,
      stats: statsOut,
    });
  } catch (err) {
    return res.status(500).json({
      error: err?.message || "Auto-sync check failed",
    });
  }
}
