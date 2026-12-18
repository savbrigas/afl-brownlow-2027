import { useState } from "react";
import { BMC_VAULT_ITEM_URL, arcadeService } from "../../lib/arcadeService";
import { fireConfetti } from "../../lib/confetti";
import { hapticTap } from "../../lib/haptics";

export function VaultUnlockModal({ reason = "archive", onUnlocked, onClose }) {
  const [input, setInput] = useState("");
  const [checking, setChecking] = useState(false);
  const [error, setError] = useState("");

  const heading =
    reason === "practice"
      ? "Unlock Unlimited Practice Mode"
      : reason === "archive"
        ? "Unlock the Past Days Archive"
        : "Unlock the Footy Daily Arcade Vault";

  const handleVerify = async (e) => {
    e.preventDefault();
    if (!input.trim()) {
      setError("Enter your Buy Me a Coffee email or VIP code.");
      return;
    }
    setChecking(true);
    setError("");
    hapticTap(8);
    try {
      const res = await arcadeService.verifySupporterUnlock(input);
      if (res.ok) {
        fireConfetti();
        onUnlocked?.(res.access);
      } else {
        setError(res.error || "Could not verify supporter access.");
      }
    } catch {
      setError("Network issue verifying access. Please try again.");
    } finally {
      setChecking(false);
    }
  };

  return (
    <div
      className="bd bd-mob-sheet"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose?.();
      }}
    >
      <div
        className="mod mod-mob-sheet vault-mod"
        role="dialog"
        aria-modal="true"
        aria-label="Unlock Footy Daily Arcade Supporter Vault"
      >
        <div className="vault-hero">
          <div className="mod-head" style={{ marginBottom: 4 }}>
            <div>
              <div className="vault-kicker">☕ $5 ONE-OFF VAULT PASS</div>
              <h2 className="vault-title">{heading}</h2>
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
          <p className="vault-sub">
            Today&apos;s 12 daily puzzles are always 100% free. Grab a one-off{" "}
            <strong>$5 Vault Pass</strong> to unlock the full Past Days Archive
            &amp; Unlimited Practice Mode!
          </p>
        </div>

        <div className="vault-perks">
          <div className="vault-perk">
            <span className="vault-perk-ico" aria-hidden="true">
              📅
            </span>
            <div>
              <strong>Past Days Archive</strong>
              <div className="sub">
                Play 45+ previous days across all 12 footy stat &amp; medal-vote
                games
              </div>
            </div>
          </div>
          <div className="vault-perk">
            <span className="vault-perk-ico" aria-hidden="true">
              ♾️
            </span>
            <div>
              <strong>Unlimited Practice Mode</strong>
              <div className="sub">
                Endless extra rolls whenever you want just one more round
              </div>
            </div>
          </div>
          <div className="vault-perk">
            <span className="vault-perk-ico" aria-hidden="true">
              ☕
            </span>
            <div>
              <strong>Gold Supporter Badge</strong>
              <div className="sub">
                Display a gold ☕ badge beside your name on the live leaderboard
              </div>
            </div>
          </div>
        </div>

        <a
          href={BMC_VAULT_ITEM_URL}
          target="_blank"
          rel="noopener noreferrer"
          className="btn vault-bmc-btn"
          onClick={() => hapticTap(10)}
        >
          ☕ Get Vault Pass — $5 One-Off →
        </a>

        <div className="vault-divider">
          <span>Already supported or have a VIP code?</span>
        </div>

        <form onSubmit={handleVerify} className="vault-form">
          <input
            type="text"
            className="inp"
            placeholder="Buy Me a Coffee email or VIP code..."
            value={input}
            onChange={(e) => {
              setInput(e.target.value);
              if (error) setError("");
            }}
            autoComplete="email"
          />
          <button
            type="submit"
            className="btn btn-p"
            disabled={checking}
            style={{ whiteSpace: "nowrap" }}
          >
            {checking ? "Checking..." : "Unlock"}
          </button>
        </form>

        {error && (
          <div className="err" style={{ marginTop: 8 }}>
            {error}
          </div>
        )}

        <p className="sub" style={{ fontSize: 11.5, marginTop: 10, marginBottom: 0 }}>
          Use the exact email you entered on Buy Me a Coffee for instant
          automatic unlock across any device.
        </p>
      </div>
    </div>
  );
}
