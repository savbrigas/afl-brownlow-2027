import {
  CURRENT_CARDS_SEASON,
  cardProfileToRow,
  createDefaultCardProfile,
  rowToCardProfile,
} from "./_cardsSchema.js";

const TABLE = "arcade_card_collections";

/**
 * Loads a user's season-versioned card collection profile from Supabase.
 * Returns the raw `updated_at` timestamp for optimistic-concurrency atomic updates.
 */
export async function loadCardProfile(
  supabase,
  playerId,
  season = CURRENT_CARDS_SEASON
) {
  const pid = String(playerId || "").trim();
  const ssn = String(season || CURRENT_CARDS_SEASON).trim();

  const { data, error } = await supabase
    .from(TABLE)
    .select("*")
    .eq("player_id", pid)
    .eq("season", ssn)
    .maybeSingle();

  if (error) {
    throw new Error(`Failed to load card collection: ${error.message}`);
  }

  if (!data) {
    return {
      exists: false,
      rawUpdatedAt: null,
      profile: createDefaultCardProfile(pid, ssn),
    };
  }

  return {
    exists: true,
    rawUpdatedAt: data.updated_at || null,
    profile: rowToCardProfile(data, pid, ssn),
  };
}

function nextMonotonicIso(expectedUpdatedAt) {
  const nowMs = Date.now();
  const prevMs = expectedUpdatedAt ? Date.parse(expectedUpdatedAt) : NaN;
  const targetMs = Number.isFinite(prevMs) ? Math.max(nowMs, prevMs + 1) : nowMs;
  return new Date(targetMs).toISOString();
}

/**
 * Atomically persists an updated card collection profile using optimistic concurrency
 * on `updated_at` plus optional DB-level WHERE guards so concurrent requests can never
 * double-credit tokens, push draft_tokens negative, or craft/open the same item twice.
 *
 * @param {any} supabase
 * @param {import("./_cardsSchema.js").UserCardCollectionProfile} profile
 * @param {string | null} expectedUpdatedAt
 * @param {Object} [guards]
 * @param {number} [guards.minDraftTokens] - Enforces `draft_tokens >= minDraftTokens` in SQL WHERE
 * @param {number} [guards.expectedDraftTokens] - Enforces exact `draft_tokens` match in SQL WHERE
 * @param {string} [guards.requireUnownedCardId] - Enforces `collection->>cardId IS NULL` in SQL WHERE
 */
export async function saveCardProfileAtomic(
  supabase,
  profile,
  expectedUpdatedAt,
  guards = {}
) {
  const row = cardProfileToRow(profile);
  row.updated_at = nextMonotonicIso(expectedUpdatedAt);

  if (!expectedUpdatedAt) {
    const { data, error } = await supabase
      .from(TABLE)
      .insert(row)
      .select("updated_at")
      .single();

    if (error) {
      if (error.code === "23505") {
        return { ok: false, conflict: true, updatedAt: null };
      }
      throw new Error(`Failed to create card collection: ${error.message}`);
    }
    return {
      ok: true,
      conflict: false,
      updatedAt: data?.updated_at || row.updated_at,
    };
  }

  let query = supabase
    .from(TABLE)
    .update({
      draft_tokens: row.draft_tokens,
      auto_scrap_duplicates: row.auto_scrap_duplicates,
      loyalty_grant_version: row.loyalty_grant_version,
      pinned_showcase: row.pinned_showcase,
      pity: row.pity,
      unopened_packs: row.unopened_packs,
      collection: row.collection,
      progression_meta: row.progression_meta,
      updated_at: row.updated_at,
    })
    .eq("player_id", row.player_id)
    .eq("season", row.season)
    .eq("updated_at", expectedUpdatedAt);

  if (typeof guards.minDraftTokens === "number") {
    query = query.gte("draft_tokens", guards.minDraftTokens);
  }
  if (typeof guards.expectedDraftTokens === "number") {
    query = query.eq("draft_tokens", guards.expectedDraftTokens);
  }
  if (guards.requireLoyaltyUnclaimed) {
    query = query.is("loyalty_grant_version", null);
  }
  if (
    typeof guards.requireUnownedCardId === "string" &&
    /^[a-z0-9_]+$/i.test(guards.requireUnownedCardId)
  ) {
    query = query.is(`collection->>${guards.requireUnownedCardId}`, null);
  }

  const { data, error } = await query.select("updated_at");

  if (error) {
    throw new Error(`Failed to save card collection: ${error.message}`);
  }

  if (!Array.isArray(data) || data.length === 0) {
    return { ok: false, conflict: true, updatedAt: null };
  }

  return {
    ok: true,
    conflict: false,
    updatedAt: data[0]?.updated_at || row.updated_at,
  };
}
