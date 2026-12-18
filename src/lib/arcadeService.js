import { CONFIG } from "../data/config";
import { isSupabaseConfigured, supabase } from "./supabaseClient";

const PUBLIC_PROFILE_KEY = `${CONFIG.LOCAL_STORAGE_KEY}_public_arcade_profile_v1`;
const LOCAL_SCORES_KEY = `${CONFIG.LOCAL_STORAGE_KEY}_arcade_rows_v1`;
export const DEFAULT_CREW_PIN = "1993";
const CREW_PIN_STORAGE_KEY = `${CONFIG.LOCAL_STORAGE_KEY}_crew_pin_verified`;

function isMissingTableError(error) {
  if (!error) return false;
  const msg = String(error.message || "").toLowerCase();
  return (
    error.code === "42P01" ||
    error.code === "PGRST205" ||
    msg.includes("does not exist") ||
    msg.includes("could not find the table") ||
    msg.includes("schema cache")
  );
}

export function isStandaloneArcadeRoute() {
  if (typeof window === "undefined") return false;
  const path = (window.location.pathname || "").toLowerCase();
  const host = (window.location.hostname || "").toLowerCase();
  return (
    path === "/arcade" ||
    path.startsWith("/arcade/") ||
    host.startsWith("arcade.") ||
    host.includes("footyarcade")
  );
}

export function getArcadeShareUrl() {
  if (typeof window === "undefined") return "";
  const host = (window.location.hostname || "").toLowerCase();
  if (host.startsWith("arcade.") || host.includes("footyarcade")) {
    return window.location.origin;
  }
  return `${window.location.origin}/arcade`;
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
    localStorage.setItem(LOCAL_SCORES_KEY, JSON.stringify(rows.slice(-2000)));
  } catch {
    // ignore quota
  }
}

/**
 * Flatten legacy theme.arcadeScores ({ [gameId]: { [dateKey]: { [seat]: result } } })
 * into unified arcade_scores rows so nothing previously saved is lost.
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

export function mergeArcadeRows(primary = [], secondary = []) {
  const map = new Map();
  // Secondary first, primary overrides on same (player_id, game_id, date_key)
  [...secondary, ...primary].forEach((r) => {
    if (!r?.player_id || !r?.game_id || !r?.date_key) return;
    const key = `${r.player_id}|${r.game_id}|${r.date_key}`;
    map.set(key, r);
  });
  return Array.from(map.values());
}

export const arcadeService = {
  async fetchScores(legacyMap = null) {
    const legacyRows = flattenLegacyArcadeScores(legacyMap);
    const localRows = readLocalRows();
    const fallback = mergeArcadeRows(localRows, legacyRows);

    if (!isSupabaseConfigured) {
      return { rows: fallback, tableReady: false };
    }

    const { data, error } = await supabase
      .from("arcade_scores")
      .select(
        "player_id, nickname, club, is_crew, game_id, date_key, won, score, summary, detail, updated_at"
      )
      .order("updated_at", { ascending: false })
      .limit(3000);

    if (error) {
      if (isMissingTableError(error)) {
        return { rows: fallback, tableReady: false };
      }
      return { rows: fallback, tableReady: false };
    }

    const merged = mergeArcadeRows(data || [], legacyRows);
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
      detail: result || {},
      updated_at: new Date().toISOString(),
    };

    // Always update local cache immediately
    const mergedLocal = mergeArcadeRows([row], readLocalRows());
    writeLocalRows(mergedLocal);

    if (!isSupabaseConfigured) {
      return { row, tableReady: false };
    }

    const { error } = await supabase
      .from("arcade_scores")
      .upsert(row, { onConflict: "player_id,game_id,date_key" });

    if (error) {
      if (isMissingTableError(error)) {
        return { row, tableReady: false };
      }
      throw new Error(error.message);
    }
    return { row, tableReady: true };
  },

  async updatePlayerProfileMeta(profile) {
    // Also update nickname/club on the player's existing arcade_scores rows so leaderboard stays fresh
    const local = readLocalRows().map((r) =>
      r.player_id === profile.playerId
        ? { ...r, nickname: profile.nickname, club: profile.club || "" }
        : r
    );
    writeLocalRows(local);

    if (!isSupabaseConfigured) return;
    await supabase
      .from("arcade_scores")
      .update({
        nickname: profile.nickname,
        club: profile.club || "",
      })
      .eq("player_id", profile.playerId);
  },

  subscribeScores(onChange) {
    if (!isSupabaseConfigured) return () => {};
    const channel = supabase
      .channel("afl-arcade-scores-live")
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "arcade_scores" },
        () => onChange?.()
      )
      .subscribe();
    return () => {
      supabase.removeChannel(channel);
    };
  },
};
