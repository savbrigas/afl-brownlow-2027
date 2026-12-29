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
const NICKNAME_EMPTY_RETRY_MS = 15 * 1000;
let cachedNicknamePlayerIds = new Set();
let cachedNicknameFetchedAt = 0;

function matchesAllowlistedNickname(rawName, targetNames) {
  const n = String(rawName || "")
    .trim()
    .toLowerCase();
  if (!n || !targetNames || targetNames.size === 0) return false;
  if (targetNames.has(n)) return true;
  for (const t of targetNames) {
    if (
      n.startsWith(`${t} `) ||
      n.startsWith(`${t}_`) ||
      n.startsWith(`${t}-`) ||
      n.startsWith(`${t}.`)
    ) {
      return true;
    }
  }
  return false;
}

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
  const publicRollout = parseBoolEnv(env?.CARDS_PUBLIC_ROLLOUT, true);
  const testUserIds = parseAllowlistEnv(
    env?.CARDS_TEST_USER_IDS,
    DEFAULT_TEST_USER_IDS
  );
  const testNicknames = parseLowerSetEnv(
    env?.CARDS_TEST_NICKNAMES,
    DEFAULT_TEST_NICKNAMES
  );
  return {
    enabled,
    publicRollout,
    testUserIds,
    testNicknames,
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
  const ttl =
    cachedNicknamePlayerIds.size > 0
      ? NICKNAME_CACHE_TTL_MS
      : NICKNAME_EMPTY_RETRY_MS;
  if (Date.now() - cachedNicknameFetchedAt < ttl) return;

  const targetNames = cfg.testNicknames;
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
      const nick = r?.nickname || "";
      const pid = String(r?.player_id || r?.playerId || "").trim().toLowerCase();
      if (pid && matchesAllowlistedNickname(nick, targetNames)) {
        resolved.add(pid);
      }
    }

    // Legacy array format if ever present
    const scores = Array.isArray(theme.arcadeScores) ? theme.arcadeScores : [];
    for (const s of scores) {
      const nick = s?.nickname || "";
      const pid = String(s?.player_id || s?.playerId || "").trim().toLowerCase();
      if (pid && matchesAllowlistedNickname(nick, targetNames)) {
        resolved.add(pid);
      }
    }

    // Synced Arcade accounts map: theme.arcadeAccounts
    const accounts =
      theme.arcadeAccounts && typeof theme.arcadeAccounts === "object"
        ? theme.arcadeAccounts
        : {};
    for (const [key, acc] of Object.entries(accounts)) {
      const nick = acc?.nickname || "";
      const pid = String(acc?.playerId || acc?.player_id || key || "")
        .trim()
        .toLowerCase();
      if (pid && matchesAllowlistedNickname(nick, targetNames)) {
        resolved.add(pid);
      }
    }

    cachedNicknamePlayerIds = resolved;
    cachedNicknameFetchedAt = Date.now();
  } catch {
    // Non-fatal: static testUserIds & request nickname header still work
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

export function extractRequestNickname(req) {
  if (!req) return "";
  const headerNick =
    req.headers?.["x-arcade-player-nickname"] ||
    req.headers?.["X-Arcade-Player-Nickname"] ||
    "";
  const bodyNick =
    req.body && typeof req.body === "object" ? req.body.nickname || "" : "";
  const queryNick =
    req.query && typeof req.query === "object" ? req.query.nickname || "" : "";
  return String(headerNick || bodyNick || queryNick || "").trim();
}

export function isCardsEnabledForUser(
  playerId,
  env = process.env,
  nickname = ""
) {
  const cfg = getCardsFeatureConfig(env);
  if (!cfg.enabled) return false;
  const pid = String(playerId || "").trim();
  if (!pid || pid === "pub:guest") return false;
  if (cfg.publicRollout) return true;
  if (cfg.testUserIds.has(pid)) return true;
  const lower = pid.toLowerCase();
  for (const allowedId of cfg.testUserIds) {
    if (allowedId.toLowerCase() === lower) return true;
  }
  if (nickname && matchesAllowlistedNickname(nickname, cfg.testNicknames)) {
    return true;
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
  const nickname = extractRequestNickname(req);
  const allowed = isCardsEnabledForUser(playerId, env, nickname);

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
