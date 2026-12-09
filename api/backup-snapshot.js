import { CONFIG } from "../src/data/config.js";
import { getServerSupabase } from "./_pushHelper.js";

/**
 * Weekly Automated Cloud Backup Snapshot (/api/backup-snapshot)
 * Triggered every Sunday night via Vercel Cron (0 13 * * 0 UTC) or manually via POST.
 * Captures all predictions, official Brownlow votes, ineligible flags, saved multis,
 * and market odds into public.vote_backups so mid-season votes are never lost.
 */
export default async function handler(req, res) {
  if (req.method !== "GET" && req.method !== "POST") {
    return res.status(405).json({ error: "Method not allowed" });
  }

  try {
    const supabase = getServerSupabase();

    // Paginate predictions (up to 5000 rows)
    const predRows = [];
    const pageSize = 1000;
    for (let from = 0; from < 5000; from += pageSize) {
      const { data, error } = await supabase
        .from("predictions")
        .select("*")
        .range(from, from + pageSize - 1);
      if (error) throw new Error(error.message);
      const batch = data || [];
      predRows.push(...batch);
      if (batch.length < pageSize) break;
    }

    const [officialRes, ineligRes, multisRes, oddsRes, themeRes] =
      await Promise.all([
        supabase.from("official_votes").select("*"),
        supabase.from("ineligible_players").select("*"),
        supabase.from("saved_multis").select("*"),
        supabase.from("market_odds").select("*"),
        supabase
          .from("app_settings")
          .select("theme")
          .eq("id", "global")
          .maybeSingle(),
      ]);

    const pred = {};
    [...CONFIG.USERS, CONFIG.AFL].forEach((s) => {
      pred[s] = {};
    });
    predRows.forEach((row) => {
      if (!pred[row.predictor]) pred[row.predictor] = {};
      pred[row.predictor][row.match_id] = {
        v3: row.v3 || "",
        v2: row.v2 || "",
        v1: row.v1 || "",
        ok: Boolean(row.ok),
        note: row.note || "",
      };
    });

    const officialVotes = {};
    (officialRes.data || []).forEach((row) => {
      if (row.match_id) {
        officialVotes[row.match_id] = {
          v3: row.v3 || "",
          v2: row.v2 || "",
          v1: row.v1 || "",
          ok: Boolean(row.ok),
        };
      }
    });

    const ineligible = {};
    (ineligRes.data || []).forEach((row) => {
      if (row.player) {
        ineligible[row.player] = {
          player: row.player,
          reason: row.reason || "Suspended",
          flagged_by: row.flagged_by || "Gunners",
          flagged_at: row.flagged_at || null,
        };
      }
    });

    const marketOdds = {};
    (oddsRes.data || []).forEach((row) => {
      if (row.price_key && Number(row.odds) > 1) {
        marketOdds[row.price_key] = {
          price_key: row.price_key,
          odds: Number(row.odds),
          updated_by: row.updated_by || "Gunners",
          updated_at: row.updated_at || null,
        };
      }
    });

    const voteCount = predRows.length;
    const officialCount = Object.keys(officialVotes).length;

    if (voteCount === 0 && officialCount === 0) {
      return res.status(200).json({
        ok: true,
        skipped: true,
        reason: "No votes to back up yet",
      });
    }

    const nowIso = new Date().toISOString();
    const dateStamp = nowIso.slice(0, 10);
    const body =
      typeof req.body === "string"
        ? JSON.parse(req.body || "{}")
        : req.body || {};
    const label =
      String(body.label || "").trim() || `Weekly Auto-Backup (${dateStamp})`;
    const reason = body.reason || "weekly_cron";
    const createdBy = body.createdBy || "Auto-Cron";

    const payload = {
      version: 2,
      exportedAt: nowIso,
      pred,
      officialVotes,
      ineligible,
      savedMultis: multisRes.data || [],
      marketOdds,
      theme: themeRes.data?.theme || null,
    };

    const { data: inserted, error: insErr } = await supabase
      .from("vote_backups")
      .insert({
        label,
        reason,
        created_by: createdBy,
        vote_count: voteCount,
        official_count: officialCount,
        payload,
      })
      .select("id, label, created_at")
      .single();

    if (insErr) throw new Error(insErr.message);

    // Keep storage tidy: retain latest 30 backups
    const { data: allIds } = await supabase
      .from("vote_backups")
      .select("id")
      .order("created_at", { ascending: false })
      .range(30, 100);

    if (allIds && allIds.length > 0) {
      await supabase
        .from("vote_backups")
        .delete()
        .in(
          "id",
          allIds.map((r) => r.id)
        );
    }

    return res.status(200).json({
      ok: true,
      snapshot: inserted,
      voteCount,
      officialCount,
    });
  } catch (err) {
    return res.status(500).json({
      ok: false,
      error: err?.message || "Failed to save automated backup snapshot",
    });
  }
}
