import { useState } from "react";
import { CONFIG, clubName } from "../data/config";
import { FIXTURES } from "../data/fixtures";
import { PLAYER_TO_CLUB } from "../data/players";
import { calcStandings, formatCount, formatVotes } from "../lib/consensus";
import { ClubBadge } from "./ClubBadge";

export function PlayerModal({
  playerName,
  predictions,
  ineligible,
  onToggleIneligible,
  onClose,
}) {
  const [reason, setReason] = useState("Suspended");

  if (!playerName) return null;

  const club = PLAYER_TO_CLUB[playerName] || "";
  const ineligInfo = ineligible?.[playerName] || null;
  const cons = calcStandings(predictions, "Consensus", 1, 24).list.find(
    (x) => x.p === playerName
  );
  const sources = [...CONFIG.USERS, CONFIG.AFL];

  const byRound = [];
  FIXTURES.forEach((m) => {
    const hits = {};
    let any = false;
    sources.forEach((src) => {
      const e = predictions[src]?.[m.id];
      if (!e || !e.ok) return;
      const pts =
        e.v3 === playerName
          ? 3
          : e.v2 === playerName
          ? 2
          : e.v1 === playerName
          ? 1
          : 0;
      if (pts) {
        hits[src] = pts;
        any = true;
      }
    });
    if (any) {
      byRound.push({ m, hits, consV: cons?.rnd?.[m.r] || 0 });
    }
  });

  return (
    <div
      className="bd"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        className="mod mod-wide"
        role="dialog"
        aria-modal="true"
        aria-label={`${playerName} vote breakdown`}
      >
        <div className="mod-head">
          <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
            <ClubBadge code={club} />
            <div>
              <h3
                style={{
                  margin: 0,
                  fontSize: 18,
                  fontWeight: 800,
                  display: "flex",
                  alignItems: "center",
                  gap: 8,
                  flexWrap: "wrap",
                }}
              >
                <span>{playerName}</span>
                {ineligInfo && (
                  <span className="inelig-pill">INELIGIBLE</span>
                )}
              </h3>
              <div className="sub">
                {clubName(club)} · Consensus Total:{" "}
                <strong>{cons ? formatVotes(cons.tot, true) : "0"}</strong>{" "}
                votes
              </div>
            </div>
          </div>
          <button
            type="button"
            className="btn btn-sm"
            onClick={onClose}
            aria-label="Close"
          >
            &times;
          </button>
        </div>

        {onToggleIneligible && (
          <div
            className={`inelig-bar ${ineligInfo ? "is-flagged" : ""}`}
          >
            {ineligInfo ? (
              <>
                <div className="inelig-bar-text">
                  <strong>Ineligible for Brownlow Medal</strong>
                  <span className="sub" style={{ fontSize: 12 }}>
                    {" "}
                    · {ineligInfo.reason} (flagged by {ineligInfo.flagged_by})
                  </span>
                </div>
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={() => onToggleIneligible(playerName, false)}
                >
                  Restore Eligible
                </button>
              </>
            ) : (
              <>
                <input
                  type="text"
                  className="inp inelig-reason-inp"
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                  placeholder="Reason (e.g. Suspended R6)"
                  aria-label="Ineligibility reason"
                />
                <button
                  type="button"
                  className="btn btn-sm btn-danger"
                  onClick={() =>
                    onToggleIneligible(
                      playerName,
                      true,
                      reason.trim() || "Suspended"
                    )
                  }
                >
                  Flag Ineligible
                </button>
              </>
            )}
          </div>
        )}

        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fit, minmax(105px, 1fr))",
            gap: 8,
            marginBottom: 14,
          }}
        >
          {sources.map((src) => {
            const rec = calcStandings(predictions, src, 1, 24).list.find(
              (x) => x.p === playerName
            );
            return (
              <div key={src} className="kpi" style={{ padding: "10px 12px" }}>
                <div className="kpi-lbl">
                  {src === CONFIG.AFL ? "AFL.com.au" : src}
                </div>
                <div className="kpi-val" style={{ fontSize: 17 }}>
                  {rec ? formatVotes(rec.tot, false) : "0"}
                </div>
                <div className="kpi-sub">
                  {rec
                    ? `${formatCount(rec.c3, false)}/${formatCount(
                        rec.c2,
                        false
                      )}/${formatCount(rec.c1, false)}`
                    : "0/0/0"}
                </div>
              </div>
            );
          })}
        </div>

        <div
          style={{
            overflowX: "auto",
            border: "1px solid var(--bd)",
            borderRadius: 10,
          }}
        >
          <table className="tbl">
            <thead>
              <tr>
                <th>Rnd</th>
                <th>Match</th>
                <th className="r">Consensus</th>
                {sources.map((s) => (
                  <th key={s} className="r">
                    {s === CONFIG.AFL ? "AFL" : s}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {byRound.length > 0 ? (
                byRound.map((row) => (
                  <tr key={row.m.id}>
                    <td>
                      <strong>R{row.m.r}</strong>
                    </td>
                    <td>
                      <ClubBadge code={row.m.h} /> vs{" "}
                      <ClubBadge code={row.m.a} />
                    </td>
                    <td className="r">
                      <strong>{formatVotes(row.consV, true)}</strong>
                    </td>
                    {sources.map((s) => (
                      <td key={s} className="r">
                        {row.hits[s] ? (
                          <span
                            className={`vc ${
                              row.hits[s] === 3
                                ? "v-hi"
                                : row.hits[s] === 2
                                ? "v-md"
                                : "v-lo"
                            }`}
                          >
                            {row.hits[s]}
                          </span>
                        ) : (
                          <span style={{ color: "var(--bd)" }}>&ndash;</span>
                        )}
                      </td>
                    ))}
                  </tr>
                ))
              ) : (
                <tr>
                  <td
                    colSpan={8}
                    className="sub"
                    style={{ textAlign: "center", padding: 16 }}
                  >
                    No individual confirmed votes recorded yet.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
