import { useState } from "react";
import { CONFIG, clubColor, clubName } from "../data/config";
import { hapticTap, isHapticsEnabled, setHapticsEnabled } from "../lib/haptics";
import { useSheetDragDismiss } from "../lib/useSheetDragDismiss";
import {
  getPushPrefs,
  isIosNeedsHomeScreen,
  isVapidConfigured,
  saveLocalPushPrefs,
} from "../lib/pushService";
import { ClubBadge } from "./ClubBadge";

const PUSH_PREF_OPTIONS = [
  {
    key: "weeklyReminder",
    label: "Weekly Tip Reminders",
    sub: "Sunday evening nudge if your round tips are still pending",
  },
  {
    key: "mateFinishedRound",
    label: "Mate Finishes a Round",
    sub: "Alert when one of the boys locks in all games for the round",
  },
  {
    key: "newLeader",
    label: "New #1 Leaderboard Change",
    sub: "Instant ping when a new player takes #1 on Consensus",
  },
  {
    key: "matchStatsReady",
    label: "Match Stats Ready (5h Post-Game)",
    sub: "Ping when live box scores auto-sync 5 hours after match start",
  },
];

export function SettingsModal({
  currentSeat,
  profile,
  isAdmin,
  isCloudMode,
  pushStatus,
  theme,
  favClub = "",
  onChangeFavClub,
  onSwitchSeat,
  onToggleDark,
  onUpdateTheme,
  onUpdatePushPrefs,
  onEnablePush,
  onDisablePush,
  onSendTestPush,
  onDownloadFullBackup,
  onOpenAdmin,
  onOpenTour,
  onClose,
}) {
  const [pushBusy, setPushBusy] = useState(false);
  const [pushErr, setPushErr] = useState("");
  const [hapticsOn, setHapticsOn] = useState(isHapticsEnabled);
  const [pushPrefs, setPushPrefs] = useState(() =>
    getPushPrefs(currentSeat, theme?.pushPrefs)
  );
  const sheetRef = useSheetDragDismiss(onClose);

  const iosNeedsInstall = isIosNeedsHomeScreen();
  const vapidReady = isVapidConfigured();

  const handleToggleHaptics = (checked) => {
    setHapticsEnabled(checked);
    setHapticsOn(checked);
    if (checked) hapticTap(12);
  };

  const handleTogglePref = (key, checked) => {
    hapticTap(6);
    const next = { ...pushPrefs, [key]: checked };
    setPushPrefs(next);
    saveLocalPushPrefs(currentSeat, next);
    onUpdatePushPrefs?.(currentSeat, next);
  };

  const handleTogglePush = async () => {
    setPushErr("");
    setPushBusy(true);
    try {
      if (pushStatus?.subscribed) {
        await onDisablePush();
      } else {
        await onEnablePush();
      }
    } catch (err) {
      setPushErr(err.message || "Could not update push notifications.");
    } finally {
      setPushBusy(false);
    }
  };

  const handleTest = async () => {
    setPushErr("");
    setPushBusy(true);
    try {
      await onSendTestPush();
    } catch (err) {
      setPushErr(err.message || "Could not send test alert.");
    } finally {
      setPushBusy(false);
    }
  };

  return (
    <div
      className="bd bd-mob-sheet"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        ref={sheetRef}
        className="mod mod-mob-sheet"
        role="dialog"
        aria-modal="true"
        aria-label="Predictor Settings"
      >
        <div className="sheet-handle mob-only-handle" aria-hidden="true" />
        <div className="mod-head">
          <h2 style={{ margin: 0, fontSize: 18, fontWeight: 800 }}>
            Predictor Settings
          </h2>
          <button
            type="button"
            className="btn btn-sm"
            onClick={onClose}
            aria-label="Close"
          >
            &times;
          </button>
        </div>

        <div
          style={{
            paddingBottom: 12,
            borderBottom: "1px solid var(--bd)",
          }}
        >
          <div
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              gap: 8,
            }}
          >
            <strong style={{ fontSize: 15 }}>{currentSeat}</strong>
            <span className="role">{isAdmin ? "Admin" : "Tipster"}</span>
          </div>
          <div className="sub" style={{ marginTop: 2 }}>
            {isCloudMode ? "Supabase Live Multi-Device Sync" : "Local Preview Mode"}
          </div>
        </div>

        <div
          style={{
            padding: "12px 0",
            borderBottom: "1px solid var(--bd)",
          }}
        >
          <strong style={{ display: "block", marginBottom: 8 }}>
            Switch Predictor
          </strong>
          <div className="seat-grid">
            {CONFIG.USERS.map((seat) => (
              <button
                key={seat}
                type="button"
                className={`seat-card seat-card-sm ${
                  seat === currentSeat ? "active" : ""
                }`}
                onClick={() => onSwitchSeat(seat)}
              >
                <span className="av">{seat[0]}</span>
                <span>{seat}</span>
              </button>
            ))}
          </div>
        </div>

        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            padding: "12px 0",
            borderBottom: "1px solid var(--bd)",
          }}
        >
          <div>
            <strong>Stadium-Night Dark Mode</strong>
            <div className="sub">Saved for {currentSeat}</div>
          </div>
          <input
            type="checkbox"
            checked={Boolean(profile?.dark_mode)}
            onChange={(e) => onToggleDark(e.target.checked)}
            style={{ width: 19, height: 19, cursor: "pointer" }}
          />
        </div>

        {onOpenTour && (
          <div
            style={{
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center",
              gap: 10,
              padding: "12px 0",
              borderBottom: "1px solid var(--bd)",
            }}
          >
            <div>
              <strong>Quick Crew Site Tour</strong>
              <div className="sub">4-step guide to tipping, stats &amp; insights</div>
            </div>
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => {
                hapticTap(6);
                onClose();
                onOpenTour();
              }}
            >
              Start Tour
            </button>
          </div>
        )}

        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            padding: "12px 0",
            borderBottom: "1px solid var(--bd)",
          }}
        >
          <div>
            <strong>Haptic Feedback</strong>
            <div className="sub">Subtle vibration on taps &amp; vote locks</div>
          </div>
          <input
            type="checkbox"
            checked={hapticsOn}
            onChange={(e) => handleToggleHaptics(e.target.checked)}
            aria-label="Toggle haptic feedback"
            style={{ width: 19, height: 19, cursor: "pointer" }}
          />
        </div>

        {/* #18 Favourite Club Accent Theme Mode (Preserves Brownlow Gold) */}
        {onChangeFavClub && (
          <div
            style={{
              padding: "12px 0",
              borderBottom: "1px solid var(--bd)",
            }}
          >
            <div
              style={{
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                gap: 8,
                marginBottom: 8,
              }}
            >
              <div>
                <strong>Favourite Club Accent</strong>
                <div className="sub" style={{ fontSize: 11.5 }}>
                  Tints buttons &amp; highlights for {currentSeat} · keeps Brownlow Gold
                </div>
              </div>
              {favClub && (
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={() => {
                    hapticTap(6);
                    onChangeFavClub("");
                  }}
                >
                  Reset
                </button>
              )}
            </div>
            <div className="club-theme-grid">
              <button
                type="button"
                className={`club-theme-btn ${!favClub ? "active" : ""}`}
                onClick={() => {
                  hapticTap(6);
                  onChangeFavClub("");
                }}
              >
                <span
                  className="club-theme-dot"
                  style={{ background: "linear-gradient(135deg, #eb5205 50%, #d4af37 50%)" }}
                />
                <span>Default</span>
              </button>
              {Object.keys(CONFIG.CLUBS)
                .sort()
                .map((code) => (
                  <button
                    key={code}
                    type="button"
                    className={`club-theme-btn ${favClub === code ? "active" : ""}`}
                    onClick={() => {
                      hapticTap(6);
                      onChangeFavClub(code);
                    }}
                    title={clubName(code)}
                  >
                    <ClubBadge code={code} showCode={false} />
                    <span>{code}</span>
                    <span
                      className="club-theme-swatch"
                      style={{ background: clubColor(code) }}
                    />
                  </button>
                ))}
            </div>
          </div>
        )}

        {isAdmin && onUpdateTheme && (
          <div
            style={{
              padding: "12px 0",
              borderBottom: "1px solid var(--bd)",
            }}
          >
            <div
              style={{
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                marginBottom: 8,
              }}
            >
              <strong>1-Tap Club &amp; App Themes</strong>
              <span className="sub" style={{ fontSize: 11 }}>
                Syncs to all mates
              </span>
            </div>
            <div className="theme-preset-strip">
              {CONFIG.PRESETS.map((p) => {
                const isActive = theme?.id === p.id;
                return (
                  <button
                    key={p.id}
                    type="button"
                    className={`theme-chip ${isActive ? "active" : ""}`}
                    onClick={() =>
                      onUpdateTheme(
                        { ...theme, ...p },
                        `Theme switched to ${p.name}`
                      )
                    }
                  >
                    <span
                      className="theme-dot"
                      style={{
                        background: `linear-gradient(135deg, ${p.brand} 50%, ${p.acc} 50%)`,
                      }}
                    />
                    <span>{p.name}</span>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        <div style={{ padding: "12px 0", borderBottom: "1px solid var(--bd)" }}>
          <div
            style={{
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center",
              gap: 10,
            }}
          >
            <div>
              <strong>Push Notifications</strong>
              <div className="sub" style={{ fontSize: 12 }}>
                Choose which live alerts {currentSeat} receives
              </div>
            </div>
            {pushStatus?.subscribed && (
              <span className="pill p-ok">On</span>
            )}
          </div>

          {iosNeedsInstall ? (
            <p className="sub" style={{ marginTop: 8, fontSize: 12 }}>
              On iPhone/iPad, tap <strong>Share → Add to Home Screen</strong>,
              then open the app from your Home Screen to enable push alerts.
            </p>
          ) : !pushStatus?.supported ? (
            <p className="sub" style={{ marginTop: 8, fontSize: 12 }}>
              Push notifications aren&apos;t supported in this browser.
            </p>
          ) : !vapidReady ? (
            <p className="sub" style={{ marginTop: 8, fontSize: 12 }}>
              Add <code>VITE_VAPID_PUBLIC_KEY</code> &amp;{" "}
              <code>VAPID_PRIVATE_KEY</code> in Vercel Environment Variables to
              activate push alerts.
            </p>
          ) : (
            <div className="bar-group" style={{ marginTop: 10 }}>
              <button
                type="button"
                className={`btn btn-sm ${
                  pushStatus?.subscribed ? "" : "btn-p"
                }`}
                disabled={pushBusy}
                onClick={handleTogglePush}
              >
                {pushBusy
                  ? "Working..."
                  : pushStatus?.subscribed
                  ? "Disable on This Device"
                  : `Enable Alerts for ${currentSeat}`}
              </button>
              {pushStatus?.subscribed && (
                <button
                  type="button"
                  className="btn btn-sm"
                  disabled={pushBusy}
                  onClick={handleTest}
                >
                  Send Test Alert
                </button>
              )}
            </div>
          )}

          {/* Per-User Smart Push Preferences (#19) */}
          <div className="push-pref-list" style={{ marginTop: 10 }}>
            {PUSH_PREF_OPTIONS.map((opt) => (
              <label key={opt.key} className="push-pref-row">
                <div>
                  <div style={{ fontSize: 12.5, fontWeight: 700 }}>{opt.label}</div>
                  <div className="sub" style={{ fontSize: 11 }}>{opt.sub}</div>
                </div>
                <input
                  type="checkbox"
                  checked={Boolean(pushPrefs[opt.key])}
                  onChange={(e) => handleTogglePref(opt.key, e.target.checked)}
                  style={{ width: 17, height: 17, cursor: "pointer", flexShrink: 0 }}
                />
              </label>
            ))}
          </div>

          {pushErr && (
            <div className="err" style={{ marginTop: 8, marginBottom: 0 }}>
              {pushErr}
            </div>
          )}
        </div>

        {onDownloadFullBackup && (
          <div
            style={{
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center",
              gap: 10,
              padding: "12px 0",
              borderBottom: "1px solid var(--bd)",
            }}
          >
            <div>
              <strong>Season Vote Backup</strong>
              <div className="sub">
                Download a complete JSON copy of all 2027 votes &amp; results
              </div>
            </div>
            <button
              type="button"
              className="btn btn-sm"
              onClick={onDownloadFullBackup}
            >
              &#128190; Download JSON
            </button>
          </div>
        )}

        <div
          style={{
            display: "flex",
            justifyContent: isAdmin && onOpenAdmin ? "space-between" : "flex-end",
            alignItems: "center",
            gap: 8,
            marginTop: 8,
          }}
        >
          {isAdmin && onOpenAdmin && (
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => {
                onClose();
                onOpenAdmin();
              }}
            >
              Open Admin Panel
            </button>
          )}
          <button type="button" className="btn btn-p" onClick={onClose}>
            Done
          </button>
        </div>
      </div>
    </div>
  );
}
