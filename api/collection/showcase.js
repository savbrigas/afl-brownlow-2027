import { getServerSupabase } from "../_pushHelper.js";
import { requireCardsFeatureAccess } from "../_cardsFeatureGate.js";
import { CURRENT_CARDS_SEASON } from "../_cardsSchema.js";
import { loadCardProfile, saveCardProfileAtomic } from "../_cardsStore.js";
import { updateShowcaseOnProfile } from "../_cardsEconomy.js";

/**
 * POST /api/collection/showcase
 *
 * Profile Top-3 Pinned Showcase endpoint (Stage 3).
 * Body: { playerIds: string[] (up to 3 owned card IDs), playerId?: string }
 */

function parseJsonBody(req) {
  if (req.body && typeof req.body === "object" && !Buffer.isBuffer(req.body)) {
    return req.body;
  }
  if (typeof req.body === "string" && req.body.trim()) {
    return JSON.parse(req.body);
  }
  if (Buffer.isBuffer(req.body) && req.body.length > 0) {
    return JSON.parse(req.body.toString("utf8"));
  }
  return {};
}

export default async function handler(req, res) {
  if (req.method !== "POST") {
    return res.status(405).json({ ok: false, error: "Method not allowed" });
  }

  let body;
  try {
    body = parseJsonBody(req);
  } catch {
    return res.status(400).json({ ok: false, error: "Invalid JSON payload" });
  }

  const gate = requireCardsFeatureAccess(
    req,
    res,
    String(body?.userId || body?.playerId || "").trim()
  );
  if (!gate.allowed) return;

  const season = String(body?.season || CURRENT_CARDS_SEASON).trim();

  try {
    const supabase = getServerSupabase();
    const { rawUpdatedAt, profile } = await loadCardProfile(
      supabase,
      gate.playerId,
      season
    );

    const outcome = updateShowcaseOnProfile(profile, {
      playerIds: body?.playerIds ?? body?.pinnedShowcase,
    });

    const saved = await saveCardProfileAtomic(
      supabase,
      outcome.nextProfile,
      rawUpdatedAt
    );

    if (saved.conflict) {
      return res.status(409).json({
        ok: false,
        code: "COLLECTION_CONFLICT",
        error: "Collection updated concurrently. Please refresh and retry.",
      });
    }

    return res.status(200).json({
      ok: true,
      season: outcome.nextProfile.season,
      pinnedShowcase: outcome.pinnedShowcase,
    });
  } catch (err) {
    const status = Number(err?.status) || 500;
    return res.status(status).json({
      ok: false,
      code: err?.code || "SHOWCASE_ERROR",
      error: err?.message || "Failed to update pinned showcase.",
    });
  }
}
