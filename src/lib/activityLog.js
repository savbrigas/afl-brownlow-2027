import { CONFIG } from "../data/config";
import { FIXTURES } from "../data/fixtures";

const LOG_KEY = `${CONFIG.LOCAL_STORAGE_KEY}_activity_log`;
const SEEN_KEY = `${CONFIG.LOCAL_STORAGE_KEY}_activity_seen`;

const FIXTURE_BY_ID = {};
FIXTURES.forEach((m) => {
  FIXTURE_BY_ID[m.id] = m;
});

export function readActivityLog() {
  try {
    const arr = JSON.parse(localStorage.getItem(LOG_KEY) || "[]");
    return Array.isArray(arr) ? arr : [];
  } catch {
    return [];
  }
}

export function recordActivity({ type = "info", actor = "System", title, detail = "", target = null }) {
  try {
    const existing = readActivityLog();
    const item = {
      id: `act_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      type,
      actor,
      title,
      detail,
      target,
      ts: new Date().toISOString(),
    };
    const next = [item, ...existing].slice(0, 50);
    localStorage.setItem(LOG_KEY, JSON.stringify(next));
    return item;
  } catch {
    return null;
  }
}

export function getActivitySeenTs() {
  try {
    return Number(localStorage.getItem(SEEN_KEY) || "0") || 0;
  } catch {
    return 0;
  }
}

export function markActivitySeen() {
  try {
    localStorage.setItem(SEEN_KEY, String(Date.now()));
  } catch {
    // ignore
  }
}

export function formatRelativeTime(iso) {
  if (!iso) return "";
  const ms = Date.parse(iso);
  if (Number.isNaN(ms)) return "";
  const diffSec = Math.max(0, Math.floor((Date.now() - ms) / 1000));
  if (diffSec < 60) return "just now";
  if (diffSec < 3600) return `${Math.floor(diffSec / 60)}m ago`;
  if (diffSec < 86400) return `${Math.floor(diffSec / 3600)}h ago`;
  const days = Math.floor(diffSec / 86400);
  if (days < 14) return `${days}d ago`;
  return new Date(ms).toLocaleDateString();
}

/**
 * Merge local logged events with live timestamped crew predictions, synced match stats,
 * and ineligible flags so all devices immediately see recent crew activity.
 */
export function buildCombinedActivityFeed({
  predictions = {},
  matchStats = {},
  ineligible = {},
  injuries = {},
  localLog = [],
}) {
  const items = [];

  // 1. Local logged events (backups, syncs, toggles, alerts)
  (localLog || []).forEach((ev) => {
    items.push({
      ...ev,
      ms: Date.parse(ev.ts) || 0,
    });
  });

  // 2. Derived crew vote confirmations (grouped by predictor + round so feed stays readable)
  const groupedVotes = {};
  [...CONFIG.USERS, CONFIG.AFL].forEach((seat) => {
    const map = predictions?.[seat] || {};
    Object.entries(map).forEach(([matchId, entry]) => {
      if (!entry?.ok || !entry.updated_at) return;
      const ms = Date.parse(entry.updated_at);
      if (Number.isNaN(ms)) return;
      const fix = FIXTURE_BY_ID[matchId];
      const round = fix?.r || 0;
      const key = `${seat}_R${round}`;
      if (!groupedVotes[key]) {
        groupedVotes[key] = {
          seat,
          round,
          count: 0,
          latestMs: 0,
          latestMatchId: matchId,
          latestV3: entry.v3,
        };
      }
      groupedVotes[key].count += 1;
      if (ms > groupedVotes[key].latestMs) {
        groupedVotes[key].latestMs = ms;
        groupedVotes[key].latestMatchId = matchId;
        groupedVotes[key].latestV3 = entry.v3;
      }
    });
  });

  Object.values(groupedVotes).forEach((g) => {
    const label = g.seat === CONFIG.AFL ? "AFL.com.au" : g.seat;
    const fix = FIXTURE_BY_ID[g.latestMatchId];
    items.push({
      id: `vote_${g.seat}_R${g.round}`,
      type: "vote",
      actor: label,
      title:
        g.count === 1 && fix
          ? `${label} locked in R${g.round} ${fix.h} vs ${fix.a}`
          : `${label} confirmed ${g.count} Round ${g.round} tips`,
      detail: g.latestV3 ? `Latest 3v: ${g.latestV3}` : "",
      target: { kind: "round", round: g.round },
      ts: new Date(g.latestMs).toISOString(),
      ms: g.latestMs,
    });
  });

  // 3. Derived synced match stats (grouped by round)
  const syncedRounds = {};
  Object.values(matchStats || {}).forEach((msRow) => {
    if (!msRow?.synced_at) return;
    const ms = Date.parse(msRow.synced_at);
    if (Number.isNaN(ms)) return;
    const r = Number(msRow.round) || 1;
    if (!syncedRounds[r]) {
      syncedRounds[r] = { round: r, count: 0, latestMs: 0, isPreview: false };
    }
    syncedRounds[r].count += 1;
    if (msRow.is_preview) syncedRounds[r].isPreview = true;
    if (ms > syncedRounds[r].latestMs) syncedRounds[r].latestMs = ms;
  });

  Object.values(syncedRounds).forEach((sr) => {
    items.push({
      id: `stats_R${sr.round}`,
      type: "stats",
      actor: "Match Sync",
      title: `Round ${sr.round} box scores ready (${sr.count} game${sr.count === 1 ? "" : "s"})`,
      detail: sr.isPreview ? "2026 Preview box scores loaded" : "Live AFL box scores cached",
      target: { kind: "round", round: sr.round },
      ts: new Date(sr.latestMs).toISOString(),
      ms: sr.latestMs,
    });
  });

  // 4. Derived ineligible flags
  Object.values(ineligible || {}).forEach((row) => {
    if (!row?.player || !row.updated_at) return;
    const ms = Date.parse(row.updated_at);
    if (Number.isNaN(ms)) return;
    items.push({
      id: `inelig_${row.player}`,
      type: "flag",
      actor: row.flagged_by || "Crew",
      title: `${row.player} flagged Ineligible`,
      detail: row.reason || "Suspended",
      target: { kind: "player", player: row.player },
      ts: row.updated_at,
      ms,
    });
  });

  // 5. Derived injury tags
  Object.entries(injuries || {}).forEach(([player, info]) => {
    if (!info?.updated_at) return;
    const ms = Date.parse(info.updated_at);
    if (Number.isNaN(ms)) return;
    items.push({
      id: `inj_${player}`,
      type: "injury",
      actor: info.updated_by || "Crew",
      title: `${player} tagged Injured (Out ${info.gamesOut || 1}g)`,
      detail: info.note || "",
      target: { kind: "player", player },
      ts: info.updated_at,
      ms,
    });
  });

  return items
    .filter((i) => i.ms > 0)
    .sort((a, b) => b.ms - a.ms)
    .slice(0, 35);
}
