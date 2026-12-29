import { getServerSupabase } from "../_pushHelper.js";
import { requireCardsFeatureAccess } from "../_cardsFeatureGate.js";
import { CURRENT_CARDS_SEASON } from "../_cardsSchema.js";
import { loadCardProfile, saveCardProfileAtomic } from "../_cardsStore.js";
import { openPackOnProfile } from "../_packEngine.js";

/**
 * POST /api/packs/open
 *
 * Server-side Pack Opening Engine (Stage 2).
 * Protected by the Stage 1 test-user feature gate (CARDS_FEATURE_ENABLED + CARDS_TEST_USER_IDS).
 *
 * Request body:
 *   { packId: string, playerId?: string, clubId?: string, season?: string }
 *   (playerId may also be passed via header `x-arcade-player-id`)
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

  // 1. Enforce Stage 1 test-user feature gate
  const gate = requireCardsFeatureAccess(
    req,
    res,
    String(body?.playerId || "").trim()
  );
  if (!gate.allowed) return;

  const packId = String(body?.packId || "").trim();
  if (!packId) {
    return res
      .status(400)
      .json({ ok: false, code: "MISSING_PACK_ID", error: "packId is required." });
  }

  const season = String(body?.season || CURRENT_CARDS_SEASON).trim();
  const selectedClubId = body?.clubId ? String(body.clubId).trim().toUpperCase() : "";

  try {
    const supabase = getServerSupabase();

    // 2. Load user's 2027 card collection & verify pack exists in unopenedPacks
    const { exists, rawUpdatedAt, profile } = await loadCardProfile(
      supabase,
      gate.playerId,
      season
    );

    const targetPack = exists
      ? profile.unopenedPacks.find((p) => p.packId === packId)
      : null;

    if (!targetPack) {
      return res.status(404).json({
        ok: false,
        code: "PACK_NOT_FOUND",
        error: "Pack not found in unopenedPacks (may have already been opened).",
      });
    }

    // 3. Roll pack server-side (RNG, guarantees, pity timer, duplicate/prestige updates)
    const outcome = openPackOnProfile(profile, targetPack, {
      selectedClubId,
    });

    // 4. Atomically consume pack & persist collection via optimistic concurrency guard
    const saved = await saveCardProfileAtomic(
      supabase,
      outcome.nextProfile,
      rawUpdatedAt
    );

    if (saved.conflict) {
      return res.status(409).json({
        ok: false,
        code: "PACK_CONFLICT",
        error:
          "Pack state changed concurrently (pack may already have been opened). Please refresh and retry.",
      });
    }

    return res.status(200).json({
      ok: true,
      season: outcome.nextProfile.season,
      openedPack: outcome.openedPack,
      cards: outcome.cards,
      summary: outcome.summary,
      draftTokens: outcome.nextProfile.draftTokens,
      pity: outcome.nextProfile.pity,
      unopenedPacks: outcome.nextProfile.unopenedPacks,
    });
  } catch (err) {
    const status = Number(err?.status) || 500;
    return res.status(status).json({
      ok: false,
      code: err?.code || "PACK_OPEN_ERROR",
      error: err?.message || "Failed to open pack.",
    });
  }
}
