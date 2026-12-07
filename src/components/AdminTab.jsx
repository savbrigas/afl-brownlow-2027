import { useMemo, useState } from "react";
import { CONFIG, DEFAULT_THEME, clubName } from "../data/config";
import { ROUNDS } from "../data/fixtures";
import { PLAYERS_BY_TEAM, PLAYER_TO_CLUB } from "../data/players";
import { parsePastedVotes } from "../lib/voteImporter";
import { ClubBadge } from "./ClubBadge";

const SORTED_CLUBS = Object.keys(CONFIG.CLUBS).sort((a, b) =>
  clubName(a).localeCompare(clubName(b))
);

const PUSH_TEMPLATES = [
  {
    id: "nudge",
    label: "Weekly Nudge",
    title: "Brownlow Tips Reminder",
    body: "Boys — get your 3-2-1 votes locked in before the next round kicks off!",
  },
  {
    id: "consensus",
    label: "Leaderboard Shakeup",
    title: "Consensus Leaderboard Updated",
    body: "Big movement on the 2027 Brownlow Consensus board — jump in and check the new Top 10!",
  },
  {
    id: "multi",
    label: "Multi Time",
    title: "Sportsbet Value Multi Ready",
    body: "Check the Bet Builder tab — fresh value legs are up against Sportsbet odds.",
  },
  {
    id: "night",
    label: "Brownlow Night",
    title: "Brownlow Night Live Count!",
    body: "Count is live! Follow our Tipster Accuracy Scoreboard & Saved Multis in the Insights tab.",
  },
];

export function AdminTab({
  isAdmin,
  theme,
  profiles,
  predictions,
  subCounts,
  ineligible = {},
  officialVotesCount = 0,
  isCloudMode,
  onUpdateTheme,
  onToggleAdmin,
  onToggleIneligible,
  onImportBackup,
  onBulkImportVotes,
  onSeedDemo,
  onSeedOfficialDemo,
  onClearVotes,
  onClearOfficialVotes,
  onRunWeeklyReminder,
  onSendCustomPush,
  onToast,
}) {
  const [reminding, setReminding] = useState(false);
  const [sendingCustom, setSendingCustom] = useState(false);
  const [pushTitle, setPushTitle] = useState("2027 AFL Brownlow Update");
  const [pushBody, setPushBody] = useState(
    "Don't forget to lock in your 3-2-1 votes for this round!"
  );
  const [pushTargets, setPushTargets] = useState(() => [...CONFIG.USERS]);

  const [impTarget, setImpTarget] = useState(CONFIG.AFL);
  const [impRound, setImpRound] = useState("AUTO");
  const [impText, setImpText] = useState("");
  const [importing, setImporting] = useState(false);

  const [seeding, setSeeding] = useState(null);
  const [flagClub, setFlagClub] = useState("COL");
  const [flagPlayer, setFlagPlayer] = useState(
    () => (PLAYERS_BY_TEAM.COL || [])[0] || ""
  );
  const [flagReason, setFlagReason] = useState("Suspended");

  const impPreview = useMemo(
    () =>
      impText.trim()
        ? parsePastedVotes(
            impText,
            impRound === "AUTO" ? null : Number(impRound)
          )
        : { parsed: [], errors: [] },
    [impText, impRound]
  );

  if (!isAdmin) {
    return (
      <section>
        <div className="card">
          <p className="sub">Admin access required.</p>
        </div>
      </section>
    );
  }

  const handleExportJson = () => {
    const payload = JSON.stringify(
      { exportedAt: new Date().toISOString(), pred: predictions, theme },
      null,
      2
    );
    const blob = new Blob([payload], { type: "application/json" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = "afl_brownlow_2027_backup.json";
    a.click();
    URL.revokeObjectURL(a.href);
    onToast("Season backup JSON downloaded");
  };

  const handleFileChange = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const parsed = JSON.parse(await file.text());
      if (!parsed || typeof parsed.pred !== "object") {
        throw new Error("Invalid backup file format");
      }
      await onImportBackup(parsed);
    } catch {
      onToast("Could not import JSON backup");
    }
    e.target.value = "";
  };

  const handleReminderClick = async () => {
    setReminding(true);
    try {
      await onRunWeeklyReminder();
    } finally {
      setReminding(false);
    }
  };

  return (
    <section>
      <div className="head">
        <div>
          <h2>Admin Customisation</h2>
          <p className="sub">
            {isCloudMode
              ? "Changes sync live to Supabase for all connected devices."
              : "Theme customisation, predictor roles, and season backup tools."}
          </p>
        </div>
      </div>

      <div className="adm-g">
        <div className="card">
          <div className="ch">
            <div>
              <h3>Aesthetics &amp; Colour Scheme</h3>
              <p className="sub">
                Apply presets or pick custom brand colours and card radii.
              </p>
            </div>
          </div>

          <div
            style={{
              fontSize: 12,
              fontWeight: 700,
              marginBottom: 8,
              color: "var(--mut)",
              textTransform: "uppercase",
              letterSpacing: "0.04em",
            }}
          >
            Presets
          </div>
          <div className="pre-g">
            {CONFIG.PRESETS.map((p) => (
              <button
                key={p.id}
                type="button"
                className={`pre ${theme.id === p.id ? "active" : ""}`}
                onClick={() => onUpdateTheme({ ...p }, `Applied ${p.name}`)}
              >
                <span className="sw" style={{ background: p.brand }} />
                <span className="sw" style={{ background: p.acc }} />
                <span>{p.name}</span>
              </button>
            ))}
          </div>

          <div
            style={{
              fontSize: 12,
              fontWeight: 700,
              marginBottom: 8,
              color: "var(--mut)",
              textTransform: "uppercase",
              letterSpacing: "0.04em",
            }}
          >
            Custom Colours
          </div>
          <div className="cp-g">
            <label className="cp">
              <span>Brand Colour</span>
              <input
                type="color"
                value={theme.brand}
                onChange={(e) =>
                  onUpdateTheme({ ...theme, id: "custom", brand: e.target.value })
                }
              />
            </label>
            <label className="cp">
              <span>Accent Colour</span>
              <input
                type="color"
                value={theme.acc}
                onChange={(e) =>
                  onUpdateTheme({ ...theme, id: "custom", acc: e.target.value })
                }
              />
            </label>
            <label className="cp">
              <span>Light Background</span>
              <input
                type="color"
                value={theme.bgL}
                onChange={(e) =>
                  onUpdateTheme({ ...theme, id: "custom", bgL: e.target.value })
                }
              />
            </label>
            <label className="cp">
              <span>Dark Background</span>
              <input
                type="color"
                value={theme.bgD}
                onChange={(e) =>
                  onUpdateTheme({ ...theme, id: "custom", bgD: e.target.value })
                }
              />
            </label>
          </div>

          <div className="fg">
            <label htmlFor="cRad">Card Corner Style</label>
            <select
              id="cRad"
              className="sel"
              value={theme.rad}
              onChange={(e) =>
                onUpdateTheme({ ...theme, rad: Number(e.target.value) })
              }
            >
              <option value={6}>Sharp (6px)</option>
              <option value={12}>Rounded (12px)</option>
              <option value={18}>Soft (18px)</option>
            </select>
          </div>

          <div style={{ marginTop: 12 }}>
            <button
              type="button"
              className="btn btn-sm"
              onClick={() =>
                onUpdateTheme({ ...DEFAULT_THEME }, "Theme reset to defaults")
              }
            >
              Reset Defaults
            </button>
          </div>
        </div>

        <div className="rd-col">
          <div className="card">
            <div className="ch">
              <div>
                <h3>Predictor Roles &amp; Alerts</h3>
                <p className="sub">
                  Admin privileges and subscribed push devices per predictor.
                </p>
              </div>
            </div>
            {CONFIG.USERS.map((seat) => {
              const prof = profiles[seat] || {};
              const isPrimary = CONFIG.ADMINS.includes(seat);
              const votedCount = Object.values(predictions[seat] || {}).filter(
                (e) => e && e.ok
              ).length;
              const devices = subCounts?.[seat] || 0;

              return (
                <div key={seat} className="u-row">
                  <div>
                    <strong>{seat}</strong>
                    <div className="sub" style={{ fontSize: 12 }}>
                      {votedCount} confirmed ·{" "}
                      {devices > 0
                        ? `${devices} alert device${devices === 1 ? "" : "s"}`
                        : "Alerts off"}
                    </div>
                  </div>
                  <div>
                    {isPrimary ? (
                      <span className="role">Primary Admin</span>
                    ) : (
                      <label
                        style={{
                          display: "inline-flex",
                          alignItems: "center",
                          gap: 6,
                          fontSize: 12,
                          fontWeight: 600,
                          cursor: "pointer",
                        }}
                      >
                        <input
                          type="checkbox"
                          checked={Boolean(prof.is_admin)}
                          onChange={(e) => onToggleAdmin(seat, e.target.checked)}
                        />
                        Admin
                      </label>
                    )}
                  </div>
                </div>
              );
            })}
          </div>

          <div className="card">
            <div className="ch">
              <div>
                <h3>Push Notifications</h3>
                <p className="sub">
                  Compose &amp; send custom alerts immediately, or fire the
                  smart weekly reminder for mates with pending tips.
                </p>
              </div>
            </div>

            <div className="push-tpl-row">
              {PUSH_TEMPLATES.map((tpl) => (
                <button
                  key={tpl.id}
                  type="button"
                  className="btn btn-sm"
                  onClick={() => {
                    setPushTitle(tpl.title);
                    setPushBody(tpl.body);
                  }}
                >
                  {tpl.label}
                </button>
              ))}
            </div>

            <div className="fg">
              <label htmlFor="pushTitleInp">Notification Title</label>
              <input
                id="pushTitleInp"
                type="text"
                className="inp"
                value={pushTitle}
                onChange={(e) => setPushTitle(e.target.value)}
                placeholder="e.g. Round 8 Tips Reminder"
              />
            </div>

            <div className="fg">
              <label htmlFor="pushBodyInp">Message</label>
              <textarea
                id="pushBodyInp"
                rows={2}
                className="inp"
                style={{ resize: "vertical" }}
                value={pushBody}
                onChange={(e) => setPushBody(e.target.value)}
                placeholder="Write your push notification message..."
              />
            </div>

            <div className="fg">
              <label>Recipients</label>
              <div className="push-rcpt-row">
                <button
                  type="button"
                  className={`btn btn-sm ${
                    pushTargets.length === CONFIG.USERS.length ? "btn-p" : ""
                  }`}
                  onClick={() =>
                    setPushTargets(
                      pushTargets.length === CONFIG.USERS.length
                        ? []
                        : [...CONFIG.USERS]
                    )
                  }
                >
                  All Mates
                </button>
                {CONFIG.USERS.map((seat) => {
                  const checked = pushTargets.includes(seat);
                  const devCount = subCounts?.[seat] || 0;
                  return (
                    <label
                      key={seat}
                      className={`elig-toggle ${checked ? "rcpt-on" : ""}`}
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={(e) =>
                          setPushTargets((prev) =>
                            e.target.checked
                              ? [...new Set([...prev, seat])]
                              : prev.filter((s) => s !== seat)
                          )
                        }
                      />
                      <span>
                        {seat} ({devCount})
                      </span>
                    </label>
                  );
                })}
              </div>
            </div>

            <div className="bar-group">
              <button
                type="button"
                className="btn btn-sm btn-p"
                disabled={
                  sendingCustom ||
                  !isCloudMode ||
                  !pushTitle.trim() ||
                  !pushBody.trim() ||
                  pushTargets.length === 0
                }
                onClick={async () => {
                  setSendingCustom(true);
                  try {
                    await onSendCustomPush?.({
                      title: pushTitle.trim(),
                      body: pushBody.trim(),
                      targetSeats: pushTargets,
                    });
                  } finally {
                    setSendingCustom(false);
                  }
                }}
              >
                {sendingCustom ? "Sending..." : "Send Push Now"}
              </button>

              <button
                type="button"
                className="btn btn-sm"
                disabled={reminding || !isCloudMode}
                onClick={handleReminderClick}
              >
                {reminding
                  ? "Checking..."
                  : "Send Weekly Reminder Now"}
              </button>
            </div>
          </div>

          <div className="card">
            <div className="ch">
              <div>
                <h3>Quick Paste Importer (AFL.com.au &amp; Brownlow Night)</h3>
                <p className="sub">
                  Paste 3-2-1 votes copied from AFL.com.au or Brownlow Night
                  text/CSV to bulk-lock an entire round in one tap. Also accepts
                  automated pushes via <code>POST /api/sync-votes</code>.
                </p>
              </div>
            </div>

            <div className="bb-pair" style={{ marginBottom: 10 }}>
              <div className="fg" style={{ marginBottom: 0 }}>
                <label htmlFor="impTargetSel">Import Target</label>
                <select
                  id="impTargetSel"
                  className="sel"
                  value={impTarget}
                  onChange={(e) => setImpTarget(e.target.value)}
                >
                  <option value={CONFIG.AFL}>AFL.com.au (10% Control)</option>
                  <option value="official">Official Brownlow Night Votes</option>
                </select>
              </div>
              <div className="fg" style={{ marginBottom: 0 }}>
                <label htmlFor="impRoundSel">Round Hint</label>
                <select
                  id="impRoundSel"
                  className="sel"
                  value={impRound}
                  onChange={(e) => setImpRound(e.target.value)}
                >
                  <option value="AUTO">Auto-detect from Match ID / Clubs</option>
                  {ROUNDS.map((r) => (
                    <option key={r} value={String(r)}>
                      Round {r}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="fg">
              <label htmlFor="impTextArea">Paste Votes (1 match per line)</label>
              <textarea
                id="impTextArea"
                rows={4}
                className="inp"
                style={{ fontFamily: "monospace", fontSize: 12, resize: "vertical" }}
                value={impText}
                onChange={(e) => setImpText(e.target.value)}
                placeholder={
                  "SYD vs GEE: 3 Isaac Heeney, 2 Max Holmes, 1 Errol Gulden\nR01G02, Caleb Serong, Marcus Bontempelli, Andrew Brayshaw"
                }
              />
            </div>

            {impText.trim() && (
              <div style={{ marginBottom: 10 }}>
                {impPreview.parsed.length > 0 && (
                  <div className="okm">
                    Matched {impPreview.parsed.length} match
                    {impPreview.parsed.length === 1 ? "" : "es"} ready to lock.
                  </div>
                )}
                {impPreview.errors.slice(0, 3).map((err, i) => (
                  <div key={i} className="err">
                    {err}
                  </div>
                ))}
              </div>
            )}

            <div className="bar-group">
              <button
                type="button"
                className="btn btn-sm btn-p"
                disabled={importing || impPreview.parsed.length === 0}
                onClick={async () => {
                  setImporting(true);
                  try {
                    await onBulkImportVotes?.({
                      target: impTarget,
                      rows: impPreview.parsed,
                    });
                    setImpText("");
                  } finally {
                    setImporting(false);
                  }
                }}
              >
                {importing
                  ? "Importing..."
                  : `Import & Lock ${impPreview.parsed.length || ""} Match${
                      impPreview.parsed.length === 1 ? "" : "es"
                    }`}
              </button>
              {impText && (
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={() => setImpText("")}
                >
                  Clear
                </button>
              )}
            </div>
          </div>

          <div className="card">
            <div className="ch">
              <div>
                <h3>Suspended / Ineligible Players</h3>
                <p className="sub">
                  Flag suspended players so they show as INELIGIBLE across
                  leaderboards &amp; Bet Builder (you can also toggle from any
                  player popup).
                </p>
              </div>
            </div>
            <div className="bb-pair" style={{ marginBottom: 8 }}>
              <select
                className="sel"
                aria-label="Club to flag player"
                value={flagClub}
                onChange={(e) => {
                  const next = e.target.value;
                  setFlagClub(next);
                  setFlagPlayer((PLAYERS_BY_TEAM[next] || [])[0] || "");
                }}
              >
                {SORTED_CLUBS.map((c) => (
                  <option key={c} value={c}>
                    {clubName(c)}
                  </option>
                ))}
              </select>
              <select
                className="sel"
                aria-label="Player to flag ineligible"
                value={flagPlayer}
                onChange={(e) => setFlagPlayer(e.target.value)}
              >
                {(PLAYERS_BY_TEAM[flagClub] || []).map((p) => (
                  <option key={p} value={p}>
                    {p}
                  </option>
                ))}
              </select>
            </div>
            <div className="bar-group" style={{ marginBottom: 10 }}>
              <input
                type="text"
                className="inp"
                style={{ flex: 1, minWidth: 140 }}
                value={flagReason}
                onChange={(e) => setFlagReason(e.target.value)}
                placeholder="Reason (e.g. Suspended R6)"
              />
              <button
                type="button"
                className="btn btn-sm btn-danger"
                disabled={!flagPlayer}
                onClick={() =>
                  onToggleIneligible?.(
                    flagPlayer,
                    true,
                    flagReason.trim() || "Suspended"
                  )
                }
              >
                Flag Ineligible
              </button>
            </div>

            {Object.keys(ineligible).length === 0 ? (
              <p className="sub" style={{ fontSize: 12 }}>
                No players currently flagged as ineligible.
              </p>
            ) : (
              Object.values(ineligible).map((item) => (
                <div key={item.player} className="u-row">
                  <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                    <ClubBadge code={PLAYER_TO_CLUB[item.player] || ""} />
                    <div>
                      <strong>{item.player}</strong>
                      <div className="sub" style={{ fontSize: 12 }}>
                        {item.reason} · by {item.flagged_by}
                      </div>
                    </div>
                  </div>
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={() => onToggleIneligible?.(item.player, false)}
                  >
                    Restore
                  </button>
                </div>
              ))
            )}
          </div>

          <div className="card">
            <div className="ch">
              <div>
                <h3>Season Data &amp; Backup</h3>
                <p className="sub">
                  Export or import season JSON backups, or populate sample votes
                  for Rounds 1&ndash;5 or the full 24-round season.
                </p>
              </div>
            </div>
            <div className="bar-group">
              <button
                type="button"
                className="btn btn-sm"
                onClick={handleExportJson}
              >
                Export Backup JSON
              </button>
              <label className="btn btn-sm" style={{ cursor: "pointer" }}>
                Import / Merge JSON
                <input
                  type="file"
                  accept=".json,application/json"
                  hidden
                  onChange={handleFileChange}
                />
              </label>
              <button
                type="button"
                className="btn btn-sm"
                disabled={Boolean(seeding)}
                onClick={async () => {
                  setSeeding("r5");
                  try {
                    await onSeedDemo(5);
                  } finally {
                    setSeeding(null);
                  }
                }}
              >
                {seeding === "r5" ? "Loading R1–R5..." : "Load Sample R1–R5"}
              </button>
              <button
                type="button"
                className="btn btn-sm btn-p"
                disabled={Boolean(seeding)}
                onClick={async () => {
                  if (
                    !window.confirm(
                      "Populate sample votes for all 24 rounds (207 matches across all 4 mates + AFL)?"
                    )
                  ) {
                    return;
                  }
                  setSeeding("r24");
                  try {
                    await onSeedDemo(24);
                  } finally {
                    setSeeding(null);
                  }
                }}
              >
                {seeding === "r24"
                  ? "Populating R1–R24..."
                  : "Load Full Season (R1–R24)"}
              </button>
              {onSeedOfficialDemo && (
                <button
                  type="button"
                  className="btn btn-sm"
                  disabled={Boolean(seeding)}
                  onClick={async () => {
                    if (
                      !window.confirm(
                        "Populate sample Official Brownlow Night votes for Rounds 1–24?"
                      )
                    ) {
                      return;
                    }
                    setSeeding("off24");
                    try {
                      await onSeedOfficialDemo(24);
                    } finally {
                      setSeeding(null);
                    }
                  }}
                >
                  {seeding === "off24"
                    ? "Loading Official..."
                    : "Load Sample Official (R1–R24)"}
                </button>
              )}
              <button
                type="button"
                className="btn btn-sm btn-danger"
                onClick={() => {
                  if (
                    window.confirm(
                      "Clear all confirmed and draft votes for every predictor?"
                    )
                  ) {
                    onClearVotes();
                  }
                }}
              >
                Clear All Votes
              </button>
              {officialVotesCount > 0 && onClearOfficialVotes && (
                <button
                  type="button"
                  className="btn btn-sm btn-danger"
                  onClick={() => {
                    if (
                      window.confirm(
                        "Clear all Official Brownlow Night votes?"
                      )
                    ) {
                      onClearOfficialVotes();
                    }
                  }}
                >
                  Clear Official ({officialVotesCount})
                </button>
              )}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
