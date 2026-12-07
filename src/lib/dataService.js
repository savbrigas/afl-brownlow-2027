import { CONFIG, DEFAULT_THEME } from "../data/config";
import { buildDemoPredictions, createEmptyPredictions } from "./consensus";
import { isSupabaseConfigured, supabase } from "./supabaseClient";

const SEAT_STORAGE_KEY = `${CONFIG.LOCAL_STORAGE_KEY}_seat`;

function defaultProfilesMap() {
  const bySeat = {};
  CONFIG.USERS.forEach((seat) => {
    bySeat[seat] = {
      seat,
      is_admin: CONFIG.ADMINS.includes(seat),
      dark_mode: false,
    };
  });
  return bySeat;
}

function readLocalStore() {
  const defaults = defaultProfilesMap();
  try {
    const raw = JSON.parse(
      localStorage.getItem(CONFIG.LOCAL_STORAGE_KEY) || "null"
    );
    if (raw) {
      const profiles = {};
      CONFIG.USERS.forEach((seat) => {
        const stored = raw.profiles?.[seat] || {};
        profiles[seat] = {
          seat,
          is_admin: CONFIG.ADMINS.includes(seat) || Boolean(stored.is_admin),
          dark_mode: Boolean(stored.dark_mode),
        };
      });
      return {
        profiles,
        predictions: Object.assign(
          createEmptyPredictions(),
          raw.predictions || {}
        ),
        theme: { ...DEFAULT_THEME, ...(raw.theme || {}) },
      };
    }
  } catch {
    // Ignore corrupt local storage
  }

  return {
    profiles: defaults,
    predictions: createEmptyPredictions(),
    theme: { ...DEFAULT_THEME },
  };
}

function writeLocalStore(data) {
  try {
    localStorage.setItem(CONFIG.LOCAL_STORAGE_KEY, JSON.stringify(data));
  } catch {
    // Ignore storage quota errors
  }
}

function normalizeProfilesFromRows(rows = []) {
  const bySeat = defaultProfilesMap();
  rows.forEach((row) => {
    if (bySeat[row.seat]) {
      bySeat[row.seat] = {
        seat: row.seat,
        is_admin: CONFIG.ADMINS.includes(row.seat) || Boolean(row.is_admin),
        dark_mode: Boolean(row.dark_mode),
      };
    }
  });
  return bySeat;
}

function normalizePredictionsFromRows(rows = []) {
  const pred = createEmptyPredictions();
  rows.forEach((row) => {
    if (!pred[row.predictor]) pred[row.predictor] = {};
    pred[row.predictor][row.match_id] = {
      v3: row.v3 || "",
      v2: row.v2 || "",
      v1: row.v1 || "",
      ok: Boolean(row.ok),
    };
  });
  return pred;
}

/* === Unified Login-Free Data Service (Supabase Cloud OR Local Preview) === */
export const dataService = {
  isCloudMode() {
    return isSupabaseConfigured;
  },

  getSavedSeat() {
    try {
      const saved = localStorage.getItem(SEAT_STORAGE_KEY);
      return CONFIG.USERS.includes(saved) ? saved : null;
    } catch {
      return null;
    }
  },

  setSavedSeat(seat) {
    try {
      if (seat && CONFIG.USERS.includes(seat)) {
        localStorage.setItem(SEAT_STORAGE_KEY, seat);
      } else {
        localStorage.removeItem(SEAT_STORAGE_KEY);
      }
    } catch {
      // Ignore storage errors
    }
  },

  async bootstrap() {
    const currentSeat = this.getSavedSeat();

    if (!isSupabaseConfigured) {
      const local = readLocalStore();
      return {
        currentSeat,
        profiles: local.profiles,
        predictions: local.predictions,
        theme: local.theme,
      };
    }

    const [{ data: themeRow }, { data: profileRows }, { data: predRows }] =
      await Promise.all([
        supabase
          .from("app_settings")
          .select("theme")
          .eq("id", "global")
          .maybeSingle(),
        supabase.from("profiles").select("*"),
        supabase.from("predictions").select("*"),
      ]);

    return {
      currentSeat,
      profiles: normalizeProfilesFromRows(profileRows || []),
      predictions: normalizePredictionsFromRows(predRows || []),
      theme: { ...DEFAULT_THEME, ...(themeRow?.theme || {}) },
    };
  },

  async setDarkMode(seat, dark) {
    if (!isSupabaseConfigured) {
      const local = readLocalStore();
      if (local.profiles[seat]) local.profiles[seat].dark_mode = Boolean(dark);
      writeLocalStore(local);
      return;
    }
    const { error } = await supabase
      .from("profiles")
      .upsert(
        {
          seat,
          dark_mode: Boolean(dark),
          is_admin: CONFIG.ADMINS.includes(seat),
        },
        { onConflict: "seat" }
      );
    if (error) throw new Error(error.message);
  },

  async setAdminRole(seat, isAdmin) {
    if (CONFIG.ADMINS.includes(seat)) return;
    if (!isSupabaseConfigured) {
      const local = readLocalStore();
      if (local.profiles[seat]) local.profiles[seat].is_admin = Boolean(isAdmin);
      writeLocalStore(local);
      return;
    }
    const { error } = await supabase
      .from("profiles")
      .update({ is_admin: Boolean(isAdmin) })
      .eq("seat", seat);
    if (error) throw new Error(error.message);
  },

  async saveTheme(theme) {
    if (!isSupabaseConfigured) {
      const local = readLocalStore();
      local.theme = { ...DEFAULT_THEME, ...theme };
      writeLocalStore(local);
      return;
    }
    const { error } = await supabase
      .from("app_settings")
      .upsert(
        {
          id: "global",
          theme,
          updated_at: new Date().toISOString(),
        },
        { onConflict: "id" }
      );
    if (error) throw new Error(error.message);
  },

  async upsertPrediction(predictor, matchId, entry) {
    if (!isSupabaseConfigured) {
      const local = readLocalStore();
      if (!local.predictions[predictor]) local.predictions[predictor] = {};
      local.predictions[predictor][matchId] = {
        v3: entry.v3 || "",
        v2: entry.v2 || "",
        v1: entry.v1 || "",
        ok: Boolean(entry.ok),
      };
      writeLocalStore(local);
      return;
    }

    const { error } = await supabase.from("predictions").upsert(
      {
        predictor,
        match_id: matchId,
        v3: entry.v3 || "",
        v2: entry.v2 || "",
        v1: entry.v1 || "",
        ok: Boolean(entry.ok),
        updated_at: new Date().toISOString(),
      },
      { onConflict: "predictor,match_id" }
    );
    if (error) throw new Error(error.message);
  },

  async bulkUpsertPredictions(rows) {
    if (!rows.length) return;
    if (!isSupabaseConfigured) {
      const local = readLocalStore();
      rows.forEach((r) => {
        if (!local.predictions[r.predictor]) local.predictions[r.predictor] = {};
        local.predictions[r.predictor][r.match_id] = {
          v3: r.v3 || "",
          v2: r.v2 || "",
          v1: r.v1 || "",
          ok: Boolean(r.ok),
        };
      });
      writeLocalStore(local);
      return;
    }

    const now = new Date().toISOString();
    const payload = rows.map((r) => ({
      predictor: r.predictor,
      match_id: r.match_id,
      v3: r.v3 || "",
      v2: r.v2 || "",
      v1: r.v1 || "",
      ok: Boolean(r.ok),
      updated_at: now,
    }));

    const { error } = await supabase
      .from("predictions")
      .upsert(payload, { onConflict: "predictor,match_id" });
    if (error) throw new Error(error.message);
  },

  async deletePrediction(predictor, matchId) {
    if (!isSupabaseConfigured) {
      const local = readLocalStore();
      if (local.predictions[predictor]) {
        delete local.predictions[predictor][matchId];
      }
      writeLocalStore(local);
      return;
    }

    const { error } = await supabase
      .from("predictions")
      .delete()
      .eq("predictor", predictor)
      .eq("match_id", matchId);
    if (error) throw new Error(error.message);
  },

  async clearAllPredictions() {
    if (!isSupabaseConfigured) {
      const local = readLocalStore();
      local.predictions = createEmptyPredictions();
      writeLocalStore(local);
      return;
    }
    const { error } = await supabase
      .from("predictions")
      .delete()
      .neq("match_id", "");
    if (error) throw new Error(error.message);
  },

  async seedDemoVotes() {
    const demo = buildDemoPredictions(5);
    const rows = [];
    Object.entries(demo).forEach(([predictor, matches]) => {
      Object.entries(matches).forEach(([match_id, e]) => {
        rows.push({ predictor, match_id, ...e });
      });
    });
    await this.bulkUpsertPredictions(rows);
    return demo;
  },

  subscribeRealtime({
    onPredictionChange,
    onProfileChange,
    onThemeChange,
    onStatusChange,
  }) {
    if (!isSupabaseConfigured) return () => {};

    const channel = supabase
      .channel("brownlow-2027-live")
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "predictions" },
        (payload) => onPredictionChange?.(payload)
      )
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "profiles" },
        (payload) => onProfileChange?.(payload)
      )
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "app_settings" },
        (payload) => onThemeChange?.(payload)
      )
      .subscribe((status) => {
        onStatusChange?.(status);
      });

    return () => {
      supabase.removeChannel(channel);
    };
  },
};
