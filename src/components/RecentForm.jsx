import { formatVotes } from "../lib/consensus";

/**
 * Compact "Last 5 Games" form callout replacing the trend sparkline.
 * Renders up to the 5 most recent played rounds as crisp color-coded vote pills
 * plus a recent-form callout badge (with fire indicator when running hot).
 */
export function RecentForm({ rnd = {}, lastR = 1, dec = true, maxGames = 5 }) {
  if (!lastR || lastR < 1) return null;

  const startR = Math.max(1, lastR - maxGames + 1);
  const recent = [];
  let sum = 0;
  let streak = 0;
  let streakAlive = true;

  for (let r = startR; r <= lastR; r += 1) {
    const v = Number(rnd[r]) || 0;
    sum += v;
    recent.push({ r, v });
  }

  for (let i = recent.length - 1; i >= 0; i -= 1) {
    if (streakAlive && recent[i].v > 0) {
      streak += 1;
    } else {
      streakAlive = false;
    }
  }

  const isHot = sum >= 6 || streak >= 3;
  const tooltip = `${recent
    .map((x) => `R${x.r}: ${x.v > 0 ? `${formatVotes(x.v, dec)}v` : "0"}`)
    .join(" · ")} (${formatVotes(sum, dec)}v in last ${recent.length})`;

  return (
    <div className="rf-wrap" title={tooltip} aria-label={tooltip}>
      <div className="rf-pips">
        {recent.map((x) => {
          const cls =
            x.v >= 2.5
              ? "rf-hi"
              : x.v >= 1.5
              ? "rf-md"
              : x.v > 0
              ? "rf-lo"
              : "rf-zero";
          const txt =
            x.v >= 0.75
              ? String(Math.round(x.v))
              : x.v > 0
              ? "½"
              : "·";
          return (
            <span key={x.r} className={`rf-pip ${cls}`}>
              {txt}
            </span>
          );
        })}
      </div>
      {sum > 0 && (
        <span className={`rf-sum ${isHot ? "rf-hot" : ""}`}>
          {isHot ? "🔥" : ""}
          {formatVotes(sum, dec)}
        </span>
      )}
    </div>
  );
}
