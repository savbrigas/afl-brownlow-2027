import { getServerSupabase } from "../_pushHelper.js";
import { requireCardsFeatureAccess } from "../_cardsFeatureGate.js";
import { CURRENT_CARDS_SEASON } from "../_cardsSchema.js";
import { loadCardProfile, saveCardProfileAtomic } from "../_cardsStore.js";
import {
  claimLoyaltyOnProfile,
  deriveUserArcadeStatsFromSupabase,
} from "../_cardsProgression.js";

/**
 * POST /api/loyalty/claim
 *
 * Founding Collector Loyalty Claim endpoint (Stage 4).
 * Strictly gated behind Stage 1 testUserIds / CARDS_FEATURE_ENABLED.
 *
 * Body (all history fields optional — omitted fields are derived from Supabase
 * arcade history or safely defaulted to 0 / []):
 *   {
 *     playerId?: string,
 *     season?: string,
 *     preLaunchXp?: number,
 *     level?: number,
 *     podiums?: number,
 *     cleanSweeps?: number,
 *     achievements?: Array<{ id?: string, unlockedTiers?: number, tier?: number } | string>,
 *     favouriteClub?: string
 *   }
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

  const gate = requireCardsFeatureAccess(req, res);
  if (!gate.allowed) return;

  const season = String(body?.season || CURRENT_CARDS_SEASON).trim();

  try {
    const supabase = getServerSupabase();
    const { rawUpdatedAt, profile } = await loadCardProfile(
      supabase,
      gate.playerId,
      season
    );

    let history = {
      preLaunchXp: body?.preLaunchXp,
      level: body?.level,
      podiums: body?.podiums,
      cleanSweeps: body?.cleanSweeps,
      achievements: body?.achievements,
      favouriteClub: body?.favouriteClub,
    };

    if (history.preLaunchXp === undefined || history.preLaunchXp === null) {
      const derived = await deriveUserArcadeStatsFromSupabase(
        supabase,
        gate.playerId
      );
      history = {
        preLaunchXp: derived.totalXp,
        level: history.level ?? derived.level,
        podiums: history.podiums ?? derived.podiumsCount,
        cleanSweeps: history.cleanSweeps ?? derived.cleanSweeps,
        achievements: Array.isArray(history.achievements)
          ? history.achievements
          : [],
        favouriteClub: history.favouriteClub || "",
      };
    }

    const outcome = claimLoyaltyOnProfile(profile, history);

    // Atomic check-and-set: enforces WHERE loyalty_grant_version IS NULL
    // (or unique-insert conflict for brand-new rows) so concurrent claims
    // cannot double-grant.
    const saved = await saveCardProfileAtomic(
      supabase,
      outcome.nextProfile,
      rawUpdatedAt,
      {
        requireLoyaltyUnclaimed: true,
      }
    );

    if (saved.conflict) {
      return res.status(409).json({
        ok: false,
        code: "LOYALTY_ALREADY_CLAIMED",
        error:
          "Loyalty claim conflicted with a concurrent update or was already claimed.",
      });
    }

    return res.status(200).json({
      ok: true,
      season: outcome.nextProfile.season,
      loyaltyGrantVersion: outcome.loyaltyGrantVersion,
      tierBand: outcome.tierBand,
      level: outcome.level,
      preLaunchXp: outcome.preLaunchXp,
      grantedPacks: outcome.grantedPacks,
      tokensGranted: outcome.tokensGranted,
      draftTokens: outcome.draftTokens,
      kickers: outcome.kickers,
      badge: outcome.badge,
      badges: outcome.badges,
      unopenedPacksCount: outcome.nextProfile.unopenedPacks.length,
    });
  } catch (err) {
    const status = Number(err?.status) || 500;
    return res.status(status).json({
      ok: false,
      code: err?.code || "LOYALTY_CLAIM_ERROR",
      error: err?.message || "Failed to claim Founding Collector loyalty bundle.",
    });
  }
}
