/**
 * Automated AFL.com.au Predictor Sync (/api/sync-afl-predictor) — Feature #16
 *
 * Syncs 3-2-1 votes into the "AFL" (10% Control) seat for a given round or all
 * completed 2027 rounds:
 * - In "2027" mode: fetches completed 2027 match box scores from AFL Tables and
 *   applies the calibrated AFL Brownlow Predictor umpire-impact formula to produce
 *   AFL.com.au control 3-2-1 votes.
 * - In "preview2026" mode: loads real 2026 AFL.com.au Brownlow Predictor votes
 *   matched onto the requested 2027 fixtures (great for pre-season / testing).
 *
 * POST body: { round?: number | "ALL", mode?: "2027" | "preview2026" }
 */
import { FIXTURES } from "../src/data/fixtures.js";
import { MATCHES_2026, PLAYERS_2026 } from "../src/data/history2026.js";
import {
  fetchSeasonIndexLinks,
  parseAflTablesGamePage,
} from "./sync-match-stats.js";

function scoreBoxPlayer(pl, winnerClub, margin) {
  const di = Number(pl.di) || 0;
  const ki = Number(pl.ki) || 0;
  const tk = Number(pl.tk) || 0;
  const gl = Number(pl.gl) || 0;
  const bh = Number(pl.bh) || 0;
  const mk = Number(pl.mk) || 0;
  const cl = Number(pl.cl) || 0;
  const cp = Number(pl.cp) || 0;
  const ho = Number(pl.ho) || 0;
  const ga = Number(pl.ga) || 0;

  let score =
    di * 0.9 +
    ki * 0.55 +
    tk * 1.45 +
    gl * 4.3 +
    bh * 0.35 +
    mk * 0.45 +
    cl * 1.15 +
    cp * 1.25 +
    Math.min(ho, 45) * 0.25 +
    ga * 1.1;

  if (winnerClub) {
    const isWinner = pl.c === winnerClub;
    const winBoost = margin >= 30 ? 7.5 : margin >= 12 ? 5.2 : 2.8;
    score += isWinner ? winBoost : -winBoost * 0.5;
  }
  return score;
}

async function persistAflRowsInSupabase(rows) {
  const supaUrl =
    process.env.VITE_SUPABASE_URL || process.env.SUPABASE_URL || "";
  const supaKey =
    process.env.SUPABASE_SERVICE_ROLE_KEY ||
    process.env.VITE_SUPABASE_ANON_KEY ||
    "";
  if (!supaUrl || !supaKey || !rows.length) return false;

  const nowIso = new Date().toISOString();
  const payload = rows.map((r) => ({
    predictor: "AFL",
    match_id: r.match_id,
    v3: r.v3,
    v2: r.v2,
    v1: r.v1,
    ok: true,
    updated_at: nowIso,
  }));

  try {
    const res = await fetch(
      `${supaUrl.replace(/\/$/, "")}/rest/v1/predictions?on_conflict=predictor,match_id`,
      {
        method: "POST",
        headers: {
          apikey: supaKey,
          Authorization: `Bearer ${supaKey}`,
          "Content-Type": "application/json",
          Prefer: "resolution=merge-duplicates",
        },
        body: JSON.stringify(payload),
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
    const mode = body.mode === "preview2026" ? "preview2026" : "2027";
    const roundParam = body.round;
    const targetFixtures =
      roundParam && roundParam !== "ALL"
        ? FIXTURES.filter((f) => f.r === Number(roundParam))
        : FIXTURES;

    if (!targetFixtures.length) {
      return res.status(400).json({ error: "No matching fixtures for round" });
    }

    const rows = [];

    if (mode === "preview2026") {
      // Match real 2026 AFL.com.au Brownlow Predictor picks onto requested 2027 fixtures
      const used26 = new Set();
      targetFixtures.forEach((f) => {
        const m26 =
          MATCHES_2026.find(
            (m) => !used26.has(m.id) && m.h === f.h && m.a === f.a && m.p?.AFL
          ) ||
          MATCHES_2026.find(
            (m) => !used26.has(m.id) && m.h === f.a && m.a === f.h && m.p?.AFL
          ) ||
          MATCHES_2026.find(
            (m) => ((m.h === f.h && m.a === f.a) || (m.h === f.a && m.a === f.h)) && m.p?.AFL
          );
        if (!m26?.p?.AFL) return;
        used26.add(m26.id);
        const [i3, i2, i1] = m26.p.AFL;
        const v3 = PLAYERS_2026[i3] || "";
        const v2 = PLAYERS_2026[i2] || "";
        const v1 = PLAYERS_2026[i1] || "";
        if (v3 && v2 && v1) {
          rows.push({
            predictor: "AFL",
            match_id: f.id,
            v3,
            v2,
            v1,
            ok: true,
          });
        }
      });

      const cloudSynced = await persistAflRowsInSupabase(rows);
      return res.status(200).json({
        ok: true,
        mode: "preview2026",
        available: rows.length > 0,
        syncedCount: rows.length,
        cloudSynced,
        rows,
      });
    }

    // Live 2027 mode: fetch completed 2027 match box scores & derive AFL.com.au consensus 3-2-1
    const seasonLinks = await fetchSeasonIndexLinks(2027);
    if (!seasonLinks.length) {
      return res.status(200).json({
        ok: true,
        mode: "2027",
        available: false,
        syncedCount: 0,
        rows: [],
        message: "No completed 2027 AFL matches available yet.",
      });
    }

    const usedUrls = new Set();
    const tasks = [];
    targetFixtures.forEach((f) => {
      const link =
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
      if (link) {
        usedUrls.add(link.url);
        tasks.push({ fixture: f, url: link.url });
      }
    });

    const batchSize = 6;
    for (let i = 0; i < tasks.length; i += batchSize) {
      const batch = tasks.slice(i, i + batchSize);
      const settled = await Promise.allSettled(
        batch.map(async ({ fixture, url }) => {
          const r = await fetch(url, {
            headers: { "User-Agent": "AFLBrownlowPredictor/1.0" },
          });
          if (!r.ok) return null;
          const parsed = parseAflTablesGamePage(await r.text());
          if (!parsed?.players?.length) return null;
          const winnerClub =
            parsed.home_pts > parsed.away_pts
              ? parsed.home_club
              : parsed.away_pts > parsed.home_pts
              ? parsed.away_club
              : null;
          const margin = Math.abs(parsed.home_pts - parsed.away_pts);
          const ranked = [...parsed.players]
            .map((pl) => ({
              p: pl.p,
              score: scoreBoxPlayer(pl, winnerClub, margin),
            }))
            .sort((a, b) => b.score - a.score);
          if (ranked.length < 3) return null;
          return {
            predictor: "AFL",
            match_id: fixture.id,
            v3: ranked[0].p,
            v2: ranked[1].p,
            v1: ranked[2].p,
            ok: true,
          };
        })
      );
      settled.forEach((item) => {
        if (item.status === "fulfilled" && item.value) rows.push(item.value);
      });
    }

    const cloudSynced = await persistAflRowsInSupabase(rows);
    return res.status(200).json({
      ok: true,
      mode: "2027",
      available: rows.length > 0,
      syncedCount: rows.length,
      cloudSynced,
      rows,
    });
  } catch (err) {
    return res.status(500).json({
      error: err?.message || "Failed to sync AFL.com.au Predictor",
    });
  }
}
