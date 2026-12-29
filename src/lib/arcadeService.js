import { CONFIG, DEFAULT_THEME } from "../data/config";
import { isSupabaseConfigured, supabase } from "./supabaseClient";
import {
  classifyUsername,
  getFootyAlterEgo,
  validateUsername,
} from "./usernameModeration";

function normalizeModerationConfig(raw) {
  const obj = raw && typeof raw === "object" ? raw : {};
  const extraBlockedWords = Array.isArray(obj.extraBlockedWords)
    ? obj.extraBlockedWords
        .map((w) => String(w || "").trim().toLowerCase())
        .filter((w) => w.length >= 2)
    : [];
  const bannedPlayerIds = Array.isArray(obj.bannedPlayerIds)
    ? obj.bannedPlayerIds.map((id) => String(id || "").trim()).filter(Boolean)
    : [];
  return { extraBlockedWords, bannedPlayerIds };
}

function moderateRow(row, modConfig) {
  if (!row) return { action: "remove", row: null };
  if (row.is_crew) return { action: "keep", row };
  if (
    modConfig?.bannedPlayerIds?.length &&
    modConfig.bannedPlayerIds.includes(row.player_id)
  ) {
    return { action: "remove", row: null };
  }
  const sev = classifyUsername(
    row.nickname || "",
    modConfig?.extraBlockedWords || []
  );
  if (sev === "severe") return { action: "remove", row: null };
  if (sev === "mild") {
    return {
      action: "rename",
      row: {
        ...row,
        nickname: getFootyAlterEgo(row.player_id || row.nickname),
      },
    };
  }
  return { action: "keep", row };
}

function sanitizeRowsWithModConfig(rows = [], modConfig) {
  const out = [];
  for (const r of rows || []) {
    const res = moderateRow(r, modConfig);
    if (res.action !== "remove" && res.row) out.push(res.row);
  }
  return out;
}

let autoPurgeTriggered = false;

const PUBLIC_PROFILE_KEY = `${CONFIG.LOCAL_STORAGE_KEY}_public_arcade_profile_v1`;
const LOCAL_SCORES_KEY = `${CONFIG.LOCAL_STORAGE_KEY}_arcade_rows_v1`;
const MY_SCORES_KEY = `${CONFIG.LOCAL_STORAGE_KEY}_my_arcade_rows_v1`;
const VAULT_ACCESS_KEY = `${CONFIG.LOCAL_STORAGE_KEY}_arcade_vault_v1`;
const ARCHIVE_RESULTS_KEY = `${CONFIG.LOCAL_STORAGE_KEY}_arcade_archive_v1`;
export const DEFAULT_CREW_PIN = "1993";
export const BMC_URL = "https://buymeacoffee.com/ssavvidis";
export const BMC_VAULT_ITEM_URL = "https://buymeacoffee.com/ssavvidis/e/611744";
export const DEFAULT_VIP_CODE = "SHERRIN27";
const CREW_PIN_STORAGE_KEY = `${CONFIG.LOCAL_STORAGE_KEY}_crew_pin_verified`;

export const PUBLIC_ARCADE_URL = (
  import.meta.env.VITE_ARCADE_URL || "https://footy-daily-arcade.vercel.app"
).replace(/\/+$/, "");

export function isDedicatedArcadeHost() {
  if (typeof window === "undefined") return false;
  const host = (window.location.hostname || "").toLowerCase();
  return host.includes("arcade");
}

export function isStandaloneArcadeRoute() {
  if (typeof window === "undefined") return false;
  const path = (window.location.pathname || "").toLowerCase();
  return (
    isDedicatedArcadeHost() ||
    path === "/arcade" ||
    path.startsWith("/arcade/")
  );
}

export function getArcadeShareUrl() {
  if (typeof window === "undefined") return PUBLIC_ARCADE_URL;
  const host = (window.location.hostname || "").toLowerCase();
  if (isDedicatedArcadeHost()) {
    return window.location.origin;
  }
  if (host === "localhost" || host === "127.0.0.1") {
    return `${window.location.origin}/arcade`;
  }
  return PUBLIC_ARCADE_URL;
}

export function readVerifiedCrewPin() {
  try {
    return localStorage.getItem(CREW_PIN_STORAGE_KEY) || "";
  } catch {
    return "";
  }
}

export function saveVerifiedCrewPin(pin) {
  try {
    if (pin) localStorage.setItem(CREW_PIN_STORAGE_KEY, String(pin));
    else localStorage.removeItem(CREW_PIN_STORAGE_KEY);
  } catch {
    // ignore storage error
  }
}

export async function hashSupporterEmail(email) {
  const clean = String(email || "").trim().toLowerCase();
  if (!clean) return "";
  if (typeof crypto !== "undefined" && crypto.subtle) {
    const buf = new TextEncoder().encode(clean);
    const digest = await crypto.subtle.digest("SHA-256", buf);
    return Array.from(new Uint8Array(digest))
      .map((b) => b.toString(16).padStart(2, "0"))
      .join("");
  }
  return clean;
}

export function maskEmail(email) {
  const [local = "", domain = ""] = String(email || "").trim().toLowerCase().split("@");
  if (!domain) return "***";
  const prefix = local.slice(0, Math.min(2, local.length));
  return `${prefix}***@${domain}`;
}

export function readVaultAccess() {
  try {
    const raw = JSON.parse(localStorage.getItem(VAULT_ACCESS_KEY) || "null");
    if (raw && raw.unlocked) {
      return {
        unlocked: true,
        method: raw.method || "vip",
        emailHash: raw.emailHash || "",
        label: raw.label || "Supporter",
      };
    }
  } catch {
    // ignore
  }
  return { unlocked: false, method: "", emailHash: "", label: "" };
}

export function saveVaultAccess(info) {
  const clean = {
    unlocked: Boolean(info?.unlocked),
    method: info?.method || "",
    emailHash: info?.emailHash || "",
    label: info?.label || "Supporter",
    ts: new Date().toISOString(),
  };
  try {
    if (clean.unlocked) {
      localStorage.setItem(VAULT_ACCESS_KEY, JSON.stringify(clean));
    } else {
      localStorage.removeItem(VAULT_ACCESS_KEY);
    }
  } catch {
    // ignore
  }
  return clean;
}

export function readArchiveResults() {
  try {
    const raw = JSON.parse(localStorage.getItem(ARCHIVE_RESULTS_KEY) || "{}");
    return raw && typeof raw === "object" ? raw : {};
  } catch {
    return {};
  }
}

export function saveArchiveResult(gameId, dateKey, result) {
  const prev = readArchiveResults();
  const next = {
    ...prev,
    [`${gameId}|${dateKey}`]: {
      won: Boolean(result?.won),
      score: Number(result?.score) || 0,
      summary: String(result?.summary || ""),
      share: String(result?.share || ""),
      ts: new Date().toISOString(),
    },
  };
  try {
    localStorage.setItem(ARCHIVE_RESULTS_KEY, JSON.stringify(next));
  } catch {
    // ignore quota
  }
  return next;
}

function generatePublicId() {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return `pub:${crypto.randomUUID()}`;
  }
  return `pub:${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
}

export function readPublicArcadeProfile() {
  try {
    const raw = JSON.parse(localStorage.getItem(PUBLIC_PROFILE_KEY) || "null");
    if (raw && raw.playerId && raw.nickname) {
      const pid = String(raw.playerId);
      const isCrewId = pid.startsWith("crew:");
      return {
        playerId: pid,
        nickname: String(raw.nickname).trim(),
        club: raw.club && CONFIG.CLUBS[raw.club] ? raw.club : "",
        darkMode: Boolean(raw.darkMode),
        isSupporter: Boolean(raw.isSupporter) || isCrewId || readVaultAccess().unlocked,
        isCrew: Boolean(raw.isCrew || isCrewId),
      };
    }
  } catch {
    // ignore
  }
  return null;
}

export function savePublicArcadeProfile({
  playerId,
  nickname,
  club = "",
  darkMode = false,
  isSupporter = false,
  isCrew = false,
  extraBlockedWords = [],
}) {
  const pid = playerId || generatePublicId();
  const isCrewId = Boolean(isCrew || String(pid).startsWith("crew:"));
  const check = isCrewId ? { ok: true, cleaned: String(nickname || "").trim() } : validateUsername(nickname, extraBlockedWords);
  const safeName = check.ok && check.cleaned ? check.cleaned : "Footy Fan";
  const clean = {
    playerId: pid,
    nickname: safeName,
    club: club && CONFIG.CLUBS[club] ? club : "",
    darkMode: Boolean(darkMode),
    isSupporter: Boolean(isSupporter) || isCrewId || readVaultAccess().unlocked,
    isCrew: isCrewId,
  };
  try {
    localStorage.setItem(PUBLIC_PROFILE_KEY, JSON.stringify(clean));
  } catch {
    // ignore
  }
  return clean;
}

export function getCrewArcadeProfile(seat, favClub = "") {
  return {
    playerId: `crew:${seat}`,
    nickname: seat,
    club: favClub && CONFIG.CLUBS[favClub] ? favClub : "",
    isSupporter: true,
    isCrew: true,
  };
}

function readLocalRows() {
  try {
    const raw = JSON.parse(localStorage.getItem(LOCAL_SCORES_KEY) || "[]");
    return Array.isArray(raw) ? raw : [];
  } catch {
    return [];
  }
}

function readMyLocalRows() {
  try {
    const raw = JSON.parse(localStorage.getItem(MY_SCORES_KEY) || "[]");
    return Array.isArray(raw) ? raw : [];
  } catch {
    return [];
  }
}

function writeMyLocalRows(rows) {
  try {
    localStorage.setItem(MY_SCORES_KEY, JSON.stringify((rows || []).slice(-600)));
  } catch {
    // ignore quota
  }
}

export function readCachedArcadeRows() {
  return mergeArcadeRows(readMyLocalRows(), readLocalRows());
}

function writeLocalRows(rows) {
  try {
    localStorage.setItem(LOCAL_SCORES_KEY, JSON.stringify(rows.slice(-2500)));
  } catch {
    // ignore quota
  }
}

function rowKey(r) {
  return `${r.player_id}|${r.game_id}|${r.date_key}`;
}

function compactDetail(result = {}) {
  const out = {};
  if (typeof result.share === "string") out.share = result.share.slice(0, 320);
  if (typeof result.answer === "string") out.answer = result.answer.slice(0, 80);
  if (typeof result.tries === "number") out.tries = result.tries;
  if (typeof result.guesses === "number") out.guesses = result.guesses;
  if (typeof result.found === "number") out.found = result.found;
  if (typeof result.correct === "number") out.correct = result.correct;
  if (typeof result.hops === "number") out.hops = result.hops;
  if (typeof result.total === "number") out.total = result.total;
  if (typeof result.target === "number") out.target = result.target;
  if (Array.isArray(result.hm)) {
    out.hm = result.hm.slice(0, 12).map((v) => (v ? 1 : 0));
  }
  if (Array.isArray(result.picks)) {
    out.picks = result.picks.slice(0, 12).map((v) =>
      typeof v === "number" ? v : String(v || "").slice(0, 6)
    );
  }
  if (Array.isArray(result.cells)) {
    out.cells = result.cells.slice(0, 9).map((c) => {
      if (!c) return "";
      if (typeof c === "string") return c.slice(0, 40);
      if (typeof c === "object" && typeof c.p === "string") return c.p.slice(0, 40);
      return "";
    });
  }
  if (Array.isArray(result.votes)) {
    out.votes = result.votes.slice(0, 3).map((v) => String(v || "").slice(0, 40));
  }
  return out;
}

export function flattenLegacyArcadeScores(legacyMap = {}) {
  const rows = [];
  if (!legacyMap || typeof legacyMap !== "object") return rows;
  Object.entries(legacyMap).forEach(([gameId, byDate]) => {
    if (!byDate || typeof byDate !== "object") return;
    Object.entries(byDate).forEach(([dateKey, bySeat]) => {
      if (!bySeat || typeof bySeat !== "object") return;
      Object.entries(bySeat).forEach(([seat, res]) => {
        if (!res || typeof res.score !== "number") return;
        rows.push({
          player_id: `crew:${seat}`,
          nickname: seat,
          club: "",
          is_crew: CONFIG.USERS.includes(seat),
          is_supporter: false,
          game_id: gameId,
          date_key: dateKey,
          won: Boolean(res.won),
          score: Number(res.score) || 0,
          summary: String(res.summary || ""),
          detail: res,
          updated_at: res.ts || null,
        });
      });
    });
  });
  return rows;
}

function unpackArcadeRowsMap(mapObj) {
  if (!mapObj || typeof mapObj !== "object") return [];
  return Object.values(mapObj).filter(
    (r) => r && r.player_id && r.game_id && r.date_key
  );
}

export function mergeArcadeRows(primary = [], secondary = []) {
  const map = new Map();
  [...secondary, ...primary].forEach((r) => {
    if (!r?.player_id || !r?.game_id || !r?.date_key) return;
    map.set(rowKey(r), r);
  });
  return Array.from(map.values());
}

/**
 * Zero-SQL Cloud Sync:
 * Uses the existing `public.app_settings` (`id = 'global'`) JSONB row
 * (`theme.arcadeRows`, `theme.arcadeSupporters`, `theme.arcadeVipCode`)
 * with live Supabase Realtime enabled.
 */
let inflightFetchScores = null;
let reconcilingMissing = false;
let scoreWriteChain = Promise.resolve();

export const arcadeService = {
  fetchScores(legacyMap = null) {
    // De-dupe bursts (mount + realtime events) into a single network round-trip.
    if (inflightFetchScores) return inflightFetchScores;
    inflightFetchScores = this._fetchScoresUncached(legacyMap).finally(() => {
      inflightFetchScores = null;
    });
    return inflightFetchScores;
  },
  async _fetchScoresUncached(legacyMap = null) {
    const legacyRows = flattenLegacyArcadeScores(legacyMap);
    const localRows = readLocalRows();
    const defaultMod = normalizeModerationConfig(null);
    const fallback = sanitizeRowsWithModConfig(
      mergeArcadeRows(localRows, legacyRows),
      defaultMod
    );
    const defaultVault = { supporters: {}, vipCode: DEFAULT_VIP_CODE };

    if (!isSupabaseConfigured) {
      return {
        rows: fallback,
        tableReady: true,
        vaultConfig: defaultVault,
        moderationConfig: defaultMod,
      };
    }

    const { data, error } = await supabase
      .from("app_settings")
      .select("theme")
      .eq("id", "global")
      .maybeSingle();

    if (error) {
      return {
        rows: fallback,
        tableReady: true,
        vaultConfig: defaultVault,
        moderationConfig: defaultMod,
      };
    }

    const remoteTheme = data?.theme || {};
    const modConfig = normalizeModerationConfig(remoteTheme.arcadeModeration);
    const remoteRows = unpackArcadeRowsMap(remoteTheme.arcadeRows);
    const remoteLegacy = flattenLegacyArcadeScores(remoteTheme.arcadeScores);
    const myLocalRows = readMyLocalRows();
    const remoteKeySet = new Set(remoteRows.map(rowKey));
    const missingOwnRows = myLocalRows.filter((r) => {
      if (!r?.player_id || !r?.game_id || !r?.date_key) return false;
      if (remoteKeySet.has(rowKey(r))) return false;
      return moderateRow(r, modConfig).action !== "remove";
    });
    const mergedRaw = mergeArcadeRows(
      missingOwnRows,
      mergeArcadeRows(remoteRows, mergeArcadeRows(remoteLegacy, legacyRows))
    );
    const merged = sanitizeRowsWithModConfig(mergedRaw, modConfig);
    writeLocalRows(merged);

    // Self-heal: if any of this device's saved scores were dropped by a concurrent write or offline hiccup,
    // automatically re-sync them back to Supabase in the background.
    if (missingOwnRows.length > 0 && !reconcilingMissing) {
      reconcilingMissing = true;
      if (typeof window !== "undefined") {
        window.setTimeout(() => {
          arcadeService
            .syncMissingLocalRows(missingOwnRows)
            .catch(() => {})
            .finally(() => {
              reconcilingMissing = false;
            });
        }, 450 + Math.floor(Math.random() * 450));
      } else {
        reconcilingMissing = false;
      }
    }

    // Auto-clean existing flagged usernames in Supabase once per session (deferred off critical launch path)
    const hasFlaggedInCloud = remoteRows.some(
      (r) => moderateRow(r, modConfig).action !== "keep"
    );
    if (hasFlaggedInCloud && !autoPurgeTriggered) {
      autoPurgeTriggered = true;
      if (typeof window !== "undefined") {
        window.setTimeout(() => {
          arcadeService.purgeOffensiveRows().catch(() => {});
        }, 3500);
      }
    }

    const supporters =
      remoteTheme.arcadeSupporters &&
      typeof remoteTheme.arcadeSupporters === "object"
        ? remoteTheme.arcadeSupporters
        : {};
    const vipCode =
      String(remoteTheme.arcadeVipCode || DEFAULT_VIP_CODE).trim() ||
      DEFAULT_VIP_CODE;
    const accounts =
      remoteTheme.arcadeAccounts &&
      typeof remoteTheme.arcadeAccounts === "object"
        ? remoteTheme.arcadeAccounts
        : {};
    const feedback = Array.isArray(remoteTheme.arcadeFeedback)
      ? remoteTheme.arcadeFeedback
      : [];

    return {
      rows: merged,
      tableReady: true,
      vaultConfig: { supporters, vipCode },
      moderationConfig: modConfig,
      accounts,
      feedback,
    };
  },

  async verifySupporterUnlock(rawInput) {
    const cleaned = String(rawInput || "").trim();
    if (!cleaned) {
      return { ok: false, error: "Enter your Buy Me a Coffee email or VIP code." };
    }

    let supporters = {};
    let vipCode = DEFAULT_VIP_CODE;

    if (isSupabaseConfigured) {
      const { data } = await supabase
        .from("app_settings")
        .select("theme")
        .eq("id", "global")
        .maybeSingle();
      const rt = data?.theme || {};
      if (rt.arcadeSupporters && typeof rt.arcadeSupporters === "object") {
        supporters = rt.arcadeSupporters;
      }
      if (rt.arcadeVipCode) {
        vipCode = String(rt.arcadeVipCode).trim();
      }
    }

    // 1. Check VIP Passcode (case-insensitive)
    if (vipCode && cleaned.toUpperCase() === vipCode.toUpperCase()) {
      const access = saveVaultAccess({
        unlocked: true,
        method: "vip",
        label: "VIP Supporter",
      });
      return { ok: true, access };
    }

    // 2. Check Buy Me a Coffee supporter email hash
    if (cleaned.includes("@")) {
      const emailHash = await hashSupporterEmail(cleaned);
      const rec = supporters[emailHash];
      if (rec && rec.active !== false) {
        const access = saveVaultAccess({
          unlocked: true,
          method: "bmc",
          emailHash,
          label: rec.name || "Coffee Supporter",
        });
        return { ok: true, access };
      }
      return {
        ok: false,
        error:
          "We couldn't find that email yet. If you just bought a coffee, wait 5 seconds and tap Unlock again (or enter the VIP code from your receipt).",
      };
    }

    return {
      ok: false,
      error: "Code didn't match. Enter your Buy Me a Coffee email or VIP code.",
    };
  },

  async addManualSupporter(email, name = "Supporter") {
    const clean = String(email || "").trim().toLowerCase();
    if (!clean || !clean.includes("@")) {
      throw new Error("Enter a valid email address.");
    }
    const emailHash = await hashSupporterEmail(clean);
    const entry = {
      hash: emailHash,
      masked: maskEmail(clean),
      name: String(name || "Supporter").trim().slice(0, 40) || "Supporter",
      amount: 0,
      currency: "AUD",
      event: "manual.grant",
      active: true,
      ts: new Date().toISOString(),
    };
    if (!isSupabaseConfigured) return entry;

    const { data: curRow } = await supabase
      .from("app_settings")
      .select("theme")
      .eq("id", "global")
      .maybeSingle();

    const baseTheme = { ...DEFAULT_THEME, ...(curRow?.theme || {}) };
    const nextSupporters = {
      ...(baseTheme.arcadeSupporters || {}),
      [emailHash]: entry,
    };

    const { error } = await supabase
      .from("app_settings")
      .upsert(
        {
          id: "global",
          theme: { ...baseTheme, arcadeSupporters: nextSupporters },
          updated_at: new Date().toISOString(),
        },
        { onConflict: "id" }
      );
    if (error) throw new Error(error.message);
    return nextSupporters;
  },

  async removeSupporter(emailHash) {
    if (!isSupabaseConfigured || !emailHash) return {};
    const { data: curRow } = await supabase
      .from("app_settings")
      .select("theme")
      .eq("id", "global")
      .maybeSingle();

    const baseTheme = { ...DEFAULT_THEME, ...(curRow?.theme || {}) };
    const nextSupporters = { ...(baseTheme.arcadeSupporters || {}) };
    delete nextSupporters[emailHash];

    const { error } = await supabase
      .from("app_settings")
      .upsert(
        {
          id: "global",
          theme: { ...baseTheme, arcadeSupporters: nextSupporters },
          updated_at: new Date().toISOString(),
        },
        { onConflict: "id" }
      );
    if (error) throw new Error(error.message);
    return nextSupporters;
  },

  async saveVipCode(code) {
    const clean = String(code || "").trim().toUpperCase().slice(0, 24);
    if (clean.length < 3) {
      throw new Error("VIP code must be at least 3 characters.");
    }
    if (!isSupabaseConfigured) return clean;
    const { data: curRow } = await supabase
      .from("app_settings")
      .select("theme")
      .eq("id", "global")
      .maybeSingle();

    const baseTheme = { ...DEFAULT_THEME, ...(curRow?.theme || {}) };
    const { error } = await supabase
      .from("app_settings")
      .upsert(
        {
          id: "global",
          theme: { ...baseTheme, arcadeVipCode: clean },
          updated_at: new Date().toISOString(),
        },
        { onConflict: "id" }
      );
    if (error) throw new Error(error.message);
    return clean;
  },

  async syncMissingLocalRows(rowsToSync = []) {
    if (!isSupabaseConfigured || !Array.isArray(rowsToSync) || rowsToSync.length === 0) {
      return 0;
    }
    const run = async () => {
      const { data: curRow, error: readErr } = await supabase
        .from("app_settings")
        .select("theme")
        .eq("id", "global")
        .maybeSingle();
      if (readErr) return 0;

      const baseTheme = { ...DEFAULT_THEME, ...(curRow?.theme || {}) };
      const modConfig = normalizeModerationConfig(baseTheme.arcadeModeration);
      const prevMap =
        baseTheme.arcadeRows && typeof baseTheme.arcadeRows === "object"
          ? baseTheme.arcadeRows
          : {};

      const nextMap = { ...prevMap };
      let added = 0;
      rowsToSync.forEach((r) => {
        if (!r?.player_id || !r?.game_id || !r?.date_key) return;
        const k = rowKey(r);
        if (nextMap[k]) return;
        const mod = moderateRow(r, modConfig);
        if (mod.action !== "remove" && mod.row) {
          nextMap[k] = mod.row;
          added += 1;
        }
      });
      if (added === 0) return 0;

      const { error: writeErr } = await supabase
        .from("app_settings")
        .upsert(
          {
            id: "global",
            theme: { ...baseTheme, arcadeRows: nextMap },
            updated_at: new Date().toISOString(),
          },
          { onConflict: "id" }
        );
      if (writeErr) return 0;
      return added;
    };
    scoreWriteChain = scoreWriteChain.then(run, run);
    return scoreWriteChain;
  },

  async saveScore(profile, gameId, dateKey, result) {
    if (!profile?.isCrew) {
      const check = validateUsername(profile?.nickname);
      if (!check.ok) {
        throw new Error(check.reason || "Nickname is not allowed.");
      }
    }

    const row = {
      player_id: profile.playerId,
      nickname: profile.nickname,
      club: profile.club || "",
      is_crew: Boolean(profile.isCrew),
      is_supporter: Boolean(profile.isSupporter && !profile.isCrew),
      game_id: gameId,
      date_key: dateKey,
      won: Boolean(result.won),
      score: Number(result.score) || 0,
      summary: String(result.summary || ""),
      detail: compactDetail(result),
      updated_at: new Date().toISOString(),
    };

    const nextMyRows = mergeArcadeRows([row], readMyLocalRows());
    writeMyLocalRows(nextMyRows);
    const mergedLocal = mergeArcadeRows([row], readLocalRows());
    writeLocalRows(mergedLocal);

    if (!isSupabaseConfigured) {
      return { row, tableReady: true };
    }

    const performWrite = async () => {
      const myRowsForPlayer = readMyLocalRows().filter(
        (r) => r.player_id === profile.playerId
      );
      const targetKey = rowKey(row);
      const MAX_ATTEMPTS = 3;

      for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt += 1) {
        const { data: curRow, error: readErr } = await supabase
          .from("app_settings")
          .select("theme")
          .eq("id", "global")
          .maybeSingle();

        if (readErr) {
          throw new Error(readErr.message);
        }

        const baseTheme = { ...DEFAULT_THEME, ...(curRow?.theme || {}) };
        const modConfig = normalizeModerationConfig(baseTheme.arcadeModeration);
        if (!profile?.isCrew) {
          if (modConfig.bannedPlayerIds.includes(profile.playerId)) {
            throw new Error("This account has been removed from public leaderboards.");
          }
          const cloudCheck = validateUsername(
            profile.nickname,
            modConfig.extraBlockedWords
          );
          if (!cloudCheck.ok) {
            throw new Error(cloudCheck.reason || "Nickname is not allowed.");
          }
        }

        const prevMap =
          baseTheme.arcadeRows && typeof baseTheme.arcadeRows === "object"
            ? baseTheme.arcadeRows
            : {};

        // Self-heal: remove severe/banned rows and rename mild flagged rows to Footy Alter Egos
        const nextMap = {};
        Object.entries(prevMap).forEach(([k, r]) => {
          const res = moderateRow(r, modConfig);
          if (res.action !== "remove" && res.row) {
            nextMap[k] = res.row;
          }
        });
        // Also restore any of this player's own local rows that were dropped by earlier concurrent writes
        myRowsForPlayer.forEach((mr) => {
          const mk = rowKey(mr);
          if (!nextMap[mk]) nextMap[mk] = mr;
        });
        nextMap[targetKey] = row;

        const { error: writeErr } = await supabase
          .from("app_settings")
          .upsert(
            {
              id: "global",
              theme: {
                ...baseTheme,
                arcadeRows: nextMap,
              },
              updated_at: new Date().toISOString(),
            },
            { onConflict: "id" }
          );

        if (writeErr) {
          throw new Error(writeErr.message);
        }

        // Verify our row wasn't clobbered by a concurrent writer from another player
        await new Promise((res) =>
          setTimeout(res, 280 + Math.floor(Math.random() * 260))
        );
        const { data: verifyRow } = await supabase
          .from("app_settings")
          .select("theme")
          .eq("id", "global")
          .maybeSingle();
        if (verifyRow?.theme?.arcadeRows?.[targetKey]) {
          break;
        }
      }
      // Non-blocking Stage 4 progression pack sync hook (strictly gated server-side
      // to allowlisted test users; returns silent no-op for live players).
      if (typeof fetch === "function" && profile?.playerId) {
        try {
          fetch("/api/cards/progression/sync-packs", {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              "x-arcade-player-id": profile.playerId,
              ...(profile.nickname
                ? { "x-arcade-player-nickname": String(profile.nickname).trim() }
                : {}),
            },
            body: JSON.stringify({
              playerId: profile.playerId,
              dateKey,
              initializeBaseline: true,
            }),
          }).catch(() => {});
        } catch {
          // ignore network/environment errors so score saves are never interrupted
        }
      }

      return { row, tableReady: true };
    };

    const nextTask = scoreWriteChain.then(performWrite, performWrite);
    scoreWriteChain = nextTask.catch(() => {});
    return nextTask;
  },

  async updatePlayerProfileMeta(profile) {
    if (!profile?.isCrew) {
      const check = validateUsername(profile?.nickname);
      if (!check.ok) {
        throw new Error(check.reason || "Nickname is not allowed.");
      }
    }
    const isSup = Boolean(profile.isSupporter && !profile.isCrew);
    const updateMeta = (arr) =>
      arr.map((r) =>
        r.player_id === profile.playerId
          ? {
              ...r,
              nickname: profile.nickname,
              club: profile.club || "",
              is_supporter: isSup || Boolean(r.is_supporter),
            }
          : r
      );
    writeMyLocalRows(updateMeta(readMyLocalRows()));
    writeLocalRows(updateMeta(readLocalRows()));

    if (!isSupabaseConfigured) return;

    const { data: curRow } = await supabase
      .from("app_settings")
      .select("theme")
      .eq("id", "global")
      .maybeSingle();

    const baseTheme = { ...DEFAULT_THEME, ...(curRow?.theme || {}) };
    const modConfig = normalizeModerationConfig(baseTheme.arcadeModeration);
    if (!profile?.isCrew) {
      const cloudCheck = validateUsername(
        profile.nickname,
        modConfig.extraBlockedWords
      );
      if (!cloudCheck.ok) {
        throw new Error(cloudCheck.reason || "Nickname is not allowed.");
      }
    }
    const prevMap =
      baseTheme.arcadeRows && typeof baseTheme.arcadeRows === "object"
        ? baseTheme.arcadeRows
        : null;
    if (!prevMap) return;

    let changed = false;
    const nextMap = { ...prevMap };
    Object.entries(nextMap).forEach(([k, r]) => {
      if (r?.player_id === profile.playerId) {
        nextMap[k] = {
          ...r,
          nickname: profile.nickname,
          club: profile.club || "",
          is_supporter: isSup || Boolean(r.is_supporter),
        };
        changed = true;
      }
    });
    if (!changed) return;

    await supabase
      .from("app_settings")
      .upsert(
        {
          id: "global",
          theme: { ...baseTheme, arcadeRows: nextMap },
          updated_at: new Date().toISOString(),
        },
        { onConflict: "id" }
      );
  },

  async purgeOffensiveRows() {
    const defaultMod = normalizeModerationConfig(null);
    // Clean local cache first
    const localBefore = readLocalRows();
    const localClean = sanitizeRowsWithModConfig(localBefore, defaultMod);
    writeLocalRows(localClean);

    if (!isSupabaseConfigured) {
      return {
        removedCount: localBefore.length - localClean.length,
        renamedCount: 0,
        removedNames: [],
        renamedNames: [],
      };
    }

    const { data: curRow, error: readErr } = await supabase
      .from("app_settings")
      .select("theme")
      .eq("id", "global")
      .maybeSingle();

    if (readErr) throw new Error(readErr.message);

    const baseTheme = { ...DEFAULT_THEME, ...(curRow?.theme || {}) };
    const modConfig = normalizeModerationConfig(baseTheme.arcadeModeration);
    const prevMap =
      baseTheme.arcadeRows && typeof baseTheme.arcadeRows === "object"
        ? baseTheme.arcadeRows
        : {};

    const nextMap = {};
    const removedNameSet = new Set();
    const renamedNameSet = new Set();
    let removedCount = 0;
    let renamedCount = 0;

    Object.entries(prevMap).forEach(([k, r]) => {
      const res = moderateRow(r, modConfig);
      if (res.action === "remove") {
        removedCount += 1;
        if (r?.nickname) removedNameSet.add(r.nickname);
      } else if (res.action === "rename" && res.row) {
        renamedCount += 1;
        if (r?.nickname) {
          renamedNameSet.add(`${r.nickname} → ${res.row.nickname}`);
        }
        nextMap[k] = res.row;
      } else if (res.row) {
        nextMap[k] = res.row;
      }
    });

    if (removedCount > 0 || renamedCount > 0) {
      const { error: writeErr } = await supabase
        .from("app_settings")
        .upsert(
          {
            id: "global",
            theme: { ...baseTheme, arcadeRows: nextMap },
            updated_at: new Date().toISOString(),
          },
          { onConflict: "id" }
        );
      if (writeErr) throw new Error(writeErr.message);
      writeLocalRows(unpackArcadeRowsMap(nextMap));
    }

    return {
      removedCount,
      renamedCount,
      removedNames: Array.from(removedNameSet),
      renamedNames: Array.from(renamedNameSet),
    };
  },

  async removePlayerFromLeaderboard(playerId, banPlayer = true) {
    if (!playerId) return { removedCount: 0 };
    const localClean = readLocalRows().filter((r) => r?.player_id !== playerId);
    writeLocalRows(localClean);

    if (!isSupabaseConfigured) return { removedCount: 1 };

    const { data: curRow, error: readErr } = await supabase
      .from("app_settings")
      .select("theme")
      .eq("id", "global")
      .maybeSingle();

    if (readErr) throw new Error(readErr.message);

    const baseTheme = { ...DEFAULT_THEME, ...(curRow?.theme || {}) };
    const modConfig = normalizeModerationConfig(baseTheme.arcadeModeration);
    const prevMap =
      baseTheme.arcadeRows && typeof baseTheme.arcadeRows === "object"
        ? baseTheme.arcadeRows
        : {};

    const nextMap = {};
    let removedCount = 0;
    Object.entries(prevMap).forEach(([k, r]) => {
      if (r?.player_id === playerId) {
        removedCount += 1;
      } else {
        nextMap[k] = r;
      }
    });

    const nextBanned = banPlayer
      ? Array.from(new Set([...modConfig.bannedPlayerIds, playerId]))
      : modConfig.bannedPlayerIds;

    const nextMod = {
      ...modConfig,
      bannedPlayerIds: nextBanned,
    };

    const { error: writeErr } = await supabase
      .from("app_settings")
      .upsert(
        {
          id: "global",
          theme: {
            ...baseTheme,
            arcadeRows: nextMap,
            arcadeModeration: nextMod,
          },
          updated_at: new Date().toISOString(),
        },
        { onConflict: "id" }
      );
    if (writeErr) throw new Error(writeErr.message);
    writeLocalRows(unpackArcadeRowsMap(nextMap));
    return { removedCount, moderationConfig: nextMod };
  },

  async saveModerationConfig({ extraBlockedWords, bannedPlayerIds }) {
    const nextMod = normalizeModerationConfig({
      extraBlockedWords,
      bannedPlayerIds,
    });
    if (!isSupabaseConfigured) {
      return { moderationConfig: nextMod, removedCount: 0, renamedCount: 0 };
    }

    const { data: curRow, error: readErr } = await supabase
      .from("app_settings")
      .select("theme")
      .eq("id", "global")
      .maybeSingle();

    if (readErr) throw new Error(readErr.message);

    const baseTheme = { ...DEFAULT_THEME, ...(curRow?.theme || {}) };
    const prevMap =
      baseTheme.arcadeRows && typeof baseTheme.arcadeRows === "object"
        ? baseTheme.arcadeRows
        : {};

    // Re-moderate all existing rows against the updated blocklist
    const nextMap = {};
    let removedCount = 0;
    let renamedCount = 0;
    Object.entries(prevMap).forEach(([k, r]) => {
      const res = moderateRow(r, nextMod);
      if (res.action === "remove") {
        removedCount += 1;
      } else if (res.action === "rename" && res.row) {
        renamedCount += 1;
        nextMap[k] = res.row;
      } else if (res.row) {
        nextMap[k] = res.row;
      }
    });

    const { error: writeErr } = await supabase
      .from("app_settings")
      .upsert(
        {
          id: "global",
          theme: {
            ...baseTheme,
            arcadeRows: nextMap,
            arcadeModeration: nextMod,
          },
          updated_at: new Date().toISOString(),
        },
        { onConflict: "id" }
      );
    if (writeErr) throw new Error(writeErr.message);
    writeLocalRows(unpackArcadeRowsMap(nextMap));
    return { moderationConfig: nextMod, removedCount, renamedCount };
  },

  async submitFeedback({
    type = "bug",
    gameId = "general",
    message = "",
    nickname = "Anonymous",
    playerId = "",
    dateKey = "",
    device = "",
  }) {
    const cleanMsg = String(message || "").trim().slice(0, 600);
    if (cleanMsg.length < 5) {
      throw new Error("Please include a short description.");
    }
    const entry = {
      id: `fb_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`,
      type: ["bug", "stat", "idea"].includes(type) ? type : "bug",
      gameId: String(gameId || "general").slice(0, 32),
      message: cleanMsg,
      nickname: String(nickname || "Anonymous").trim().slice(0, 32),
      playerId: String(playerId || "").slice(0, 64),
      dateKey: String(dateKey || "").slice(0, 12),
      device: String(device || "").slice(0, 20),
      status: "open",
      ts: new Date().toISOString(),
    };
    if (!isSupabaseConfigured) {
      return { entry, feedback: [entry] };
    }
    const { data: curRow, error: readErr } = await supabase
      .from("app_settings")
      .select("theme")
      .eq("id", "global")
      .maybeSingle();
    if (readErr) throw new Error(readErr.message);

    const baseTheme = { ...DEFAULT_THEME, ...(curRow?.theme || {}) };
    const prev = Array.isArray(baseTheme.arcadeFeedback)
      ? baseTheme.arcadeFeedback
      : [];
    const next = [entry, ...prev].slice(0, 200);

    const { error: writeErr } = await supabase
      .from("app_settings")
      .upsert(
        {
          id: "global",
          theme: { ...baseTheme, arcadeFeedback: next },
          updated_at: new Date().toISOString(),
        },
        { onConflict: "id" }
      );
    if (writeErr) throw new Error(writeErr.message);
    return { entry, feedback: next };
  },

  async updateFeedbackStatus(id, status = "resolved") {
    if (!isSupabaseConfigured || !id) return [];
    const { data: curRow, error: readErr } = await supabase
      .from("app_settings")
      .select("theme")
      .eq("id", "global")
      .maybeSingle();
    if (readErr) throw new Error(readErr.message);
    const baseTheme = { ...DEFAULT_THEME, ...(curRow?.theme || {}) };
    const prev = Array.isArray(baseTheme.arcadeFeedback)
      ? baseTheme.arcadeFeedback
      : [];
    const next = prev.map((f) =>
      f.id === id ? { ...f, status: status === "resolved" ? "resolved" : "open" } : f
    );
    const { error: writeErr } = await supabase
      .from("app_settings")
      .upsert(
        {
          id: "global",
          theme: { ...baseTheme, arcadeFeedback: next },
          updated_at: new Date().toISOString(),
        },
        { onConflict: "id" }
      );
    if (writeErr) throw new Error(writeErr.message);
    return next;
  },

  async deleteFeedback(id) {
    if (!isSupabaseConfigured || !id) return [];
    const { data: curRow, error: readErr } = await supabase
      .from("app_settings")
      .select("theme")
      .eq("id", "global")
      .maybeSingle();
    if (readErr) throw new Error(readErr.message);
    const baseTheme = { ...DEFAULT_THEME, ...(curRow?.theme || {}) };
    const prev = Array.isArray(baseTheme.arcadeFeedback)
      ? baseTheme.arcadeFeedback
      : [];
    const next = prev.filter((f) => f.id !== id);
    const { error: writeErr } = await supabase
      .from("app_settings")
      .upsert(
        {
          id: "global",
          theme: { ...baseTheme, arcadeFeedback: next },
          updated_at: new Date().toISOString(),
        },
        { onConflict: "id" }
      );
    if (writeErr) throw new Error(writeErr.message);
    return next;
  },

  /**
   * Unifies a public Arcade profile (e.g. pub:...) with a Brownlow Crew seat
   * (e.g. crew:Gunners), merging all scores from both IDs (plus any legacy
   * arcadeScores and any duplicate pub: rows with the exact same nickname)
   * under crew:<seat> so the player has one unified identity across both sites.
   */
  async linkCrewAccount(publicProfile, crewSeat = "Gunners") {
    const seat = String(crewSeat || "Gunners").trim();
    const targetId = `crew:${seat}`;
    const oldId = publicProfile?.playerId || "";
    const seatLow = seat.toLowerCase();

    const unifiedProfile = savePublicArcadeProfile({
      playerId: targetId,
      nickname: seat,
      club: publicProfile?.club || "",
      darkMode: Boolean(publicProfile?.darkMode),
      isSupporter: true,
      isCrew: true,
    });
    saveVaultAccess({
      unlocked: true,
      method: "crew",
      label: `${seat} (Crew)`,
    });

    const migrateRow = (r) => ({
      ...r,
      player_id: targetId,
      nickname: seat,
      club: publicProfile?.club || r.club || "",
      is_crew: true,
      is_supporter: true,
    });

    const matchesGunners = (r) => {
      if (!r?.player_id) return false;
      if (r.player_id === targetId) return true;
      if (oldId && r.player_id === oldId) return true;
      if (
        String(r.player_id).startsWith("pub:") &&
        String(r.nickname || "").trim().toLowerCase() === seatLow
      ) {
        return true;
      }
      return false;
    };

    // Update local own rows immediately
    const myLocalMigrated = [];
    const seenLocal = new Map();
    [...readMyLocalRows(), ...readLocalRows()].forEach((r) => {
      if (!matchesGunners(r)) return;
      const m = migrateRow(r);
      const k = rowKey(m);
      const prev = seenLocal.get(k);
      if (!prev || (Number(m.score) || 0) >= (Number(prev.score) || 0)) {
        seenLocal.set(k, m);
      }
    });
    seenLocal.forEach((v) => myLocalMigrated.push(v));
    writeMyLocalRows(myLocalMigrated);

    if (!isSupabaseConfigured) {
      const nextLocal = mergeArcadeRows(
        myLocalMigrated,
        readLocalRows().filter((r) => !matchesGunners(r))
      );
      writeLocalRows(nextLocal);
      return {
        profile: unifiedProfile,
        rows: nextLocal,
        mergedCount: myLocalMigrated.length,
      };
    }

    const { data: curRow, error: readErr } = await supabase
      .from("app_settings")
      .select("theme")
      .eq("id", "global")
      .maybeSingle();
    if (readErr) throw new Error(readErr.message);

    const baseTheme = { ...DEFAULT_THEME, ...(curRow?.theme || {}) };
    const prevMap =
      baseTheme.arcadeRows && typeof baseTheme.arcadeRows === "object"
        ? baseTheme.arcadeRows
        : {};
    const legacyRows = flattenLegacyArcadeScores(baseTheme.arcadeScores);

    const nextMap = {};
    let mergedCount = 0;

    // 1. Copy all non-matching players untouched; collect matching rows into targetId
    const targetBest = new Map();
    Object.values(prevMap).forEach((r) => {
      if (!r?.player_id || !r?.game_id || !r?.date_key) return;
      if (matchesGunners(r)) {
        const m = migrateRow(r);
        const k = rowKey(m);
        const prev = targetBest.get(k);
        if (!prev || (Number(m.score) || 0) >= (Number(prev.score) || 0)) {
          targetBest.set(k, m);
        }
      } else {
        nextMap[rowKey(r)] = r;
      }
    });

    // 2. Also include any legacy Brownlow crew:Gunners rows & local rows
    [...legacyRows.filter(matchesGunners), ...myLocalMigrated].forEach((r) => {
      const m = migrateRow(r);
      const k = rowKey(m);
      const prev = targetBest.get(k);
      if (!prev || (Number(m.score) || 0) >= (Number(prev.score) || 0)) {
        targetBest.set(k, m);
      }
    });

    targetBest.forEach((v, k) => {
      nextMap[k] = v;
      mergedCount += 1;
    });

    const { error: writeErr } = await supabase
      .from("app_settings")
      .upsert(
        {
          id: "global",
          theme: { ...baseTheme, arcadeRows: nextMap },
          updated_at: new Date().toISOString(),
        },
        { onConflict: "id" }
      );
    if (writeErr) throw new Error(writeErr.message);

    const allRows = unpackArcadeRowsMap(nextMap);
    writeMyLocalRows(Array.from(targetBest.values()));
    writeLocalRows(allRows);

    return {
      profile: unifiedProfile,
      rows: allRows,
      mergedCount,
    };
  },

  subscribeScores(onChange) {
    if (!isSupabaseConfigured) return () => {};
    const channel = supabase
      .channel("afl-arcade-settings-live")
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "app_settings",
          filter: "id=eq.global",
        },
        () => onChange?.()
      )
      .subscribe();
    return () => {
      supabase.removeChannel(channel);
    };
  },
};
