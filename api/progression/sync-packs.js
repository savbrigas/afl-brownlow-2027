import { getServerSupabase } from "../_pushHelper.js";
import {
  extractRequestPlayerId,
  isCardsEnabledForUser,
} from "../_cardsFeatureGate.js";
import { CURRENT_CARDS_SEASON } from "../_cardsSchema.js";
import { loadCardProfile, saveCardProfileAtomic } from "../_cardsStore.js";
import {
  applyProgressionGrantsOnProfile,
  deriveUserArcadeStatsFromSupabase,
  getMelbourneDateKey,
} from "../_cardsProgression.js";

/**
 * POST /api/progression/sync-packs
 *
 * Progression Pack Grant Hook endpoint (Stage 4).
 *
 * LIVE-PLAYER SAFETY:
 *   If CARDS_FEATURE_ENABLED is off or the requesting playerId is NOT in
 *   CARDS_TEST_USER_IDS, this endpoint silently returns 200 `{ ok: true, skipped: true }`
 *   without touching Supabase or throwing 403, so live score/XP saves are never interrupted.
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

  const playerId = String(
    extractRequestPlayerId(req) || body?.userId || ""
  ).trim();

  // Live-player safety: silently no-op for non-test users (never 403)
  if (!playerId || !isCardsEnabledForUser(playerId)) {
    return res.status(200).json({
      ok: true,
      skipped: true,
      grantedPacks: [],
    });
  }

  const season = String(body?.season || CURRENT_CARDS_SEASON).trim();
  const dateKey =
    typeof body?.dateKey === "string" && /^\d{4}-\d{2}-\d{2}$/.test(body.dateKey.trim())
      ? body.dateKey.trim()
      : getMelbourneDateKey();

  try {
    const supabase = getServerSupabase();

    // Derive server-side arcade stats when caller doesn't pass explicit counts
    const needsDerived =
      body?.gamesCompletedToday === undefined ||
      (body?.newLevel === undefined && body?.level === undefined);

    const derived = needsDerived
      ? await deriveUserArcadeStatsFromSupabase(supabase, playerId, dateKey)
      : null;

    const event = {
      dateKey,
      gamesCompletedToday:
        body?.gamesCompletedToday !== undefined
          ? body.gamesCompletedToday
          : derived?.gamesCompletedToday || 0,
      cleanSweepToday:
        body?.cleanSweepToday !== undefined
          ? Boolean(body.cleanSweepToday)
          : Boolean(derived?.cleanSweepToday),
      oldLevel: body?.oldLevel,
      newLevel:
        body?.newLevel !== undefined
          ? body.newLevel
          : body?.level !== undefined
            ? body.level
            : derived?.level || 0,
      initializeBaseline: Boolean(body?.initializeBaseline),
      podiums: Array.isArray(body?.podiums)
        ? body.podiums
        : derived?.podiumEvents || [],
      achievements: Array.isArray(body?.achievements) ? body.achievements : [],
    };

    const MAX_RETRIES = 3;
    for (let attempt = 0; attempt < MAX_RETRIES; attempt += 1) {
      const { rawUpdatedAt, profile } = await loadCardProfile(
        supabase,
        playerId,
        season
      );

      const outcome = applyProgressionGrantsOnProfile(profile, event);
      if (!outcome.changed) {
        return res.status(200).json({
          ok: true,
          skipped: false,
          dateKey: outcome.dateKey,
          grantedPacks: [],
          unopenedPacksCount: profile.unopenedPacks.length,
        });
      }

      const saved = await saveCardProfileAtomic(
        supabase,
        outcome.nextProfile,
        rawUpdatedAt
      );

      if (saved.ok) {
        return res.status(200).json({
          ok: true,
          skipped: false,
          dateKey: outcome.dateKey,
          grantedPacks: outcome.grantedPacks,
          unopenedPacksCount: outcome.nextProfile.unopenedPacks.length,
        });
      }

      if (!saved.conflict) break;
    }

    return res.status(409).json({
      ok: false,
      code: "PROGRESSION_SYNC_CONFLICT",
      error: "Concurrent progression update conflict. Please retry.",
    });
  } catch (err) {
    const status = Number(err?.status) || 500;
    return res.status(status).json({
      ok: false,
      code: err?.code || "PROGRESSION_SYNC_ERROR",
      error: err?.message || "Failed to sync progression packs.",
    });
  }
}
