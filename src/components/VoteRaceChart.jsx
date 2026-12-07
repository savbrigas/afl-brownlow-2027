import { ROUNDS } from "../data/fixtures";
import { formatVotes } from "../lib/consensus";

const PALETTE = ["#c89b3c", "#2563eb", "#dc2626", "#16a34a", "#0891b2"];

export function VoteRaceChart({ topPlayers, lastRound, onOpenPlayer }) {
  if (!topPlayers.length || lastRound < 1) return null;

  const contenders = topPlayers.slice(0, 5);
  const rounds = ROUNDS.filter((r) => r <= lastRound);
  const W = 680;
  const H = 220;
  const padL = 38;
  const padR = 16;
  const padT = 16;
  const padB = 30;
  const plotW = W - padL - padR;
  const plotH = H - padT - padB;

  const series = contenders.map((pl, idx) => {
    const pts = rounds.reduce((acc, r) => {
      const prev = acc.length ? acc[acc.length - 1].v : 0;
      acc.push({ r, v: prev + (pl.rnd[r] || 0) });
      return acc;
    }, []);
    return { pl, color: PALETTE[idx % PALETTE.length], pts };
  });

  const highest = Math.max(
    3,
    ...series.flatMap((s) => s.pts.map((pt) => pt.v))
  );
  const maxCum = Math.ceil(highest / 3) * 3 || 3;

  const xAt = (i) =>
    rounds.length <= 1
      ? padL + plotW / 2
      : padL + (i / (rounds.length - 1)) * plotW;
  const yAt = (v) => padT + plotH - (v / maxCum) * plotH;

  const yTicks = [0, Math.round(maxCum / 3), Math.round((maxCum * 2) / 3), maxCum];
  const xStep = rounds.length > 12 ? 2 : 1;

  return (
    <div className="card" style={{ marginBottom: 16 }}>
      <div className="ch">
        <div>
          <h3>Brownlow Vote Trajectory (Top 5)</h3>
          <p className="sub">
            Cumulative consensus votes from Round 1 through Round {lastRound}.
          </p>
        </div>
      </div>

      <div className="legend-row">
        {series.map((s) => (
          <button
            key={s.pl.p}
            type="button"
            className="legend-pill"
            onClick={() => onOpenPlayer(s.pl.p)}
          >
            <span
              style={{
                width: 9,
                height: 9,
                borderRadius: "50%",
                background: s.color,
                display: "inline-block",
              }}
            />
            <span>{s.pl.p}</span>
            <span style={{ color: "var(--mut)" }}>
              ({formatVotes(s.pl.tot, true)})
            </span>
          </button>
        ))}
      </div>

      <div style={{ width: "100%", overflowX: "auto" }}>
        <svg
          viewBox={`0 0 ${W} ${H}`}
          style={{ width: "100%", minWidth: 420, height: "auto", display: "block" }}
          role="img"
          aria-label="Top 5 Brownlow vote trajectory chart"
        >
          {yTicks.map((t) => (
            <g key={t}>
              <line
                x1={padL}
                y1={yAt(t)}
                x2={W - padR}
                y2={yAt(t)}
                stroke="var(--bd)"
                strokeDasharray="3,3"
              />
              <text
                x={padL - 8}
                y={yAt(t) + 4}
                textAnchor="end"
                fill="var(--mut)"
                fontSize="12"
              >
                {t}
              </text>
            </g>
          ))}

          {rounds.map((r, i) =>
            i % xStep === 0 || i === rounds.length - 1 ? (
              <text
                key={r}
                x={xAt(i)}
                y={H - 8}
                textAnchor="middle"
                fill="var(--mut)"
                fontSize="12"
              >
                R{r}
              </text>
            ) : null
          )}

          {series.map((s) => {
            const d = s.pts
              .map(
                (pt, i) =>
                  `${i === 0 ? "M" : "L"}${xAt(i).toFixed(1)},${yAt(pt.v).toFixed(1)}`
              )
              .join(" ");
            return (
              <g key={s.pl.p}>
                <path
                  d={d}
                  fill="none"
                  stroke={s.color}
                  strokeWidth="2.5"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
                {s.pts.map((pt, i) => (
                  <circle
                    key={pt.r}
                    cx={xAt(i)}
                    cy={yAt(pt.v)}
                    r="3.6"
                    fill={s.color}
                    stroke="var(--sf)"
                    strokeWidth="1.5"
                  >
                    <title>
                      {s.pl.p} — Round {pt.r}: {formatVotes(pt.v, true)} votes
                    </title>
                  </circle>
                ))}
              </g>
            );
          })}
        </svg>
      </div>
    </div>
  );
}
