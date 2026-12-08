/**
 * Compact inline SVG cumulative vote trend sparkline for Top 10 & Leaderboard rows.
 * Visualizes whether a player started hot & faded vs surged in recent rounds.
 */
export function Sparkline({ rnd = {}, lastR = 1, color = "var(--acc)", width = 56, height = 18 }) {
  const maxR = Math.max(1, lastR);
  if (maxR < 2) return null;

  const pts = [];
  let acc = 0;
  for (let r = 1; r <= maxR; r += 1) {
    acc += Number(rnd[r]) || 0;
    pts.push({ r, v: acc });
  }

  const maxV = Math.max(1, pts[pts.length - 1]?.v || 1);
  const padX = 2.5;
  const padY = 2.5;
  const innerW = width - padX * 2;
  const innerH = height - padY * 2;

  const coords = pts.map((pt, idx) => {
    const x = padX + (idx / (pts.length - 1)) * innerW;
    const y = padY + innerH - (pt.v / maxV) * innerH;
    return { x, y };
  });

  const linePath = coords
    .map((c, i) => `${i === 0 ? "M" : "L"}${c.x.toFixed(1)},${c.y.toFixed(1)}`)
    .join(" ");
  const last = coords[coords.length - 1];

  // Detect recent surge: >= 45% of total votes polled in the last third of rounds
  const recentStart = Math.max(0, Math.floor(pts.length * 0.65) - 1);
  const recentGain = (pts[pts.length - 1]?.v || 0) - (pts[recentStart]?.v || 0);
  const isSurging = maxV > 0 && recentGain / maxV >= 0.45;
  const stroke = isSurging ? "var(--ok)" : color;

  return (
    <svg
      width={width}
      height={height}
      viewBox={`0 0 ${width} ${height}`}
      className="spark-svg"
      role="img"
      aria-label={isSurging ? "Surging vote trend" : "Cumulative vote trend"}
    >
      <path
        d={linePath}
        fill="none"
        stroke={stroke}
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      {last && <circle cx={last.x} cy={last.y} r="2.2" fill={stroke} />}
    </svg>
  );
}
