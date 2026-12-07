import { useState } from "react";

export function SettingsModal({
  currentSeat,
  profile,
  isAdmin,
  isCloudMode,
  onToggleDark,
  onChangePassword,
  onSignOut,
  onClose,
}) {
  const [curPw, setCurPw] = useState("");
  const [newPw, setNewPw] = useState("");
  const [err, setErr] = useState("");
  const [ok, setOk] = useState(false);
  const [busy, setBusy] = useState(false);

  const handlePwSubmit = async (e) => {
    e.preventDefault();
    setErr("");
    setOk(false);
    setBusy(true);
    try {
      await onChangePassword({ currentPassword: curPw, newPassword: newPw });
      setCurPw("");
      setNewPw("");
      setOk(true);
    } catch (error) {
      setErr(error.message || "Could not update password.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className="bd"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        className="mod"
        role="dialog"
        aria-modal="true"
        aria-label="Account Settings"
      >
        <div className="mod-head">
          <h2 style={{ margin: 0, fontSize: 18, fontWeight: 800 }}>
            Account Settings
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
            <span className="role">{isAdmin ? "Admin" : "Member"}</span>
          </div>
          <div className="sub" style={{ marginTop: 2 }}>
            {profile?.email || ""} ·{" "}
            {isCloudMode ? "Supabase Multi-Device Sync" : "Local Preview Mode"}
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
            <strong>Dark Mode</strong>
            <div className="sub">Saved per predictor seat</div>
          </div>
          <input
            type="checkbox"
            checked={Boolean(profile?.dark_mode)}
            onChange={(e) => onToggleDark(e.target.checked)}
            style={{ width: 19, height: 19, cursor: "pointer" }}
          />
        </div>

        <form
          onSubmit={handlePwSubmit}
          style={{
            padding: "12px 0",
            borderBottom: "1px solid var(--bd)",
          }}
        >
          <strong style={{ display: "block", marginBottom: 8 }}>
            Change Password
          </strong>
          {!isCloudMode && (
            <div className="fg">
              <input
                type="password"
                className="inp"
                placeholder="Current password"
                value={curPw}
                onChange={(e) => setCurPw(e.target.value)}
                required
              />
            </div>
          )}
          <div className="fg">
            <input
              type="password"
              className="inp"
              placeholder="New password (min 6 chars)"
              value={newPw}
              onChange={(e) => setNewPw(e.target.value)}
              minLength={6}
              required
            />
          </div>
          {err && <div className="err">{err}</div>}
          {ok && <div className="okm">Password updated.</div>}
          <button type="submit" className="btn btn-sm" disabled={busy}>
            {busy ? "Updating..." : "Update Password"}
          </button>
        </form>

        <div className="card-actions" style={{ marginTop: 14 }}>
          <button type="button" className="btn" onClick={onSignOut}>
            Log Out
          </button>
          <button type="button" className="btn btn-p" onClick={onClose}>
            Done
          </button>
        </div>
      </div>
    </div>
  );
}
