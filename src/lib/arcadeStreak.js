// Daily streaks: ANY one completed game keeps the streak alive.
// Finishing every live game in a day earns a "streak freeze" (max 2) that
// automatically covers a missed day. Derived purely from saved results, so no DB changes.

export const MAX_FREEZES = 2;

function addDays(dateKey, n) {
  const [y, m, d] = dateKey.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + n));
  return dt.toISOString().slice(0, 10);
}

export function calcStreak(rows = [], playerId, todayKey, liveGameCount = 12) {
  const perDay = new Map();
  for (const r of rows || []) {
    if (r.player_id !== playerId || !r.date_key || r.date_key > todayKey) continue;
    if (!perDay.has(r.date_key)) perDay.set(r.date_key, new Set());
    perDay.get(r.date_key).add(r.game_id);
  }
  const empty = {
    streak: 0, best: 0, freezes: 0, playedToday: false, atRisk: false,
    playedDays: new Set(), frozenDays: new Set(), fullDays: new Set(),
  };
  if (!perDay.size) return empty;

  const days = [...perDay.keys()].sort();
  let streak = 0;
  let best = 0;
  let freezes = 0;
  const playedDays = new Set();
  const frozenDays = new Set();
  const fullDays = new Set();

  for (let d = days[0]; d <= todayKey; d = addDays(d, 1)) {
    const games = perDay.get(d);
    if (games && games.size > 0) {
      streak += 1;
      playedDays.add(d);
      if (games.size >= liveGameCount) {
        fullDays.add(d);
        freezes = Math.min(MAX_FREEZES, freezes + 1);
      }
      best = Math.max(best, streak);
    } else if (d === todayKey) {
      // today still in progress: neither breaks nor extends
    } else if (freezes > 0) {
      freezes -= 1;
      frozenDays.add(d);
    } else {
      streak = 0;
    }
  }
  const playedToday = perDay.has(todayKey);
  return {
    streak, best, freezes, playedToday,
    atRisk: !playedToday && streak > 0,
    playedDays, frozenDays, fullDays,
  };
}

export function lastNDays(todayKey, n = 28) {
  return Array.from({ length: n }, (_, i) => addDays(todayKey, i - (n - 1)));
}
