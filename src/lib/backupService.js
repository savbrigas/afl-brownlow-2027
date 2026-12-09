import { CONFIG } from "../data/config";
import { isSupabaseConfigured, supabase } from "./supabaseClient";

const LOCAL_BACKUPS_KEY = `${CONFIG.LOCAL_STORAGE_KEY}_backup_vault_v1`;
const MAX_LOCAL_SNAPSHOTS = 12;

function isMissingTable(error) {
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

export function countVoteEntries(predictions = {}) {
  let total = 0;
  let confirmed = 0;
  [...CONFIG.USERS, CONFIG.AFL].forEach((seat) => {
    const map = predictions?.[seat];
    if (!map) return;
    Object.values(map).forEach((e) => {
      if (e && (e.v3 || e.v2 || e.v1)) {
        total += 1;
        if (e.ok) confirmed += 1;
      }
    });
  });
  return { total, confirmed };
}

export function countOfficialEntries(officialVotes = {}) {
  return Object.values(officialVotes || {}).filter(
    (e) => e && (e.v3 || e.v2 || e.v1)
  ).length;
}

export function buildFullBackupPayload({
  predictions,
  officialVotes = {},
  ineligible = {},
  savedMultis = [],
  marketOdds = {},
  theme = null,
}) {
  return {
    version: 2,
    exportedAt: new Date().toISOString(),
    pred: predictions,
    officialVotes,
    ineligible,
    savedMultis,
    marketOdds,
    theme,
  };
}

export function downloadBackupJson(payload, prefix = "afl_brownlow_2027_backup") {
  const dateStamp = new Date().toISOString().slice(0, 10);
  const blob = new Blob([JSON.stringify(payload, null, 2)], {
    type: "application/json",
  });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = `${prefix}_${dateStamp}.json`;
  a.click();
  URL.revokeObjectURL(a.href);
}

function readLocalVault() {
  try {
    const raw = JSON.parse(localStorage.getItem(LOCAL_BACKUPS_KEY) || "[]");
    return Array.isArray(raw) ? raw : [];
  } catch {
    return [];
  }
}

function writeLocalVault(list) {
  try {
    localStorage.setItem(
      LOCAL_BACKUPS_KEY,
      JSON.stringify((list || []).slice(0, MAX_LOCAL_SNAPSHOTS))
    );
  } catch {
    // If localStorage quota is tight, trim to newest 4 snapshots and retry
    try {
      localStorage.setItem(
        LOCAL_BACKUPS_KEY,
        JSON.stringify((list || []).slice(0, 4))
      );
    } catch {
      // Ignore storage error
    }
  }
}

export const backupService = {
  /**
   * Save a full season snapshot to BOTH browser local vault AND Supabase cloud vote_backups.
   * Never throws on missing cloud table so pre-destructive safety backups always succeed locally.
   */
  async createSnapshot({
    label,
    reason = "manual",
    createdBy = "Gunners",
    predictions,
    officialVotes = {},
    ineligible = {},
    savedMultis = [],
    marketOdds = {},
    theme = null,
  }) {
    const { total: voteCount } = countVoteEntries(predictions);
    const officialCount = countOfficialEntries(officialVotes);
    const payload = buildFullBackupPayload({
      predictions,
      officialVotes,
      ineligible,
      savedMultis,
      marketOdds,
      theme,
    });
    const nowIso = new Date().toISOString();
    const localId = `local_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;

    const snapshotObj = {
      id: localId,
      label: label || `Manual Backup (${nowIso.slice(0, 10)})`,
      reason,
      created_by: createdBy || "Gunners",
      vote_count: voteCount,
      official_count: officialCount,
      payload,
      created_at: nowIso,
      storage: "local",
    };

    // Always persist to local ring buffer first
    const existingLocal = readLocalVault();
    writeLocalVault([snapshotObj, ...existingLocal]);

    // Also persist to Supabase cloud vault when configured
    if (isSupabaseConfigured) {
      try {
        const { data, error } = await supabase
          .from("vote_backups")
          .insert({
            label: snapshotObj.label,
            reason: snapshotObj.reason,
            created_by: snapshotObj.created_by,
            vote_count: voteCount,
            official_count: officialCount,
            payload,
          })
          .select("id, label, reason, created_by, vote_count, official_count, payload, created_at")
          .single();

        if (!error && data) {
          const cloudSnap = { ...data, storage: "cloud" };
          // Update local mirror entry id so we don't duplicate when listing
          const nextLocal = [
            cloudSnap,
            ...existingLocal.filter((x) => x.id !== localId),
          ];
          writeLocalVault(nextLocal);
          return { snapshot: cloudSnap, cloudSynced: true };
        }
        if (error && !isMissingTable(error)) {
          return { snapshot: snapshotObj, cloudSynced: false, warning: error.message };
        }
      } catch {
        // Keep local snapshot
      }
    }

    return { snapshot: snapshotObj, cloudSynced: false };
  },

  /**
   * Fetch all available snapshots from Supabase cloud + local browser vault (deduplicated, newest first).
   */
  async listSnapshots() {
    const localList = readLocalVault();
    let cloudList = [];
    let cloudVaultReady = false;

    if (isSupabaseConfigured) {
      try {
        const { data, error } = await supabase
          .from("vote_backups")
          .select(
            "id, label, reason, created_by, vote_count, official_count, payload, created_at"
          )
          .order("created_at", { ascending: false })
          .limit(20);
        if (!error && Array.isArray(data)) {
          cloudVaultReady = true;
          cloudList = data.map((row) => ({ ...row, storage: "cloud" }));
        }
      } catch {
        // Fallback to local list
      }
    }

    const byId = new Map();
    cloudList.forEach((s) => byId.set(s.id, s));
    localList.forEach((s) => {
      if (!byId.has(s.id)) byId.set(s.id, s);
    });

    const merged = Array.from(byId.values()).sort(
      (a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
    );

    return { snapshots: merged, cloudVaultReady };
  },

  async deleteSnapshot(id) {
    const localList = readLocalVault().filter((s) => s.id !== id);
    writeLocalVault(localList);

    if (isSupabaseConfigured && !String(id).startsWith("local_")) {
      try {
        await supabase.from("vote_backups").delete().eq("id", id);
      } catch {
        // Ignore if table missing
      }
    }
  },
};
