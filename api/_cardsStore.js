import {
  CURRENT_CARDS_SEASON,
  cardProfileToRow,
  createDefaultCardProfile,
  rowToCardProfile,
} from "./_cardsSchema.js";

const TABLE = "arcade_card_collections";
const FALLBACK_SETTINGS_TABLE = "app_settings";
const FALLBACK_SETTINGS_ID = "global";
const FALLBACK_THEME_KEY = "arcadeCardCollections";

function isTablePermissionOrMissingError(error) {
  if (!error) return false;
  const code = String(error.code || "");
  const msg = String(error.message || "").toLowerCase();
  return (
    code === "42501" ||
    code === "42P01" ||
    msg.includes("permission denied") ||
    msg.includes("does not exist") ||
    msg.includes("row-level security")
  );
}

function fallbackMapKey(playerId, season) {
  return `${playerId}|${season}`;
}

async function loadFromAppSettingsFallback(supabase, pid, ssn) {
  const { data, error } = await supabase
    .from(FALLBACK_SETTINGS_TABLE)
    .select("theme")
    .eq("id", FALLBACK_SETTINGS_ID)
    .maybeSingle();

  if (error) {
    throw new Error(`Failed to load card collection fallback: ${error.message}`);
  }

  const map =
    data?.theme && typeof data.theme[FALLBACK_THEME_KEY] === "object"
      ? data.theme[FALLBACK_THEME_KEY]
      : {};
  const row = map?.[fallbackMapKey(pid, ssn)] || null;

  if (!row) {
    return {
      exists: false,
      rawUpdatedAt: null,
      profile: createDefaultCardProfile(pid, ssn),
    };
  }

  return {
    exists: true,
    rawUpdatedAt: row.updated_at || null,
    profile: rowToCardProfile(row, pid, ssn),
  };
}

async function saveToAppSettingsFallback(
  supabase,
  row,
  expectedUpdatedAt,
  guards = {}
) {
  const { data: settingsRow, error: readErr } = await supabase
    .from(FALLBACK_SETTINGS_TABLE)
    .select("theme, updated_at")
    .eq("id", FALLBACK_SETTINGS_ID)
    .maybeSingle();

  if (readErr) {
    throw new Error(`Failed reading fallback store: ${readErr.message}`);
  }

  const baseTheme =
    settingsRow?.theme && typeof settingsRow.theme === "object"
      ? settingsRow.theme
      : {};
  const prevMap =
    baseTheme[FALLBACK_THEME_KEY] &&
    typeof baseTheme[FALLBACK_THEME_KEY] === "object"
      ? baseTheme[FALLBACK_THEME_KEY]
      : {};

  const key = fallbackMapKey(row.player_id, row.season);
  const existing = prevMap[key] || null;

  // Enforce identical optimistic-concurrency and SQL WHERE guards
  if (!expectedUpdatedAt) {
    if (existing) {
      return { ok: false, conflict: true, updatedAt: null };
    }
  } else {
    if (!existing || existing.updated_at !== expectedUpdatedAt) {
      return { ok: false, conflict: true, updatedAt: null };
    }
    if (
      typeof guards.minDraftTokens === "number" &&
      (Number(existing.draft_tokens) || 0) < guards.minDraftTokens
    ) {
      return { ok: false, conflict: true, updatedAt: null };
    }
    if (
      typeof guards.expectedDraftTokens === "number" &&
      (Number(existing.draft_tokens) || 0) !== guards.expectedDraftTokens
    ) {
      return { ok: false, conflict: true, updatedAt: null };
    }
    if (guards.requireLoyaltyUnclaimed && existing.loyalty_grant_version != null) {
      return { ok: false, conflict: true, updatedAt: null };
    }
    if (
      typeof guards.requireUnownedCardId === "string" &&
      existing.collection &&
      existing.collection[guards.requireUnownedCardId]
    ) {
      return { ok: false, conflict: true, updatedAt: null };
    }
  }

  const nextMap = {
    ...prevMap,
    [key]: row,
  };
  const nextTheme = {
    ...baseTheme,
    [FALLBACK_THEME_KEY]: nextMap,
  };

  let writeQuery = supabase
    .from(FALLBACK_SETTINGS_TABLE)
    .update({
      theme: nextTheme,
      updated_at: new Date().toISOString(),
    })
    .eq("id", FALLBACK_SETTINGS_ID);

  if (settingsRow?.updated_at) {
    writeQuery = writeQuery.eq("updated_at", settingsRow.updated_at);
  }

  const { data: updatedRows, error: writeErr } = await writeQuery.select("updated_at");
  if (writeErr) {
    throw new Error(`Failed saving fallback card collection: ${writeErr.message}`);
  }
  if (!Array.isArray(updatedRows) || updatedRows.length === 0) {
    return { ok: false, conflict: true, updatedAt: null };
  }

  return {
    ok: true,
    conflict: false,
    updatedAt: row.updated_at,
  };
}

/**
 * Loads a user's season-versioned card collection profile from Supabase.
 * Uses `public.arcade_card_collections` when service_role / table grants are present,
 * and falls back cleanly to `app_settings.theme.arcadeCardCollections` if anon RLS
 * blocks direct table access.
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
    if (isTablePermissionOrMissingError(error)) {
      return loadFromAppSettingsFallback(supabase, pid, ssn);
    }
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
      if (isTablePermissionOrMissingError(error)) {
        return saveToAppSettingsFallback(supabase, row, null, guards);
      }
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
    if (isTablePermissionOrMissingError(error)) {
      return saveToAppSettingsFallback(supabase, row, expectedUpdatedAt, guards);
    }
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
