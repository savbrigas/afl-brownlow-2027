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

const MAX_FALLBACK_CAS_RETRIES = 4;

async function saveToAppSettingsFallback(
  supabase,
  row,
  expectedUpdatedAt,
  guards = {}
) {
  const key = fallbackMapKey(row.player_id, row.season);

  for (let attempt = 0; attempt < MAX_FALLBACK_CAS_RETRIES; attempt += 1) {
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

    const existing = prevMap[key] || null;

    // Enforce identical per-user optimistic-concurrency and SQL WHERE guards.
    // If THIS user's own profile changed, abort immediately (prevents double-open / double-spend).
    if (!expectedUpdatedAt) {
      if (existing && existing.updated_at) {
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

    const { data: updatedRows, error: writeErr } = await writeQuery.select(
      "updated_at"
    );
    if (writeErr) {
      throw new Error(
        `Failed saving fallback card collection: ${writeErr.message}`
      );
    }
    if (Array.isArray(updatedRows) && updatedRows.length > 0) {
      return {
        ok: true,
        conflict: false,
        updatedAt: row.updated_at,
      };
    }

    // Another user updated the shared app_settings row concurrently;
    // brief jitter and retry with fresh settingsRow.
    if (attempt < MAX_FALLBACK_CAS_RETRIES - 1) {
      await new Promise((r) => setTimeout(r, 35 + Math.floor(Math.random() * 55)));
    }
  }

  return { ok: false, conflict: true, updatedAt: null };
}

// Cache fallback mode per warm serverless container to avoid repeated failing
// queries against arcade_card_collections when anon RLS falls back to app_settings.
const FALLBACK_CACHE_TTL_MS = 10 * 60 * 1000;
let useFallbackTableUntil = 0;

function shouldSkipDirectTable() {
  return Date.now() < useFallbackTableUntil;
}

function markDirectTableUnavailable() {
  useFallbackTableUntil = Date.now() + FALLBACK_CACHE_TTL_MS;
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

  if (shouldSkipDirectTable()) {
    return loadFromAppSettingsFallback(supabase, pid, ssn);
  }

  const { data, error } = await supabase
    .from(TABLE)
    .select("*")
    .eq("player_id", pid)
    .eq("season", ssn)
    .maybeSingle();

  if (error) {
    if (isTablePermissionOrMissingError(error)) {
      markDirectTableUnavailable();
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

  if (shouldSkipDirectTable()) {
    return saveToAppSettingsFallback(
      supabase,
      row,
      expectedUpdatedAt || null,
      guards
    );
  }

  if (!expectedUpdatedAt) {
    const { data, error } = await supabase
      .from(TABLE)
      .insert(row)
      .select("updated_at")
      .single();

    if (error) {
      if (isTablePermissionOrMissingError(error)) {
        markDirectTableUnavailable();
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
      markDirectTableUnavailable();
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

const OWNERSHIP_CACHE_TTL_MS = 60 * 1000;
const ownershipCacheBySeason = new Map();

function extractSeasonRowsFromTheme(theme, season) {
  const ssn = String(season || CURRENT_CARDS_SEASON).trim();
  const map =
    theme && typeof theme[FALLBACK_THEME_KEY] === "object"
      ? theme[FALLBACK_THEME_KEY]
      : {};
  return Object.values(map)
    .filter((r) => r && String(r.season || CURRENT_CARDS_SEASON) === ssn)
    .map((r) => ({
      player_id: r.player_id,
      collection: r.collection,
    }));
}

export function computeCommunityOwnershipFromRows(rows, excludePlayerId = "") {
  const exclude = String(excludePlayerId || "").trim().toLowerCase();
  let otherCollectors = 0;
  const counts = {};

  for (const row of rows || []) {
    const pid = String(row?.player_id || "").trim().toLowerCase();
    if (!pid || (exclude && pid === exclude)) continue;
    const col =
      row?.collection && typeof row.collection === "object"
        ? row.collection
        : null;
    if (!col) continue;

    let ownsAtLeastOne = false;
    for (const [cardId, entry] of Object.entries(col)) {
      if (entry && Number(entry.totalPulled) >= 1) {
        ownsAtLeastOne = true;
        counts[cardId] = (counts[cardId] || 0) + 1;
      }
    }
    if (ownsAtLeastOne) {
      otherCollectors += 1;
    }
  }

  return { otherCollectors, counts };
}

async function fetchAllSeasonCollections(supabase, season) {
  const ssn = String(season || CURRENT_CARDS_SEASON).trim();
  const cached = ownershipCacheBySeason.get(ssn);
  if (cached && Date.now() - cached.fetchedAt < OWNERSHIP_CACHE_TTL_MS) {
    return cached.rows;
  }

  let rows = [];
  if (shouldSkipDirectTable()) {
    const { data: settingsRow, error: fbErr } = await supabase
      .from(FALLBACK_SETTINGS_TABLE)
      .select("theme")
      .eq("id", FALLBACK_SETTINGS_ID)
      .maybeSingle();
    if (fbErr) {
      throw new Error(`Failed to load fallback ownership: ${fbErr.message}`);
    }
    rows = extractSeasonRowsFromTheme(settingsRow?.theme, ssn);
  } else {
    const { data, error } = await supabase
      .from(TABLE)
      .select("player_id, collection")
      .eq("season", ssn);

    if (error) {
      if (!isTablePermissionOrMissingError(error)) {
        throw new Error(`Failed to load community ownership: ${error.message}`);
      }
      markDirectTableUnavailable();
      const { data: settingsRow, error: fbErr } = await supabase
        .from(FALLBACK_SETTINGS_TABLE)
        .select("theme")
        .eq("id", FALLBACK_SETTINGS_ID)
        .maybeSingle();
      if (fbErr) {
        throw new Error(`Failed to load fallback ownership: ${fbErr.message}`);
      }
      rows = extractSeasonRowsFromTheme(settingsRow?.theme, ssn);
    } else {
      rows = Array.isArray(data) ? data : [];
    }
  }

  ownershipCacheBySeason.set(ssn, { fetchedAt: Date.now(), rows });
  return rows;
}

/**
 * Computes how many *other* active collectors own each cardId for a given season.
 * Returns { otherCollectors, counts } so the UI can display "X% of other users own this".
 */
export async function loadCommunityOwnershipStats(
  supabase,
  season = CURRENT_CARDS_SEASON,
  excludePlayerId = ""
) {
  const rows = await fetchAllSeasonCollections(supabase, season);
  return computeCommunityOwnershipFromRows(rows, excludePlayerId);
}

/**
 * Loads the player's profile + community ownership stats in a single DB roundtrip
 * when using the app_settings fallback (avoiding 3x giant JSONB downloads per summary).
 * Also returns `theme` when loaded from app_settings so callers can derive pre-launch
 * loyalty history in-memory with zero extra queries.
 */
export async function loadSummaryBundle(
  supabase,
  playerId,
  season = CURRENT_CARDS_SEASON
) {
  const pid = String(playerId || "").trim();
  const ssn = String(season || CURRENT_CARDS_SEASON).trim();

  async function loadFallbackSingleRead() {
    const { data, error } = await supabase
      .from(FALLBACK_SETTINGS_TABLE)
      .select("theme")
      .eq("id", FALLBACK_SETTINGS_ID)
      .maybeSingle();

    if (error) {
      throw new Error(`Failed to load card collection fallback: ${error.message}`);
    }

    const theme = data?.theme && typeof data.theme === "object" ? data.theme : {};
    const map =
      theme[FALLBACK_THEME_KEY] && typeof theme[FALLBACK_THEME_KEY] === "object"
        ? theme[FALLBACK_THEME_KEY]
        : {};
    const row = map?.[fallbackMapKey(pid, ssn)] || null;

    const profileResult = !row
      ? {
          exists: false,
          rawUpdatedAt: null,
          profile: createDefaultCardProfile(pid, ssn),
        }
      : {
          exists: true,
          rawUpdatedAt: row.updated_at || null,
          profile: rowToCardProfile(row, pid, ssn),
        };

    const seasonRows = extractSeasonRowsFromTheme(theme, ssn);
    ownershipCacheBySeason.set(ssn, { fetchedAt: Date.now(), rows: seasonRows });
    const communityOwnership = computeCommunityOwnershipFromRows(seasonRows, pid);

    return {
      ...profileResult,
      communityOwnership,
      theme,
    };
  }

  if (shouldSkipDirectTable()) {
    return loadFallbackSingleRead();
  }

  const { data, error } = await supabase
    .from(TABLE)
    .select("*")
    .eq("player_id", pid)
    .eq("season", ssn)
    .maybeSingle();

  if (error) {
    if (isTablePermissionOrMissingError(error)) {
      markDirectTableUnavailable();
      return loadFallbackSingleRead();
    }
    throw new Error(`Failed to load card collection: ${error.message}`);
  }

  const profileResult = !data
    ? {
        exists: false,
        rawUpdatedAt: null,
        profile: createDefaultCardProfile(pid, ssn),
      }
    : {
        exists: true,
        rawUpdatedAt: data.updated_at || null,
        profile: rowToCardProfile(data, pid, ssn),
      };

  let communityOwnership = { otherCollectors: 0, counts: {} };
  try {
    communityOwnership = await loadCommunityOwnershipStats(supabase, ssn, pid);
  } catch {
    // Non-fatal
  }

  return {
    ...profileResult,
    communityOwnership,
    theme: null,
  };
}


