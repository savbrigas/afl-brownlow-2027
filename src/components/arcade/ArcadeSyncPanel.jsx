import { useEffect, useMemo, useState } from "react";
import {
  buildSyncLink,
  ensureLocalRecoveryCode,
  linkAccountAndMerge,
  readLocalSyncMeta,
  syncCloudAccount,
} from "../../lib/arcadeAccountSync";
import { hapticTap } from "../../lib/haptics";

export function ArcadeSyncPanel({
  profile,
  onLinkedAccount,
  onVaultAutoUnlocked,
  onToast,
  defaultMode = "setup",
}) {
  const pid = profile?.playerId || "";
  const hasRealProfile = Boolean(pid && pid !== "pub:guest");

  // subMode: "this_device" (show QR / set PIN) | "sign_in" (link existing account onto this device)
  const [subMode, setSubMode] = useState(() =>
    !hasRealProfile || defaultMode === "signin" ? "sign_in" : "this_device"
  );

  const [syncMeta, setSyncMeta] = useState(() => readLocalSyncMeta());
  const recoveryCode = useMemo(
    () => (hasRealProfile ? ensureLocalRecoveryCode(pid) : ""),
    [hasRealProfile, pid]
  );
  const [qrDataUrl, setQrDataUrl] = useState("");
  const [cloudReady, setCloudReady] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);
  const [copiedCode, setCopiedCode] = useState(false);

  // Setup PIN + optional Email state
  const [pinInput, setPinInput] = useState("");
  const [emailInput, setEmailInput] = useState("");
  const [savingSetup, setSavingSetup] = useState(false);
  const [setupMsg, setSetupMsg] = useState("");
  const [setupErr, setSetupErr] = useState("");

  // Sign-in state (supports EITHER Nickname/Email + PIN OR Sync Code)
  const [loginMethod, setLoginMethod] = useState("pin"); // "pin" | "code"
  const [loginId, setLoginId] = useState("");
  const [loginPin, setLoginPin] = useState("");
  const [loginCode, setLoginCode] = useState("");
  const [linking, setLinking] = useState(false);
  const [linkErr, setLinkErr] = useState("");

  const syncUrl = recoveryCode ? buildSyncLink(recoveryCode) : "";

  // Auto-register cloud snapshot when viewing "this_device" so QR & code work immediately
  useEffect(() => {
    if (!hasRealProfile || subMode !== "this_device") return undefined;
    let active = true;

    syncCloudAccount(profile)
      .then((res) => {
        if (!active) return;
        if (res.ok && res.meta) {
          setSyncMeta(res.meta);
          setCloudReady(true);
          if (res.autoUnlockedVault) {
            onVaultAutoUnlocked?.();
          }
        }
      })
      .catch(() => {});

    return () => {
      active = false;
    };
  }, [hasRealProfile, profile, subMode, onVaultAutoUnlocked]);

  // Lazy-generate crisp SVG QR code only when Sync panel is open
  useEffect(() => {
    if (!syncUrl || subMode !== "this_device") return undefined;
    let active = true;
    import("qrcode")
      .then((mod) => {
        const QR = mod.default || mod;
        return QR.toString(syncUrl, {
          type: "svg",
          margin: 1,
          color: { dark: "#0f172a", light: "#ffffff" },
        });
      })
      .then((svgStr) => {
        if (!active) return;
        setQrDataUrl(
          `data:image/svg+xml;utf8,${encodeURIComponent(svgStr)}`
        );
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [syncUrl, subMode]);

  const handleCopySyncLink = async () => {
    if (!syncUrl) return;
    hapticTap(6);
    try {
      await navigator.clipboard.writeText(syncUrl);
      setCopiedLink(true);
      onToast?.("Copied 1-tap sync link — open it on your other device!");
      window.setTimeout(() => setCopiedLink(false), 2200);
    } catch {
      onToast?.("Could not copy link");
    }
  };

  const handleCopyCode = async () => {
    if (!recoveryCode) return;
    hapticTap(6);
    try {
      await navigator.clipboard.writeText(recoveryCode);
      setCopiedCode(true);
      onToast?.(`Copied sync code ${recoveryCode}`);
      window.setTimeout(() => setCopiedCode(false), 2200);
    } catch {
      onToast?.("Could not copy code");
    }
  };

  const handleSavePinAndEmail = async (e) => {
    e.preventDefault();
    setSetupErr("");
    setSetupMsg("");
    if (!pinInput.trim() && !emailInput.trim()) {
      setSetupErr("Enter a 4-digit PIN (and optional email) to save.");
      return;
    }
    if (pinInput.trim() && !/^\d{4}$/.test(pinInput.trim())) {
      setSetupErr("PIN must be 4 digits (numbers only, e.g. 2027).");
      return;
    }
    hapticTap(8);
    setSavingSetup(true);
    try {
      const res = await syncCloudAccount(profile, {
        pin: pinInput.trim(),
        email: emailInput.trim(),
      });
      if (!res.ok) {
        setSetupErr(res.error || "Could not save sync credentials.");
        return;
      }
      setSyncMeta(res.meta);
      setPinInput("");
      setEmailInput("");
      setCloudReady(true);
      if (res.autoUnlockedVault) {
        onVaultAutoUnlocked?.();
        setSetupMsg(
          "Saved! Buy Me a Coffee Archive Pass also detected & unlocked."
        );
      } else {
        setSetupMsg(
          `Saved! You can now sign in on any device with ${
            res.meta.maskedEmail
              ? `${profile.nickname} (or your email) + 4-digit PIN.`
              : `${profile.nickname} + your 4-digit PIN.`
          }`
        );
      }
      onToast?.("Cross-device login saved!");
    } finally {
      setSavingSetup(false);
    }
  };

  const handleSignInAndMerge = async (e) => {
    e.preventDefault();
    setLinkErr("");
    hapticTap(8);
    setLinking(true);
    try {
      const res =
        loginMethod === "code"
          ? await linkAccountAndMerge({
              mode: "code",
              recoveryCode: loginCode,
              currentProfile: profile,
            })
          : await linkAccountAndMerge({
              mode: "credentials",
              identifier: loginId,
              pin: loginPin,
              currentProfile: profile,
            });

      if (!res.ok) {
        setLinkErr(res.error || "Could not link account.");
        return;
      }
      onLinkedAccount?.(res);
    } finally {
      setLinking(false);
    }
  };

  return (
    <div className="arc-sync-wrap">
      {hasRealProfile && (
        <div className="seg" style={{ width: "100%", marginBottom: 12 }}>
          <button
            type="button"
            className={subMode === "this_device" ? "active" : ""}
            style={{ flex: 1 }}
            onClick={() => {
              hapticTap(5);
              setSubMode("this_device");
            }}
          >
            Pair Another Device
          </button>
          <button
            type="button"
            className={subMode === "sign_in" ? "active" : ""}
            style={{ flex: 1 }}
            onClick={() => {
              hapticTap(5);
              setSubMode("sign_in");
            }}
          >
            Sign In Existing
          </button>
        </div>
      )}

      {subMode === "this_device" && hasRealProfile ? (
        <div className="arc-sync-sections">
          {/* Method 1: Instant QR Code, 1-Tap Sync Link & Recovery Code */}
          <div className="arc-sync-box">
            <div className="arc-sync-box-head">
              <strong>Option 1 · 1-Tap Link, QR or Sync Code</strong>
              <span
                className={`pill ${cloudReady ? "p-ok" : "p-info"}`}
                style={{ fontSize: 10.5 }}
              >
                {cloudReady ? "✓ Cloud Active" : "Syncing..."}
              </span>
            </div>
            <p className="sub" style={{ fontSize: 12, margin: "4px 0 10px" }}>
              Scan this QR with your phone camera or send yourself the 1-tap
              link to pair mobile &harr; desktop instantaneously.
            </p>

            <div className="arc-sync-qr-row">
              {qrDataUrl && (
                <div className="arc-sync-qr-frame">
                  <img
                    src={qrDataUrl}
                    alt="Scan to sync your Footy Daily Arcade account"
                    width="104"
                    height="104"
                  />
                </div>
              )}
              <div className="arc-sync-code-col">
                <div className="arc-sync-code-lbl">YOUR SYNC CODE</div>
                <div className="arc-sync-code-val">{recoveryCode}</div>
                <div className="arc-sync-btn-row">
                  <button
                    type="button"
                    className="btn btn-p btn-sm"
                    onClick={handleCopySyncLink}
                  >
                    {copiedLink ? "✓ Link Copied!" : "Copy 1-Tap Link"}
                  </button>
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={handleCopyCode}
                  >
                    {copiedCode ? "✓ Copied" : "Copy Code"}
                  </button>
                </div>
              </div>
            </div>
          </div>

          {/* Method 2: Nickname or Email + 4-Digit PIN */}
          <form className="arc-sync-box" onSubmit={handleSavePinAndEmail}>
            <div className="arc-sync-box-head">
              <strong>Option 2 · Nickname / Email + 4-Digit PIN</strong>
              {syncMeta.hasPin && (
                <span className="pill p-ok" style={{ fontSize: 10.5 }}>
                  ✓ PIN Set
                </span>
              )}
            </div>
            <p className="sub" style={{ fontSize: 12, margin: "4px 0 10px" }}>
              Prefer logging in manually? Set a 4-digit PIN (and optional email)
              to sign in from any browser as <strong>{profile.nickname}</strong>.
              {syncMeta.maskedEmail
                ? ` Linked email: ${syncMeta.maskedEmail}.`
                : " Adding your Buy Me a Coffee email also syncs Archive Pass."}
            </p>

            <div className="arc-sync-pin-grid">
              <div>
                <label
                  htmlFor="sync-pin-inp"
                  className="arc-sync-lbl"
                >
                  {syncMeta.hasPin ? "New 4-Digit PIN" : "Set 4-Digit PIN"}
                </label>
                <input
                  id="sync-pin-inp"
                  type="password"
                  inputMode="numeric"
                  pattern="[0-9]*"
                  maxLength={4}
                  className="inp"
                  placeholder={syncMeta.hasPin ? "••••" : "e.g. 2027"}
                  value={pinInput}
                  onChange={(e) =>
                    setPinInput(e.target.value.replace(/\D/g, "").slice(0, 4))
                  }
                />
              </div>
              <div>
                <label
                  htmlFor="sync-email-inp"
                  className="arc-sync-lbl"
                >
                  Email (Optional)
                </label>
                <input
                  id="sync-email-inp"
                  type="email"
                  className="inp"
                  placeholder={syncMeta.maskedEmail || "you@example.com"}
                  value={emailInput}
                  onChange={(e) => setEmailInput(e.target.value)}
                />
              </div>
            </div>

            {setupErr && (
              <div className="err" style={{ marginTop: 8 }}>
                {setupErr}
              </div>
            )}
            {setupMsg && (
              <div className="arc-sync-ok" style={{ marginTop: 8 }}>
                ✓ {setupMsg}
              </div>
            )}

            <button
              type="submit"
              className="btn btn-sm btn-p"
              disabled={savingSetup}
              style={{ marginTop: 10, width: "100%" }}
            >
              {savingSetup
                ? "Saving..."
                : syncMeta.hasPin
                  ? "Update PIN / Email"
                  : "Save Login PIN"}
            </button>
          </form>
        </div>
      ) : (
        <form className="arc-sync-box" onSubmit={handleSignInAndMerge}>
          <div className="arc-sync-box-head">
            <strong>Sign In &amp; Sync Existing Account</strong>
          </div>
          <p className="sub" style={{ fontSize: 12, margin: "4px 0 10px" }}>
            Bring your streaks, crowns, favourites &amp; Archive Pass onto this
            device. Any games already played here will merge automatically!
          </p>

          <div className="seg" style={{ width: "100%", marginBottom: 10 }}>
            <button
              type="button"
              className={loginMethod === "pin" ? "active" : ""}
              style={{ flex: 1 }}
              onClick={() => {
                hapticTap(5);
                setLoginMethod("pin");
                setLinkErr("");
              }}
            >
              Nickname / Email + PIN
            </button>
            <button
              type="button"
              className={loginMethod === "code" ? "active" : ""}
              style={{ flex: 1 }}
              onClick={() => {
                hapticTap(5);
                setLoginMethod("code");
                setLinkErr("");
              }}
            >
              Sync Code
            </button>
          </div>

          {loginMethod === "pin" ? (
            <div className="arc-sync-pin-grid">
              <div>
                <label htmlFor="login-id-inp" className="arc-sync-lbl">
                  Nickname or Email
                </label>
                <input
                  id="login-id-inp"
                  type="text"
                  className="inp"
                  placeholder="Bazza or you@email.com"
                  value={loginId}
                  onChange={(e) => setLoginId(e.target.value)}
                />
              </div>
              <div>
                <label htmlFor="login-pin-inp" className="arc-sync-lbl">
                  4-Digit PIN
                </label>
                <input
                  id="login-pin-inp"
                  type="password"
                  inputMode="numeric"
                  pattern="[0-9]*"
                  maxLength={4}
                  className="inp"
                  placeholder="••••"
                  value={loginPin}
                  onChange={(e) =>
                    setLoginPin(e.target.value.replace(/\D/g, "").slice(0, 4))
                  }
                />
              </div>
            </div>
          ) : (
            <div>
              <label htmlFor="login-code-inp" className="arc-sync-lbl">
                Sync Code (from your other device)
              </label>
              <input
                id="login-code-inp"
                type="text"
                className="inp"
                placeholder="FD-XXXX-XXXX"
                value={loginCode}
                onChange={(e) => setLoginCode(e.target.value.toUpperCase())}
              />
            </div>
          )}

          {linkErr && (
            <div className="err" style={{ marginTop: 8 }}>
              {linkErr}
            </div>
          )}

          <button
            type="submit"
            className="btn btn-p"
            disabled={linking}
            style={{ width: "100%", marginTop: 12 }}
          >
            {linking ? "Linking & Merging Progress..." : "Sync & Merge Progress →"}
          </button>
        </form>
      )}
    </div>
  );
}
