import { getServerSupabase } from "./_pushHelper.js";
import {
  ensureTestNicknameAllowlistHydrated,
  extractRequestNickname,
  extractRequestPlayerId,
  isCardsEnabledForUser,
  requireCardsFeatureAccess,
} from "./_cardsFeatureGate.js";
import { CURRENT_CARDS_SEASON } from "./_cardsSchema.js";
import {
  buildBest22LeaderboardFromTheme,
  buildChase23LeaderboardFromTheme,
  buildCollectorLeaderboardFromTheme,
  buildPublicCollectorInspectFromTheme,
  loadCardProfile,
  loadSummaryBundle,
  saveCardProfileAtomic,
} from "./_cardsStore.js";
import { loadRosterIndex, openPackOnProfile } from "./_packEngine.js";
import {
  buildCollectionSummary,
  buyClubPackOnProfile,
  craftCardOnProfile,
  scrapDuplicatesOnProfile,
  updateShowcaseOnProfile,
} from "./_cardsEconomy.js";
import {
  applyProgressionGrantsOnProfile,
  claimLoyaltyOnProfile,
  deriveUserArcadeStatsFromSupabase,
  deriveUserArcadeStatsFromTheme,
  getMelbourneDateKey,
} from "./_cardsProgression.js";
import {
  DRAFT_GAUNTLET_LEDGER_VERSION,
  claimClubMasterOnProfile,
  claimSetChallengeOnProfile,
  evaluateSetChallenges,
  getBest22SimPreview,
  getDailyClashOpponent,
  getDraftGauntletBoard,
  getMelbourneWeekKey,
  openLuckyDipOnProfile,
  pickLuckyDipOnProfile,
  playBest22SimOnProfile,
  playDailyClashOnProfile,
  playDraftGauntletOnProfile,
  recordChase23RunOnProfile,
  saveBest22SquadOnProfile,
} from "./_cardsModes.js";

/**
 * Consolidated Serverless Function for the AFL Player Cards & Pack Opening System.
 *
 * Consolidates all 7 card/pack/vault/shop/craft/showcase/loyalty/progression
 * endpoints into 1 Vercel Serverless Function (staying comfortably under
 * Vercel Hobby's 12-function limit).
 *
 * Supported POST routes (via vercel.json rewrites to /api/cards?action=...):
 *   - POST /api/cards/packs/open             (alias: /api/cards/open, /api/packs/open)
 *   - POST /api/cards/packs/buy-club         (alias: /api/cards/buy-club, /api/packs/buy-club)
 *   - POST /api/cards/collection/scrap       (alias: /api/cards/scrap, /api/collection/scrap)
 *   - POST /api/cards/collection/craft       (alias: /api/cards/craft, /api/collection/craft)
 *   - POST /api/cards/collection/showcase    (alias: /api/cards/showcase, /api/collection/showcase)
 *   - POST /api/cards/loyalty/claim          (alias: /api/cards/claim, /api/loyalty/claim)
 *   - POST /api/cards/progression/sync-packs (alias: /api/cards/sync-packs, /api/progression/sync-packs)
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

export function resolveCardsAction(req, body = {}) {
  const rawQuery = req?.query?.action;
  let action = "";
  if (Array.isArray(rawQuery)) {
    action = rawQuery.filter(Boolean).join("/");
  } else if (typeof rawQuery === "string" && rawQuery.trim()) {
    action = rawQuery.trim();
  }

  if (!action && typeof req?.url === "string") {
    const pathname = req.url.split("?")[0] || "";
    const stripped = pathname
      .replace(/^\/api\/cards\/?/i, "")
      .replace(/^\/api\/?/i, "");
    if (stripped && stripped.toLowerCase() !== "cards") {
      action = stripped;
    }
  }

  if (!action && typeof body?.action === "string") {
    action = body.action.trim();
  }

  return action
    .replace(/^\/+|\/+$/g, "")
    .toLowerCase();
}

async function handleOpenPack(req, res, body) {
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
  const selectedClubId = body?.clubId
    ? String(body.clubId).trim().toUpperCase()
    : "";

  try {
    const supabase = getServerSupabase();

    for (let attempt = 0; attempt < 2; attempt += 1) {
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
          error:
            "Pack not found in unopenedPacks (may have already been opened).",
        });
      }

      const effectiveProfile = { ...profile, autoScrapDuplicates: true };
      const outcome = openPackOnProfile(effectiveProfile, targetPack, {
        selectedClubId,
      });

      const saved = await saveCardProfileAtomic(
        supabase,
        outcome.nextProfile,
        rawUpdatedAt
      );

      if (!saved.conflict) {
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
      }
    }

    return res.status(409).json({
      ok: false,
      code: "PACK_CONFLICT",
      error:
        "Pack state changed concurrently (pack may already have been opened). Please refresh and retry.",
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

async function handleBuyClubPack(req, res, body) {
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

    const outcome = buyClubPackOnProfile(profile, {
      size: body?.size,
      clubId: body?.clubId,
    });

    const saved = await saveCardProfileAtomic(
      supabase,
      outcome.nextProfile,
      rawUpdatedAt,
      {
        minDraftTokens: outcome.tokensSpent,
        expectedDraftTokens: profile.draftTokens,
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
      pack: outcome.pack,
      tokensSpent: outcome.tokensSpent,
      draftTokens: outcome.draftTokens,
      unopenedPacks: outcome.unopenedPacks,
    });
  } catch (err) {
    const status = Number(err?.status) || 500;
    return res.status(status).json({
      ok: false,
      code: err?.code || "BUY_CLUB_PACK_ERROR",
      error: err?.message || "Failed to purchase Club Pack.",
    });
  }
}

async function handleScrap(req, res, body) {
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

    const outcome = scrapDuplicatesOnProfile(profile, {
      mode: body?.mode,
      rarity: body?.rarity,
      autoScrapDuplicates: body?.autoScrapDuplicates,
    });

    // Empty vault fast-path: return 200 OK cleanly with tokensEarned: 0 without an unnecessary DB write
    if (outcome.mode !== "toggle_auto_scrap" && outcome.scrappedSpares === 0) {
      return res.status(200).json({
        ok: true,
        season: profile.season,
        mode: outcome.mode,
        ...(outcome.rarity ? { rarity: outcome.rarity } : {}),
        tokensEarned: 0,
        scrappedSpares: 0,
        scrappedCards: 0,
        draftTokens: profile.draftTokens,
        autoScrapDuplicates: profile.autoScrapDuplicates,
      });
    }

    const saved = await saveCardProfileAtomic(
      supabase,
      outcome.nextProfile,
      rawUpdatedAt,
      { expectedDraftTokens: profile.draftTokens }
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
      mode: outcome.mode,
      ...(outcome.rarity ? { rarity: outcome.rarity } : {}),
      tokensEarned: outcome.tokensEarned,
      scrappedSpares: outcome.scrappedSpares,
      scrappedCards: outcome.scrappedCards,
      draftTokens: outcome.draftTokens,
      autoScrapDuplicates: outcome.autoScrapDuplicates,
    });
  } catch (err) {
    const status = Number(err?.status) || 500;
    return res.status(status).json({
      ok: false,
      code: err?.code || "SCRAP_ERROR",
      error: err?.message || "Failed to update Duplicate Vault.",
    });
  }
}

async function handleCraft(req, res, body) {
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

async function handleShowcase(req, res, body) {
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

async function handleLoyaltyClaim(req, res, body) {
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
      if (profile.seedPreLaunchHistory?.preLaunchXp > 0) {
        const seeded = profile.seedPreLaunchHistory;
        history = {
          preLaunchXp: seeded.preLaunchXp,
          level: history.level ?? seeded.level,
          podiums: history.podiums ?? seeded.podiums ?? 0,
          cleanSweeps: history.cleanSweeps ?? seeded.cleanSweeps ?? 0,
          achievements: Array.isArray(history.achievements)
            ? history.achievements
            : Array.isArray(seeded.achievements)
              ? seeded.achievements
              : [],
          favouriteClub: history.favouriteClub || seeded.favouriteClub || "",
        };
      } else {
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
    }

    const outcome = claimLoyaltyOnProfile(profile, history);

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

async function handleProgressionSync(req, res, body) {
  const playerId = String(
    extractRequestPlayerId(req) || body?.userId || ""
  ).trim();

  const nickname = extractRequestNickname(req);

  // Live-player safety: silently no-op for non-test users (never 403)
  if (!playerId || !isCardsEnabledForUser(playerId, process.env, nickname)) {
    return res.status(200).json({
      ok: true,
      skipped: true,
      grantedPacks: [],
    });
  }

  const season = String(body?.season || CURRENT_CARDS_SEASON).trim();
  const dateKey =
    typeof body?.dateKey === "string" &&
    /^\d{4}-\d{2}-\d{2}$/.test(body.dateKey.trim())
      ? body.dateKey.trim()
      : getMelbourneDateKey();

  try {
    const supabase = getServerSupabase();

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

async function handleSummary(req, res, body) {
  const gate = requireCardsFeatureAccess(
    req,
    res,
    String(body?.userId || body?.playerId || req?.query?.playerId || "").trim()
  );
  if (!gate.allowed) return;

  const season = String(
    req?.query?.season || body?.season || CURRENT_CARDS_SEASON
  ).trim();

  try {
    const supabase = getServerSupabase();
    const { profile, communityOwnership, theme } = await loadSummaryBundle(
      supabase,
      gate.playerId,
      season
    );
    const summary = buildCollectionSummary(profile);

    // Derive real arcade history for unclaimed returning players (e.g. Jarrod & live veterans)
    if (
      profile.loyaltyGrantVersion !== "cards_v1" &&
      !summary.eligibleForLoyalty
    ) {
      try {
        const derived = theme
          ? deriveUserArcadeStatsFromTheme(theme, gate.playerId)
          : await deriveUserArcadeStatsFromSupabase(supabase, gate.playerId);
        if (derived && Number(derived.totalXp) > 0) {
          summary.eligibleForLoyalty = true;
          summary.derivedPreLaunchHistory = {
            preLaunchXp: derived.totalXp,
            level: derived.level,
            podiums: derived.podiumsCount || 0,
            cleanSweeps: derived.cleanSweeps || 0,
          };
        }
      } catch {
        // Non-fatal: client-side progression fallback still works
      }
    }

    const rosterIndex = loadRosterIndex();
    const todayKey = getMelbourneDateKey();
    const weekKey = getMelbourneWeekKey(todayKey);
    const setChallenges = evaluateSetChallenges(profile, rosterIndex);
    const clubMasters = profile.grantLedger?.clubMasters || {};
    const dailyClashToday = profile.grantLedger?.dailyClash?.[todayKey] || null;
    const best22SimToday = profile.grantLedger?.best22Sim?.[todayKey] || null;
    const draftGauntletThisWeek =
      profile.grantLedger?.draftGauntlet?.[
        `${weekKey}:${DRAFT_GAUNTLET_LEDGER_VERSION}`
      ] || null;
    const dailyClashOpponent = getDailyClashOpponent(todayKey, rosterIndex);
    const pendingLuckyDip = profile.pendingLuckyDip
      ? {
          ...profile.pendingLuckyDip,
          candidates: (profile.pendingLuckyDip.candidates || [])
            .map((id) => rosterIndex.byId[id])
            .filter(Boolean)
            .map((card) => ({
              ...card,
              alreadyOwned: Boolean(profile.collection[card.id]?.totalPulled >= 1),
            })),
        }
      : null;
    const collectorLeaderboard = theme
      ? buildCollectorLeaderboardFromTheme(theme, season, rosterIndex)
      : [];
    const best22Leaderboard = theme
      ? buildBest22LeaderboardFromTheme(theme, season, rosterIndex)
      : [];
    const chase23Leaderboard = theme
      ? buildChase23LeaderboardFromTheme(theme, season)
      : [];

    return res.status(200).json({
      ok: true,
      ...summary,
      communityOwnership: communityOwnership || { otherCollectors: 0, counts: {} },
      setChallenges,
      clubMasters,
      dailyClashToday,
      best22SimToday,
      draftGauntletThisWeek,
      dailyClashOpponent,
      pendingLuckyDip,
      collectorLeaderboard,
      best22Leaderboard,
      chase23Leaderboard,
    });
  } catch (err) {
    const status = Number(err?.status) || 500;
    return res.status(status).json({
      ok: false,
      code: err?.code || "SUMMARY_ERROR",
      error: err?.message || "Failed to load collection summary.",
    });
  }
}

async function handleClaimClubMaster(req, res, body) {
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
    const outcome = claimClubMasterOnProfile(profile, { clubId: body?.clubId });
    const saved = await saveCardProfileAtomic(
      supabase,
      outcome.nextProfile,
      rawUpdatedAt
    );
    if (saved.conflict) {
      return res.status(409).json({
        ok: false,
        code: "COLLECTION_CONFLICT",
        error: "Collection updated concurrently. Please retry.",
      });
    }
    return res.status(200).json({
      ok: true,
      clubId: outcome.clubId,
      tokensAwarded: outcome.tokensAwarded,
      bonusPack: outcome.bonusPack,
      badge: outcome.badge,
      draftTokens: outcome.nextProfile.draftTokens,
      unopenedPacks: outcome.nextProfile.unopenedPacks,
      clubMasters: outcome.nextProfile.grantLedger.clubMasters,
    });
  } catch (err) {
    return res.status(Number(err?.status) || 500).json({
      ok: false,
      code: err?.code || "CLUB_MASTER_ERROR",
      error: err?.message || "Failed to claim Club Master reward.",
    });
  }
}

async function handleClaimSetChallenge(req, res, body) {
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
    const outcome = claimSetChallengeOnProfile(profile, { setId: body?.setId });
    const saved = await saveCardProfileAtomic(
      supabase,
      outcome.nextProfile,
      rawUpdatedAt
    );
    if (saved.conflict) {
      return res.status(409).json({
        ok: false,
        code: "COLLECTION_CONFLICT",
        error: "Collection updated concurrently. Please retry.",
      });
    }
    return res.status(200).json({
      ok: true,
      setId: outcome.setId,
      title: outcome.title,
      tokensAwarded: outcome.tokensAwarded,
      bonusPack: outcome.bonusPack,
      draftTokens: outcome.nextProfile.draftTokens,
      unopenedPacks: outcome.nextProfile.unopenedPacks,
      setChallenges: evaluateSetChallenges(outcome.nextProfile),
    });
  } catch (err) {
    return res.status(Number(err?.status) || 500).json({
      ok: false,
      code: err?.code || "SET_CHALLENGE_ERROR",
      error: err?.message || "Failed to claim Set Challenge reward.",
    });
  }
}

async function handleDailyClash(req, res, body) {
  const gate = requireCardsFeatureAccess(
    req,
    res,
    String(body?.userId || body?.playerId || "").trim()
  );
  if (!gate.allowed) return;
  const season = String(body?.season || CURRENT_CARDS_SEASON).trim();
  const dateKey =
    typeof body?.dateKey === "string" && /^\d{4}-\d{2}-\d{2}$/.test(body.dateKey.trim())
      ? body.dateKey.trim()
      : getMelbourneDateKey();

  try {
    const supabase = getServerSupabase();
    const { rawUpdatedAt, profile } = await loadCardProfile(
      supabase,
      gate.playerId,
      season
    );
    const outcome = playDailyClashOnProfile(profile, {
      cardIds: body?.cardIds,
      captainIndex: body?.captainIndex,
      dateKey,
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
        error: "Collection updated concurrently. Please retry.",
      });
    }
    return res.status(200).json({
      ok: true,
      dateKey: outcome.dateKey,
      rivalName: outcome.rivalName,
      modifiers: outcome.modifiers,
      collectorBonus: outcome.collectorBonus,
      wins: outcome.wins,
      losses: outcome.losses,
      draws: outcome.draws,
      wonMatch: outcome.wonMatch,
      cleanSweep: outcome.cleanSweep,
      tokensEarned: outcome.tokensEarned,
      bonusPack: outcome.bonusPack,
      rounds: outcome.rounds,
      record: outcome.record,
      draftTokens: outcome.nextProfile.draftTokens,
      unopenedPacks: outcome.nextProfile.unopenedPacks,
    });
  } catch (err) {
    return res.status(Number(err?.status) || 500).json({
      ok: false,
      code: err?.code || "DAILY_CLASH_ERROR",
      error: err?.message || "Failed to play Daily 5-Card Clash.",
    });
  }
}

async function handleLuckyDipOpen(req, res, body) {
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
    const outcome = openLuckyDipOnProfile(profile, {
      packId: body?.packId || "",
      buyWithTokens: Boolean(body?.buyWithTokens),
    });

    if (!outcome.resumed) {
      const guards =
        outcome.tokensSpent > 0
          ? {
              minDraftTokens: outcome.tokensSpent,
              expectedDraftTokens: profile.draftTokens,
            }
          : {};
      const saved = await saveCardProfileAtomic(
        supabase,
        outcome.nextProfile,
        rawUpdatedAt,
        guards
      );
      if (saved.conflict) {
        return res.status(409).json({
          ok: false,
          code: "COLLECTION_CONFLICT",
          error: "Collection updated concurrently. Please retry.",
        });
      }
    }

    return res.status(200).json({
      ok: true,
      resumed: outcome.resumed,
      tokensSpent: outcome.tokensSpent,
      draftTokens: outcome.nextProfile.draftTokens,
      unopenedPacks: outcome.nextProfile.unopenedPacks,
      pendingLuckyDip: {
        ...outcome.pendingLuckyDip,
        candidates: outcome.candidates,
      },
    });
  } catch (err) {
    return res.status(Number(err?.status) || 500).json({
      ok: false,
      code: err?.code || "LUCKY_DIP_OPEN_ERROR",
      error: err?.message || "Failed to open Lucky Dip Choice Pack.",
    });
  }
}

async function handleLuckyDipPick(req, res, body) {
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
    const outcome = pickLuckyDipOnProfile(profile, { cardId: body?.cardId });
    const saved = await saveCardProfileAtomic(
      supabase,
      outcome.nextProfile,
      rawUpdatedAt
    );
    if (saved.conflict) {
      return res.status(409).json({
        ok: false,
        code: "COLLECTION_CONFLICT",
        error: "Collection updated concurrently. Please retry.",
      });
    }
    return res.status(200).json({
      ok: true,
      pickedCard: outcome.pickedCard,
      draftTokens: outcome.draftTokens,
    });
  } catch (err) {
    return res.status(Number(err?.status) || 500).json({
      ok: false,
      code: err?.code || "LUCKY_DIP_PICK_ERROR",
      error: err?.message || "Failed to claim Lucky Dip player.",
    });
  }
}

async function handleBest22Sim(req, res, body) {
  const supabase = getServerSupabase();
  if (!supabase) {
    return res.status(503).json({
      ok: false,
      code: "SUPABASE_UNAVAILABLE",
      error: "Database not configured.",
    });
  }
  await ensureTestNicknameAllowlistHydrated(supabase);
  const gate = requireCardsFeatureAccess(
    req,
    res,
    String(body?.playerId || "").trim()
  );
  if (!gate.allowed) return;

  try {
    const { profile, rawUpdatedAt } = await loadCardProfile(
      supabase,
      gate.playerId,
      CURRENT_CARDS_SEASON
    );
    if (req.method === "GET" || body?.mode === "preview") {
      const preview = getBest22SimPreview(profile);
      return res.status(200).json({ ok: true, ...preview });
    }
    const outcome = playBest22SimOnProfile(profile, {
      squadIds: Array.isArray(body?.squadIds) ? body.squadIds : [],
      slotMap: body?.slotMap && typeof body.slotMap === "object" ? body.slotMap : null,
      captainId: String(body?.captainId || "").trim(),
      viceCaptainId: String(body?.viceCaptainId || "").trim(),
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
        error: "Collection updated concurrently. Please retry.",
      });
    }
    return res.status(200).json({
      ok: true,
      result: outcome.result,
      bonusPack: outcome.bonusPack,
      draftTokens: outcome.draftTokens,
      unopenedPacks: outcome.unopenedPacks,
    });
  } catch (err) {
    return res.status(Number(err?.status) || 500).json({
      ok: false,
      code: err?.code || "BEST22_SIM_ERROR",
      error: err?.message || "Failed to simulate Best 22 Matchday.",
    });
  }
}

async function handleDraftGauntlet(req, res, body) {
  const supabase = getServerSupabase();
  if (!supabase) {
    return res.status(503).json({
      ok: false,
      code: "SUPABASE_UNAVAILABLE",
      error: "Database not configured.",
    });
  }
  await ensureTestNicknameAllowlistHydrated(supabase);
  const gate = requireCardsFeatureAccess(
    req,
    res,
    String(body?.playerId || "").trim()
  );
  if (!gate.allowed) return;

  try {
    const { profile, rawUpdatedAt } = await loadCardProfile(
      supabase,
      gate.playerId,
      CURRENT_CARDS_SEASON
    );
    const isPractice = Boolean(body?.practice || req?.query?.practice === "true");
    const practiceSeed = String(body?.practiceSeed || req?.query?.practiceSeed || "").trim();

    if (req.method === "GET" || body?.mode === "preview") {
      const board = getDraftGauntletBoard(profile, {
        practice: isPractice,
        practiceSeed,
      });
      return res.status(200).json({ ok: true, ...board });
    }
    const outcome = playDraftGauntletOnProfile(profile, {
      assignments: Array.isArray(body?.assignments) ? body.assignments : null,
      pickIds: Array.isArray(body?.pickIds) ? body.pickIds : [],
      gameplan: body?.gameplan ? String(body.gameplan) : "",
      practice: isPractice,
      practiceSeed,
    });
    if (!isPractice) {
      const saved = await saveCardProfileAtomic(
        supabase,
        outcome.nextProfile,
        rawUpdatedAt
      );
      if (saved.conflict) {
        return res.status(409).json({
          ok: false,
          code: "COLLECTION_CONFLICT",
          error: "Collection updated concurrently. Please retry.",
        });
      }
    }
    return res.status(200).json({
      ok: true,
      result: outcome.result,
      bonusPack: outcome.bonusPack,
      draftTokens: outcome.draftTokens,
      unopenedPacks: outcome.unopenedPacks,
    });
  } catch (err) {
    return res.status(Number(err?.status) || 500).json({
      ok: false,
      code: err?.code || "DRAFT_GAUNTLET_ERROR",
      error: err?.message || "Failed to run Weekly Draft Tournament.",
    });
  }
}

async function handleBest22Save(req, res, body) {
  const supabase = getServerSupabase();
  if (!supabase) {
    return res.status(503).json({
      ok: false,
      code: "SUPABASE_UNAVAILABLE",
      error: "Database not configured.",
    });
  }
  await ensureTestNicknameAllowlistHydrated(supabase);
  const gate = requireCardsFeatureAccess(
    req,
    res,
    String(body?.playerId || "").trim()
  );
  if (!gate.allowed) return;

  try {
    const { profile, rawUpdatedAt } = await loadCardProfile(
      supabase,
      gate.playerId,
      CURRENT_CARDS_SEASON
    );
    const outcome = saveBest22SquadOnProfile(profile, {
      squadIds: Array.isArray(body?.squadIds) ? body.squadIds : [],
      slotMap: body?.slotMap && typeof body.slotMap === "object" ? body.slotMap : null,
      captainId: String(body?.captainId || "").trim(),
      viceCaptainId: String(body?.viceCaptainId || "").trim(),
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
        error: "Collection updated concurrently. Please retry.",
      });
    }
    return res.status(200).json({
      ok: true,
      best22: outcome.best22,
    });
  } catch (err) {
    return res.status(Number(err?.status) || 500).json({
      ok: false,
      code: err?.code || "BEST22_SAVE_ERROR",
      error: err?.message || "Failed to save Best 22 squad.",
    });
  }
}

async function handleInspectCollector(req, res, body) {
  const supabase = getServerSupabase();
  if (!supabase) {
    return res.status(503).json({
      ok: false,
      code: "SUPABASE_UNAVAILABLE",
      error: "Database not configured.",
    });
  }
  await ensureTestNicknameAllowlistHydrated(supabase);
  const gate = requireCardsFeatureAccess(
    req,
    res,
    String(body?.playerId || "").trim()
  );
  if (!gate.allowed) return;

  const targetPlayerId = String(
    body?.targetPlayerId || req?.query?.targetPlayerId || ""
  ).trim();
  if (!targetPlayerId) {
    return res.status(400).json({
      ok: false,
      code: "MISSING_TARGET_PLAYER_ID",
      error: "targetPlayerId is required.",
    });
  }

  try {
    const bundle = await loadSummaryBundle(
      supabase,
      gate.playerId,
      CURRENT_CARDS_SEASON
    );
    const rosterIndex = loadRosterIndex();
    const collector = buildPublicCollectorInspectFromTheme(
      bundle.theme,
      targetPlayerId,
      gate.playerId,
      CURRENT_CARDS_SEASON,
      rosterIndex
    );
    if (!collector) {
      return res.status(404).json({
        ok: false,
        code: "COLLECTOR_NOT_FOUND",
        error: "Collector profile not found.",
      });
    }
    return res.status(200).json({ ok: true, collector });
  } catch (err) {
    return res.status(Number(err?.status) || 500).json({
      ok: false,
      code: err?.code || "INSPECT_COLLECTOR_ERROR",
      error: err?.message || "Failed to inspect collector.",
    });
  }
}

async function handleChase23Submit(req, res, body) {
  const supabase = getServerSupabase();
  if (!supabase) {
    return res.status(503).json({
      ok: false,
      code: "SUPABASE_UNAVAILABLE",
      error: "Database not configured.",
    });
  }
  await ensureTestNicknameAllowlistHydrated(supabase);
  const gate = requireCardsFeatureAccess(
    req,
    res,
    String(body?.playerId || "").trim()
  );
  if (!gate.allowed) return;

  try {
    const { profile, rawUpdatedAt } = await loadCardProfile(
      supabase,
      gate.playerId,
      CURRENT_CARDS_SEASON
    );
    const outcome = recordChase23RunOnProfile(profile, {
      wins: body?.wins,
      pct: body?.pct,
      wonFlag: Boolean(body?.wonFlag),
      effOvr: body?.effOvr,
      poolMode: body?.poolMode,
      brownlowSummary: body?.brownlowSummary,
      colemanSummary: body?.colemanSummary,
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
        error: "Collection updated concurrently. Please retry.",
      });
    }
    return res.status(200).json({
      ok: true,
      chase23Best: outcome.chase23Best,
    });
  } catch (err) {
    return res.status(Number(err?.status) || 500).json({
      ok: false,
      code: err?.code || "CHASE23_SUBMIT_ERROR",
      error: err?.message || "Failed to record Chase 23-0 run.",
    });
  }
}

const ACTION_ROUTES = {
  summary: { handler: handleSummary, methods: ["GET", "POST"] },
  "collection/summary": { handler: handleSummary, methods: ["GET", "POST"] },
  "packs/open": { handler: handleOpenPack, methods: ["POST"] },
  open: { handler: handleOpenPack, methods: ["POST"] },
  "packs/buy-club": { handler: handleBuyClubPack, methods: ["POST"] },
  "buy-club": { handler: handleBuyClubPack, methods: ["POST"] },
  "collection/scrap": { handler: handleScrap, methods: ["POST"] },
  scrap: { handler: handleScrap, methods: ["POST"] },
  "collection/craft": { handler: handleCraft, methods: ["POST"] },
  craft: { handler: handleCraft, methods: ["POST"] },
  "collection/showcase": { handler: handleShowcase, methods: ["POST"] },
  showcase: { handler: handleShowcase, methods: ["POST"] },
  "loyalty/claim": { handler: handleLoyaltyClaim, methods: ["POST"] },
  "loyalty-claim": { handler: handleLoyaltyClaim, methods: ["POST"] },
  claim: { handler: handleLoyaltyClaim, methods: ["POST"] },
  "progression/sync-packs": { handler: handleProgressionSync, methods: ["POST"] },
  "sync-packs": { handler: handleProgressionSync, methods: ["POST"] },
  "claim-club-master": { handler: handleClaimClubMaster, methods: ["POST"] },
  "claim-set-challenge": { handler: handleClaimSetChallenge, methods: ["POST"] },
  "daily-clash": { handler: handleDailyClash, methods: ["POST"] },
  "best22-sim": { handler: handleBest22Sim, methods: ["GET", "POST"] },
  "best22-save": { handler: handleBest22Save, methods: ["POST"] },
  "inspect-collector": { handler: handleInspectCollector, methods: ["GET", "POST"] },
  "draft-gauntlet": { handler: handleDraftGauntlet, methods: ["GET", "POST"] },
  "chase23-submit": { handler: handleChase23Submit, methods: ["POST"] },
  "lucky-dip/open": { handler: handleLuckyDipOpen, methods: ["POST"] },
  "lucky-dip-open": { handler: handleLuckyDipOpen, methods: ["POST"] },
  "lucky-dip/pick": { handler: handleLuckyDipPick, methods: ["POST"] },
  "lucky-dip-pick": { handler: handleLuckyDipPick, methods: ["POST"] },
};

export default async function handler(req, res) {
  let body = {};
  if (req.method !== "GET" && req.method !== "HEAD") {
    try {
      body = parseJsonBody(req);
    } catch {
      return res.status(400).json({ ok: false, error: "Invalid JSON payload" });
    }
  }

  const action = resolveCardsAction(req, body);
  const route = ACTION_ROUTES[action];

  if (!route) {
    return res.status(404).json({
      ok: false,
      code: "UNKNOWN_CARDS_ACTION",
      error: `Unknown cards API action: "${action || "(empty)"}".`,
    });
  }

  if (!route.methods.includes(req.method)) {
    return res.status(405).json({ ok: false, error: "Method not allowed" });
  }

  try {
    await ensureTestNicknameAllowlistHydrated(getServerSupabase());
  } catch {
    // Non-fatal: static testUserIds still apply
  }

  return route.handler(req, res, body);
}
