/**
 * Server-side Test-User Feature Gate for the AFL Player Cards & Pack Opening System.
 *
 * Environment variables:
 *   - CARDS_FEATURE_ENABLED: "true" | "1" to activate the feature gate (default: false)
 *   - CARDS_TEST_USER_IDS:   Comma-separated allowlist of playerIds (e.g. "crew:Gunners,pub:abc123")
 *   - CARDS_PUBLIC_ROLLOUT:  "true" | "1" when ready to open to all live users (default: false)
 *
 * Leaving CARDS_FEATURE_ENABLED unset/false keeps all live players completely unaffected.
 */

const DEFAULT_TEST_USER_IDS = "crew:Gunners,crew:Jarrod";
const DEFAULT_TEST_NICKNAMES = "jarrod";

const NICKNAME_CACHE_TTL_MS = 5 * 60 * 1000;
let cachedNicknamePlayerIds = new Set();
let cachedNicknameFetchedAt = 0;

function parseBoolEnv(val, defaultValue = false) {
  if (val === undefined || val === null || String(val).trim() === "") {
    return defaultValue;
  }
  const s = String(val)
    .trim()
    .toLowerCase();
  return s === "true" || s === "1" || s === "yes";
}

function parseAllowlistEnv(val, fallback = DEFAULT_TEST_USER_IDS) {
  const raw =
    val === undefined || val === null || String(val).trim() === ""
      ? fallback
      : String(val);
  return new Set(
    raw
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean)
  );
}

function parseLowerSetEnv(val, fallback = "") {
  const raw =
    val === undefined || val === null || String(val).trim() === ""
      ? fallback
      : String(val);
  return new Set(
    raw
      .split(",")
      .map((s) => s.trim().toLowerCase())
      .filter(Boolean)
  );
}

export function getCardsFeatureConfig(env = process.env) {
  const enabled = parseBoolEnv(env?.CARDS_FEATURE_ENABLED, true);
  const publicRollout = parseBoolEnv(env?.CARDS_PUBLIC_ROLLOUT, false);
  const testUserIds = parseAllowlistEnv(
    env?.CARDS_TEST_USER_IDS,
    DEFAULT_TEST_USER_IDS
  );
  return {
    enabled,
    publicRollout,
    testUserIds,
  };
}

/**
 * Resolves any public Arcade player_ids belonging to allowlisted test nicknames
 * (default: "jarrod") from Supabase app_settings, cached for 5 minutes.
 */
export async function ensureTestNicknameAllowlistHydrated(
  supabase,
  env = process.env
) {
  const cfg = getCardsFeatureConfig(env);
  if (!cfg.enabled || cfg.publicRollout || !supabase) return;
  if (Date.now() - cachedNicknameFetchedAt < NICKNAME_CACHE_TTL_MS) return;

  const targetNames = parseLowerSetEnv(
    env?.CARDS_TEST_NICKNAMES,
    DEFAULT_TEST_NICKNAMES
  );
  if (targetNames.size === 0) {
    cachedNicknamePlayerIds = new Set();
    cachedNicknameFetchedAt = Date.now();
    return;
  }

  try {
    const { data, error } = await supabase
      .from("app_settings")
      .select("theme")
      .eq("id", "global")
      .maybeSingle();
    if (error) return;

    const theme = data?.theme && typeof data.theme === "object" ? data.theme : {};
    const resolved = new Set();

    // Primary public Arcade score store: theme.arcadeRows (object map of rowKey -> row)
    const arcadeRowsObj =
      theme.arcadeRows && typeof theme.arcadeRows === "object"
        ? theme.arcadeRows
        : {};
    for (const r of Object.values(arcadeRowsObj)) {
      const nick = String(r?.nickname || "").trim().toLowerCase();
      const pid = String(r?.player_id || "").trim().toLowerCase();
      if (nick && pid && targetNames.has(nick)) {
        resolved.add(pid);
      }
    }

    // Legacy array format if ever present
    const scores = Array.isArray(theme.arcadeScores) ? theme.arcadeScores : [];
    for (const s of scores) {
      const nick = String(s?.nickname || "").trim().toLowerCase();
      const pid = String(s?.player_id || "").trim().toLowerCase();
      if (nick && pid && targetNames.has(nick)) {
        resolved.add(pid);
      }
    }

    // Synced Arcade accounts map: theme.arcadeAccounts
    const accounts =
      theme.arcadeAccounts && typeof theme.arcadeAccounts === "object"
        ? theme.arcadeAccounts
        : {};
    for (const [key, acc] of Object.entries(accounts)) {
      const nick = String(acc?.nickname || "").trim().toLowerCase();
      const pid = String(acc?.playerId || key || "").trim().toLowerCase();
      if (nick && pid && targetNames.has(nick)) {
        resolved.add(pid);
      }
    }

    cachedNicknamePlayerIds = resolved;
    cachedNicknameFetchedAt = Date.now();
  } catch {
    // Non-fatal: static testUserIds still work
  }
}

export function extractRequestPlayerId(req) {
  if (!req) return "";
  const headerId =
    req.headers?.["x-arcade-player-id"] ||
    req.headers?.["X-Arcade-Player-Id"] ||
    "";
  const bodyId =
    req.body && typeof req.body === "object" ? req.body.playerId || "" : "";
  const queryId =
    req.query && typeof req.query === "object" ? req.query.playerId || "" : "";
  return String(headerId || bodyId || queryId || "").trim();
}

export function isCardsEnabledForUser(playerId, env = process.env) {
  const cfg = getCardsFeatureConfig(env);
  if (!cfg.enabled) return false;
  if (cfg.publicRollout) return true;
  const pid = String(playerId || "").trim();
  if (!pid) return false;
  if (cfg.testUserIds.has(pid)) return true;
  const lower = pid.toLowerCase();
  for (const allowedId of cfg.testUserIds) {
    if (allowedId.toLowerCase() === lower) return true;
  }
  if (env === process.env && cachedNicknamePlayerIds.has(lower)) {
    return true;
  }
  return false;
}

/**
 * Reusable guard for all upcoming /api/packs/*, /api/cards/*, and /api/loyalty/* endpoints.
 * When `res` is provided and access is denied, writes a 403 JSON response automatically.
 */
export function requireCardsFeatureAccess(
  req,
  res,
  explicitPlayerId = "",
  env = process.env
) {
  const playerId = String(
    explicitPlayerId || extractRequestPlayerId(req) || ""
  ).trim();
  const allowed = isCardsEnabledForUser(playerId, env);

  if (!allowed) {
    const payload = {
      ok: false,
      code: "CARDS_FEATURE_DISABLED",
      error: "Player Cards feature is currently restricted to test accounts.",
    };
    if (res && typeof res.status === "function") {
      res.status(403).json(payload);
    }
    return { allowed: false, playerId, status: 403, payload };
  }

  return { allowed: true, playerId, status: 200, payload: null };
}
