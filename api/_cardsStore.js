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

/**
 * Atomically persists an updated card collection profile using optimistic concurrency
 * on `updated_at` so two simultaneous requests (e.g. double-tapping Open Pack) can
 * never consume the same pack twice.
 */
export async function saveCardProfileAtomic(
  supabase,
  profile,
  expectedUpdatedAt
) {
  const row = cardProfileToRow(profile);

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
    return { ok: true, conflict: false, updatedAt: data?.updated_at || row.updated_at };
  }

  const { data, error } = await supabase
    .from(TABLE)
    .update({
      draft_tokens: row.draft_tokens,
      auto_scrap_duplicates: row.auto_scrap_duplicates,
      loyalty_grant_version: row.loyalty_grant_version,
      pinned_showcase: row.pinned_showcase,
      pity: row.pity,
      unopened_packs: row.unopened_packs,
      collection: row.collection,
      updated_at: row.updated_at,
    })
    .eq("player_id", row.player_id)
    .eq("season", row.season)
    .eq("updated_at", expectedUpdatedAt)
    .select("updated_at");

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
