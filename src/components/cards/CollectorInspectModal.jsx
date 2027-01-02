import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import {
  RARITY_META,
  getClubSwatch,
  inspectCollector,
} from "../../lib/cardsService";
import { hapticTap } from "../../lib/haptics";
import { PlayerCardTile } from "./PlayerCardTile";
import "./cards.css";

/**
 * 1-Tap Read-Only "Inspect Collector" Modal.
 * Opens when tapping any player row on the Album %, Best 22, Prestige, or Clash & Sim leaderboards.
 */
export function CollectorInspectModal({
  viewerPlayerId,
  targetPlayerId,
  initialTab = "showcase",
  onClose,
}) {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [errMsg, setErrMsg] = useState("");
  const [tab, setTab] = useState(initialTab);

  useEffect(() => {
    let active = true;
    if (!targetPlayerId) return undefined;
    inspectCollector(viewerPlayerId, targetPlayerId)
      .then((res) => {
        if (!active) return;
        setData(res.collector || null);
      })
      .catch((err) => {
        if (!active) return;
        setErrMsg(err?.message || "Could not load collector.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [viewerPlayerId, targetPlayerId]);

  useEffect(() => {
    const onKey = (e) => {
      if (e.key === "Escape") onClose?.();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  if (!targetPlayerId) return null;

  const isMe =
    String(viewerPlayerId || "").toLowerCase() ===
    String(targetPlayerId || "").toLowerCase();
  const sw = data?.club ? getClubSwatch(data.club) : null;

  return createPortal(
    <div
      className="bd bd-mob-sheet"
      style={{ zIndex: 1260 }}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose?.();
      }}
    >
      <div
        className="mod mod-mob-sheet collector-inspect-mod"
        role="dialog"
        aria-modal="true"
        aria-label="Inspect Collector"
      >
        <div className="mod-head">
          <div style={{ display: "flex", alignItems: "center", gap: 8, minWidth: 0 }}>
            {sw && (
              <span
                className="binder-club-dot"
                style={{ width: 14, height: 14, background: sw.primary }}
              />
            )}
            <div style={{ minWidth: 0 }}>
              <div className="arc-kicker">
                2027 COLLECTOR PROFILE
                {data?.isFoundingCollector ? " · 🏅 FOUNDING" : ""}
              </div>
              <h2 style={{ margin: "2px 0 0", fontSize: 18, fontWeight: 900 }}>
                {data?.nickname || "Loading..."}
                {isMe ? " (You)" : ""}
              </h2>
            </div>
          </div>
          <button
            type="button"
            className="btn btn-sm"
            onClick={() => {
              hapticTap(5);
              onClose?.();
            }}
            aria-label="Close"
          >
            &times;
          </button>
        </div>

        {loading ? (
          <div className="sub" style={{ textAlign: "center", padding: "36px 0" }}>
            Loading collector&apos;s binder &amp; Best 22...
          </div>
        ) : errMsg || !data ? (
          <div className="sub" style={{ textAlign: "center", padding: "28px 0" }}>
            {errMsg || "Collector profile not found."}
          </div>
        ) : (
          <div className="collector-inspect-body">
            {/* Compact 4-Column Hairline Stats */}
            <div className="arc-pcard-hairline">
              <div className="arc-pcard-hl-cell">
                <strong>
                  {data.uniqueOwned}/{data.totalRoster}
                </strong>
                <span>{data.completionPct}% Album</span>
              </div>
              <div className="arc-pcard-hl-cell">
                <strong>✨ {data.foilCount + data.holoCount}</strong>
                <span>Foil &amp; Holo</span>
              </div>
              <div className="arc-pcard-hl-cell">
                <strong>👑 {data.legendaryCount}</strong>
                <span>Legendaries</span>
              </div>
              <div className="arc-pcard-hl-cell">
                <strong>{data.clubsCompleted}/18</strong>
                <span>Clubs 100%</span>
              </div>
            </div>

            {!isMe && (data.theyHaveYouNeed > 0 || data.youHaveTheyNeed > 0) && (
              <div className="collector-diff-pill">
                <span>
                  🔍 They own <strong>{data.theyHaveYouNeed}</strong> cards you still need
                </span>
                <span>
                  · You own <strong>{data.youHaveTheyNeed}</strong> they need
                </span>
              </div>
            )}

            <div className="seg" style={{ width: "100%" }}>
              <button
                type="button"
                style={{ flex: 1 }}
                className={tab === "showcase" ? "active" : ""}
                onClick={() => {
                  hapticTap(5);
                  setTab("showcase");
                }}
              >
                ✨ Showcase &amp; Rarest
              </button>
              <button
                type="button"
                style={{ flex: 1 }}
                className={tab === "best22" ? "active" : ""}
                onClick={() => {
                  hapticTap(5);
                  setTab("best22");
                }}
              >
                🏟️ Best 22 ({data.best22?.avgOvr || "—"})
              </button>
              <button
                type="button"
                style={{ flex: 1 }}
                className={tab === "clubs" ? "active" : ""}
                onClick={() => {
                  hapticTap(5);
                  setTab("clubs");
                }}
              >
                📊 18 Clubs
              </button>
            </div>

            {tab === "showcase" ? (
              <div className="collector-inspect-sec">
                {data.showcase?.length > 0 && (
                  <>
                    <div className="collector-inspect-lbl">⭐ Pinned Showcase</div>
                    <div className="collector-showcase-grid">
                      {data.showcase.map((c) => (
                        <PlayerCardTile
                          key={c.id}
                          card={c}
                          owned
                          variant={c.variant}
                          totalPulled={c.totalPulled}
                          isFounding={c.founding}
                          compact
                        />
                      ))}
                    </div>
                  </>
                )}

                <div className="collector-inspect-lbl" style={{ marginTop: 10 }}>
                  💎 Rarest Cards in Binder
                </div>
                <div className="collector-rarest-grid">
                  {(data.rarestCards || []).map((c) => {
                    const cSw = getClubSwatch(c.club);
                    const rar = RARITY_META[c.rarity] || RARITY_META.common;
                    return (
                      <div key={c.id} className="collector-mini-card">
                        <span
                          className="collector-mini-bar"
                          style={{
                            background: `linear-gradient(90deg, ${cSw.primary}, ${cSw.accent})`,
                          }}
                        />
                        <div className="collector-mini-top">
                          <strong>{c.ovr}</strong>
                          <span>
                            {c.variant === "gold_holo"
                              ? "🌟"
                              : c.variant === "silver_foil"
                                ? "✨"
                                : ""}
                            {rar.label}
                          </span>
                        </div>
                        <div className="collector-mini-name">{c.name}</div>
                        <small>
                          {c.club} · {c.pos}
                        </small>
                      </div>
                    );
                  })}
                </div>
              </div>
            ) : tab === "best22" ? (
              <div className="collector-inspect-sec">
                <div className="collector-b22-summary">
                  <span>
                    Effective Team OVR: <strong>{data.best22?.effectiveAvgOvr || data.best22?.avgOvr || "—"}</strong>
                  </span>
                  {data.best22?.baseAvgOvr > 0 && (
                    <span className="sub" style={{ fontSize: 12 }}>
                      (Base {data.best22.baseAvgOvr})
                    </span>
                  )}
                </div>
                <div className="collector-rarest-grid">
                  {(data.best22?.cards || []).map((c) => {
                    const cSw = getClubSwatch(c.club);
                    const isCap = c.id === data.best22?.captainId;
                    const isVc = c.id === data.best22?.viceCaptainId;
                    const d = Number(c.totalDelta) || 0;
                    return (
                      <div key={c.id} className="collector-mini-card">
                        <span
                          className="collector-mini-bar"
                          style={{
                            background: `linear-gradient(90deg, ${cSw.primary}, ${cSw.accent})`,
                          }}
                        />
                        <div className="collector-mini-top">
                          <strong>
                            {c.effectiveOvr ?? c.ovr}
                            {d !== 0 && (
                              <small
                                style={{
                                  marginLeft: 3,
                                  fontSize: 10,
                                  color: d > 0 ? "#16a34a" : "#dc2626",
                                }}
                              >
                                {d > 0 ? `+${d}` : d}
                              </small>
                            )}
                          </strong>
                          <span>
                            {isCap ? "👑 C" : isVc ? "⭐ VC" : c.slotCode || c.pos}
                          </span>
                        </div>
                        <div className="collector-mini-name">{c.name}</div>
                        <small>
                          {c.club}
                          {c.variant === "gold_holo"
                            ? " · 🌟 Holo"
                            : c.variant === "silver_foil"
                              ? " · ✨ Foil"
                              : ""}
                        </small>
                      </div>
                    );
                  })}
                </div>
              </div>
            ) : (
              <div className="collector-clubs-list">
                {(data.byClub || []).map((cl) => {
                  const cSw = getClubSwatch(cl.club);
                  return (
                    <div key={cl.club} className="collector-club-row">
                      <span className="collector-club-name">
                        <span
                          className="binder-club-dot"
                          style={{ background: cSw.primary }}
                        />
                        <strong>{cSw.name}</strong>
                      </span>
                      <div className="collector-club-bar-wrap">
                        <div
                          className="collector-club-bar-fill"
                          style={{
                            width: `${cl.pct}%`,
                            background: cSw.primary,
                          }}
                        />
                      </div>
                      <span className="collector-club-val">
                        {cl.owned}/{cl.total} ({cl.pct}%)
                      </span>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </div>
    </div>,
    document.body
  );
}
