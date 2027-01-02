import {
  CURRENT_CARDS_SEASON,
  cardProfileToRow,
  createDefaultCardProfile,
  rowToCardProfile,
} from "./_cardsSchema.js";
import {
  BEST22_ALL_SLOTS,
  evaluateBest22Ratings,
} from "./_cardsChemistry.js";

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

/**
 * Computes the Top 30 Collector Leaderboard (#14) purely in-memory from the
 * already-loaded `app_settings.theme` payload (zero extra DB queries).
 */
export function buildCollectorLeaderboardFromTheme(
  theme,
  season = CURRENT_CARDS_SEASON,
  rosterIndex
) {
  if (!theme || typeof theme !== "object" || !rosterIndex) return [];
  const ssn = String(season || CURRENT_CARDS_SEASON).trim();
  const cardMap =
    theme[FALLBACK_THEME_KEY] && typeof theme[FALLBACK_THEME_KEY] === "object"
      ? theme[FALLBACK_THEME_KEY]
      : {};

  // Build nickname & club lookup from arcadeAccounts + arcadeRows
  const metaByPid = new Map();
  const accounts =
    theme.arcadeAccounts && typeof theme.arcadeAccounts === "object"
      ? theme.arcadeAccounts
      : {};
  for (const [key, acc] of Object.entries(accounts)) {
    const pid = String(acc?.playerId || acc?.player_id || key || "").trim();
    if (!pid) continue;
    metaByPid.set(pid.toLowerCase(), {
      nickname: String(acc?.nickname || "").trim(),
      club: String(acc?.club || "").trim().toUpperCase(),
    });
  }

  const arcadeRows =
    theme.arcadeRows && typeof theme.arcadeRows === "object"
      ? theme.arcadeRows
      : {};
  for (const r of Object.values(arcadeRows)) {
    const pid = String(r?.player_id || r?.playerId || "").trim();
    if (!pid) continue;
    const low = pid.toLowerCase();
    const prev = metaByPid.get(low) || { nickname: "", club: "" };
    if (!prev.nickname && r?.nickname) prev.nickname = String(r.nickname).trim();
    if (!prev.club && r?.club) prev.club = String(r.club).trim().toUpperCase();
    metaByPid.set(low, prev);
  }

  const totalRoster = rosterIndex.totalPlayers || 1;
  const clubTotals = {};
  for (const [code, list] of Object.entries(rosterIndex.byClub || {})) {
    clubTotals[code] = list.length;
  }

  const rows = [];
  for (const raw of Object.values(cardMap)) {
    if (!raw || String(raw.season || CURRENT_CARDS_SEASON) !== ssn) continue;
    const pid = String(raw.player_id || "").trim();
    if (!pid) continue;
    const col = raw.collection && typeof raw.collection === "object" ? raw.collection : {};

    let uniqueOwned = 0;
    let foilCount = 0;
    let holoCount = 0;
    let legendaryCount = 0;
    let epicCount = 0;
    const clubOwned = {};

    for (const [cardId, entry] of Object.entries(col)) {
      if (!entry || Number(entry.totalPulled) < 1) continue;
      const card = rosterIndex.byId[cardId];
      if (!card) continue;
      uniqueOwned += 1;
      if (entry.variant === "gold_holo") holoCount += 1;
      else if (entry.variant === "silver_foil") foilCount += 1;
      if (card.rarity === "legendary") legendaryCount += 1;
      else if (card.rarity === "epic") epicCount += 1;
      if (card.club) {
        clubOwned[card.club] = (clubOwned[card.club] || 0) + 1;
      }
    }

    if (uniqueOwned === 0) continue;

    let clubsCompleted = 0;
    for (const [code, total] of Object.entries(clubTotals)) {
      if (total > 0 && (clubOwned[code] || 0) >= total) {
        clubsCompleted += 1;
      }
    }

    const meta = metaByPid.get(pid.toLowerCase()) || { nickname: "", club: "" };
    const fallbackName = pid.startsWith("crew:")
      ? pid.slice(5)
      : meta.nickname || `Collector ${pid.slice(-4)}`;
    const nickname = meta.nickname || fallbackName;
    const badges = Array.isArray(raw.progression_meta?.badges)
      ? raw.progression_meta.badges
      : [];
    const isFoundingCollector =
      raw.loyalty_grant_version === "cards_v1" ||
      badges.includes("founding_collector");

    // Weighted collector score for tie-breaking & prestige
    const prestigeScore =
      holoCount * 40 +
      foilCount * 15 +
      legendaryCount * 35 +
      epicCount * 12;
    const collectorScore =
      uniqueOwned * 10 + prestigeScore + clubsCompleted * 200;

    // Gameplay stats: Daily 5-Card Clash + Best 22 Sim
    const clashLedger = raw.progression_meta?.grantLedger?.dailyClash || {};
    let clashWins = 0;
    let clashLosses = 0;
    let clashDays = 0;
    for (const rec of Object.values(clashLedger)) {
      if (!rec || typeof rec !== "object") continue;
      clashDays += 1;
      clashWins += Math.max(0, Math.floor(Number(rec.wins) || 0));
      clashLosses += Math.max(0, Math.floor(Number(rec.losses) || 0));
    }
    const simLedger = raw.progression_meta?.grantLedger?.best22Sim || {};
    let simWins = 0;
    let simDraws = 0;
    let simLosses = 0;
    for (const rec of Object.values(simLedger)) {
      if (rec?.outcome === "win") simWins += 1;
      else if (rec?.outcome === "draw") simDraws += 1;
      else if (rec?.outcome === "loss") simLosses += 1;
    }
    const gameplayPoints = clashWins * 3 + simWins * 10 + simDraws * 4;

    rows.push({
      playerId: pid,
      nickname,
      club: meta.club || "",
      uniqueOwned,
      totalRoster,
      completionPct: Number(((uniqueOwned / totalRoster) * 100).toFixed(1)),
      clubOwned,
      foilCount,
      holoCount,
      epicCount,
      legendaryCount,
      clubsCompleted,
      prestigeScore,
      collectorScore,
      clashWins,
      clashLosses,
      clashDays,
      simWins,
      simDraws,
      simLosses,
      gameplayPoints,
      isFoundingCollector,
      pinnedShowcase: Array.isArray(raw.pinned_showcase)
        ? raw.pinned_showcase.slice(0, 3)
        : [],
    });
  }

  rows.sort(
    (a, b) =>
      b.uniqueOwned - a.uniqueOwned ||
      b.collectorScore - a.collectorScore ||
      a.nickname.localeCompare(b.nickname)
  );

  return rows.slice(0, 40);
}

/**
 * Computes the Live Best 22 Community Ladder purely in-memory from `app_settings.theme`
 * (zero extra DB queries). Uses each player's saved Best 22 if present, or auto-ranks
 * their top 22 owned cards if they own at least 18 cards.
 */
function buildAutoBest22SlotMapFromOwned(ownedCards = []) {
  const byPos = { DEF: [], MID: [], RUC: [], FWD: [] };
  const sorted = [...ownedCards].sort((a, b) => (b.ovr || 0) - (a.ovr || 0));
  for (const c of sorted) {
    const p = String(c.pos || "MID").toUpperCase();
    if (p.includes("RUC")) byPos.RUC.push(c);
    else if (p.includes("DEF")) byPos.DEF.push(c);
    else if (p.includes("FWD")) byPos.FWD.push(c);
    else byPos.MID.push(c);
  }
  const used = new Set();
  const slotMap = {};
  // Fill natural positions first
  for (const slot of BEST22_ALL_SLOTS) {
    if (slot.pos === "ANY") continue;
    const pool = byPos[slot.pos] || [];
    const pick = pool.find((c) => !used.has(c.id));
    if (pick) {
      used.add(pick.id);
      slotMap[slot.id] = pick;
    }
  }
  // Fill remaining slots (bench or unfilled) with highest OVR remaining
  for (const slot of BEST22_ALL_SLOTS) {
    if (slotMap[slot.id]) continue;
    const pick = sorted.find((c) => !used.has(c.id));
    if (!pick) break;
    used.add(pick.id);
    slotMap[slot.id] = pick;
  }
  return slotMap;
}

function resolveBest22SlotMapForProfile(col, savedB22, rosterIndex) {
  const slotMap = {};
  const used = new Set();
  let isCustomSquad = false;

  if (savedB22?.slotMap && typeof savedB22.slotMap === "object") {
    for (const slot of BEST22_ALL_SLOTS) {
      const id = String(savedB22.slotMap[slot.id] || "").trim();
      if (!id || used.has(id)) continue;
      const entry = col[id];
      const card = rosterIndex.byId[id];
      if (!entry || Number(entry.totalPulled) < 1 || !card) continue;
      used.add(id);
      slotMap[slot.id] = { ...card, variant: entry.variant || "base" };
    }
    if (Object.keys(slotMap).length >= 18) {
      isCustomSquad = true;
      return { slotMap, isCustomSquad };
    }
  }

  const validSaved = Array.isArray(savedB22?.squadIds)
    ? savedB22.squadIds.filter(
        (id) => col[id]?.totalPulled >= 1 && Boolean(rosterIndex.byId[id])
      )
    : [];

  if (validSaved.length >= 18) {
    isCustomSquad = true;
    const cards = validSaved.slice(0, 22).map((id) => ({
      ...rosterIndex.byId[id],
      variant: col[id]?.variant || "base",
    }));
    return { slotMap: buildAutoBest22SlotMapFromOwned(cards), isCustomSquad };
  }

  const owned = [];
  for (const [cardId, entry] of Object.entries(col)) {
    if (!entry || Number(entry.totalPulled) < 1) continue;
    const card = rosterIndex.byId[cardId];
    if (!card) continue;
    owned.push({ ...card, variant: entry.variant || "base" });
  }
  if (owned.length < 18) {
    return { slotMap: {}, isCustomSquad: false };
  }
  return { slotMap: buildAutoBest22SlotMapFromOwned(owned), isCustomSquad: false };
}

export function buildBest22LeaderboardFromTheme(
  theme,
  season = CURRENT_CARDS_SEASON,
  rosterIndex
) {
  if (!theme || typeof theme !== "object" || !rosterIndex) return [];
  const ssn = String(season || CURRENT_CARDS_SEASON).trim();
  const cardMap =
    theme[FALLBACK_THEME_KEY] && typeof theme[FALLBACK_THEME_KEY] === "object"
      ? theme[FALLBACK_THEME_KEY]
      : {};

  // Build nickname & club lookup
  const metaByPid = new Map();
  const accounts =
    theme.arcadeAccounts && typeof theme.arcadeAccounts === "object"
      ? theme.arcadeAccounts
      : {};
  for (const [key, acc] of Object.entries(accounts)) {
    const pid = String(acc?.playerId || acc?.player_id || key || "").trim();
    if (!pid) continue;
    metaByPid.set(pid.toLowerCase(), {
      nickname: String(acc?.nickname || "").trim(),
      club: String(acc?.club || "").trim().toUpperCase(),
    });
  }
  const arcadeRows =
    theme.arcadeRows && typeof theme.arcadeRows === "object"
      ? theme.arcadeRows
      : {};
  for (const r of Object.values(arcadeRows)) {
    const pid = String(r?.player_id || r?.playerId || "").trim();
    if (!pid) continue;
    const low = pid.toLowerCase();
    const prev = metaByPid.get(low) || { nickname: "", club: "" };
    if (!prev.nickname && r?.nickname) prev.nickname = String(r.nickname).trim();
    if (!prev.club && r?.club) prev.club = String(r.club).trim().toUpperCase();
    metaByPid.set(low, prev);
  }

  const rows = [];
  for (const raw of Object.values(cardMap)) {
    if (!raw || String(raw.season || CURRENT_CARDS_SEASON) !== ssn) continue;
    const pid = String(raw.player_id || "").trim();
    if (!pid) continue;
    const col = raw.collection && typeof raw.collection === "object" ? raw.collection : {};

    const savedB22 = raw.progression_meta?.best22;
    const { slotMap, isCustomSquad } = resolveBest22SlotMapForProfile(
      col,
      savedB22,
      rosterIndex
    );
    const squadCards = Object.values(slotMap);
    if (squadCards.length < 18) continue;

    const evalRes = evaluateBest22Ratings(slotMap, {
      captainId: savedB22?.captainId || "",
      viceCaptainId: savedB22?.viceCaptainId || "",
    });
    const squadSize = evalRes.filledCount;
    const baseAvgOvr = evalRes.baseAvgOvr;
    const effectiveAvgOvr = evalRes.effectiveAvgOvr;
    const powerRating = effectiveAvgOvr;

    let foilCount = 0;
    let topStar = null;
    for (const r of Object.values(evalRes.bySlot)) {
      const c = r.player;
      if (c.variant === "silver_foil" || c.variant === "gold_holo") foilCount += 1;
      if (!topStar || r.effectiveOvr > topStar.effectiveOvr) {
        topStar = {
          name: c.name,
          ovr: c.ovr,
          effectiveOvr: r.effectiveOvr,
          club: c.club,
        };
      }
    }

    // Weekly Matchday Sim W-D-L record
    const simLedger = raw.progression_meta?.grantLedger?.best22Sim || {};
    let simWins = 0;
    let simDraws = 0;
    let simLosses = 0;
    for (const rec of Object.values(simLedger)) {
      if (rec?.outcome === "win") simWins += 1;
      else if (rec?.outcome === "draw") simDraws += 1;
      else if (rec?.outcome === "loss") simLosses += 1;
    }

    const meta = metaByPid.get(pid.toLowerCase()) || { nickname: "", club: "" };
    const fallbackName = pid.startsWith("crew:")
      ? pid.slice(5)
      : meta.nickname || `Coach ${pid.slice(-4)}`;
    const nickname = meta.nickname || fallbackName;

    rows.push({
      playerId: pid,
      nickname,
      club: meta.club || "",
      baseAvgOvr,
      avgOvr: effectiveAvgOvr,
      effectiveAvgOvr,
      powerRating,
      foilCount,
      squadSize,
      simWins,
      simDraws,
      simLosses,
      isCustomSquad,
      topStar,
    });
  }

  rows.sort(
    (a, b) =>
      b.effectiveAvgOvr - a.effectiveAvgOvr ||
      b.baseAvgOvr - a.baseAvgOvr ||
      b.simWins - a.simWins ||
      a.nickname.localeCompare(b.nickname)
  );

  return rows.slice(0, 30);
}

/**
 * Builds a safe read-only Collector Profile snapshot for inspecting another player's
 * Showcase, Best 22, Rarest Cards, 18-Club completion, and missing-card diff vs viewer.
 */
export function buildPublicCollectorInspectFromTheme(
  theme,
  targetPlayerId,
  viewerPlayerId = "",
  season = CURRENT_CARDS_SEASON,
  rosterIndex
) {
  if (!theme || typeof theme !== "object" || !rosterIndex) return null;
  const ssn = String(season || CURRENT_CARDS_SEASON).trim();
  const targetLow = String(targetPlayerId || "").trim().toLowerCase();
  const viewerLow = String(viewerPlayerId || "").trim().toLowerCase();
  if (!targetLow) return null;

  const cardMap =
    theme[FALLBACK_THEME_KEY] && typeof theme[FALLBACK_THEME_KEY] === "object"
      ? theme[FALLBACK_THEME_KEY]
      : {};

  let targetRaw = null;
  let viewerRaw = null;
  for (const raw of Object.values(cardMap)) {
    if (!raw || String(raw.season || CURRENT_CARDS_SEASON) !== ssn) continue;
    const low = String(raw.player_id || "").trim().toLowerCase();
    if (low === targetLow) targetRaw = raw;
    if (viewerLow && low === viewerLow) viewerRaw = raw;
  }
  if (!targetRaw) return null;

  // Resolve nickname & club
  const meta = { nickname: "", club: "" };
  const accounts =
    theme.arcadeAccounts && typeof theme.arcadeAccounts === "object"
      ? theme.arcadeAccounts
      : {};
  for (const [key, acc] of Object.entries(accounts)) {
    const pid = String(acc?.playerId || acc?.player_id || key || "").trim().toLowerCase();
    if (pid === targetLow) {
      meta.nickname = String(acc?.nickname || "").trim();
      meta.club = String(acc?.club || "").trim().toUpperCase();
      break;
    }
  }
  if (!meta.nickname && theme.arcadeRows && typeof theme.arcadeRows === "object") {
    for (const r of Object.values(theme.arcadeRows)) {
      const pid = String(r?.player_id || r?.playerId || "").trim().toLowerCase();
      if (pid === targetLow) {
        if (!meta.nickname && r?.nickname) meta.nickname = String(r.nickname).trim();
        if (!meta.club && r?.club) meta.club = String(r.club).trim().toUpperCase();
        if (meta.nickname) break;
      }
    }
  }
  const actualPid = String(targetRaw.player_id || targetPlayerId).trim();
  const nickname =
    meta.nickname ||
    (actualPid.startsWith("crew:") ? actualPid.slice(5) : `Collector ${actualPid.slice(-4)}`);

  const col = targetRaw.collection && typeof targetRaw.collection === "object" ? targetRaw.collection : {};
  const viewerCol =
    viewerRaw?.collection && typeof viewerRaw.collection === "object"
      ? viewerRaw.collection
      : {};

  const ownedCards = [];
  const clubOwned = {};
  let foilCount = 0;
  let holoCount = 0;
  let legendaryCount = 0;
  let theyHaveYouNeed = 0;
  let youHaveTheyNeed = 0;

  for (const [cardId, entry] of Object.entries(col)) {
    if (!entry || Number(entry.totalPulled) < 1) continue;
    const card = rosterIndex.byId[cardId];
    if (!card) continue;
    const variant = entry.variant || "base";
    if (variant === "gold_holo") holoCount += 1;
    else if (variant === "silver_foil") foilCount += 1;
    if (card.rarity === "legendary") legendaryCount += 1;
    if (card.club) clubOwned[card.club] = (clubOwned[card.club] || 0) + 1;
    if (viewerLow && viewerLow !== targetLow && !(viewerCol[cardId]?.totalPulled >= 1)) {
      theyHaveYouNeed += 1;
    }
    ownedCards.push({
      ...card,
      variant,
      totalPulled: Number(entry.totalPulled) || 1,
      founding: Boolean(entry.founding),
    });
  }

  if (viewerLow && viewerLow !== targetLow) {
    for (const [cardId, entry] of Object.entries(viewerCol)) {
      if (!entry || Number(entry.totalPulled) < 1) continue;
      if (!rosterIndex.byId[cardId]) continue;
      if (!(col[cardId]?.totalPulled >= 1)) youHaveTheyNeed += 1;
    }
  }

  const totalRoster = rosterIndex.totalPlayers || 1;
  const byClub = Object.entries(rosterIndex.byClub || {})
    .map(([code, list]) => ({
      club: code,
      owned: clubOwned[code] || 0,
      total: list.length,
      pct: list.length > 0 ? Math.round(((clubOwned[code] || 0) / list.length) * 100) : 0,
    }))
    .sort((a, b) => b.pct - a.pct || b.owned - a.owned || a.club.localeCompare(b.club));

  const pinnedIds = Array.isArray(targetRaw.pinned_showcase)
    ? targetRaw.pinned_showcase.slice(0, 3)
    : [];
  const showcase = pinnedIds
    .map((id) => {
      const card = rosterIndex.byId[id];
      const entry = col[id];
      if (!card || !entry || Number(entry.totalPulled) < 1) return null;
      return {
        ...card,
        variant: entry.variant || "base",
        totalPulled: Number(entry.totalPulled) || 1,
        founding: Boolean(entry.founding),
      };
    })
    .filter(Boolean);

  const rarityRank = { legendary: 5, epic: 4, rare: 3, uncommon: 2, common: 1 };
  const variantRank = { gold_holo: 3, silver_foil: 2, base: 1 };
  const rarestCards = [...ownedCards]
    .sort(
      (a, b) =>
        (variantRank[b.variant] || 1) - (variantRank[a.variant] || 1) ||
        (rarityRank[b.rarity] || 1) - (rarityRank[a.rarity] || 1) ||
        (b.ovr || 0) - (a.ovr || 0)
    )
    .slice(0, 8);

  // Best 22 snapshot with per-player Effective OVR
  const savedB22 = targetRaw.progression_meta?.best22;
  const { slotMap } = resolveBest22SlotMapForProfile(col, savedB22, rosterIndex);
  const b22Eval = evaluateBest22Ratings(slotMap, {
    captainId: savedB22?.captainId || "",
    viceCaptainId: savedB22?.viceCaptainId || "",
  });
  const b22Cards = Object.values(b22Eval.bySlot).map((r) => ({
    ...r.player,
    slotCode: r.slot.code,
    effectiveOvr: r.effectiveOvr,
    totalDelta: r.totalDelta,
  }));

  const badges = Array.isArray(targetRaw.progression_meta?.badges)
    ? targetRaw.progression_meta.badges
    : [];
  const isFoundingCollector =
    targetRaw.loyalty_grant_version === "cards_v1" || badges.includes("founding_collector");

  return {
    playerId: actualPid,
    nickname,
    club: meta.club || "",
    isFoundingCollector,
    uniqueOwned: ownedCards.length,
    totalRoster,
    completionPct: Number(((ownedCards.length / totalRoster) * 100).toFixed(1)),
    foilCount,
    holoCount,
    legendaryCount,
    clubsCompleted: byClub.filter((c) => c.total > 0 && c.owned >= c.total).length,
    theyHaveYouNeed,
    youHaveTheyNeed,
    showcase,
    rarestCards,
    byClub,
    best22: {
      squadSize: b22Cards.length,
      baseAvgOvr: b22Eval.baseAvgOvr,
      avgOvr: b22Eval.effectiveAvgOvr,
      effectiveAvgOvr: b22Eval.effectiveAvgOvr,
      captainId: savedB22?.captainId || "",
      viceCaptainId: savedB22?.viceCaptainId || "",
      cards: b22Cards,
    },
  };
}

/**
 * Computes the Chase 23-0 Community Mini-Leaderboard from `app_settings.theme`
 * (zero extra DB queries).
 */
export function buildChase23LeaderboardFromTheme(
  theme,
  season = CURRENT_CARDS_SEASON
) {
  if (!theme || typeof theme !== "object") return [];
  const ssn = String(season || CURRENT_CARDS_SEASON).trim();
  const cardMap =
    theme[FALLBACK_THEME_KEY] && typeof theme[FALLBACK_THEME_KEY] === "object"
      ? theme[FALLBACK_THEME_KEY]
      : {};

  const metaByPid = new Map();
  const accounts =
    theme.arcadeAccounts && typeof theme.arcadeAccounts === "object"
      ? theme.arcadeAccounts
      : {};
  for (const [key, acc] of Object.entries(accounts)) {
    const pid = String(acc?.playerId || acc?.player_id || key || "").trim();
    if (!pid) continue;
    metaByPid.set(pid.toLowerCase(), {
      nickname: String(acc?.nickname || "").trim(),
      club: String(acc?.club || "").trim().toUpperCase(),
    });
  }
  const arcadeRows =
    theme.arcadeRows && typeof theme.arcadeRows === "object"
      ? theme.arcadeRows
      : {};
  for (const r of Object.values(arcadeRows)) {
    const pid = String(r?.player_id || r?.playerId || "").trim();
    if (!pid) continue;
    const low = pid.toLowerCase();
    const prev = metaByPid.get(low) || { nickname: "", club: "" };
    if (!prev.nickname && r?.nickname) prev.nickname = String(r.nickname).trim();
    if (!prev.club && r?.club) prev.club = String(r.club).trim().toUpperCase();
    metaByPid.set(low, prev);
  }

  const rows = [];
  for (const raw of Object.values(cardMap)) {
    if (!raw || String(raw.season || CURRENT_CARDS_SEASON) !== ssn) continue;
    const pid = String(raw.player_id || "").trim();
    const best = raw.progression_meta?.chase23Best;
    if (!pid || !best || typeof best !== "object") continue;
    const bestWins = Math.max(0, Math.min(23, Math.floor(Number(best.bestWins) || 0)));
    const runs = Math.max(1, Math.floor(Number(best.runs) || 1));
    const meta = metaByPid.get(pid.toLowerCase()) || { nickname: "", club: "" };
    const nickname =
      meta.nickname ||
      (pid.startsWith("crew:") ? pid.slice(5) : `Coach ${pid.slice(-4)}`);

    rows.push({
      playerId: pid,
      nickname,
      club: meta.club || "",
      bestWins,
      bestPct: Number(best.bestPct) || 0,
      flags: Math.max(0, Math.floor(Number(best.flags) || 0)),
      undefeated: Math.max(0, Math.floor(Number(best.undefeated) || 0)),
      runs,
      bestEffOvr: Number(best.bestEffOvr) || 0,
      poolMode: best.poolMode === "owned" ? "owned" : "all",
      brownlowSummary: best.brownlowSummary || "",
      colemanSummary: best.colemanSummary || "",
    });
  }

  rows.sort(
    (a, b) =>
      b.bestWins - a.bestWins ||
      b.undefeated - a.undefeated ||
      b.flags - a.flags ||
      b.bestPct - a.bestPct ||
      a.nickname.localeCompare(b.nickname)
  );

  return rows.slice(0, 25);
}




