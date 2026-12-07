import { useState } from "react";
import { CONFIG, clubName } from "../data/config";
import { FIXTURES, ROUNDS } from "../data/fixtures";
import { PLAYERS_BY_TEAM } from "../data/players";
import { matchConfirmationSummary } from "../lib/consensus";
import { ClubBadge } from "./ClubBadge";

function PlayerSelect({ match, value, other1, other2, onChange, label }) {
  return (
    <select
      className="sel"
      value={value}
      onChange={(e) => onChange(e.target.value)}
      aria-label={label}
    >
      <option value="">-- Select player --</option>
      {[match.h, match.a].map((club) => (
        <optgroup key={club} label={clubName(club)}>
          {(PLAYERS_BY_TEAM[club] || []).map((player) => {
            const used = (player === other1 || player === other2) && player !== value;
            return (
              <option key={`${club}-${player}`} value={player}>
                {player}
                {used ? " (already picked)" : ""}
              </option>
            );
          })}
        </optgroup>
      ))}
    </select>
  );
}

export function FixturesTab({
  currentSeat,
  predictions,
  onSaveVote,
  onDeleteVote,
  onBulkConfirm,
}) {
  const userSeat = currentSeat || CONFIG.USERS[0];
  const [mode, setMode] = useState(userSeat);
  const [round, setRound] = useState(ROUNDS[0] || 1);
  const [filter, setFilter] = useState("all");

  const activeMode = mode === CONFIG.AFL ? CONFIG.AFL : userSeat;
  const predMap = predictions[activeMode] || {};
  const games = FIXTURES.filter((m) => m.r === round);
  const confirmedCount = games.filter((m) => predMap[m.id]?.ok).length;
  const pct = games.length ? Math.round((confirmedCount / games.length) * 100) : 0;

  const readyRows = games
    .filter((m) => {
      const e = predMap[m.id];
      return (
        e &&
        !e.ok &&
        e.v3 &&
        e.v2 &&
        e.v1 &&
        e.v3 !== e.v2 &&
        e.v3 !== e.v1 &&
        e.v2 !== e.v1
      );
    })
    .map((m) => ({
      predictor: activeMode,
      match_id: m.id,
      ...predMap[m.id],
      ok: true,
    }));

  const filteredGames = games.filter((m) => {
    const isOk = Boolean(predMap[m.id]?.ok);
    if (filter === "done") return isOk;
    if (filter === "open") return !isOk;
    return true;
  });

  const roundIndex = ROUNDS.indexOf(round);

  return (
    <section>
      <div className="head">
        <div>
          <h2>Round Fixtures &amp; Vote Input</h2>
          <p className="sub">
            Assign 3, 2, and 1 Brownlow votes per match and confirm your tips.
          </p>
        </div>
        <div className="seg">
          <button
            type="button"
            className={activeMode === userSeat ? "active" : ""}
            onClick={() => setMode(userSeat)}
          >
            {userSeat}&apos;s Tips
          </button>
          <button
            type="button"
            className={activeMode === CONFIG.AFL ? "active" : ""}
            onClick={() => setMode(CONFIG.AFL)}
          >
            AFL.com.au (10% Control)
          </button>
        </div>
      </div>

      <div className="bar">
        <div className="bar-group">
          <button
            type="button"
            className="btn"
            disabled={roundIndex <= 0}
            onClick={() => roundIndex > 0 && setRound(ROUNDS[roundIndex - 1])}
            aria-label="Previous round"
          >
            &larr;
          </button>
          <select
            className="sel"
            style={{ width: "auto", minWidth: 165, fontWeight: 700 }}
            value={round}
            onChange={(e) => setRound(Number(e.target.value))}
            aria-label="Select round"
          >
            {ROUNDS.map((r) => {
              const rGames = FIXTURES.filter((m) => m.r === r);
              const rOk = rGames.filter((m) => predMap[m.id]?.ok).length;
              return (
                <option key={r} value={r}>
                  Round {r} ({rOk}/{rGames.length})
                </option>
              );
            })}
          </select>
          <button
            type="button"
            className="btn"
            disabled={roundIndex >= ROUNDS.length - 1}
            onClick={() =>
              roundIndex < ROUNDS.length - 1 && setRound(ROUNDS[roundIndex + 1])
            }
            aria-label="Next round"
          >
            &rarr;
          </button>

          <div className="seg">
            {[
              { id: "all", label: "All" },
              { id: "open", label: "Pending" },
              { id: "done", label: "Confirmed" },
            ].map((item) => (
              <button
                key={item.id}
                type="button"
                className={filter === item.id ? "active" : ""}
                onClick={() => setFilter(item.id)}
              >
                {item.label}
              </button>
            ))}
          </div>
        </div>

        <div className="bar-group">
          <div style={{ minWidth: 165 }}>
            <div
              className="sub"
              style={{ fontWeight: 600, marginBottom: 4, textAlign: "right" }}
            >
              {activeMode === CONFIG.AFL ? "AFL.com.au" : activeMode}:{" "}
              {confirmedCount}/{games.length} confirmed
            </div>
            <div className="progress-track">
              <div
                className={`progress-fill ${
                  confirmedCount === games.length && games.length > 0
                    ? "complete"
                    : ""
                }`}
                style={{ width: `${pct}%` }}
              />
            </div>
          </div>

          {readyRows.length > 0 && (
            <button
              type="button"
              className="btn btn-p btn-sm"
              onClick={() => onBulkConfirm(readyRows, round)}
            >
              Confirm Ready ({readyRows.length})
            </button>
          )}
        </div>
      </div>

      {filteredGames.length === 0 ? (
        <div className="card empty-state">
          <p className="sub">
            No {filter === "done" ? "confirmed" : "pending"} matches in Round{" "}
            {round}.
          </p>
        </div>
      ) : (
        <div className="grid">
          {filteredGames.map((match) => {
            const entry = predMap[match.id] || {
              v3: "",
              v2: "",
              v1: "",
              ok: false,
            };
            const any = Boolean(entry.v3 || entry.v2 || entry.v1);
            const all = Boolean(entry.v3 && entry.v2 && entry.v1);
            const dup =
              all &&
              (entry.v3 === entry.v2 ||
                entry.v3 === entry.v1 ||
                entry.v2 === entry.v1);

            const updateField = (field, val) => {
              onSaveVote(activeMode, match.id, {
                ...entry,
                [field]: val,
                ok: false,
              });
            };

            return (
              <article
                key={match.id}
                className={`card ${entry.ok && all && !dup ? "match-ok" : ""}`}
              >
                <div className="mh">
                  <div>
                    <div className="match-title">
                      <span>
                        <ClubBadge code={match.h} /> {clubName(match.h)}
                      </span>
                      <span
                        style={{
                          color: "var(--mut)",
                          fontWeight: 600,
                          fontSize: 12,
                        }}
                      >
                        vs
                      </span>
                      <span>
                        <ClubBadge code={match.a} /> {clubName(match.a)}
                      </span>
                    </div>
                    <div className="match-meta">
                      {match.id}
                      {match.v ? ` · ${match.v}` : ""} ·{" "}
                      <strong style={{ color: "var(--ink)" }}>
                        {matchConfirmationSummary(predictions, match.id)}
                      </strong>
                    </div>
                  </div>
                  {entry.ok && all && !dup ? (
                    <span className="pill p-ok">&#10003; Confirmed</span>
                  ) : (
                    <span className={`pill ${any ? "p-warn" : "p-no"}`}>
                      {any ? "Draft" : "Pending"}
                    </span>
                  )}
                </div>

                <div className="vr">
                  <span className="vl vl-3">3 Votes</span>
                  <PlayerSelect
                    match={match}
                    value={entry.v3}
                    other1={entry.v2}
                    other2={entry.v1}
                    label={`3 votes for ${match.id}`}
                    onChange={(v) => updateField("v3", v)}
                  />
                </div>
                <div className="vr">
                  <span className="vl vl-2">2 Votes</span>
                  <PlayerSelect
                    match={match}
                    value={entry.v2}
                    other1={entry.v3}
                    other2={entry.v1}
                    label={`2 votes for ${match.id}`}
                    onChange={(v) => updateField("v2", v)}
                  />
                </div>
                <div className="vr">
                  <span className="vl vl-1">1 Vote</span>
                  <PlayerSelect
                    match={match}
                    value={entry.v1}
                    other1={entry.v3}
                    other2={entry.v2}
                    label={`1 vote for ${match.id}`}
                    onChange={(v) => updateField("v1", v)}
                  />
                </div>

                {dup && (
                  <div className="err">
                    Pick 3 different players before confirming.
                  </div>
                )}

                <div className="card-actions">
                  <button
                    type="button"
                    className="btn btn-sm"
                    disabled={!any}
                    onClick={() => onDeleteVote(activeMode, match.id)}
                  >
                    Clear
                  </button>
                  <button
                    type="button"
                    className={`btn btn-sm ${entry.ok ? "btn-ok" : "btn-p"}`}
                    disabled={!all || dup}
                    onClick={() =>
                      onSaveVote(
                        activeMode,
                        match.id,
                        { ...entry, ok: true },
                        `${match.id} tips confirmed`
                      )
                    }
                  >
                    {entry.ok ? "✓ Confirmed" : "Confirm Tips"}
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
}
