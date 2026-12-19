import { useCallback, useEffect, useMemo, useState } from "react";
import { CONFIG, DEFAULT_THEME, clubName } from "../data/config";
import { ROUNDS } from "../data/fixtures";
import { PLAYERS_BY_TEAM, PLAYER_TO_CLUB } from "../data/players";
import {
  BMC_URL,
  DEFAULT_CREW_PIN,
  DEFAULT_VIP_CODE,
  PUBLIC_ARCADE_URL,
  arcadeService,
  getArcadeShareUrl,
  saveVerifiedCrewPin,
} from "../lib/arcadeService";
import {
  backupService,
  countVoteEntries,
  downloadBackupJson,
} from "../lib/backupService";
import { parsePastedVotes } from "../lib/voteImporter";
import { ClubBadge } from "./ClubBadge";
import { CollapsibleCard } from "./CollapsibleCard";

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

function formatSnapTime(iso) {
  if (!iso) return "";
  try {
    return new Date(iso).toLocaleString(undefined, {
      day: "numeric",
      month: "short",
      hour: "2-digit",
      minute: "2-digit",
    });
  } catch {
    return String(iso).slice(0, 16);
  }
}

function reasonBadge(reason) {
  if (reason === "auto_before_clear") return { text: "Auto-Safety", cls: "p-warn" };
  if (reason === "auto_before_overwrite") return { text: "Auto-Safety", cls: "p-warn" };
  if (reason === "auto_before_restore") return { text: "Pre-Restore", cls: "p-info" };
  if (reason === "weekly_cron") return { text: "Weekly Auto", cls: "p-ok" };
  return { text: "Manual", cls: "p-no" };
}

export function AdminTab({
  isAdmin,
  theme,
  profiles,
  predictions,
  subCounts,
  ineligible = {},
  injuries = {},
  officialVotesCount = 0,
  syncingAflPredictor = false,
  isCloudMode,
  onUpdateTheme,
  onToggleAdmin,
  onToggleIneligible,
  onSetInjury,
  onSyncAflPredictor,
  onTriggerAutoSyncMatches,
  onImportBackup,
  onCreateSnapshot,
  onRestoreSnapshot,
  onDownloadFullBackup,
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
  const [checkingAutoSync, setCheckingAutoSync] = useState(false);
  const [crewPinDraft, setCrewPinDraft] = useState(
    () => String(theme?.crewPin || DEFAULT_CREW_PIN)
  );
  const [vipCodeDraft, setVipCodeDraft] = useState(
    () => String(theme?.arcadeVipCode || DEFAULT_VIP_CODE)
  );
  const [supEmailDraft, setSupEmailDraft] = useState("");
  const [supNameDraft, setSupNameDraft] = useState("");
  const [savingVault, setSavingVault] = useState(false);
  const [supportersOverride, setSupportersOverride] = useState(null);
  const [modWordDraft, setModWordDraft] = useState("");
  const [modBusy, setModBusy] = useState(false);
  const [modOverride, setModOverride] = useState(null);
  const [removedIds, setRemovedIds] = useState([]);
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

  const [injClub, setInjClub] = useState("COL");
  const [injPlayer, setInjPlayer] = useState(
    () => (PLAYERS_BY_TEAM.COL || [])[0] || ""
  );
  const [injGames, setInjGames] = useState(4);
  const [injNote, setInjNote] = useState("");

  // Backup Vault state
  const [snapshots, setSnapshots] = useState([]);
  const [cloudVaultReady, setCloudVaultReady] = useState(false);
  const [loadingSnaps, setLoadingSnaps] = useState(false);
  const [snapLabel, setSnapLabel] = useState("");
  const [savingSnap, setSavingSnap] = useState(false);
  const [restoringId, setRestoringId] = useState(null);

  const voteStats = useMemo(() => countVoteEntries(predictions), [predictions]);

  const refreshSnapshots = useCallback(async () => {
    setLoadingSnaps(true);
    try {
      const res = await backupService.listSnapshots();
      setSnapshots(res.snapshots || []);
      setCloudVaultReady(Boolean(res.cloudVaultReady));
    } finally {
      setLoadingSnaps(false);
    }
  }, []);

  useEffect(() => {
    if (!isAdmin) return undefined;
    let active = true;
    (async () => {
      try {
        const res = await backupService.listSnapshots();
        if (!active) return;
        setSnapshots(res.snapshots || []);
        setCloudVaultReady(Boolean(res.cloudVaultReady));
      } catch {
        // Ignore initial load error
      }
    })();
    return () => {
      active = false;
    };
  }, [isAdmin]);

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
    if (onDownloadFullBackup) {
      onDownloadFullBackup();
      return;
    }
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
        <CollapsibleCard
          title="Aesthetics & Colour Scheme"
          subtitle="Apply presets or pick custom brand colours and card radii."
          badge={theme.name || "Custom"}
          defaultOpenMobile={false}
          defaultOpenDesktop
        >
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
                onClick={() => onUpdateTheme({ ...theme, ...p }, `Applied ${p.name}`)}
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
        </CollapsibleCard>

        <div className="rd-col">
          <CollapsibleCard
            title="Predictor Roles & Alerts"
            subtitle="Admin privileges and subscribed push devices per predictor."
            badge={`${CONFIG.USERS.length} mates`}
            defaultOpenMobile={false}
            defaultOpenDesktop
          >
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
          </CollapsibleCard>

          <CollapsibleCard
            title="Crew Access PIN & Public Arcade"
            subtitle="Protect the private Brownlow Predictor (/) with a numeric PIN while keeping /arcade 100% open to the public."
            badge={
              theme?.crewPinEnabled === false
                ? "PIN Off"
                : `PIN: ${theme?.crewPin || DEFAULT_CREW_PIN}`
            }
            defaultOpenMobile={false}
            defaultOpenDesktop
          >
            <div className="pin-admin-row">
              <label
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  gap: 8,
                  fontSize: 13,
                  fontWeight: 700,
                  cursor: "pointer",
                }}
              >
                <input
                  type="checkbox"
                  checked={theme?.crewPinEnabled !== false}
                  onChange={(e) => {
                    const enabled = e.target.checked;
                    onUpdateTheme(
                      {
                        ...theme,
                        crewPinEnabled: enabled,
                        crewPin: String(theme?.crewPin || DEFAULT_CREW_PIN),
                      },
                      enabled
                        ? "Crew PIN protection enabled on /"
                        : "Crew PIN protection disabled"
                    );
                  }}
                />
                Require Crew PIN to open Brownlow Predictor (/)
              </label>
            </div>

            <div className="fg" style={{ marginTop: 10 }}>
              <label htmlFor="crewPinInp">Crew PIN (4–8 digits)</label>
              <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
                <input
                  id="crewPinInp"
                  type="text"
                  inputMode="numeric"
                  className="inp"
                  style={{ maxWidth: 160, fontWeight: 800, letterSpacing: "0.14em" }}
                  value={crewPinDraft}
                  onChange={(e) =>
                    setCrewPinDraft(e.target.value.replace(/\D/g, "").slice(0, 8))
                  }
                  placeholder={DEFAULT_CREW_PIN}
                />
                <button
                  type="button"
                  className="btn btn-p btn-sm"
                  disabled={crewPinDraft.trim().length < 4}
                  onClick={() => {
                    const nextPin = crewPinDraft.trim();
                    if (nextPin.length < 4) return;
                    saveVerifiedCrewPin(nextPin);
                    onUpdateTheme(
                      {
                        ...theme,
                        crewPin: nextPin,
                        crewPinEnabled: theme?.crewPinEnabled !== false,
                      },
                      `Crew PIN updated to ${nextPin}`
                    );
                  }}
                >
                  Save PIN
                </button>
              </div>
              <div className="sub" style={{ fontSize: 11.5, marginTop: 4 }}>
                Changing the PIN automatically prompts other devices to re-enter
                the new PIN next time they open the predictor.
              </div>
            </div>

            <div className="pin-admin-arcade">
              <div>
                <strong style={{ fontSize: 13 }}>Public Standalone Arcade URL</strong>
                <div className="sub" style={{ fontSize: 11.5 }}>
                  Share this link with mates outside the Brownlow crew — opens
                  straight into all 12 daily games with zero Brownlow tips exposed.
                </div>
              </div>
              <button
                type="button"
                className="btn btn-sm"
                onClick={async () => {
                  const url = getArcadeShareUrl();
                  try {
                    await navigator.clipboard.writeText(url);
                    onToast?.(`Copied ${url}`);
                  } catch {
                    onToast?.("Could not access clipboard");
                  }
                }}
              >
                &#128279; Copy Footy Daily Arcade Link
              </button>
            </div>
          </CollapsibleCard>

          <CollapsibleCard
            title="☕ Arcade Supporter Vault (Buy Me a Coffee)"
            subtitle="Manage Past Days Archive & Practice Mode monetization, VIP code & BMC supporters"
            badge={`VIP: ${theme?.arcadeVipCode || DEFAULT_VIP_CODE}`}
            defaultOpen={false}
          >
            {(() => {
              const supMap =
                supportersOverride ||
                (theme?.arcadeSupporters &&
                typeof theme.arcadeSupporters === "object"
                  ? theme.arcadeSupporters
                  : {});
              const supList = Object.values(supMap)
                .filter((s) => s && s.active !== false)
                .sort((a, b) => String(b.ts || "").localeCompare(String(a.ts || "")));
              const webhookUrl = `${PUBLIC_ARCADE_URL}/api/bmc-webhook`;

              return (
                <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
                  <div className="pin-admin-arcade" style={{ marginTop: 0 }}>
                    <div style={{ minWidth: 0 }}>
                      <strong style={{ fontSize: 13 }}>Buy Me a Coffee Webhook URL</strong>
                      <div className="sub" style={{ fontSize: 11.5, wordBreak: "break-all" }}>
                        Paste into BMC → Integrations → Webhooks:{" "}
                        <code>{webhookUrl}</code>
                      </div>
                    </div>
                    <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                      <button
                        type="button"
                        className="btn btn-sm"
                        onClick={async () => {
                          try {
                            await navigator.clipboard.writeText(webhookUrl);
                            onToast?.("Copied BMC Webhook URL");
                          } catch {
                            onToast?.("Could not access clipboard");
                          }
                        }}
                      >
                        Copy Webhook URL
                      </button>
                      <a
                        href={BMC_URL}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="btn btn-sm"
                      >
                        Open BMC Page ↗
                      </a>
                    </div>
                  </div>

                  <div className="fld">
                    <label htmlFor="vipCodeInp">
                      VIP / Thank-You Message Passcode (editable)
                    </label>
                    <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
                      <input
                        id="vipCodeInp"
                        type="text"
                        className="inp"
                        maxLength={24}
                        value={vipCodeDraft}
                        onChange={(e) =>
                          setVipCodeDraft(e.target.value.toUpperCase())
                        }
                        placeholder={DEFAULT_VIP_CODE}
                        style={{ maxWidth: 200, letterSpacing: "0.08em", fontWeight: 800 }}
                      />
                      <button
                        type="button"
                        className="btn btn-sm btn-p"
                        disabled={savingVault || vipCodeDraft.trim().length < 3}
                        onClick={async () => {
                          setSavingVault(true);
                          try {
                            const saved = await arcadeService.saveVipCode(vipCodeDraft);
                            onUpdateTheme(
                              { ...theme, arcadeVipCode: saved },
                              `VIP Vault code updated to ${saved}`
                            );
                          } catch (err) {
                            onToast?.(err.message || "Could not save VIP code");
                          } finally {
                            setSavingVault(false);
                          }
                        }}
                      >
                        Save Code
                      </button>
                    </div>
                    <div className="sub" style={{ fontSize: 11.5, marginTop: 4 }}>
                      You can include this code in your Buy Me a Coffee Thank-You
                      message as a backup, or share it to comp mates!
                    </div>
                  </div>

                  <div className="fld">
                    <label htmlFor="supEmailInp">
                      Manually Grant Supporter Access (by Email)
                    </label>
                    <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                      <input
                        id="supEmailInp"
                        type="email"
                        className="inp"
                        placeholder="supporter@example.com"
                        value={supEmailDraft}
                        onChange={(e) => setSupEmailDraft(e.target.value)}
                        style={{ flex: "1 1 180px" }}
                      />
                      <input
                        type="text"
                        className="inp"
                        placeholder="Name (optional)"
                        value={supNameDraft}
                        onChange={(e) => setSupNameDraft(e.target.value)}
                        style={{ flex: "0 1 140px" }}
                      />
                      <button
                        type="button"
                        className="btn btn-sm btn-p"
                        disabled={savingVault || !supEmailDraft.includes("@")}
                        onClick={async () => {
                          setSavingVault(true);
                          try {
                            const nextMap = await arcadeService.addManualSupporter(
                              supEmailDraft,
                              supNameDraft || "Supporter"
                            );
                            setSupportersOverride(nextMap);
                            setSupEmailDraft("");
                            setSupNameDraft("");
                            onToast?.("Supporter Vault access granted!");
                          } catch (err) {
                            onToast?.(err.message || "Could not add supporter");
                          } finally {
                            setSavingVault(false);
                          }
                        }}
                      >
                        + Grant Access
                      </button>
                    </div>
                  </div>

                  <div>
                    <strong style={{ fontSize: 12.5 }}>
                      Verified Supporters ({supList.length})
                    </strong>
                    {supList.length === 0 ? (
                      <div className="sub" style={{ fontSize: 12, marginTop: 4 }}>
                        No Buy Me a Coffee supporters synced yet — new coffees
                        will appear here automatically once your webhook is connected.
                      </div>
                    ) : (
                      <div style={{ display: "flex", flexDirection: "column", gap: 6, marginTop: 6 }}>
                        {supList.map((s) => (
                          <div
                            key={s.hash}
                            style={{
                              display: "flex",
                              justifyContent: "space-between",
                              alignItems: "center",
                              gap: 8,
                              padding: "7px 10px",
                              borderRadius: 9,
                              background: "var(--sub)",
                              border: "1px solid var(--bd)",
                              fontSize: 12,
                            }}
                          >
                            <div>
                              <strong>☕ {s.name || "Supporter"}</strong>{" "}
                              <span className="sub">({s.masked})</span>
                              <div className="sub" style={{ fontSize: 11 }}>
                                {s.event || "support"} ·{" "}
                                {s.ts ? String(s.ts).slice(0, 10) : ""}
                              </div>
                            </div>
                            <button
                              type="button"
                              className="btn btn-sm"
                              disabled={savingVault}
                              onClick={async () => {
                                setSavingVault(true);
                                try {
                                  const nextMap = await arcadeService.removeSupporter(
                                    s.hash
                                  );
                                  setSupportersOverride(nextMap);
                                  onToast?.("Supporter access revoked");
                                } catch (err) {
                                  onToast?.(err.message || "Could not revoke");
                                } finally {
                                  setSavingVault(false);
                                }
                              }}
                            >
                              Revoke
                            </button>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              );
            })()}
          </CollapsibleCard>

          <CollapsibleCard
            title="🛡️ Arcade Username Safety & Moderation"
            subtitle="Auto-blocks offensive/inappropriate nicknames for new players, auto-hides & purges flagged existing names from leaderboards, and lets you ban players or add custom blocked words."
            defaultOpenMobile={false}
            defaultOpenDesktop={false}
          >
            {(() => {
              const curMod = modOverride || theme?.arcadeModeration || {};
              const extraWords = Array.isArray(curMod.extraBlockedWords)
                ? curMod.extraBlockedWords
                : [];
              const bannedIds = Array.isArray(curMod.bannedPlayerIds)
                ? curMod.bannedPlayerIds
                : [];
              const rawRowsObj =
                theme?.arcadeRows && typeof theme.arcadeRows === "object"
                  ? theme.arcadeRows
                  : {};
              const publicPlayersMap = new Map();
              Object.values(rawRowsObj).forEach((r) => {
                if (!r?.player_id || r.is_crew) return;
                if (removedIds.includes(r.player_id)) return;
                if (bannedIds.includes(r.player_id)) return;
                const prev = publicPlayersMap.get(r.player_id);
                if (!prev) {
                  publicPlayersMap.set(r.player_id, {
                    playerId: r.player_id,
                    nickname: r.nickname || "Unknown",
                    club: r.club || "",
                    games: 1,
                    pts: Number(r.score) || 0,
                  });
                } else {
                  if (r.nickname) prev.nickname = r.nickname;
                  if (r.club) prev.club = r.club;
                  prev.games += 1;
                  prev.pts += Number(r.score) || 0;
                }
              });
              const publicPlayers = Array.from(publicPlayersMap.values()).sort(
                (a, b) => b.pts - a.pts || a.nickname.localeCompare(b.nickname)
              );

              return (
                <div style={{ display: "grid", gap: 14 }}>
                  <div className="pin-admin-arcade" style={{ marginTop: 0 }}>
                    <div>
                      <strong style={{ fontSize: 13 }}>
                        Auto-Scan &amp; Purge Existing Leaderboard
                      </strong>
                      <p
                        className="sub"
                        style={{ fontSize: 11.5, margin: "2px 0 0" }}
                      >
                        Scans every stored public arcade row for profanity,
                        slurs, leetspeak evasions, and custom blocked words, and
                        permanently deletes flagged accounts from Supabase.
                      </p>
                    </div>
                    <button
                      type="button"
                      className="btn btn-sm btn-p"
                      disabled={modBusy}
                      onClick={async () => {
                        setModBusy(true);
                        try {
                          const res = await arcadeService.purgeOffensiveRows();
                          const total =
                            (res.removedCount || 0) + (res.renamedCount || 0);
                          if (total > 0) {
                            const parts = [];
                            if (res.renamedCount > 0) {
                              parts.push(
                                `assigned Footy Alter Ego to ${res.renamedCount} row${
                                  res.renamedCount === 1 ? "" : "s"
                                }`
                              );
                            }
                            if (res.removedCount > 0) {
                              parts.push(
                                `removed ${res.removedCount} severe/banned row${
                                  res.removedCount === 1 ? "" : "s"
                                }`
                              );
                            }
                            onToast?.(`Cleaned leaderboard: ${parts.join(", ")}`);
                          } else {
                            onToast?.(
                              "Leaderboard is clean — 0 flagged usernames found!"
                            );
                          }
                        } catch (err) {
                          onToast?.(err.message || "Could not run scan");
                        } finally {
                          setModBusy(false);
                        }
                      }}
                    >
                      {modBusy ? "Scanning..." : "🧹 Scan & Clean Now"}
                    </button>
                  </div>

                  <div>
                    <strong style={{ fontSize: 12.5 }}>
                      Custom Blocked Words ({extraWords.length})
                    </strong>
                    <div
                      style={{
                        display: "flex",
                        gap: 8,
                        flexWrap: "wrap",
                        marginTop: 6,
                      }}
                    >
                      <input
                        type="text"
                        className="inp"
                        style={{ flex: "1 1 200px" }}
                        placeholder="Add extra blocked word (e.g. local slang)"
                        value={modWordDraft}
                        onChange={(e) => setModWordDraft(e.target.value)}
                      />
                      <button
                        type="button"
                        className="btn btn-sm"
                        disabled={modBusy || modWordDraft.trim().length < 2}
                        onClick={async () => {
                          const w = modWordDraft.trim().toLowerCase();
                          if (w.length < 2) return;
                          setModBusy(true);
                          try {
                            const nextWords = Array.from(
                              new Set([...extraWords, w])
                            );
                            const {
                              moderationConfig,
                              removedCount,
                              renamedCount,
                            } = await arcadeService.saveModerationConfig({
                              extraBlockedWords: nextWords,
                              bannedPlayerIds: bannedIds,
                            });
                            setModOverride(moderationConfig);
                            setModWordDraft("");
                            const affected =
                              (removedCount || 0) + (renamedCount || 0);
                            onToast?.(
                              affected > 0
                                ? `Blocked "${w}" and updated ${affected} matching row(s)`
                                : `Added "${w}" to username blocklist`
                            );
                          } catch (err) {
                            onToast?.(err.message || "Could not save word");
                          } finally {
                            setModBusy(false);
                          }
                        }}
                      >
                        + Add Word
                      </button>
                    </div>
                    {extraWords.length > 0 && (
                      <div
                        style={{
                          display: "flex",
                          flexWrap: "wrap",
                          gap: 6,
                          marginTop: 8,
                        }}
                      >
                        {extraWords.map((w) => (
                          <button
                            key={w}
                            type="button"
                            className="btn btn-sm"
                            disabled={modBusy}
                            title={`Remove "${w}" from custom blocklist`}
                            onClick={async () => {
                              setModBusy(true);
                              try {
                                const nextWords = extraWords.filter(
                                  (item) => item !== w
                                );
                                const { moderationConfig } =
                                  await arcadeService.saveModerationConfig({
                                    extraBlockedWords: nextWords,
                                    bannedPlayerIds: bannedIds,
                                  });
                                setModOverride(moderationConfig);
                                onToast?.(`Removed "${w}" from blocklist`);
                              } catch (err) {
                                onToast?.(
                                  err.message || "Could not update blocklist"
                                );
                              } finally {
                                setModBusy(false);
                              }
                            }}
                          >
                            {w} &times;
                          </button>
                        ))}
                      </div>
                    )}
                  </div>

                  <div>
                    <strong style={{ fontSize: 12.5 }}>
                      Public Leaderboard Players ({publicPlayers.length})
                    </strong>
                    {publicPlayers.length === 0 ? (
                      <div
                        className="sub"
                        style={{ fontSize: 12, marginTop: 4 }}
                      >
                        No public leaderboard players found.
                      </div>
                    ) : (
                      <div
                        style={{
                          display: "grid",
                          gap: 6,
                          marginTop: 6,
                          maxHeight: 240,
                          overflowY: "auto",
                        }}
                      >
                        {publicPlayers.map((pl) => (
                          <div
                            key={pl.playerId}
                            style={{
                              display: "flex",
                              alignItems: "center",
                              justifyContent: "space-between",
                              gap: 8,
                              padding: "7px 10px",
                              borderRadius: 9,
                              background: "var(--sub)",
                              border: "1px solid var(--bd)",
                              fontSize: 12,
                            }}
                          >
                            <div>
                              <strong>{pl.nickname}</strong>{" "}
                              {pl.club ? (
                                <span className="sub">({pl.club})</span>
                              ) : null}
                              <div className="sub" style={{ fontSize: 11 }}>
                                {pl.pts.toLocaleString()} pts · {pl.games} game
                                {pl.games === 1 ? "" : "s"}
                              </div>
                            </div>
                            <button
                              type="button"
                              className="btn btn-sm"
                              disabled={modBusy}
                              onClick={async () => {
                                setModBusy(true);
                                try {
                                  const res =
                                    await arcadeService.removePlayerFromLeaderboard(
                                      pl.playerId,
                                      true
                                    );
                                  setRemovedIds((prev) => [
                                    ...prev,
                                    pl.playerId,
                                  ]);
                                  if (res.moderationConfig) {
                                    setModOverride(res.moderationConfig);
                                  }
                                  onToast?.(
                                    `Removed & banned "${pl.nickname}" (${res.removedCount} row${
                                      res.removedCount === 1 ? "" : "s"
                                    })`
                                  );
                                } catch (err) {
                                  onToast?.(
                                    err.message || "Could not remove player"
                                  );
                                } finally {
                                  setModBusy(false);
                                }
                              }}
                            >
                              Remove &amp; Ban
                            </button>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              );
            })()}
          </CollapsibleCard>

          <CollapsibleCard
            title="Push Notifications"
            subtitle="Compose & send custom alerts immediately, or fire the smart weekly reminder for mates with pending tips."
            defaultOpenMobile={false}
            defaultOpenDesktop
          >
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
          </CollapsibleCard>

          <CollapsibleCard
            title="Quick Paste Importer (AFL.com.au & Brownlow Night)"
            subtitle="Paste 3-2-1 votes copied from AFL.com.au or Brownlow Night text/CSV to bulk-lock an entire round in one tap. Also accepts automated pushes via POST /api/sync-votes."
            defaultOpenMobile={false}
            defaultOpenDesktop
          >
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
          </CollapsibleCard>

          {/* #2 Blind Tipping + #16 AFL.com.au Sync + #20 5h Post-Match Auto Sync */}
          <CollapsibleCard
            title="Tipping Rules &amp; Automated Syncs"
            subtitle="Blind Tipping Mode, 1-tap AFL.com.au Predictor sync &amp; 5-hour post-match auto box score sync."
            badge={theme?.blindTipping ? "🔒 Blind ON" : "Auto-Sync Ready"}
            defaultOpenMobile={false}
            defaultOpenDesktop
          >
            {/* #2 Blind / Anti-Peek Tipping Mode */}
            <div
              style={{
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                gap: 10,
                paddingBottom: 12,
                marginBottom: 12,
                borderBottom: "1px solid var(--bd)",
              }}
            >
              <div>
                <strong>&#128274; Blind Tipping Mode (Lock Before Reveal)</strong>
                <div className="sub" style={{ fontSize: 12 }}>
                  Hides Mates&apos; Picks on each fixture until you confirm your
                  own 3-2-1 votes.
                </div>
              </div>
              <input
                type="checkbox"
                checked={Boolean(theme?.blindTipping)}
                onChange={(e) =>
                  onUpdateTheme(
                    { ...theme, blindTipping: e.target.checked },
                    e.target.checked
                      ? "Strict Blind Tipping Mode enabled for all mates"
                      : "Blind Tipping Mode disabled (mates can peek picks)"
                  )
                }
                aria-label="Toggle Blind Tipping Mode"
                style={{ width: 20, height: 20, cursor: "pointer", flexShrink: 0 }}
              />
            </div>

            {/* #16 Automated AFL.com.au Predictor Sync */}
            {onSyncAflPredictor && (
              <div
                style={{
                  paddingBottom: 12,
                  marginBottom: 12,
                  borderBottom: "1px solid var(--bd)",
                }}
              >
                <div style={{ marginBottom: 6 }}>
                  <strong>&#127944; Automated AFL.com.au Predictor (10% Control)</strong>
                  <div className="sub" style={{ fontSize: 12 }}>
                    Auto-populate the AFL.com.au control seat across completed
                    2027 rounds (or load 2026 preview).
                  </div>
                </div>
                <div className="bar-group">
                  <button
                    type="button"
                    className="btn btn-sm btn-p"
                    disabled={syncingAflPredictor}
                    onClick={() => onSyncAflPredictor("ALL", "2027")}
                  >
                    {syncingAflPredictor
                      ? "Syncing AFL.com.au..."
                      : "↻ Sync All 2027 AFL.com.au"}
                  </button>
                  <button
                    type="button"
                    className="btn btn-sm"
                    disabled={syncingAflPredictor}
                    onClick={() => onSyncAflPredictor("ALL", "preview2026")}
                  >
                    2026 AFL.com.au Preview
                  </button>
                </div>
              </div>
            )}

            {/* #20 Automated Match Stats Sync (5 Hours Post Scheduled Start) */}
            <div>
              <div
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  gap: 8,
                  marginBottom: 6,
                }}
              >
                <strong>&#9200; Auto Match Stats Sync (5h Post-Start)</strong>
                <span className="pill p-ok" style={{ fontSize: 10.5 }}>
                  Active
                </span>
              </div>
              <div className="sub" style={{ fontSize: 12, marginBottom: 8 }}>
                Checks AFL&apos;s live 2027 schedule and automatically syncs box
                scores once <strong>5 hours</strong> have elapsed after each
                match&apos;s scheduled start time, then notifies opted-in mates.
              </div>
              {onTriggerAutoSyncMatches && (
                <button
                  type="button"
                  className="btn btn-sm"
                  disabled={checkingAutoSync}
                  onClick={async () => {
                    setCheckingAutoSync(true);
                    try {
                      await onTriggerAutoSyncMatches(true);
                    } finally {
                      setCheckingAutoSync(false);
                    }
                  }}
                >
                  {checkingAutoSync
                    ? "Checking AFL Schedule..."
                    : "↻ Check 5h Auto-Sync Now"}
                </button>
              )}
            </div>
          </CollapsibleCard>

          {/* #7 Injury / Missed Games Impact Tracker */}
          {onSetInjury && (
            <CollapsibleCard
              title="Injury / Missed Games Tracker"
              subtitle="Tag injured players to automatically deduct missed games from Projection Centre & 24R pace."
              badge={
                Object.keys(injuries).length > 0
                  ? `${Object.keys(injuries).length} injured`
                  : null
              }
              defaultOpenMobile={false}
              defaultOpenDesktop
            >
              <div className="bb-pair" style={{ marginBottom: 8 }}>
                <select
                  className="sel"
                  aria-label="Club for injury tracker"
                  value={injClub}
                  onChange={(e) => {
                    const next = e.target.value;
                    setInjClub(next);
                    setInjPlayer((PLAYERS_BY_TEAM[next] || [])[0] || "");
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
                  aria-label="Player to tag injured"
                  value={injPlayer}
                  onChange={(e) => setInjPlayer(e.target.value)}
                >
                  {(PLAYERS_BY_TEAM[injClub] || []).map((p) => (
                    <option key={p} value={p}>
                      {p}
                    </option>
                  ))}
                </select>
              </div>
              <div className="bb-pair" style={{ marginBottom: 10 }}>
                <select
                  className="sel"
                  value={injGames}
                  onChange={(e) => setInjGames(Number(e.target.value))}
                  aria-label="Expected games missed"
                >
                  {[1, 2, 3, 4, 5, 6, 8, 10, 12, 16, 20].map((g) => (
                    <option key={g} value={g}>
                      Out {g} {g === 1 ? "game" : "games"}
                    </option>
                  ))}
                </select>
                <input
                  type="text"
                  className="inp"
                  value={injNote}
                  onChange={(e) => setInjNote(e.target.value)}
                  placeholder="Note (e.g. Knee, return R14)"
                />
                <button
                  type="button"
                  className="btn btn-sm btn-p"
                  disabled={!injPlayer}
                  onClick={() => {
                    onSetInjury(injPlayer, {
                      gamesOut: injGames,
                      note: injNote.trim() || `Out ${injGames}g`,
                    });
                    setInjNote("");
                  }}
                >
                  &#129301; Tag Injured
                </button>
              </div>

              {Object.keys(injuries).length === 0 ? (
                <p className="sub" style={{ margin: 0, fontSize: 12 }}>
                  No players currently tagged as injured.
                </p>
              ) : (
                <div className="inelig-list">
                  {Object.entries(injuries).map(([pName, info]) => (
                    <div key={pName} className="inelig-item">
                      <div className="inelig-item-who">
                        <ClubBadge code={PLAYER_TO_CLUB[pName] || ""} />
                        <strong>{pName}</strong>
                        <span className="pp-hint-pill pp-hint-inj">
                          &#129301; -{info.gamesOut}g
                        </span>
                        {info.note && (
                          <span className="sub" style={{ fontSize: 11.5 }}>
                            {info.note}
                          </span>
                        )}
                      </div>
                      <button
                        type="button"
                        className="btn btn-sm"
                        onClick={() => onSetInjury(pName, null)}
                      >
                        Clear
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </CollapsibleCard>
          )}

          <CollapsibleCard
            title="Suspended / Ineligible Players"
            subtitle="Flag suspended players so they show as INELIGIBLE across leaderboards & Bet Builder (you can also toggle from any player popup)."
            badge={
              Object.keys(ineligible).length > 0
                ? `${Object.keys(ineligible).length} flagged`
                : null
            }
            defaultOpenMobile={false}
            defaultOpenDesktop
          >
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
          </CollapsibleCard>

          <CollapsibleCard
            title="🛡️ Vote Security &amp; Backup Vault"
            subtitle="Auto-safety snapshots save before any clear or overwrite. Create manual checkpoints, download full JSON backups, or restore any point in time."
            badge={`${snapshots.length} snapshot${snapshots.length === 1 ? "" : "s"}`}
            defaultOpenMobile
            defaultOpenDesktop
          >
            <div className="bv-status-row">
              <span className="pill p-ok" style={{ fontSize: 11 }}>
                &#128274; {voteStats.confirmed} confirmed / {voteStats.total} total votes
              </span>
              {officialVotesCount > 0 && (
                <span className="pill p-info" style={{ fontSize: 11 }}>
                  {officialVotesCount} official
                </span>
              )}
              <span
                className={`pill ${cloudVaultReady ? "p-ok" : "p-no"}`}
                style={{ fontSize: 11 }}
              >
                {cloudVaultReady
                  ? "Cloud Vault Active (Weekly Auto-Backup)"
                  : "Local Vault Active"}
              </span>
            </div>

            {/* Save Manual Snapshot Form */}
            <div className="bv-save-row">
              <input
                type="text"
                className="inp"
                style={{ flex: 1, minWidth: 160 }}
                value={snapLabel}
                onChange={(e) => setSnapLabel(e.target.value)}
                placeholder="Snapshot label (e.g. After Round 12)..."
                aria-label="Backup snapshot label"
              />
              {onCreateSnapshot && (
                <button
                  type="button"
                  className="btn btn-sm btn-p"
                  disabled={savingSnap}
                  onClick={async () => {
                    setSavingSnap(true);
                    try {
                      await onCreateSnapshot(snapLabel);
                      setSnapLabel("");
                      await refreshSnapshots();
                    } finally {
                      setSavingSnap(false);
                    }
                  }}
                >
                  {savingSnap ? "Saving..." : "💾 Save Snapshot"}
                </button>
              )}
              <button
                type="button"
                className="btn btn-sm"
                onClick={handleExportJson}
              >
                Download Full JSON
              </button>
              <label className="btn btn-sm" style={{ cursor: "pointer" }}>
                Import / Merge JSON
                <input
                  type="file"
                  accept=".json,application/json"
                  hidden
                  onChange={async (e) => {
                    await handleFileChange(e);
                    refreshSnapshots();
                  }}
                />
              </label>
            </div>

            {/* Snapshot Time Machine List */}
            <div className="bv-list-head">
              <strong>Saved Snapshots (Time Machine)</strong>
              <button
                type="button"
                className="btn btn-sm"
                disabled={loadingSnaps}
                onClick={refreshSnapshots}
              >
                {loadingSnaps ? "Refreshing..." : "↻ Refresh"}
              </button>
            </div>

            {snapshots.length === 0 ? (
              <p className="sub" style={{ fontSize: 12, margin: "6px 0 12px" }}>
                No snapshots yet — click <strong>Save Snapshot</strong> above to
                store your first checkpoint, or one will be saved automatically
                before any destructive action or every Sunday night.
              </p>
            ) : (
              <div className="bv-list">
                {snapshots.map((snap) => {
                  const rb = reasonBadge(snap.reason);
                  const isBusy = restoringId === snap.id;
                  return (
                    <div key={snap.id} className="bv-item">
                      <div className="bv-item-info">
                        <div className="bv-item-title">
                          <strong>{snap.label}</strong>
                          <span
                            className={`pill ${rb.cls}`}
                            style={{ fontSize: 10, padding: "1px 6px" }}
                          >
                            {rb.text}
                          </span>
                          <span
                            className="pill p-no"
                            style={{ fontSize: 10, padding: "1px 6px" }}
                          >
                            {snap.storage === "cloud" ? "Cloud" : "Local"}
                          </span>
                        </div>
                        <div className="sub" style={{ fontSize: 11.5 }}>
                          {formatSnapTime(snap.created_at)} &middot;{" "}
                          <strong>{snap.vote_count}</strong> votes
                          {snap.official_count > 0
                            ? ` · ${snap.official_count} official`
                            : ""}{" "}
                          &middot; by {snap.created_by}
                        </div>
                      </div>
                      <div className="bar-group">
                        {onRestoreSnapshot && (
                          <button
                            type="button"
                            className="btn btn-sm btn-p"
                            disabled={Boolean(restoringId)}
                            onClick={async () => {
                              if (
                                !window.confirm(
                                  `Restore "${snap.label}" (${snap.vote_count} votes)? Current votes will be backed up automatically first.`
                                )
                              ) {
                                return;
                              }
                              setRestoringId(snap.id);
                              try {
                                await onRestoreSnapshot(snap);
                                await refreshSnapshots();
                              } finally {
                                setRestoringId(null);
                              }
                            }}
                          >
                            {isBusy ? "Restoring..." : "Restore"}
                          </button>
                        )}
                        <button
                          type="button"
                          className="btn btn-sm"
                          onClick={() => {
                            downloadBackupJson(
                              snap.payload,
                              `afl_brownlow_snapshot`
                            );
                            onToast("Snapshot JSON downloaded");
                          }}
                          title="Download this snapshot as JSON"
                        >
                          JSON
                        </button>
                        <button
                          type="button"
                          className="btn btn-sm"
                          onClick={async () => {
                            if (!window.confirm(`Delete snapshot "${snap.label}"?`)) {
                              return;
                            }
                            await backupService.deleteSnapshot(snap.id);
                            refreshSnapshots();
                            onToast("Snapshot deleted");
                          }}
                          title="Delete snapshot"
                          aria-label={`Delete snapshot ${snap.label}`}
                        >
                          &times;
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            {/* Sample Data & Protected Danger Zone */}
            <div className="bv-danger-zone">
              <div className="sub" style={{ fontSize: 11.5, marginBottom: 8 }}>
                <strong>Sample Loaders &amp; Danger Zone</strong> &mdash; every
                clear/overwrite saves an automatic safety snapshot above first.
              </div>
              <div className="bar-group">
                <button
                  type="button"
                  className="btn btn-sm"
                  disabled={Boolean(seeding)}
                  onClick={async () => {
                    setSeeding("r5");
                    try {
                      await onSeedDemo(5);
                      await refreshSnapshots();
                    } finally {
                      setSeeding(null);
                    }
                  }}
                >
                  {seeding === "r5" ? "Loading R1–R5..." : "Load Sample R1–R5"}
                </button>
                <button
                  type="button"
                  className="btn btn-sm"
                  disabled={Boolean(seeding)}
                  onClick={async () => {
                    if (
                      !window.confirm(
                        "Populate sample votes for all 24 rounds (207 matches across all 4 mates + AFL)? Existing votes will be backed up first."
                      )
                    ) {
                      return;
                    }
                    setSeeding("r24");
                    try {
                      await onSeedDemo(24);
                      await refreshSnapshots();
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
                  onClick={async () => {
                    const typed = window.prompt(
                      `Type CLEAR to wipe all ${voteStats.total} confirmed & draft votes for every predictor.\n\n(An automatic safety snapshot will be saved in your Backup Vault first.)`
                    );
                    if (String(typed || "").trim().toUpperCase() !== "CLEAR") {
                      if (typed !== null) {
                        onToast('Clear cancelled — you must type "CLEAR"');
                      }
                      return;
                    }
                    await onClearVotes();
                    await refreshSnapshots();
                  }}
                >
                  Clear All Votes
                </button>
                {officialVotesCount > 0 && onClearOfficialVotes && (
                  <button
                    type="button"
                    className="btn btn-sm btn-danger"
                    onClick={async () => {
                      if (
                        window.confirm(
                          "Clear all Official Brownlow Night votes? (A safety snapshot will be saved first.)"
                        )
                      ) {
                        await onClearOfficialVotes();
                        await refreshSnapshots();
                      }
                    }}
                  >
                    Clear Official ({officialVotesCount})
                  </button>
                )}
              </div>
            </div>
          </CollapsibleCard>
        </div>
      </div>
    </section>
  );
}
