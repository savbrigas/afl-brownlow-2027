import { getServerSupabase } from "../_pushHelper.js";
import { requireCardsFeatureAccess } from "../_cardsFeatureGate.js";
import { CURRENT_CARDS_SEASON } from "../_cardsSchema.js";
import { loadCardProfile, saveCardProfileAtomic } from "../_cardsStore.js";
import { craftCardOnProfile } from "../_cardsEconomy.js";

/**
 * POST /api/collection/craft
 *
 * Direct Missing-Player Crafting endpoint (Stage 3).
 * Body: { playerId: string (AFL card id, e.g. "afl_2027_daicos_nick"), userId?: string }
 * Account identity is passed via `x-arcade-player-id` header (or `userId` / `accountPlayerId` in body).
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

  // Note: body.playerId is the AFL card ID to craft, so resolve the account ID
  // from x-arcade-player-id header or body.userId / body.accountPlayerId.
  const accountId = String(
    req.headers?.["x-arcade-player-id"] ||
      req.headers?.["X-Arcade-Player-Id"] ||
      body?.userId ||
      body?.accountPlayerId ||
      req.query?.userId ||
      ""
  ).trim();

  const gate = requireCardsFeatureAccess(req, res, accountId);
  if (!gate.allowed) return;

  const cardId = String(body?.playerId || body?.cardId || "").trim();
  const season = String(body?.season || CURRENT_CARDS_SEASON).trim();

  try {
    const supabase = getServerSupabase();
    const { rawUpdatedAt, profile } = await loadCardProfile(
      supabase,
      gate.playerId,
      season
    );

    const outcome = craftCardOnProfile(profile, { cardId });

    const saved = await saveCardProfileAtomic(
      supabase,
      outcome.nextProfile,
      rawUpdatedAt,
      {
        minDraftTokens: outcome.tokensSpent,
        expectedDraftTokens: profile.draftTokens,
        requireUnownedCardId: outcome.card.id,
      }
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
      card: outcome.card,
      collectionEntry: outcome.collectionEntry,
      tokensSpent: outcome.tokensSpent,
      draftTokens: outcome.draftTokens,
    });
  } catch (err) {
    const status = Number(err?.status) || 500;
    return res.status(status).json({
      ok: false,
      code: err?.code || "CRAFT_CARD_ERROR",
      error: err?.message || "Failed to craft player card.",
    });
  }
}
