import { useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import roster2027 from "../../data/afl_roster_2027.json";
import {
  BEST22_ALL_SLOTS,
  evaluateBest22Ratings,
  normBasePos,
} from "../../lib/cardsChemistry";
import {
  RARITY_META,
  getClubSwatch,
  inspectCollector,
} from "../../lib/cardsService";
import { hapticTap } from "../../lib/haptics";
import { PlayerCardTile } from "./PlayerCardTile";
import { QuarterMatchSimulator } from "./QuarterMatchSimulator";
import "./cards.css";

const ROSTER_BY_ID = Object.fromEntries(
  (Array.isArray(roster2027?.players) ? roster2027.players : []).map((p) => [
    p.id,
    p,
  ])
);

function buildViewerBest22Snapshot(viewerPlayerId, viewerCollection = {}) {
  const col = viewerCollection && typeof viewerCollection === "object" ? viewerCollection : {};
  const owned = [];
  for (const [id, entry] of Object.entries(col)) {
    if (!entry || Number(entry.totalPulled) < 1) continue;
    const card = ROSTER_BY_ID[id];
    if (!card) continue;
    owned.push({ ...card, variant: entry.variant || "base" });
  }
  if (!owned.length) return null;

  // Prefer saved local Best 22 slotMap if present
  const slotMap = {};
  const used = new Set();
  let captainId = "";
  let viceCaptainId = "";
  try {
    if (typeof window !== "undefined") {
      const raw = window.localStorage.getItem(
        `fda_cards_best22_v1_${viewerPlayerId || "guest"}`
      );
      const parsed = raw ? JSON.parse(raw) : null;
      if (parsed && typeof parsed === "object") {
        for (const slot of BEST22_ALL_SLOTS) {
          const cid = parsed[slot.id];
          if (cid && !used.has(cid) && col[cid]?.totalPulled >= 1 && ROSTER_BY_ID[cid]) {
            used.add(cid);
            slotMap[slot.id] = {
              ...ROSTER_BY_ID[cid],
              variant: col[cid]?.variant || "base",
            };
          }
        }
      }
      const lRaw = window.localStorage.getItem(
        `fda_cards_best22_leaders_v1_${viewerPlayerId || "guest"}`
      );
      const lParsed = lRaw ? JSON.parse(lRaw) : null;
      if (lParsed) {
        captainId = String(lParsed.captainId || "");
        viceCaptainId = String(lParsed.viceCaptainId || "");
      }
    }
  } catch {
    // ignore storage errors
  }

  // Fallback fill with best owned by natural position
  if (Object.keys(slotMap).length < Math.min(18, owned.length)) {
    const sorted = [...owned].sort((a, b) => (b.ovr || 0) - (a.ovr || 0));
    for (const slot of BEST22_ALL_SLOTS) {
      if (slotMap[slot.id] || slot.pos === "ANY") continue;
      const pick = sorted.find(
        (c) => !used.has(c.id) && normBasePos(c.pos) === slot.pos
      );
      if (pick) {
        used.add(pick.id);
        slotMap[slot.id] = pick;
      }
    }
    for (const slot of BEST22_ALL_SLOTS) {
      if (slotMap[slot.id]) continue;
      const pick = sorted.find((c) => !used.has(c.id));
      if (!pick) break;
      used.add(pick.id);
      slotMap[slot.id] = pick;
    }
  }

  const evalRes = evaluateBest22Ratings(slotMap, { captainId, viceCaptainId });
  const stars = Object.values(evalRes.bySlot)
    .map((r) => ({
      id: r.player.id,
      name: r.player.name,
      club: r.player.club,
      pos: r.slot.code,
      ovr: r.baseOvr,
      effectiveOvr: r.effectiveOvr,
      totalDelta: r.totalDelta,
    }))
    .sort((a, b) => b.effectiveOvr - a.effectiveOvr);

  return {
    effectiveAvgOvr: evalRes.effectiveAvgOvr,
    squadSize: evalRes.filledCount,
    topStars: stars.slice(0, 6),
    allRated: stars,
  };
}

function buildFriendlyExhibitionMatch(viewerSnap, mateData) {
  const userAvg = Number(viewerSnap?.effectiveAvgOvr) || 75;
  const oppAvg =
    Number(mateData?.best22?.effectiveAvgOvr || mateData?.best22?.avgOvr) || 75;
  const userStars = viewerSnap?.topStars || [];
  const oppStars = [...(mateData?.best22?.cards || [])]
    .map((c) => ({
      id: c.id,
      name: c.name,
      club: c.club,
      pos: c.slotCode || c.pos,
      ovr: c.ovr,
      effectiveOvr: c.effectiveOvr ?? c.ovr,
      totalDelta: c.totalDelta || 0,
    }))
    .sort((a, b) => (b.effectiveOvr || 0) - (a.effectiveOvr || 0))
    .slice(0, 6);

  const diff = userAvg - oppAvg;
  let uG = 0;
  let uB = 0;
  let oG = 0;
  let oB = 0;
  const quarters = [];
  for (let q = 1; q <= 4; q += 1) {
    const uEdge = Math.max(-1.8, Math.min(2.4, diff * 0.16));
    const qUG = Math.max(0, Math.round(2.5 + uEdge + (Math.random() * 3.4 - 1.2)));
    const qUB = Math.max(0, Math.round(1.8 + Math.random() * 3.2));
    const qOG = Math.max(0, Math.round(2.5 - uEdge * 0.65 + (Math.random() * 3.4 - 1.2)));
    const qOB = Math.max(0, Math.round(1.8 + Math.random() * 3.2));
    uG += qUG;
    uB += qUB;
    oG += qOG;
    oB += qOB;
    const uQ = qUG * 6 + qUB;
    const oQ = qOG * 6 + qOB;
    const uStar = userStars[Math.floor(Math.random() * Math.max(1, userStars.length))];
    const oStar = oppStars[Math.floor(Math.random() * Math.max(1, oppStars.length))];
    let highlight = "";
    if (uQ > oQ + 6) {
      highlight = `${uStar?.name || "Your Best 22"} breaks the game open in Q${q} (${qUG}.${qUB}).`;
    } else if (oQ > uQ + 6) {
      highlight = `${mateData.nickname}'s ${oStar?.name || "stars"} take over Q${q} (${qOG}.${qOB}).`;
    } else {
      highlight = `Neck-and-neck Q${q} between ${uStar?.name || "your mids"} and ${oStar?.name || mateData.nickname}!`;
    }
    const uScore = uG * 6 + uB;
    const oScore = oG * 6 + oB;
    quarters.push({
      quarter: q,
      label: q === 4 ? "FT" : `Q${q}`,
      qUserDisplay: `${qUG}.${qUB}`,
      qOppDisplay: `${qOG}.${qOB}`,
      userScore: uScore,
      userDisplay: `${uG}.${uB} (${uScore})`,
      oppScore: oScore,
      oppDisplay: `${oG}.${oB} (${oScore})`,
      margin: uScore - oScore,
      highlight,
    });
  }

  const uTotal = uG * 6 + uB;
  const oTotal = oG * 6 + oB;
  const outcome = uTotal > oTotal ? "win" : uTotal < oTotal ? "loss" : "draw";

  const bog = [...(viewerSnap?.allRated || [])]
    .map((p) => ({
      ...p,
      score: p.effectiveOvr + Math.random() * 14,
      disp: Math.max(14, Math.round(16 + (p.effectiveOvr - 65) * 0.4 + Math.random() * 10)),
      goals: Math.floor(Math.random() * 3),
    }))
    .sort((a, b) => b.score - a.score)
    .slice(0, 3)
    .map((p, i) => ({
      votes: 3 - i,
      id: p.id,
      name: p.name,
      statLine: p.goals > 0 ? `${p.disp}D · ${p.goals}G` : `${p.disp} Disposals`,
    }));

  return {
    stage: 1,
    name: `Friendly Exhibition · vs ${mateData.nickname}`,
    userLabel: "Your Best 22",
    oppClub: mateData.club || "",
    oppName: `${mateData.nickname}'s Best 22`,
    userAvgOvr: userAvg,
    oppAvgOvr: oppAvg,
    userLineup: userStars,
    oppLineup: oppStars,
    quarters,
    userDisplay: `${uG}.${uB} (${uTotal})`,
    oppDisplay: `${oG}.${oB} (${oTotal})`,
    userScore: uTotal,
    oppScore: oTotal,
    margin: uTotal - oTotal,
    outcome,
    won: outcome === "win",
    bog,
  };
}

/**
 * 1-Tap Read-Only "Inspect Collector" Modal + Friendly Best 22 Exhibition Match vs Mate.
 */
export function CollectorInspectModal({
  viewerPlayerId,
  viewerCollection = {},
  targetPlayerId,
  initialTab = "showcase",
  onToast,
  onClose,
}) {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [errMsg, setErrMsg] = useState("");
  const [tab, setTab] = useState(initialTab);
  const [exhibitionMatch, setExhibitionMatch] = useState(null);
  const [exhibitionFinal, setExhibitionFinal] = useState(null);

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

  const viewerSnap = useMemo(
    () => buildViewerBest22Snapshot(viewerPlayerId, viewerCollection),
    [viewerPlayerId, viewerCollection]
  );

  if (!targetPlayerId) return null;

  const isMe =
    String(viewerPlayerId || "").toLowerCase() ===
    String(targetPlayerId || "").toLowerCase();
  const sw = data?.club ? getClubSwatch(data.club) : null;
  const canPlayExhibition =
    !isMe &&
    Boolean(viewerSnap && viewerSnap.squadSize >= 5) &&
    Boolean(data?.best22?.cards?.length >= 5);

  const launchFriendlyExhibition = () => {
    if (!canPlayExhibition || !data) return;
    hapticTap(10);
    setExhibitionFinal(null);
    setExhibitionMatch(buildFriendlyExhibitionMatch(viewerSnap, data));
  };

  const handleShareExhibition = async () => {
    const m = exhibitionFinal || exhibitionMatch;
    if (!m || !data) return;
    hapticTap(6);
    const text = [
      `🏟️ Footy Daily Arcade · Best 22 Friendly Exhibition`,
      `Your Best 22 (Eff ${m.userAvgOvr}) ${m.userDisplay} vs ${data.nickname} (Eff ${m.oppAvgOvr}) ${m.oppDisplay}`,
      m.margin > 0
        ? `🏆 Won by ${m.margin} pts!`
        : m.margin < 0
          ? `Lost by ${Math.abs(m.margin)} pts`
          : `🤝 Draw!`,
    ].join("\n");
    try {
      await navigator.clipboard.writeText(text);
      onToast?.("Friendly Exhibition score copied!", "ok");
    } catch {
      onToast?.("Could not copy automatically.", "err");
    }
  };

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
                🏟️ Best 22 ({data.best22?.effectiveAvgOvr || data.best22?.avgOvr || "—"})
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
                <div className="collector-b22-summary" style={{ flexWrap: "wrap" }}>
                  <div>
                    <span>
                      Effective Team OVR:{" "}
                      <strong>
                        {data.best22?.effectiveAvgOvr || data.best22?.avgOvr || "—"}
                      </strong>
                    </span>
                    {data.best22?.baseAvgOvr > 0 && (
                      <span className="sub" style={{ fontSize: 12, marginLeft: 6 }}>
                        (Base {data.best22.baseAvgOvr})
                      </span>
                    )}
                  </div>
                  {canPlayExhibition && (
                    <button
                      type="button"
                      className="btn btn-sm btn-p"
                      onClick={launchFriendlyExhibition}
                    >
                      {exhibitionMatch
                        ? "🔁 Rematch Friendly"
                        : `⚔️ Play Friendly vs ${data.nickname}`}
                    </button>
                  )}
                </div>

                {/* Friendly Exhibition Simulator (Zero Rewards, Live Half-Time Tactics!) */}
                {exhibitionMatch && (
                  <div style={{ marginTop: 8, marginBottom: 10 }}>
                    <div className="collector-exh-head">
                      <span className="sub" style={{ fontSize: 11.5 }}>
                        🎮 Friendly Exhibition (No Rewards · Live Half-Time Coach&apos;s Move)
                      </span>
                      <div style={{ display: "flex", gap: 6 }}>
                        {exhibitionFinal && (
                          <button
                            type="button"
                            className="btn btn-sm"
                            onClick={handleShareExhibition}
                          >
                            📤 Share Score
                          </button>
                        )}
                        <button
                          type="button"
                          className="btn btn-sm"
                          onClick={() => {
                            setExhibitionMatch(null);
                            setExhibitionFinal(null);
                          }}
                        >
                          Close Match
                        </button>
                      </div>
                    </div>
                    <QuarterMatchSimulator
                      matches={[exhibitionMatch]}
                      startCompleted={false}
                      allowTacticalShift
                      onAllFinished={(finalM) => setExhibitionFinal(finalM)}
                    />
                  </div>
                )}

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
