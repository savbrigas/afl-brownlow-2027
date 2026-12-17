/**
 * Smart "Sanity Check" Guard for 3-2-1 vote confirmations.
 * Checks picked players against suspended/ineligible flags, injury list,
 * synced match team selection (did they play?), and quiet/subbed-off stat lines.
 */

export function getVoteSanityWarnings(
  entry,
  matchStat = null,
  ineligible = {},
  injuries = {}
) {
  if (!entry) return [];
  const picks = [
    { pts: 3, name: entry.v3 },
    { pts: 2, name: entry.v2 },
    { pts: 1, name: entry.v1 },
  ].filter((x) => Boolean(x.name));

  if (picks.length === 0) return [];

  const syncedPlayers = Array.isArray(matchStat?.players) ? matchStat.players : [];
  const hasFullBoxScore = syncedPlayers.length >= 18;
  const statsByName = {};
  if (hasFullBoxScore) {
    syncedPlayers.forEach((pl) => {
      if (pl?.p) statsByName[pl.p] = pl;
    });
  }

  const warnings = [];
  picks.forEach(({ pts, name }) => {
    if (ineligible?.[name]) {
      const reason = ineligible[name].reason;
      warnings.push({
        key: `inelig-${pts}-${name}`,
        tone: "warn",
        text: `${pts}v ${name} is flagged INELIGIBLE${reason ? ` (${reason})` : ""} — can poll votes, cannot win the medal.`,
      });
    }

    if (hasFullBoxScore) {
      const stat = statsByName[name];
      if (!stat) {
        warnings.push({
          key: `dnp-${pts}-${name}`,
          tone: "danger",
          text: `${pts}v ${name} wasn't in the synced match team selection — double-check they played.`,
        });
      } else {
        const di =
          Number(stat.di) ||
          (Number(stat.ki) || 0) + (Number(stat.hb) || 0);
        const gl = Number(stat.gl) || 0;
        const tk = Number(stat.tk) || 0;
        if (di < 10 && gl === 0 && tk < 5) {
          warnings.push({
            key: `quiet-${pts}-${name}`,
            tone: "warn",
            text: `${pts}v ${name} had a quiet line (${di}D, ${gl}G, ${tk}T) — possible sub or early injury?`,
          });
        }
      }
    } else if (injuries?.[name]) {
      const inj = injuries[name];
      warnings.push({
        key: `inj-${pts}-${name}`,
        tone: "warn",
        text: `${pts}v ${name} is on the injury list${inj.note ? ` (${inj.note})` : ` (out ${inj.gamesOut || 1}g)`}.`,
      });
    }
  });

  return warnings;
}
