import { useMemo } from "react";
import rosterData from "../../data/afl_roster_2027.json";
import { PLAYER_CAREER_BL } from "../../data/playerCareerBL";
import { RARITY_META, getClubSwatch } from "../../lib/cardsService";
import { hapticTap } from "../../lib/haptics";

const ROLE_LABELS = {
  M: "Midfielder",
  F: "Forward",
  D: "Defender",
  R: "Ruck",
  S: "Key / Swing",
  U: "Utility",
};

function normName(s) {
  return String(s || "")
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");
}

/**
 * #5 — Interactive "Why?" Post-Game Player Career Stat Breakdown Card.
 * Opens whenever a player taps a revealed player name in any Footy Daily Arcade game.
 */
export function ArcadeQuickPlayerCard({ playerName, onClose }) {
  const { rosterPlayer, careerTuple } = useMemo(() => {
    if (!playerName) return { rosterPlayer: null, careerTuple: null };
    const clean = String(playerName).trim();
    const key = normName(clean);
    const list = Array.isArray(rosterData?.players) ? rosterData.players : [];
    const rp =
      list.find((p) => p.name === clean) ||
      list.find((p) => normName(p.name) === key) ||
      null;

    let tuple = PLAYER_CAREER_BL[clean] || null;
    if (!tuple && rp && PLAYER_CAREER_BL[rp.name]) {
      tuple = PLAYER_CAREER_BL[rp.name];
    }
    if (!tuple) {
      const matchedKey = Object.keys(PLAYER_CAREER_BL).find(
        (k) => normName(k) === key
      );
      if (matchedKey) tuple = PLAYER_CAREER_BL[matchedKey];
    }
    return { rosterPlayer: rp, careerTuple: tuple };
  }, [playerName]);

  if (!playerName) return null;

  const club = rosterPlayer?.club || "AFL";
  const swatch = getClubSwatch(club);
  const rarity = RARITY_META[rosterPlayer?.rarity] || null;
  const guernsey =
    rosterPlayer?.guernsey && rosterPlayer.guernsey !== "TBC"
      ? `#${rosterPlayer.guernsey}`
      : rosterPlayer?.guernsey || null;

  const [
    games,
    avgBL,
    peakBL,
    eliteCnt,
    strongCnt,
    peakSeason,
    peakRound,
    peakOpp,
    peakStats,
    peakVotes,
    roleCode,
  ] = careerTuple || [];

  const roleLabel =
    rosterPlayer?.pos || ROLE_LABELS[roleCode] || "AFL Listed";

  return (
    <div
      className="bd bd-mob-sheet"
      style={{ zIndex: 1100 }}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose?.();
      }}
    >
      <div
        className="mod mod-mob-sheet arc-qpc-mod"
        role="dialog"
        aria-modal="true"
        aria-label={`${playerName} career stats`}
      >
        <div
          className="arc-qpc-banner"
          style={{
            background: `linear-gradient(135deg, ${swatch.primary}, ${swatch.secondary})`,
          }}
        >
          <div className="arc-qpc-banner-top">
            <span className="arc-qpc-club-chip">
              {club}
              {guernsey ? ` · ${guernsey}` : ""} · {roleLabel}
            </span>
            <button
              type="button"
              className="arc-qpc-close"
              onClick={() => {
                hapticTap(5);
                onClose?.();
              }}
              aria-label="Close"
            >
              &times;
            </button>
          </div>
          <div className="arc-qpc-title-row">
            <h3 className="arc-qpc-name">{rosterPlayer?.name || playerName}</h3>
            {rosterPlayer?.ovr && (
              <div className="arc-qpc-ovr-box">
                <strong>{rosterPlayer.ovr}</strong>
                <span>{rarity ? rarity.label : "OVR"}</span>
              </div>
            )}
          </div>
        </div>

        <div className="arc-qpc-body">
          {careerTuple ? (
            <>
              <div className="arc-qpc-kpis">
                <div className="arc-qpc-kpi">
                  <span>Career Games</span>
                  <strong>{games}</strong>
                  <small>2016–2026</small>
                </div>
                <div className="arc-qpc-kpi">
                  <span>Avg Rating</span>
                  <strong>{Number(avgBL).toFixed(1)}</strong>
                  <small>Brownlow /100</small>
                </div>
                <div className="arc-qpc-kpi">
                  <span>Peak Rating</span>
                  <strong>{peakBL}</strong>
                  <small>Career Best</small>
                </div>
                <div className="arc-qpc-kpi">
                  <span>Big Games</span>
                  <strong>{strongCnt}</strong>
                  <small>{eliteCnt} elite 90+</small>
                </div>
              </div>

              {peakStats && (
                <div className="arc-qpc-peak-box">
                  <div className="arc-qpc-peak-head">
                    <span>🔥 Career-Best Match</span>
                    <strong>
                      {peakSeason} R{peakRound} vs {peakOpp}
                    </strong>
                  </div>
                  <div className="arc-qpc-peak-line">
                    <code>{peakStats}</code>
                    {Number(peakVotes) > 0 && (
                      <span className="arc-qpc-votes-pill">
                        🏅 {peakVotes} Brownlow {peakVotes === 1 ? "Vote" : "Votes"}
                      </span>
                    )}
                  </div>
                </div>
              )}
            </>
          ) : (
            <div className="arc-qpc-empty">
              {rosterPlayer
                ? `2027 ${rosterPlayer.club} listed player (${rosterPlayer.pos}, OVR ${rosterPlayer.ovr}). No 2016–2026 AFL match archive yet.`
                : "Historical AFL career match archive not available for this player."}
            </div>
          )}

          <div className="arc-qpc-foot">
            <button
              type="button"
              className="btn nyt-pill-dark"
              style={{ width: "100%" }}
              onClick={() => {
                hapticTap(5);
                onClose?.();
              }}
            >
              Done
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
