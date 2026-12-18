import { CONFIG, DEFAULT_THEME } from "../data/config";
import {
  buildDemoOfficialVotes,
  buildDemoPredictions,
  createEmptyPredictions,
} from "./consensus";
import { putIdbMatchStats, readAllIdbMatchStats } from "./idbCache";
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

function isMissingColumnError(error) {
  if (!error) return false;
  const msg = String(error.message || "").toLowerCase();
  return (
    error.code === "42703" ||
    error.code === "PGRST204" ||
    msg.includes("column") ||
    msg.includes("schema cache")
  );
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
        savedMultis: Array.isArray(raw.savedMultis) ? raw.savedMultis : [],
        ineligible:
          raw.ineligible && typeof raw.ineligible === "object"
            ? raw.ineligible
            : {},
        officialVotes:
          raw.officialVotes && typeof raw.officialVotes === "object"
            ? raw.officialVotes
            : {},
        marketOdds:
          raw.marketOdds && typeof raw.marketOdds === "object"
            ? raw.marketOdds
            : {},
      };
    }
  } catch {
    // Ignore corrupt local storage
  }

  return {
    profiles: defaults,
    predictions: createEmptyPredictions(),
    theme: { ...DEFAULT_THEME },
    savedMultis: [],
    ineligible: {},
    officialVotes: {},
    marketOdds: {},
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
      note: row.note || "",
      updated_at: row.updated_at || null,
    };
  });
  return pred;
}

function normalizeIneligibleFromRows(rows = []) {
  const map = {};
  rows.forEach((row) => {
    if (row?.player) {
      map[row.player] = {
        player: row.player,
        reason: row.reason || "Suspended",
        flagged_by: row.flagged_by || "Gunners",
        updated_at: row.updated_at || null,
      };
    }
  });
  return map;
}

function normalizeOfficialFromRows(rows = []) {
  const map = {};
  rows.forEach((row) => {
    if (row?.match_id) {
      map[row.match_id] = {
        v3: row.v3 || "",
        v2: row.v2 || "",
        v1: row.v1 || "",
        ok: Boolean(row.ok),
      };
    }
  });
  return map;
}

function normalizeMarketOddsFromRows(rows = []) {
  const map = {};
  rows.forEach((row) => {
    if (row?.price_key && Number(row.odds) > 1) {
      map[row.price_key] = {
        price_key: row.price_key,
        odds: Number(row.odds),
        updated_by: row.updated_by || "Gunners",
        updated_at: row.updated_at || null,
      };
    }
  });
  return map;
}

function normalizeMultiRow(row) {
  return {
    id: row.id,
    name: row.name || "Untitled Multi",
    created_by: row.created_by || CONFIG.USERS[0],
    bookmaker: row.bookmaker || "Sportsbet",
    stake: Number(row.stake) || 0,
    status: row.status === "placed" ? "placed" : "watchlist",
    legs: Array.isArray(row.legs) ? row.legs : [],
    notes: row.notes || "",
    created_at: row.created_at || new Date().toISOString(),
    updated_at: row.updated_at || new Date().toISOString(),
  };
}

const MATCH_STATS_STORAGE_KEY = `${CONFIG.LOCAL_STORAGE_KEY}_match_stats`;
const CLOUD_CACHE_KEY = `${CONFIG.LOCAL_STORAGE_KEY}_cloud_cache_v1`;
const MATCH_STATS_SUMMARY_COLS =
  "match_id, season, round, home_club, away_club, home_score, away_score, home_pts, away_pts, venue, source, is_preview, synced_at";

function stripHeavyPlayersForCache(statsMap = {}) {
  const light = {};
  Object.entries(statsMap || {}).forEach(([id, ms]) => {
    if (!ms) return;
    light[id] = {
      match_id: ms.match_id || id,
      season: Number(ms.season) || 2027,
      round: Number(ms.round) || 1,
      home_club: ms.home_club || "",
      away_club: ms.away_club || "",
      home_score: ms.home_score || "",
      away_score: ms.away_score || "",
      home_pts: Number(ms.home_pts) || 0,
      away_pts: Number(ms.away_pts) || 0,
      venue: ms.venue || "",
      source: ms.source || "afltables",
      is_preview: Boolean(ms.is_preview),
      players: [],
      _summaryOnly: true,
      synced_at: ms.synced_at || null,
    };
  });
  return light;
}

function readCloudCache() {
  try {
    const raw = JSON.parse(localStorage.getItem(CLOUD_CACHE_KEY) || "null");
    if (!raw || typeof raw !== "object" || !raw.predictions) return null;
    return {
      currentSeat: CONFIG.USERS.includes(raw.currentSeat)
        ? raw.currentSeat
        : null,
      profiles: raw.profiles || defaultProfilesMap(),
      predictions: Object.assign(createEmptyPredictions(), raw.predictions || {}),
      theme: { ...DEFAULT_THEME, ...(raw.theme || {}) },
      savedMultis: Array.isArray(raw.savedMultis) ? raw.savedMultis : [],
      ineligible:
        raw.ineligible && typeof raw.ineligible === "object"
          ? raw.ineligible
          : {},
      officialVotes:
        raw.officialVotes && typeof raw.officialVotes === "object"
          ? raw.officialVotes
          : {},
      marketOdds:
        raw.marketOdds && typeof raw.marketOdds === "object"
          ? raw.marketOdds
          : {},
      matchStats:
        raw.matchStats && typeof raw.matchStats === "object"
          ? raw.matchStats
          : {},
      phase2CloudReady:
        raw.phase2CloudReady !== undefined ? Boolean(raw.phase2CloudReady) : true,
    };
  } catch {
    return null;
  }
}

function writeCloudCache(snapshot) {
  try {
    localStorage.setItem(
      CLOUD_CACHE_KEY,
      JSON.stringify({
        ...snapshot,
        matchStats: stripHeavyPlayersForCache(snapshot.matchStats),
        cachedAt: Date.now(),
      })
    );
  } catch {
    // Ignore storage quota errors
  }
}

function readLocalMatchStats() {
  try {
    const raw = JSON.parse(localStorage.getItem(MATCH_STATS_STORAGE_KEY) || "null");
    return raw && typeof raw === "object" ? raw : {};
  } catch {
    return {};
  }
}

function writeLocalMatchStats(statsMap) {
  try {
    localStorage.setItem(MATCH_STATS_STORAGE_KEY, JSON.stringify(statsMap || {}));
  } catch {
    // Ignore quota errors
  }
}

function normalizeMatchStatRow(row, summaryOnly = false) {
  if (!row?.match_id) return null;
  const players = Array.isArray(row.players) ? row.players : [];
  return {
    match_id: row.match_id,
    season: Number(row.season) || 2027,
    round: Number(row.round) || 1,
    home_club: row.home_club || "",
    away_club: row.away_club || "",
    home_score: row.home_score || "",
    away_score: row.away_score || "",
    home_pts: Number(row.home_pts) || 0,
    away_pts: Number(row.away_pts) || 0,
    venue: row.venue || "",
    source: row.source || "afltables",
    is_preview: Boolean(row.is_preview),
    players,
    _summaryOnly: Boolean(summaryOnly && players.length === 0),
    synced_at: row.synced_at || null,
  };
}

function normalizeMatchStatsFromRows(rows = [], summaryOnly = false) {
  const map = {};
  rows.forEach((row) => {
    const norm = normalizeMatchStatRow(row, summaryOnly);
    if (norm) map[norm.match_id] = norm;
  });
  return map;
}

/* === Unified Login-Free Data Service (Supabase Cloud OR Local Preview) === */
export const dataService = {
  isCloudMode() {
    return isSupabaseConfigured;
  },

  readCachedBootstrap() {
    const currentSeat = this.getSavedSeat();
    if (!isSupabaseConfigured) {
      const local = readLocalStore();
      return {
        currentSeat,
        profiles: local.profiles,
        predictions: local.predictions,
        theme: local.theme,
        savedMultis: local.savedMultis,
        ineligible: local.ineligible,
        officialVotes: local.officialVotes,
        marketOdds: local.marketOdds,
        matchStats: readLocalMatchStats(),
        phase2CloudReady: false,
      };
    }
    const cached = readCloudCache();
    if (!cached) return null;
    return {
      ...cached,
      currentSeat: currentSeat || cached.currentSeat,
    };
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

  getBankroll(seat) {
    try {
      const val = Number(
        localStorage.getItem(`${CONFIG.LOCAL_STORAGE_KEY}_bankroll_${seat || "default"}`)
      );
      return Number.isFinite(val) && val > 0 ? val : 200;
    } catch {
      return 200;
    }
  },

  setBankroll(seat, amount) {
    try {
      const n = Math.max(0, Number(amount) || 0);
      localStorage.setItem(
        `${CONFIG.LOCAL_STORAGE_KEY}_bankroll_${seat || "default"}`,
        String(n)
      );
    } catch {
      // Ignore storage errors
    }
  },

  async fetchMatchStatDetail(matchId) {
    if (!matchId) return null;
    const [idbAll, localAll] = await Promise.all([
      readAllIdbMatchStats(),
      Promise.resolve(readLocalMatchStats()),
    ]);
    const cachedFull = idbAll[matchId] || localAll[matchId] || null;
    if (!isSupabaseConfigured) {
      return cachedFull;
    }
    try {
      const { data, error } = await supabase
        .from("match_stats")
        .select("*")
        .eq("match_id", matchId)
        .maybeSingle();
      if (error) {
        if (isMissingTableError(error)) return cachedFull;
        if (cachedFull) return cachedFull;
        throw new Error(error.message);
      }
      if (!data) return cachedFull;
      const norm = normalizeMatchStatRow(data, false);
      if (norm) putIdbMatchStats([norm]).catch(() => {});
      return norm;
    } catch (err) {
      if (cachedFull) return cachedFull;
      throw err;
    }
  },

  async fetchAllMatchStatDetails() {
    const [idbAll, localAll] = await Promise.all([
      readAllIdbMatchStats(),
      Promise.resolve(readLocalMatchStats()),
    ]);
    const offlineMerged = { ...localAll, ...idbAll };
    if (!isSupabaseConfigured) {
      return offlineMerged;
    }
    try {
      const { data, error } = await supabase.from("match_stats").select("*");
      if (error) {
        if (isMissingTableError(error)) return offlineMerged;
        if (Object.keys(offlineMerged).length > 0) return offlineMerged;
        throw new Error(error.message);
      }
      const cloudFull = normalizeMatchStatsFromRows(data || [], false);
      const merged = { ...offlineMerged, ...cloudFull };
      putIdbMatchStats(merged).catch(() => {});
      writeLocalMatchStats(merged);
      return merged;
    } catch (err) {
      if (Object.keys(offlineMerged).length > 0) return offlineMerged;
      throw err;
    }
  },

  async bootstrap() {
    const currentSeat = this.getSavedSeat();
    const local = readLocalStore();
    const idbMatchStats = await readAllIdbMatchStats();
    const localMatchStats = { ...readLocalMatchStats(), ...idbMatchStats };

    if (!isSupabaseConfigured) {
      return {
        currentSeat,
        profiles: local.profiles,
        predictions: local.predictions,
        theme: local.theme,
        savedMultis: local.savedMultis,
        ineligible: local.ineligible,
        officialVotes: local.officialVotes,
        marketOdds: local.marketOdds,
        matchStats: localMatchStats,
        phase2CloudReady: false,
      };
    }

    const fetchAllPredictions = async () => {
      const all = [];
      const pageSize = 1000;
      for (let from = 0; from < 5000; from += pageSize) {
        const { data, error } = await supabase
          .from("predictions")
          .select("*")
          .range(from, from + pageSize - 1);
        if (error) throw new Error(error.message);
        const batch = data || [];
        all.push(...batch);
        if (batch.length < pageSize) break;
      }
      return all;
    };

    const [
      { data: themeRow },
      { data: profileRows },
      predRows,
      multisRes,
      ineligRes,
      officialRes,
      oddsRes,
      matchStatsRes,
    ] = await Promise.all([
      supabase
        .from("app_settings")
        .select("theme")
        .eq("id", "global")
        .maybeSingle(),
      supabase.from("profiles").select("*"),
      fetchAllPredictions(),
      supabase
        .from("saved_multis")
        .select("*")
        .order("created_at", { ascending: false }),
      supabase.from("ineligible_players").select("*"),
      supabase.from("official_votes").select("*"),
      supabase.from("market_odds").select("*"),
      // Lightweight summary headers on boot; full 46-player JSON box scores load on demand
      supabase.from("match_stats").select(MATCH_STATS_SUMMARY_COLS),
    ]);

    const multisMissing = isMissingTableError(multisRes.error);
    const ineligMissing = isMissingTableError(ineligRes.error);
    const officialMissing = isMissingTableError(officialRes.error);
    const oddsMissing = isMissingTableError(oddsRes.error);
    const matchStatsMissing = isMissingTableError(matchStatsRes.error);

    const cloudSummaries = matchStatsMissing
      ? {}
      : normalizeMatchStatsFromRows(matchStatsRes.data || [], true);

    // Preserve any locally cached full box scores whose synced_at matches
    const mergedMatchStats = { ...localMatchStats };
    Object.entries(cloudSummaries).forEach(([id, sum]) => {
      const existing = mergedMatchStats[id];
      if (
        existing &&
        Array.isArray(existing.players) &&
        existing.players.length > 0 &&
        existing.synced_at === sum.synced_at
      ) {
        mergedMatchStats[id] = { ...sum, players: existing.players, _summaryOnly: false };
      } else {
        mergedMatchStats[id] = sum;
      }
    });

    const result = {
      currentSeat,
      profiles: normalizeProfilesFromRows(profileRows || []),
      predictions: normalizePredictionsFromRows(predRows || []),
      theme: { ...DEFAULT_THEME, ...(themeRow?.theme || {}) },
      savedMultis: multisMissing
        ? local.savedMultis
        : (multisRes.data || []).map(normalizeMultiRow),
      ineligible: ineligMissing
        ? local.ineligible
        : normalizeIneligibleFromRows(ineligRes.data || []),
      officialVotes: officialMissing
        ? local.officialVotes
        : normalizeOfficialFromRows(officialRes.data || []),
      marketOdds: oddsMissing
        ? local.marketOdds
        : normalizeMarketOddsFromRows(oddsRes.data || []),
      matchStats: matchStatsMissing ? localMatchStats : mergedMatchStats,
      phase2CloudReady:
        !multisMissing && !ineligMissing && !officialMissing && !oddsMissing,
    };

    writeCloudCache(result);
    return result;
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
    const { data: curRow } = await supabase
      .from("app_settings")
      .select("theme")
      .eq("id", "global")
      .maybeSingle();

    const latestArcadeRows =
      curRow?.theme?.arcadeRows || theme?.arcadeRows || undefined;
    const latestArcadeScores =
      curRow?.theme?.arcadeScores || theme?.arcadeScores || undefined;
    const latestSupporters =
      theme?.arcadeSupporters !== undefined
        ? theme.arcadeSupporters
        : curRow?.theme?.arcadeSupporters;
    const latestVipCode =
      theme?.arcadeVipCode !== undefined
        ? theme.arcadeVipCode
        : curRow?.theme?.arcadeVipCode;
    const mergedTheme = {
      ...theme,
      ...(latestArcadeRows ? { arcadeRows: latestArcadeRows } : {}),
      ...(latestArcadeScores ? { arcadeScores: latestArcadeScores } : {}),
      ...(latestSupporters !== undefined ? { arcadeSupporters: latestSupporters } : {}),
      ...(latestVipCode !== undefined ? { arcadeVipCode: latestVipCode } : {}),
    };

    const { error } = await supabase
      .from("app_settings")
      .upsert(
        {
          id: "global",
          theme: mergedTheme,
          updated_at: new Date().toISOString(),
        },
        { onConflict: "id" }
      );
    if (error) throw new Error(error.message);
  },

  async saveArcadeResult(seat, gameId, dateKey, result) {
    const clean = {
      ...result,
      seat,
      gameId,
      dateKey,
      ts: new Date().toISOString(),
    };
    if (!isSupabaseConfigured) {
      const local = readLocalStore();
      const prevTheme = { ...DEFAULT_THEME, ...(local.theme || {}) };
      const prevArcade = prevTheme.arcadeScores || {};
      const nextTheme = {
        ...prevTheme,
        arcadeScores: {
          ...prevArcade,
          [gameId]: {
            ...(prevArcade[gameId] || {}),
            [dateKey]: {
              ...(prevArcade[gameId]?.[dateKey] || {}),
              [seat]: clean,
            },
          },
        },
      };
      local.theme = nextTheme;
      writeLocalStore(local);
      return nextTheme;
    }

    // Fetch latest global theme first so concurrent mates never overwrite each other's daily scores
    const { data: curRow } = await supabase
      .from("app_settings")
      .select("theme")
      .eq("id", "global")
      .maybeSingle();

    const baseTheme = { ...DEFAULT_THEME, ...(curRow?.theme || {}) };
    const prevArcade = baseTheme.arcadeScores || {};
    const nextTheme = {
      ...baseTheme,
      arcadeScores: {
        ...prevArcade,
        [gameId]: {
          ...(prevArcade[gameId] || {}),
          [dateKey]: {
            ...(prevArcade[gameId]?.[dateKey] || {}),
            [seat]: clean,
          },
        },
      },
    };

    const { error } = await supabase
      .from("app_settings")
      .upsert(
        {
          id: "global",
          theme: nextTheme,
          updated_at: new Date().toISOString(),
        },
        { onConflict: "id" }
      );
    if (error) throw new Error(error.message);
    return nextTheme;
  },

  async upsertPrediction(predictor, matchId, entry) {
    const cleanNote = String(entry.note || "").slice(0, 160);
    const nowIso = new Date().toISOString();
    if (!isSupabaseConfigured) {
      const local = readLocalStore();
      if (!local.predictions[predictor]) local.predictions[predictor] = {};
      local.predictions[predictor][matchId] = {
        v3: entry.v3 || "",
        v2: entry.v2 || "",
        v1: entry.v1 || "",
        ok: Boolean(entry.ok),
        note: cleanNote,
        updated_at: entry.updated_at || nowIso,
      };
      writeLocalStore(local);
      return;
    }

    const baseRow = {
      predictor,
      match_id: matchId,
      v3: entry.v3 || "",
      v2: entry.v2 || "",
      v1: entry.v1 || "",
      ok: Boolean(entry.ok),
      updated_at: nowIso,
    };

    const { error } = await supabase
      .from("predictions")
      .upsert({ ...baseRow, note: cleanNote }, { onConflict: "predictor,match_id" });

    if (error) {
      if (isMissingColumnError(error)) {
        const retry = await supabase
          .from("predictions")
          .upsert(baseRow, { onConflict: "predictor,match_id" });
        if (retry.error) throw new Error(retry.error.message);
        return;
      }
      throw new Error(error.message);
    }
  },

  async bulkUpsertPredictions(rows) {
    if (!rows.length) return;
    const now = new Date().toISOString();
    if (!isSupabaseConfigured) {
      const local = readLocalStore();
      rows.forEach((r) => {
        if (!local.predictions[r.predictor]) local.predictions[r.predictor] = {};
        local.predictions[r.predictor][r.match_id] = {
          v3: r.v3 || "",
          v2: r.v2 || "",
          v1: r.v1 || "",
          ok: Boolean(r.ok),
          note: String(r.note || "").slice(0, 160),
          updated_at: r.updated_at || now,
        };
      });
      writeLocalStore(local);
      return;
    }
    const payloadWithNote = rows.map((r) => ({
      predictor: r.predictor,
      match_id: r.match_id,
      v3: r.v3 || "",
      v2: r.v2 || "",
      v1: r.v1 || "",
      ok: Boolean(r.ok),
      note: String(r.note || "").slice(0, 160),
      updated_at: now,
    }));

    const chunkSize = 250;
    for (let i = 0; i < payloadWithNote.length; i += chunkSize) {
      const chunk = payloadWithNote.slice(i, i + chunkSize);
      const { error } = await supabase
        .from("predictions")
        .upsert(chunk, { onConflict: "predictor,match_id" });
      if (error) {
        if (isMissingColumnError(error)) {
          const stripped = chunk.map(({ note: _n, ...rest }) => rest);
          const retry = await supabase
            .from("predictions")
            .upsert(stripped, { onConflict: "predictor,match_id" });
          if (retry.error) throw new Error(retry.error.message);
        } else {
          throw new Error(error.message);
        }
      }
    }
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

  async seedDemoVotes(maxRound = 5) {
    const demo = buildDemoPredictions(maxRound);
    const rows = [];
    Object.entries(demo).forEach(([predictor, matches]) => {
      Object.entries(matches).forEach(([match_id, e]) => {
        rows.push({ predictor, match_id, ...e });
      });
    });
    await this.bulkUpsertPredictions(rows);
    return demo;
  },

  async seedDemoOfficialVotes(maxRound = 24) {
    const demo = buildDemoOfficialVotes(maxRound);
    const now = new Date().toISOString();
    const payload = Object.entries(demo).map(([match_id, e]) => ({
      match_id,
      v3: e.v3 || "",
      v2: e.v2 || "",
      v1: e.v1 || "",
      ok: Boolean(e.ok),
      updated_at: now,
    }));

    const saveLocal = () => {
      const local = readLocalStore();
      local.officialVotes = { ...local.officialVotes, ...demo };
      writeLocalStore(local);
    };

    if (!isSupabaseConfigured) {
      saveLocal();
      return { official: demo, cloudSynced: false };
    }

    const { error } = await supabase
      .from("official_votes")
      .upsert(payload, { onConflict: "match_id" });

    if (error) {
      if (isMissingTableError(error)) {
        saveLocal();
        return { official: demo, cloudSynced: false };
      }
      throw new Error(error.message);
    }

    return { official: demo, cloudSynced: true };
  },

  async bulkUpsertOfficialVotes(officialMap = {}) {
    const entries = Object.entries(officialMap).filter(
      ([, e]) => e && e.v3 && e.v2 && e.v1
    );
    if (!entries.length) return { cloudSynced: isSupabaseConfigured };

    const cleanMap = {};
    const now = new Date().toISOString();
    const payload = entries.map(([match_id, e]) => {
      cleanMap[match_id] = {
        v3: e.v3 || "",
        v2: e.v2 || "",
        v1: e.v1 || "",
        ok: Boolean(e.ok),
      };
      return {
        match_id,
        ...cleanMap[match_id],
        updated_at: now,
      };
    });

    const saveLocal = () => {
      const local = readLocalStore();
      local.officialVotes = { ...local.officialVotes, ...cleanMap };
      writeLocalStore(local);
    };

    if (!isSupabaseConfigured) {
      saveLocal();
      return { cloudSynced: false };
    }

    const chunkSize = 250;
    for (let i = 0; i < payload.length; i += chunkSize) {
      const chunk = payload.slice(i, i + chunkSize);
      const { error } = await supabase
        .from("official_votes")
        .upsert(chunk, { onConflict: "match_id" });
      if (error) {
        if (isMissingTableError(error)) {
          saveLocal();
          return { cloudSynced: false };
        }
        throw new Error(error.message);
      }
    }

    return { cloudSynced: true };
  },

  async clearAllOfficialVotes() {
    const clearLocal = () => {
      const local = readLocalStore();
      local.officialVotes = {};
      writeLocalStore(local);
    };

    if (!isSupabaseConfigured) {
      clearLocal();
      return;
    }

    const { error } = await supabase
      .from("official_votes")
      .delete()
      .neq("match_id", "");

    if (error) {
      if (isMissingTableError(error)) {
        clearLocal();
        return;
      }
      throw new Error(error.message);
    }
  },

  async upsertMulti(multi) {
    const now = new Date().toISOString();
    const record = normalizeMultiRow({
      ...multi,
      created_at: multi.created_at || now,
      updated_at: now,
    });

    const saveLocal = () => {
      const local = readLocalStore();
      const idx = local.savedMultis.findIndex((m) => m.id === record.id);
      if (idx >= 0) local.savedMultis[idx] = record;
      else local.savedMultis.unshift(record);
      writeLocalStore(local);
    };

    if (!isSupabaseConfigured) {
      saveLocal();
      return { record, cloudSynced: false };
    }

    const { error } = await supabase
      .from("saved_multis")
      .upsert(record, { onConflict: "id" });

    if (error) {
      if (isMissingTableError(error)) {
        saveLocal();
        return { record, cloudSynced: false };
      }
      if (isMissingColumnError(error)) {
        const { status: _s, ...legacyRecord } = record;
        const retry = await supabase
          .from("saved_multis")
          .upsert(legacyRecord, { onConflict: "id" });
        if (retry.error) throw new Error(retry.error.message);
        return { record, cloudSynced: true };
      }
      throw new Error(error.message);
    }

    return { record, cloudSynced: true };
  },

  async deleteMulti(multiId) {
    const deleteLocal = () => {
      const local = readLocalStore();
      local.savedMultis = local.savedMultis.filter((m) => m.id !== multiId);
      writeLocalStore(local);
    };

    if (!isSupabaseConfigured) {
      deleteLocal();
      return;
    }

    const { error } = await supabase
      .from("saved_multis")
      .delete()
      .eq("id", multiId);

    if (error) {
      if (isMissingTableError(error)) {
        deleteLocal();
        return;
      }
      throw new Error(error.message);
    }
  },

  async setPlayerIneligible(player, isIneligible, reason = "Suspended", flaggedBy = "Gunners") {
    const now = new Date().toISOString();
    const saveLocal = () => {
      const local = readLocalStore();
      if (isIneligible) {
        local.ineligible[player] = {
          player,
          reason: reason || "Suspended",
          flagged_by: flaggedBy,
          updated_at: now,
        };
      } else {
        delete local.ineligible[player];
      }
      writeLocalStore(local);
    };

    if (!isSupabaseConfigured) {
      saveLocal();
      return { cloudSynced: false };
    }

    if (isIneligible) {
      const { error } = await supabase.from("ineligible_players").upsert(
        {
          player,
          reason: reason || "Suspended",
          flagged_by: flaggedBy,
          updated_at: now,
        },
        { onConflict: "player" }
      );
      if (error) {
        if (isMissingTableError(error)) {
          saveLocal();
          return { cloudSynced: false };
        }
        throw new Error(error.message);
      }
      return { cloudSynced: true };
    }

    const { error } = await supabase
      .from("ineligible_players")
      .delete()
      .eq("player", player);

    if (error) {
      if (isMissingTableError(error)) {
        saveLocal();
        return { cloudSynced: false };
      }
      throw new Error(error.message);
    }
    return { cloudSynced: true };
  },

  async upsertOfficialVote(matchId, entry) {
    const clean = {
      match_id: matchId,
      v3: entry.v3 || "",
      v2: entry.v2 || "",
      v1: entry.v1 || "",
      ok: Boolean(entry.ok),
      updated_at: new Date().toISOString(),
    };

    const saveLocal = () => {
      const local = readLocalStore();
      local.officialVotes[matchId] = {
        v3: clean.v3,
        v2: clean.v2,
        v1: clean.v1,
        ok: clean.ok,
      };
      writeLocalStore(local);
    };

    if (!isSupabaseConfigured) {
      saveLocal();
      return { cloudSynced: false };
    }

    const { error } = await supabase
      .from("official_votes")
      .upsert(clean, { onConflict: "match_id" });

    if (error) {
      if (isMissingTableError(error)) {
        saveLocal();
        return { cloudSynced: false };
      }
      throw new Error(error.message);
    }

    return { cloudSynced: true };
  },

  async deleteOfficialVote(matchId) {
    const deleteLocal = () => {
      const local = readLocalStore();
      delete local.officialVotes[matchId];
      writeLocalStore(local);
    };

    if (!isSupabaseConfigured) {
      deleteLocal();
      return;
    }

    const { error } = await supabase
      .from("official_votes")
      .delete()
      .eq("match_id", matchId);

    if (error) {
      if (isMissingTableError(error)) {
        deleteLocal();
        return;
      }
      throw new Error(error.message);
    }
  },

  async upsertMarketOdds(priceKey, odds, updatedBy = "Gunners") {
    const now = new Date().toISOString();
    const num = Number(odds);
    const record = {
      price_key: priceKey,
      odds: Math.round(num * 100) / 100,
      updated_by: updatedBy,
      updated_at: now,
    };

    const saveLocal = () => {
      const local = readLocalStore();
      local.marketOdds[priceKey] = record;
      writeLocalStore(local);
    };

    if (!isSupabaseConfigured) {
      saveLocal();
      return { record, cloudSynced: false };
    }

    const { error } = await supabase
      .from("market_odds")
      .upsert(record, { onConflict: "price_key" });

    if (error) {
      if (isMissingTableError(error)) {
        saveLocal();
        return { record, cloudSynced: false };
      }
      throw new Error(error.message);
    }

    return { record, cloudSynced: true };
  },

  async deleteMarketOdds(priceKey) {
    const delLocal = () => {
      const local = readLocalStore();
      delete local.marketOdds[priceKey];
      writeLocalStore(local);
    };

    if (!isSupabaseConfigured) {
      delLocal();
      return;
    }

    const { error } = await supabase
      .from("market_odds")
      .delete()
      .eq("price_key", priceKey);

    if (error) {
      if (isMissingTableError(error)) {
        delLocal();
        return;
      }
      throw new Error(error.message);
    }
  },

  async syncMatchStats({ fixtures = [], mode = "2027" }) {
    const res = await fetch("/api/sync-match-stats", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ fixtures, mode }),
    });
    if (!res.ok) {
      let msg = `Sync failed (${res.status})`;
      try {
        const j = await res.json();
        if (j?.error) msg = j.error;
      } catch {
        // Ignore parse failure
      }
      throw new Error(msg);
    }
    const data = await res.json();
    const fetched = data?.stats || {};
    if (Object.keys(fetched).length > 0) {
      putIdbMatchStats(fetched).catch(() => {});
      const merged = { ...readLocalMatchStats(), ...fetched };
      writeLocalMatchStats(merged);

      // Also upsert via client Supabase if the server didn't have service key
      if (isSupabaseConfigured && !data.cloudSynced) {
        const rows = Object.values(fetched);
        const { error } = await supabase
          .from("match_stats")
          .upsert(rows, { onConflict: "match_id" });
        if (!error) data.cloudSynced = true;
      }
    }
    return data;
  },

  subscribeRealtime({
    onPredictionChange,
    onProfileChange,
    onThemeChange,
    onMultiChange,
    onIneligibleChange,
    onOfficialVoteChange,
    onMarketOddsChange,
    onMatchStatsChange,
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
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "saved_multis" },
        (payload) => onMultiChange?.(payload)
      )
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "ineligible_players" },
        (payload) => onIneligibleChange?.(payload)
      )
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "official_votes" },
        (payload) => onOfficialVoteChange?.(payload)
      )
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "market_odds" },
        (payload) => onMarketOddsChange?.(payload)
      )
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "match_stats" },
        (payload) => onMatchStatsChange?.(payload)
      )
      .subscribe((status) => {
        onStatusChange?.(status);
      });

    return () => {
      supabase.removeChannel(channel);
    };
  },
};
