import { CONFIG, DEFAULT_THEME } from "../data/config";
import {
  readFavoriteGames,
  readFavoriteGamesUpdatedAt,
  saveFavoriteGames,
} from "./arcadeEngine";
import {
  getArcadeShareUrl,
  hashSupporterEmail,
  maskEmail,
  mergeArcadeRows,
  readArchiveResults,
  readVaultAccess,
  savePublicArcadeProfile,
  saveVaultAccess,
} from "./arcadeService";
import { isSupabaseConfigured, supabase } from "./supabaseClient";
import { validateUsername } from "./usernameModeration";

const SYNC_META_KEY = `${CONFIG.LOCAL_STORAGE_KEY}_arcade_sync_v1`;
const ARCHIVE_RESULTS_KEY = `${CONFIG.LOCAL_STORAGE_KEY}_arcade_archive_v1`;
const LOCAL_SCORES_KEY = `${CONFIG.LOCAL_STORAGE_KEY}_arcade_rows_v1`;
const CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

function normalizeCode(code) {
  return String(code || "")
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, "");
}

function formatCode(raw) {
  const clean = normalizeCode(raw);
  const body = clean.startsWith("FD") ? clean.slice(2) : clean;
  if (body.length < 8) return clean;
  return `FD-${body.slice(0, 4)}-${body.slice(4, 8)}`;
}

function generateRecoveryCode() {
  const bytes = new Uint8Array(8);
  if (typeof crypto !== "undefined" && crypto.getRandomValues) {
    crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < 8; i += 1) {
      bytes[i] = Math.floor(Math.random() * 256);
    }
  }
  let chars = "";
  for (let i = 0; i < 8; i += 1) {
    chars += CODE_ALPHABET[bytes[i] % CODE_ALPHABET.length];
  }
  return `FD-${chars.slice(0, 4)}-${chars.slice(4, 8)}`;
}

async function sha256(text) {
  const val = String(text || "");
  if (typeof crypto !== "undefined" && crypto.subtle) {
    const buf = new TextEncoder().encode(val);
    const digest = await crypto.subtle.digest("SHA-256", buf);
    return Array.from(new Uint8Array(digest))
      .map((b) => b.toString(16).padStart(2, "0"))
      .join("");
  }
  // Deterministic fallback hash for non-subtle environments
  let h = 2166136261;
  for (let i = 0; i < val.length; i += 1) {
    h ^= val.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return `fnv:${(h >>> 0).toString(16)}`;
}

async function hashRecoveryCode(code) {
  const norm = normalizeCode(code);
  if (!norm) return "";
  return sha256(`fda-code-v1|${norm}`);
}

async function hashPin(pin) {
  const clean = String(pin || "").trim();
  if (!/^\d{4}$/.test(clean)) return "";
  return sha256(`fda-pin-v1|${clean}`);
}

export function readLocalSyncMeta() {
  try {
    const raw = JSON.parse(localStorage.getItem(SYNC_META_KEY) || "null");
    if (raw && typeof raw === "object") {
      return {
        playerId: String(raw.playerId || ""),
        recoveryCode: raw.recoveryCode ? formatCode(raw.recoveryCode) : "",
        hasPin: Boolean(raw.hasPin),
        maskedEmail: String(raw.maskedEmail || ""),
        syncedAt: String(raw.syncedAt || ""),
      };
    }
  } catch {
    // ignore
  }
  return {
    playerId: "",
    recoveryCode: "",
    hasPin: false,
    maskedEmail: "",
    syncedAt: "",
  };
}

export function saveLocalSyncMeta(next) {
  const prev = readLocalSyncMeta();
  const merged = { ...prev, ...next };
  try {
    localStorage.setItem(SYNC_META_KEY, JSON.stringify(merged));
  } catch {
    // ignore
  }
  return merged;
}

export function ensureLocalRecoveryCode(playerId = "") {
  const cur = readLocalSyncMeta();
  if (
    cur.recoveryCode &&
    normalizeCode(cur.recoveryCode).length >= 10 &&
    (!cur.playerId || !playerId || cur.playerId === playerId)
  ) {
    if (playerId && cur.playerId !== playerId) {
      saveLocalSyncMeta({ playerId });
    }
    return cur.recoveryCode;
  }
  const fresh = generateRecoveryCode();
  saveLocalSyncMeta({
    playerId: playerId || cur.playerId,
    recoveryCode: fresh,
  });
  return fresh;
}

export function buildSyncLink(recoveryCode) {
  const base = getArcadeShareUrl().replace(/\/+$/, "");
  if (!recoveryCode) return base;
  return `${base}/?sync=${encodeURIComponent(recoveryCode)}`;
}

export function readSyncTokenFromUrl(search = window.location.search) {
  const p = new URLSearchParams(search);
  const raw = (p.get("sync") || "").trim();
  if (!raw) return "";
  const norm = normalizeCode(raw);
  return norm.length >= 8 ? formatCode(norm) : "";
}

function mergeArchiveMaps(mapA = {}, mapB = {}) {
  const out = { ...(mapA || {}) };
  Object.entries(mapB || {}).forEach(([k, val]) => {
    if (!val || typeof val !== "object") return;
    const prev = out[k];
    if (!prev || (Number(val.score) || 0) >= (Number(prev.score) || 0)) {
      out[k] = {
        won: Boolean(val.won),
        score: Number(val.score) || 0,
        summary: String(val.summary || ""),
        share: String(val.share || prev?.share || ""),
        ts: String(val.ts || prev?.ts || new Date().toISOString()),
      };
    }
  });
  return out;
}

function writeArchiveMap(map) {
  try {
    localStorage.setItem(ARCHIVE_RESULTS_KEY, JSON.stringify(map || {}));
  } catch {
    // ignore
  }
}

function readLocalScoreRows() {
  try {
    const raw = JSON.parse(localStorage.getItem(LOCAL_SCORES_KEY) || "[]");
    return Array.isArray(raw) ? raw : [];
  } catch {
    return [];
  }
}

function writeLocalScoreRows(rows) {
  try {
    localStorage.setItem(LOCAL_SCORES_KEY, JSON.stringify(rows || []));
  } catch {
    // ignore
  }
}

function rowKey(r) {
  return `${r.player_id}|${r.game_id}|${r.date_key}`;
}

/**
 * Saves/updates the current player's cross-device cloud account snapshot
 * (including recovery code hash, optional 4-digit PIN, optional email,
 * Archive Pass status, favourites, and archive results).
 */
export async function syncCloudAccount(
  profile,
  { pin = "", email = "", clearEmail = false } = {}
) {
  if (!profile?.playerId || profile.isCrew) {
    return {
      ok: false,
      error: "Create a nickname first before enabling device sync.",
    };
  }

  const nickCheck = validateUsername(profile.nickname);
  if (!nickCheck.ok) {
    return {
      ok: false,
      error: nickCheck.reason || "Pick a clean nickname first.",
    };
  }

  const cleanPin = String(pin || "").trim();
  if (cleanPin && !/^\d{4}$/.test(cleanPin)) {
    return { ok: false, error: "PIN must be exactly 4 digits (e.g. 2027)." };
  }

  const cleanEmail = String(email || "").trim().toLowerCase();
  if (cleanEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
    return { ok: false, error: "Enter a valid email address (or leave blank)." };
  }

  const recoveryCode = ensureLocalRecoveryCode(profile.playerId);
  const codeHash = await hashRecoveryCode(recoveryCode);
  const newPinHash = cleanPin ? await hashPin(cleanPin) : "";
  const newEmailHash = cleanEmail ? await hashSupporterEmail(cleanEmail) : "";
  const newMaskedEmail = cleanEmail ? maskEmail(cleanEmail) : "";

  const localVault = readVaultAccess();
  const localFavs = readFavoriteGames();
  const localArchive = readArchiveResults();

  if (!isSupabaseConfigured) {
    const meta = saveLocalSyncMeta({
      playerId: profile.playerId,
      recoveryCode,
      hasPin: Boolean(newPinHash || readLocalSyncMeta().hasPin),
      maskedEmail: clearEmail
        ? ""
        : newMaskedEmail || readLocalSyncMeta().maskedEmail,
      syncedAt: new Date().toISOString(),
    });
    return { ok: true, meta, autoUnlockedVault: false };
  }

  const { data: curRow, error: readErr } = await supabase
    .from("app_settings")
    .select("theme")
    .eq("id", "global")
    .maybeSingle();

  if (readErr) {
    return { ok: false, error: readErr.message };
  }

  const baseTheme = { ...DEFAULT_THEME, ...(curRow?.theme || {}) };
  const accounts =
    baseTheme.arcadeAccounts && typeof baseTheme.arcadeAccounts === "object"
      ? { ...baseTheme.arcadeAccounts }
      : {};
  const supporters =
    baseTheme.arcadeSupporters && typeof baseTheme.arcadeSupporters === "object"
      ? baseTheme.arcadeSupporters
      : {};

  const existing = accounts[profile.playerId] || {};
  const finalPinHash = newPinHash || existing.pinHash || "";
  const finalEmailHash = clearEmail
    ? ""
    : newEmailHash || existing.emailHash || "";
  const finalMaskedEmail = clearEmail
    ? ""
    : newMaskedEmail || existing.maskedEmail || "";
  const nickKey = nickCheck.cleaned.toLowerCase();

  // Prevent Nickname + 4-digit PIN collision with another player sharing the same nickname
  if (finalPinHash) {
    const collision = Object.values(accounts).find(
      (a) =>
        a &&
        a.playerId !== profile.playerId &&
        a.nickKey === nickKey &&
        a.pinHash === finalPinHash
    );
    if (collision) {
      return {
        ok: false,
        error:
          "Another player with this nickname already uses that PIN — pick a different 4-digit PIN.",
      };
    }
  }

  // Prevent duplicate email linking across two separate accounts
  if (finalEmailHash) {
    const emailOwner = Object.values(accounts).find(
      (a) =>
        a &&
        a.playerId !== profile.playerId &&
        a.emailHash === finalEmailHash
    );
    if (emailOwner) {
      return {
        ok: false,
        error:
          "That email is already linked to an account — switch to 'Sign In on This Device' to link & merge it!",
      };
    }
  }

  // Auto-detect Buy Me a Coffee supporter Archive Pass if email matches!
  let autoUnlockedVault = false;
  let mergedVault = localVault.unlocked
    ? localVault
    : existing.vaultAccess?.unlocked
      ? existing.vaultAccess
      : { unlocked: false, method: "", emailHash: "", label: "" };

  if (!mergedVault.unlocked && finalEmailHash && supporters[finalEmailHash]) {
    const sup = supporters[finalEmailHash];
    mergedVault = saveVaultAccess({
      unlocked: true,
      method: "bmc",
      emailHash: finalEmailHash,
      label: sup?.name || finalMaskedEmail || "Supporter",
    });
    autoUnlockedVault = true;
  } else if (mergedVault.unlocked && !localVault.unlocked) {
    saveVaultAccess(mergedVault);
    autoUnlockedVault = true;
  }

  const localFavTs = readFavoriteGamesUpdatedAt();
  const cloudFavTs = String(existing.favoritesUpdatedAt || "").trim();
  let mergedFavs;
  let finalFavTs;
  if (localFavTs && (!cloudFavTs || localFavTs >= cloudFavTs)) {
    // Local favourites are authoritative (preserves both additions and removals)
    mergedFavs = Array.from(new Set(localFavs));
    finalFavTs = localFavTs;
  } else if (cloudFavTs && Array.isArray(existing.favorites)) {
    mergedFavs = Array.from(new Set(existing.favorites));
    finalFavTs = cloudFavTs;
  } else {
    mergedFavs = Array.from(
      new Set([...(existing.favorites || []), ...localFavs])
    );
    finalFavTs = new Date().toISOString();
  }
  saveFavoriteGames(mergedFavs, finalFavTs);

  const mergedArchive = mergeArchiveMaps(existing.archiveResults, localArchive);
  writeArchiveMap(mergedArchive);

  const isSupporter = Boolean(
    profile.isSupporter || existing.isSupporter || mergedVault.unlocked
  );

  const updatedAccount = {
    playerId: profile.playerId,
    nickname: nickCheck.cleaned,
    nickKey,
    club: profile.club || existing.club || "",
    darkMode: Boolean(profile.darkMode),
    isSupporter,
    vaultAccess: mergedVault.unlocked ? mergedVault : null,
    favorites: mergedFavs,
    favoritesUpdatedAt: finalFavTs,
    archiveResults: mergedArchive,
    codeHash: codeHash || existing.codeHash || "",
    pinHash: finalPinHash,
    emailHash: finalEmailHash,
    maskedEmail: finalMaskedEmail,
    updatedAt: new Date().toISOString(),
  };

  accounts[profile.playerId] = updatedAccount;

  const { error: writeErr } = await supabase.from("app_settings").upsert(
    {
      id: "global",
      theme: {
        ...baseTheme,
        arcadeAccounts: accounts,
      },
      updated_at: new Date().toISOString(),
    },
    { onConflict: "id" }
  );

  if (writeErr) {
    return { ok: false, error: writeErr.message };
  }

  const meta = saveLocalSyncMeta({
    playerId: profile.playerId,
    recoveryCode,
    hasPin: Boolean(finalPinHash),
    maskedEmail: finalMaskedEmail,
    syncedAt: updatedAccount.updatedAt,
  });

  return {
    ok: true,
    meta,
    autoUnlockedVault,
    favorites: mergedFavs,
    archiveResults: mergedArchive,
  };
}

/**
 * Authoritatively persists a user's favourite games list (additions AND removals)
 * to Supabase for ALL signed-in accounts, including Brownlow Crew seats (crew:*).
 */
export async function saveCloudFavoriteGames(
  playerId,
  favorites = [],
  updatedAt = new Date().toISOString()
) {
  const pid = String(playerId || "").trim();
  if (!pid || pid === "pub:guest" || !isSupabaseConfigured) {
    return { ok: false };
  }
  const cleanFavs = Array.from(
    new Set((favorites || []).filter((id) => typeof id === "string"))
  );
  const ts = String(updatedAt || new Date().toISOString());

  for (let attempt = 0; attempt < 3; attempt += 1) {
    const { data, error } = await supabase
      .from("app_settings")
      .select("theme, updated_at")
      .eq("id", "global")
      .maybeSingle();
    if (error) return { ok: false, error: error.message };

    const baseTheme =
      data?.theme && typeof data.theme === "object"
        ? data.theme
        : { ...DEFAULT_THEME };
    const accounts = {
      ...(baseTheme.arcadeAccounts && typeof baseTheme.arcadeAccounts === "object"
        ? baseTheme.arcadeAccounts
        : {}),
    };
    const existing =
      accounts[pid] && typeof accounts[pid] === "object" ? accounts[pid] : {};

    accounts[pid] = {
      ...existing,
      playerId: pid,
      favorites: cleanFavs,
      favoritesUpdatedAt: ts,
      updatedAt: ts,
    };

    let q = supabase
      .from("app_settings")
      .update({
        theme: { ...baseTheme, arcadeAccounts: accounts },
        updated_at: new Date().toISOString(),
      })
      .eq("id", "global");
    if (data?.updated_at) {
      q = q.eq("updated_at", data.updated_at);
    }
    const { data: updatedRows, error: writeErr } = await q.select("updated_at");
    if (writeErr) return { ok: false, error: writeErr.message };
    if (Array.isArray(updatedRows) && updatedRows.length > 0) {
      return { ok: true, favorites: cleanFavs, favoritesUpdatedAt: ts };
    }
  }
  return { ok: false };
}

/**
 * Quietly pulls cloud preferences (Archive Pass, favourites, archive results, club)
 * on app startup for any signed-in playerId (including crew:* accounts for favourites).
 */
export async function pullCloudAccountPreferences(profile) {
  if (!profile?.playerId || profile.playerId === "pub:guest" || !isSupabaseConfigured) {
    return null;
  }
  const { data, error } = await supabase
    .from("app_settings")
    .select("theme")
    .eq("id", "global")
    .maybeSingle();
  if (error || !data?.theme?.arcadeAccounts) return null;

  const acct = data.theme.arcadeAccounts[profile.playerId];
  if (!acct) return null;

  // Authoritative timestamp-based favourites sync (preserves both additions & removals)
  if (Array.isArray(acct.favorites)) {
    const localFavTs = readFavoriteGamesUpdatedAt();
    const cloudFavTs = String(acct.favoritesUpdatedAt || "").trim();
    if (!localFavTs || (cloudFavTs && cloudFavTs > localFavTs)) {
      saveFavoriteGames(acct.favorites, cloudFavTs || new Date().toISOString());
    } else if (localFavTs && (!cloudFavTs || localFavTs > cloudFavTs)) {
      saveCloudFavoriteGames(profile.playerId, readFavoriteGames(), localFavTs).catch(
        () => {}
      );
    }
  }

  if (profile.isCrew) {
    return {
      club: profile.club || "",
      nickname: profile.nickname,
      vaultUnlocked: true,
    };
  }

  if (acct.archiveResults && typeof acct.archiveResults === "object") {
    writeArchiveMap(mergeArchiveMaps(readArchiveResults(), acct.archiveResults));
  }
  let vaultUnlockedNow = readVaultAccess().unlocked;
  if (acct.vaultAccess?.unlocked && !vaultUnlockedNow) {
    saveVaultAccess(acct.vaultAccess);
    vaultUnlockedNow = true;
  }
  saveLocalSyncMeta({
    playerId: profile.playerId,
    hasPin: Boolean(acct.pinHash),
    maskedEmail: acct.maskedEmail || "",
    syncedAt: acct.updatedAt || "",
  });

  return {
    club: acct.club || profile.club || "",
    nickname: acct.nickname || profile.nickname,
    isSupporter: Boolean(acct.isSupporter || vaultUnlockedNow),
    vaultUnlocked: vaultUnlockedNow,
  };
}

/**
 * Links this device to an existing cloud account using EITHER:
 * - Method 1: Recovery Code / 1-Tap Sync Link (`mode: "code"`, `recoveryCode`)
 * - Method 2: Nickname OR Email + 4-Digit PIN (`mode: "credentials"`, `identifier`, `pin`)
 * Automatically merges any games played on this device before linking!
 */
export async function linkAccountAndMerge({
  mode = "credentials",
  identifier = "",
  pin = "",
  recoveryCode = "",
  currentProfile = null,
} = {}) {
  if (!isSupabaseConfigured) {
    return {
      ok: false,
      error: "Cloud sync requires a live connection.",
    };
  }

  let targetCodeHash = "";
  let targetPinHash = "";
  let targetEmailHash = "";
  let targetNickKey = "";

  if (mode === "code") {
    const norm = normalizeCode(recoveryCode);
    if (norm.length < 8) {
      return {
        ok: false,
        error: "Enter a valid sync code (e.g. FD-7K4M-9P2X).",
      };
    }
    targetCodeHash = await hashRecoveryCode(norm);
  } else {
    const cleanId = String(identifier || "").trim();
    const cleanPin = String(pin || "").trim();
    if (!cleanId) {
      return { ok: false, error: "Enter your Nickname or Email." };
    }
    if (!/^\d{4}$/.test(cleanPin)) {
      return { ok: false, error: "Enter your 4-digit PIN." };
    }
    targetPinHash = await hashPin(cleanPin);
    if (cleanId.includes("@")) {
      targetEmailHash = await hashSupporterEmail(cleanId);
    } else {
      targetNickKey = cleanId.toLowerCase();
    }
  }

  const { data: curRow, error: readErr } = await supabase
    .from("app_settings")
    .select("theme")
    .eq("id", "global")
    .maybeSingle();

  if (readErr) {
    return { ok: false, error: readErr.message };
  }

  const baseTheme = { ...DEFAULT_THEME, ...(curRow?.theme || {}) };
  const accounts =
    baseTheme.arcadeAccounts && typeof baseTheme.arcadeAccounts === "object"
      ? { ...baseTheme.arcadeAccounts }
      : {};

  let matched = null;
  if (mode === "code") {
    matched = Object.values(accounts).find(
      (a) => a && a.codeHash && a.codeHash === targetCodeHash
    );
    if (!matched) {
      return {
        ok: false,
        error:
          "Sync code not found. Open Profile → Sync Devices on your other device first to activate its code.",
      };
    }
  } else if (targetEmailHash) {
    matched = Object.values(accounts).find(
      (a) =>
        a &&
        a.emailHash === targetEmailHash &&
        a.pinHash &&
        a.pinHash === targetPinHash
    );
    if (!matched) {
      return {
        ok: false,
        error: "No account matched that Email + 4-digit PIN.",
      };
    }
  } else {
    matched = Object.values(accounts).find(
      (a) =>
        a &&
        a.nickKey === targetNickKey &&
        a.pinHash &&
        a.pinHash === targetPinHash
    );
    if (!matched) {
      return {
        ok: false,
        error:
          "No account matched that Nickname + 4-digit PIN. Set a PIN on your original device first, or use its Sync Code.",
      };
    }
  }

  const targetPid = matched.playerId;
  const oldPid =
    currentProfile?.playerId &&
    !currentProfile.isCrew &&
    currentProfile.playerId !== "pub:guest" &&
    currentProfile.playerId !== targetPid
      ? currentProfile.playerId
      : "";

  // Merge score history from this device's temporary playerId into targetPid!
  const prevRowsMap =
    baseTheme.arcadeRows && typeof baseTheme.arcadeRows === "object"
      ? { ...baseTheme.arcadeRows }
      : {};

  const localRows = readLocalScoreRows();
  let mergedScoreCount = 0;

  // Fold any local rows into a working map first
  localRows.forEach((r) => {
    if (!r?.player_id || !r?.game_id || !r?.date_key) return;
    const k = rowKey(r);
    const existing = prevRowsMap[k];
    if (!existing || (Number(r.score) || 0) > (Number(existing.score) || 0)) {
      prevRowsMap[k] = r;
    }
  });

  if (oldPid) {
    Object.keys(prevRowsMap).forEach((k) => {
      const r = prevRowsMap[k];
      if (!r || r.player_id !== oldPid) return;
      delete prevRowsMap[k];

      const reassigned = {
        ...r,
        player_id: targetPid,
        nickname: matched.nickname,
        club: matched.club || r.club || "",
        is_supporter: Boolean(matched.isSupporter || r.is_supporter),
        updated_at: new Date().toISOString(),
      };
      const targetKey = rowKey(reassigned);
      const existingTarget = prevRowsMap[targetKey];
      if (
        !existingTarget ||
        (Number(reassigned.score) || 0) > (Number(existingTarget.score) || 0)
      ) {
        prevRowsMap[targetKey] = reassigned;
        mergedScoreCount += 1;
      }
    });

    if (accounts[oldPid]) {
      delete accounts[oldPid];
    }
  }

  // Merge favourites, archive results, and Archive Pass unlock across both devices
  const mergedFavs = Array.from(
    new Set([...(matched.favorites || []), ...readFavoriteGames()])
  );
  saveFavoriteGames(mergedFavs);

  const mergedArchive = mergeArchiveMaps(
    matched.archiveResults,
    readArchiveResults()
  );
  writeArchiveMap(mergedArchive);

  const localVault = readVaultAccess();
  let finalVault = matched.vaultAccess?.unlocked
    ? matched.vaultAccess
    : localVault.unlocked
      ? localVault
      : null;

  if (finalVault?.unlocked) {
    saveVaultAccess(finalVault);
  }

  const isSupporter = Boolean(
    matched.isSupporter || currentProfile?.isSupporter || finalVault?.unlocked
  );

  // If linked via code, preserve that exact recovery code locally; otherwise mint/keep a code
  const nextLocalCode =
    mode === "code"
      ? formatCode(recoveryCode)
      : ensureLocalRecoveryCode(targetPid);
  const nextCodeHash =
    mode === "code"
      ? matched.codeHash
      : matched.codeHash || (await hashRecoveryCode(nextLocalCode));

  accounts[targetPid] = {
    ...matched,
    isSupporter,
    vaultAccess: finalVault,
    favorites: mergedFavs,
    archiveResults: mergedArchive,
    codeHash: nextCodeHash,
    updatedAt: new Date().toISOString(),
  };

  // Ensure all targetPid rows carry latest supporter/club/nickname metadata
  Object.keys(prevRowsMap).forEach((k) => {
    const r = prevRowsMap[k];
    if (r?.player_id === targetPid) {
      prevRowsMap[k] = {
        ...r,
        nickname: matched.nickname,
        club: matched.club || r.club || "",
        is_supporter: isSupporter || Boolean(r.is_supporter),
      };
    }
  });

  const { error: writeErr } = await supabase.from("app_settings").upsert(
    {
      id: "global",
      theme: {
        ...baseTheme,
        arcadeRows: prevRowsMap,
        arcadeAccounts: accounts,
      },
      updated_at: new Date().toISOString(),
    },
    { onConflict: "id" }
  );

  if (writeErr) {
    return { ok: false, error: writeErr.message };
  }

  const savedProfile = savePublicArcadeProfile({
    playerId: targetPid,
    nickname: matched.nickname,
    club: matched.club || currentProfile?.club || "",
    darkMode:
      currentProfile?.darkMode !== undefined
        ? Boolean(currentProfile.darkMode)
        : Boolean(matched.darkMode),
    isSupporter,
  });

  const finalRows = mergeArcadeRows(Object.values(prevRowsMap), []);
  writeLocalScoreRows(finalRows);

  saveLocalSyncMeta({
    playerId: targetPid,
    recoveryCode: mode === "code" ? formatCode(recoveryCode) : "",
    hasPin: Boolean(matched.pinHash),
    maskedEmail: matched.maskedEmail || "",
    syncedAt: new Date().toISOString(),
  });

  return {
    ok: true,
    profile: savedProfile,
    rows: finalRows,
    mergedScoreCount,
    vaultUnlocked: Boolean(finalVault?.unlocked || isSupporter),
  };
}
