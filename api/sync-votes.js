import { CONFIG } from "../src/data/config.js";
import { getServerSupabase } from "./_pushHelper.js";

/**
 * Automated vote sync webhook endpoint (/api/sync-votes).
 * Allows scheduled scripts, Apple Shortcuts, or external AFL data feeds to
 * push AFL.com.au Control votes (`target: "AFL"`) or Official Brownlow Night
 * votes (`target: "official"`) directly into Supabase.
 *
 * If `SYNC_SECRET` is configured in Vercel env vars, callers must pass
 * `Authorization: Bearer <SYNC_SECRET>` (or `x-sync-secret` header).
 */
export default async function handler(req, res) {
  if (req.method !== "POST") {
    return res.status(405).json({ error: "Method not allowed" });
  }

  try {
    const expectedSecret = (process.env.SYNC_SECRET || "").trim();
    if (expectedSecret) {
      const auth = String(req.headers.authorization || "");
      const headerSecret = String(req.headers["x-sync-secret"] || "");
      const provided = auth.startsWith("Bearer ") ? auth.slice(7).trim() : headerSecret.trim();
      if (provided !== expectedSecret) {
        return res.status(401).json({ error: "Unauthorized sync request" });
      }
    }

    const body =
      typeof req.body === "string" ? JSON.parse(req.body || "{}") : req.body || {};
    const { target = CONFIG.AFL, entries = [] } = body;

    if (!Array.isArray(entries) || entries.length === 0) {
      return res.status(400).json({ error: "No vote entries provided" });
    }

    const supabase = getServerSupabase();
    const now = new Date().toISOString();

    if (target === "official") {
      const payload = entries
        .filter((e) => e?.match_id && e?.v3 && e?.v2 && e?.v1)
        .map((e) => ({
          match_id: String(e.match_id),
          v3: String(e.v3),
          v2: String(e.v2),
          v1: String(e.v1),
          ok: true,
          updated_at: now,
        }));

      const { error } = await supabase
        .from("official_votes")
        .upsert(payload, { onConflict: "match_id" });
      if (error) throw new Error(error.message);
      return res.status(200).json({ ok: true, target: "official", synced: payload.length });
    }

    const validPredictors = [...CONFIG.USERS, CONFIG.AFL];
    if (!validPredictors.includes(target)) {
      return res.status(400).json({ error: `Invalid target predictor: ${target}` });
    }

    const payload = entries
      .filter((e) => e?.match_id && e?.v3 && e?.v2 && e?.v1)
      .map((e) => ({
        predictor: target,
        match_id: String(e.match_id),
        v3: String(e.v3),
        v2: String(e.v2),
        v1: String(e.v1),
        ok: true,
        updated_at: now,
      }));

    const { error } = await supabase
      .from("predictions")
      .upsert(payload, { onConflict: "predictor,match_id" });
    if (error) throw new Error(error.message);

    return res.status(200).json({ ok: true, target, synced: payload.length });
  } catch (err) {
    return res.status(500).json({
      ok: false,
      error: err?.message || "Failed to sync votes",
    });
  }
}
