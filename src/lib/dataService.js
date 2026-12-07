import { CONFIG, DEFAULT_THEME } from "../data/config";
import { buildDemoPredictions, createEmptyPredictions } from "./consensus";
import { isSupabaseConfigured, supabase } from "./supabaseClient";

/* === Local-mode helpers === */
async function hashPass(pw) {
  try {
    if (crypto?.subtle) {
      const buf = await crypto.subtle.digest(
        "SHA-256",
        new TextEncoder().encode("afl2027:" + pw)
      );
      return Array.from(new Uint8Array(buf))
        .map((b) => b.toString(16).padStart(2, "0"))
        .join("");
    }
  } catch {
    // Fallback hash below
  }
  let h = 2166136261;
  for (let i = 0; i < pw.length; i++) {
    h ^= pw.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return "fb_" + (h >>> 0).toString(16);
}

function readLocalStore() {
  const defaultProfiles = {};
  CONFIG.USERS.forEach((seat) => {
    defaultProfiles[seat] = {
      seat,
      email: "",
      is_admin: CONFIG.ADMINS.includes(seat),
      dark_mode: false,
      claimed: false,
    };
  });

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
          email: stored.email || "",
          is_admin:
            CONFIG.ADMINS.includes(seat) || Boolean(stored.is_admin),
          dark_mode: Boolean(stored.dark_mode),
          claimed: Boolean(raw.accounts?.[seat]),
        };
      });
      return {
        currentSeat:
          CONFIG.USERS.includes(raw.currentSeat) &&
          raw.accounts?.[raw.currentSeat]
            ? raw.currentSeat
            : null,
        accounts: raw.accounts || {},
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
    currentSeat: null,
    accounts: {},
    profiles: defaultProfiles,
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
  const bySeat = {};
  CONFIG.USERS.forEach((seat) => {
    bySeat[seat] = {
      seat,
      email: "",
      is_admin: CONFIG.ADMINS.includes(seat),
      dark_mode: false,
      claimed: false,
    };
  });
  rows.forEach((row) => {
    if (bySeat[row.seat]) {
      bySeat[row.seat] = {
        seat: row.seat,
        user_id: row.user_id,
        email: row.email || "",
        is_admin: CONFIG.ADMINS.includes(row.seat) || Boolean(row.is_admin),
        dark_mode: Boolean(row.dark_mode),
        claimed: true,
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

/* === Unified Data Service (Supabase Cloud OR Local Preview) === */
export const dataService = {
  isCloudMode() {
    return isSupabaseConfigured;
  },

  async fetchClaimedSeats() {
    if (!isSupabaseConfigured) {
      const local = readLocalStore();
      return CONFIG.USERS.filter((u) => Boolean(local.accounts[u]));
    }
    const { data, error } = await supabase.rpc("get_claimed_seats");
    if (error) return [];
    return Array.isArray(data) ? data : [];
  },

  async bootstrap() {
    if (!isSupabaseConfigured) {
      const local = readLocalStore();
      const claimedSeats = CONFIG.USERS.filter((u) => Boolean(local.accounts[u]));
      return {
        currentSeat: local.currentSeat,
        profiles: local.profiles,
        predictions: local.predictions,
        theme: local.theme,
        claimedSeats,
      };
    }

    // Fetch public global theme & claimed seats even before login
    const [{ data: themeRow }, claimedSeats, { data: sessionData }] =
      await Promise.all([
        supabase
          .from("app_settings")
          .select("theme")
          .eq("id", "global")
          .maybeSingle(),
        this.fetchClaimedSeats(),
        supabase.auth.getSession(),
      ]);

    const theme = { ...DEFAULT_THEME, ...(themeRow?.theme || {}) };
    const session = sessionData?.session;

    if (!session?.user) {
      return {
        currentSeat: null,
        profiles: normalizeProfilesFromRows([]),
        predictions: createEmptyPredictions(),
        theme,
        claimedSeats,
      };
    }

    const [{ data: profileRows }, { data: predRows }] = await Promise.all([
      supabase.from("profiles").select("*"),
      supabase.from("predictions").select("*"),
    ]);

    const profiles = normalizeProfilesFromRows(profileRows || []);
    const myProfile = (profileRows || []).find(
      (r) => r.user_id === session.user.id
    );
    const predictions = normalizePredictionsFromRows(predRows || []);

    return {
      currentSeat: myProfile?.seat || null,
      profiles,
      predictions,
      theme,
      claimedSeats: (profileRows || []).map((r) => r.seat),
    };
  },

  async signUp({ seat, email, password }) {
    const cleanEmail = email.trim().toLowerCase();
    if (!CONFIG.USERS.includes(seat)) {
      throw new Error("Please choose a valid predictor seat.");
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      throw new Error("Enter a valid email address.");
    }
    if (password.length < 6) {
      throw new Error("Password must be at least 6 characters.");
    }

    if (!isSupabaseConfigured) {
      const local = readLocalStore();
      if (local.accounts[seat]) {
        throw new Error(`${seat} is already registered.`);
      }
      const emailTaken = Object.values(local.accounts).some(
        (a) => a && a.email === cleanEmail
      );
      if (emailTaken) {
        throw new Error("That email is already registered to another seat.");
      }
      const passHash = await hashPass(password);
      local.accounts[seat] = {
        email: cleanEmail,
        passHash,
        created: new Date().toISOString(),
      };
      local.profiles[seat] = {
        seat,
        email: cleanEmail,
        is_admin: CONFIG.ADMINS.includes(seat),
        dark_mode: false,
        claimed: true,
      };
      local.currentSeat = seat;
      writeLocalStore(local);
      return { seat, needsEmailConfirmation: false };
    }

    const claimed = await this.fetchClaimedSeats();
    if (claimed.includes(seat)) {
      throw new Error(`${seat} has already been claimed by another user.`);
    }

    const { data, error } = await supabase.auth.signUp({
      email: cleanEmail,
      password,
      options: {
        data: { seat },
      },
    });
    if (error) throw new Error(error.message);
    if (!data.session) {
      return { seat, needsEmailConfirmation: true };
    }
    return { seat, needsEmailConfirmation: false };
  },

  async signIn({ email, password }) {
    const cleanEmail = email.trim().toLowerCase();

    if (!isSupabaseConfigured) {
      const local = readLocalStore();
      const seat = CONFIG.USERS.find(
        (u) => local.accounts[u]?.email === cleanEmail
      );
      if (!seat) {
        throw new Error("No account found with that email. Sign up first.");
      }
      const hash = await hashPass(password);
      if (hash !== local.accounts[seat].passHash) {
        throw new Error("Incorrect password.");
      }
      local.currentSeat = seat;
      writeLocalStore(local);
      return { seat };
    }

    const { error } = await supabase.auth.signInWithPassword({
      email: cleanEmail,
      password,
    });
    if (error) throw new Error(error.message);
    const state = await this.bootstrap();
    return { seat: state.currentSeat };
  },

  async signOut() {
    if (!isSupabaseConfigured) {
      const local = readLocalStore();
      local.currentSeat = null;
      writeLocalStore(local);
      return;
    }
    await supabase.auth.signOut();
  },

  async changePassword({ seat, currentPassword, newPassword }) {
    if (newPassword.length < 6) {
      throw new Error("New password must be at least 6 characters.");
    }

    if (!isSupabaseConfigured) {
      const local = readLocalStore();
      if (!local.accounts[seat]) throw new Error("Account not found.");
      if ((await hashPass(currentPassword)) !== local.accounts[seat].passHash) {
        throw new Error("Current password is incorrect.");
      }
      local.accounts[seat].passHash = await hashPass(newPassword);
      writeLocalStore(local);
      return;
    }

    const { error } = await supabase.auth.updateUser({
      password: newPassword,
    });
    if (error) throw new Error(error.message);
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
      .update({ dark_mode: Boolean(dark) })
      .eq("seat", seat);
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
    const { data: userRes } = await supabase.auth.getUser();
    const { error } = await supabase
      .from("app_settings")
      .update({
        theme,
        updated_by: userRes?.user?.id || null,
        updated_at: new Date().toISOString(),
      })
      .eq("id", "global");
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

    const { data: userRes } = await supabase.auth.getUser();
    const { error } = await supabase.from("predictions").upsert(
      {
        predictor,
        match_id: matchId,
        v3: entry.v3 || "",
        v2: entry.v2 || "",
        v1: entry.v1 || "",
        ok: Boolean(entry.ok),
        updated_by: userRes?.user?.id || null,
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

    const { data: userRes } = await supabase.auth.getUser();
    const uid = userRes?.user?.id || null;
    const now = new Date().toISOString();
    const payload = rows.map((r) => ({
      predictor: r.predictor,
      match_id: r.match_id,
      v3: r.v3 || "",
      v2: r.v2 || "",
      v1: r.v1 || "",
      ok: Boolean(r.ok),
      updated_by: uid,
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

  async quickLocalDemo(withSeed = false) {
    const local = readLocalStore();
    const seat = "Gunners";
    if (!local.accounts[seat]) {
      local.accounts[seat] = {
        email: "gunners@brownlow2027.local",
        passHash: await hashPass("brownlow2027"),
        created: new Date().toISOString(),
      };
    }
    local.profiles[seat] = {
      seat,
      email: local.accounts[seat].email,
      is_admin: true,
      dark_mode: Boolean(local.profiles[seat]?.dark_mode),
      claimed: true,
    };
    local.currentSeat = seat;
    if (withSeed) {
      local.predictions = buildDemoPredictions(5);
    }
    writeLocalStore(local);
    return this.bootstrap();
  },

  subscribeRealtime({ onPredictionChange, onProfileChange, onThemeChange, onStatusChange }) {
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
