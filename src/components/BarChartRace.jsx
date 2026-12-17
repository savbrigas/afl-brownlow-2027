import { useEffect, useMemo, useState } from "react";
import { clubColor } from "../data/config";
import { formatVotes } from "../lib/consensus";
import { shortPlayerName } from "../lib/format";
import { hapticTap } from "../lib/haptics";
import { ClubBadge } from "./ClubBadge";

const SPEEDS = [
  { id: "slow", label: "0.7x", ms: 920 },
  { id: "normal", label: "1x", ms: 580 },
  { id: "fast", label: "1.8x", ms: 320 },
];

const ROW_H = 38;
const MAX_ROWS = 10;

export function BarChartRace({ list = [], lastR = 1, ineligible = {}, onOpenPlayer }) {
  const [curRound, setCurRound] = useState(lastR);
  const [playing, setPlaying] = useState(false);
  const [speedId, setSpeedId] = useState("normal");

  const effectiveRound = Math.min(Math.max(1, curRound), Math.max(1, lastR));
  const speedMs = SPEEDS.find((s) => s.id === speedId)?.ms || 580;

  // Precompute cumulative vote frames for every round 1..lastR
  const { frames, contenders } = useMemo(() => {
    if (!list.length || lastR < 1) {
      return { frames: {}, contenders: [] };
    }
    const frameMap = {};
    const contenderSet = new Map();

    // Limit candidate pool to top 30 season players for speed
    const pool = list.slice(0, 32);

    for (let r = 1; r <= lastR; r += 1) {
      const scored = [];
      for (let i = 0; i < pool.length; i += 1) {
        const pl = pool[i];
        let cum = 0;
        for (let k = 1; k <= r; k += 1) {
          cum += Number(pl.rnd?.[k]) || 0;
        }
        if (cum > 0) {
          scored.push({
            p: pl.p,
            c: pl.c,
            cum: Math.round(cum * 100) / 100,
          });
        }
      }
      scored.sort((a, b) => b.cum - a.cum || a.p.localeCompare(b.p));
      const top = scored.slice(0, MAX_ROWS);
      const rankMap = {};
      top.forEach((item, idx) => {
        rankMap[item.p] = { rank: idx, cum: item.cum };
        if (!contenderSet.has(item.p)) {
          contenderSet.set(item.p, { p: item.p, c: item.c });
        }
      });
      frameMap[r] = {
        top,
        rankMap,
        leaderVotes: top[0]?.cum || 1,
      };
    }

    return {
      frames: frameMap,
      contenders: Array.from(contenderSet.values()),
    };
  }, [list, lastR]);

  useEffect(() => {
    if (!playing) return undefined;
    const id = window.setInterval(() => {
      setCurRound((prev) => {
        if (prev >= lastR) {
          setPlaying(false);
          return lastR;
        }
        return prev + 1;
      });
    }, speedMs);
    return () => window.clearInterval(id);
  }, [playing, lastR, speedMs]);

  if (!list.length || lastR < 2) {
    return (
      <p className="sub" style={{ padding: "10px 0" }}>
        Need at least 2 confirmed rounds to play the animated bar-chart race.
      </p>
    );
  }

  const activeFrame = frames[effectiveRound] || {
    top: [],
    rankMap: {},
    leaderVotes: 1,
  };
  const leader = activeFrame.top[0] || null;
  const visibleCount = Math.max(4, activeFrame.top.length);

  const handlePlayPause = () => {
    hapticTap(8);
    if (playing) {
      setPlaying(false);
    } else {
      if (effectiveRound >= lastR) {
        setCurRound(1);
      }
      setPlaying(true);
    }
  };

  return (
    <div className="bcr-wrap">
      <div className="bcr-controls">
        <div className="bcr-ctrl-left">
          <button
            type="button"
            className="btn btn-p btn-sm"
            onClick={handlePlayPause}
          >
            {playing
              ? "⏸ Pause"
              : effectiveRound >= lastR
              ? "▶ Replay R1→R" + lastR
              : "▶ Play Race"}
          </button>
          <div className="seg bcr-speed-seg" role="group" aria-label="Race speed">
            {SPEEDS.map((s) => (
              <button
                key={s.id}
                type="button"
                className={speedId === s.id ? "active" : ""}
                onClick={() => {
                  hapticTap(4);
                  setSpeedId(s.id);
                }}
              >
                {s.label}
              </button>
            ))}
          </div>
        </div>

        <div className="bcr-round-badge">
          <span className="bcr-r-num">Round {effectiveRound}</span>
          <span className="sub" style={{ fontSize: 11 }}>
            / {lastR}
          </span>
          {leader && (
            <span className="bcr-r-leader">
              · &#127942; {shortPlayerName(leader.p)} ({formatVotes(leader.cum, true)}v)
            </span>
          )}
        </div>
      </div>

      <div className="bcr-scrubber-row">
        <span className="sub" style={{ fontSize: 11 }}>R1</span>
        <input
          type="range"
          min={1}
          max={lastR}
          value={effectiveRound}
          onChange={(e) => {
            setPlaying(false);
            setCurRound(Number(e.target.value));
          }}
          className="bcr-slider"
          aria-label="Scrub Brownlow bar-chart race round"
        />
        <span className="sub" style={{ fontSize: 11 }}>R{lastR}</span>
      </div>

      <div
        className="bcr-stage"
        style={{ height: visibleCount * ROW_H + 6 }}
        role="list"
        aria-label={`Round ${effectiveRound} Brownlow Top ${visibleCount} race`}
      >
        {contenders.map((pl) => {
          const pos = activeFrame.rankMap[pl.p];
          const isVisible = Boolean(pos);
          const rank = isVisible ? pos.rank : MAX_ROWS;
          const cum = isVisible ? pos.cum : 0;
          const pct = isVisible
            ? Math.max(8, Math.round((cum / Math.max(activeFrame.leaderVotes, 1)) * 1000) / 10)
            : 0;
          const color = clubColor(pl.c);
          const isSusp = Boolean(ineligible?.[pl.p]);

          return (
            <button
              key={pl.p}
              type="button"
              role="listitem"
              className={`bcr-row ${rank === 0 ? "is-leader" : ""} ${
                !isVisible ? "is-hidden" : ""
              }`}
              style={{
                transform: `translate3d(0, ${rank * ROW_H}px, 0)`,
              }}
              tabIndex={isVisible ? 0 : -1}
              aria-hidden={!isVisible}
              onClick={() => onOpenPlayer?.(pl.p)}
            >
              <span className={`bcr-rank ${rank === 0 ? "is-1" : ""}`}>
                {isVisible ? rank + 1 : ""}
              </span>
              <span className="bcr-who">
                <ClubBadge code={pl.c} showCode={false} />
                <span className="bcr-name" title={pl.p}>
                  <span className="name-full">{pl.p}</span>
                  <span className="name-short">{shortPlayerName(pl.p)}</span>
                </span>
                {isSusp && <span className="inelig-pill">OUT</span>}
              </span>
              <span className="bcr-track">
                <span
                  className="bcr-bar"
                  style={{
                    width: `${pct}%`,
                    background:
                      rank === 0
                        ? `linear-gradient(90deg, ${color} 0%, #d4af37 100%)`
                        : color,
                  }}
                />
              </span>
              <span className="bcr-val">{formatVotes(cum, true)}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
