import { CONFIG, DEFAULT_THEME } from "../data/config";
import { isSupabaseConfigured, supabase } from "./supabaseClient";

const PUBLIC_PROFILE_KEY = `${CONFIG.LOCAL_STORAGE_KEY}_public_arcade_profile_v1`;
const LOCAL_SCORES_KEY = `${CONFIG.LOCAL_STORAGE_KEY}_arcade_rows_v1`;
export const DEFAULT_CREW_PIN = "1993";
const CREW_PIN_STORAGE_KEY = `${CONFIG.LOCAL_STORAGE_KEY}_crew_pin_verified`;

export const PUBLIC_ARCADE_URL = (
  import.meta.env.VITE_ARCADE_URL || "https://afl-daily-arcade.vercel.app"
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
      return {
        playerId: String(raw.playerId),
        nickname: String(raw.nickname).trim(),
        club: raw.club && CONFIG.CLUBS[raw.club] ? raw.club : "",
        darkMode: Boolean(raw.darkMode),
        isCrew: false,
      };
    }
  } catch {
    // ignore
  }
  return null;
}

export function savePublicArcadeProfile({ playerId, nickname, club = "", darkMode = false }) {
  const clean = {
    playerId: playerId || generatePublicId(),
    nickname: String(nickname || "Footy Fan").trim().slice(0, 20) || "Footy Fan",
    club: club && CONFIG.CLUBS[club] ? club : "",
    darkMode: Boolean(darkMode),
    isCrew: false,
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
  if (typeof result.guesses === "number") out.guesses = result.guesses;
  if (typeof result.found === "number") out.found = result.found;
  if (typeof result.correct === "number") out.correct = result.correct;
  if (typeof result.hops === "number") out.hops = result.hops;
  if (typeof result.total === "number") out.total = result.total;
  if (typeof result.target === "number") out.target = result.target;
  return out;
}

/**
 * Flatten legacy theme.arcadeScores ({ [gameId]: { [dateKey]: { [seat]: result } } })
 * into unified arcade score rows so nothing previously saved is lost.
 */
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
  // Secondary first, primary overrides on same (player_id, game_id, date_key)
  [...secondary, ...primary].forEach((r) => {
    if (!r?.player_id || !r?.game_id || !r?.date_key) return;
    map.set(rowKey(r), r);
  });
  return Array.from(map.values());
}

/**
 * Zero-SQL Cloud Sync:
 * Uses the existing `public.app_settings` (`id = 'global'`) JSONB row (`theme.arcadeRows`),
 * which already exists with open read/write RLS & live Supabase Realtime enabled —
 * so both Crew (`/`) and Public (`/arcade`) share one instant live leaderboard with zero SQL setup.
 */
export const arcadeService = {
  async fetchScores(legacyMap = null) {
    const legacyRows = flattenLegacyArcadeScores(legacyMap);
    const localRows = readLocalRows();
    const fallback = mergeArcadeRows(localRows, legacyRows);

    if (!isSupabaseConfigured) {
      return { rows: fallback, tableReady: true };
    }

    const { data, error } = await supabase
      .from("app_settings")
      .select("theme")
      .eq("id", "global")
      .maybeSingle();

    if (error) {
      return { rows: fallback, tableReady: true };
    }

    const remoteTheme = data?.theme || {};
    const remoteRows = unpackArcadeRowsMap(remoteTheme.arcadeRows);
    const remoteLegacy = flattenLegacyArcadeScores(remoteTheme.arcadeScores);
    const merged = mergeArcadeRows(
      remoteRows,
      mergeArcadeRows(remoteLegacy, legacyRows)
    );
    writeLocalRows(merged);
    return { rows: merged, tableReady: true };
  },

  async saveScore(profile, gameId, dateKey, result) {
    const row = {
      player_id: profile.playerId,
      nickname: profile.nickname,
      club: profile.club || "",
      is_crew: Boolean(profile.isCrew),
      game_id: gameId,
      date_key: dateKey,
      won: Boolean(result.won),
      score: Number(result.score) || 0,
      summary: String(result.summary || ""),
      detail: compactDetail(result),
      updated_at: new Date().toISOString(),
    };

    // Always update local cache immediately for instant UI responsiveness
    const mergedLocal = mergeArcadeRows([row], readLocalRows());
    writeLocalRows(mergedLocal);

    if (!isSupabaseConfigured) {
      return { row, tableReady: true };
    }

    // Fetch latest app_settings.theme first so concurrent players never overwrite each other
    const { data: curRow, error: readErr } = await supabase
      .from("app_settings")
      .select("theme")
      .eq("id", "global")
      .maybeSingle();

    if (readErr) {
      throw new Error(readErr.message);
    }

    const baseTheme = { ...DEFAULT_THEME, ...(curRow?.theme || {}) };
    const prevMap =
      baseTheme.arcadeRows && typeof baseTheme.arcadeRows === "object"
        ? baseTheme.arcadeRows
        : {};

    const nextMap = {
      ...prevMap,
      [rowKey(row)]: row,
    };

    const nextTheme = {
      ...baseTheme,
      arcadeRows: nextMap,
    };

    const { error: writeErr } = await supabase
      .from("app_settings")
      .upsert(
        {
          id: "global",
          theme: nextTheme,
          updated_at: new Date().toISOString(),
        },
        { onConflict: "id" }
      );

    if (writeErr) {
      throw new Error(writeErr.message);
    }
    return { row, tableReady: true };
  },

  async updatePlayerProfileMeta(profile) {
    const local = readLocalRows().map((r) =>
      r.player_id === profile.playerId
        ? { ...r, nickname: profile.nickname, club: profile.club || "" }
        : r
    );
    writeLocalRows(local);

    if (!isSupabaseConfigured) return;

    const { data: curRow } = await supabase
      .from("app_settings")
      .select("theme")
      .eq("id", "global")
      .maybeSingle();

    const baseTheme = { ...DEFAULT_THEME, ...(curRow?.theme || {}) };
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
