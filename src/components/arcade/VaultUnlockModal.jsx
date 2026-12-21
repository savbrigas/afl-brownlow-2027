import { useState } from "react";
import { BMC_VAULT_ITEM_URL, arcadeService } from "../../lib/arcadeService";
import { fireConfetti } from "../../lib/confetti";
import { hapticTap } from "../../lib/haptics";

export function VaultUnlockModal({ reason = "archive", onUnlocked, onClose }) {
  const [input, setInput] = useState("");
  const [checking, setChecking] = useState(false);
  const [error, setError] = useState("");
  const [restoreOpen, setRestoreOpen] = useState(() => reason === "vault");

  const heading =
    reason === "practice"
      ? "Unlimited Practice Mode"
      : reason === "archive"
        ? "Past Days Archive"
        : "Footy Daily Archive Pass";

  const handleVerify = async (e) => {
    e.preventDefault();
    if (!input.trim()) {
      setError("Enter the email used at checkout or your access code.");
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
        setError(res.error || "Could not verify pass. Please check your email.");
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
        aria-label="Footy Daily Arcade Archive Pass"
      >
        <div className="vault-head">
          <div className="vault-brand-row">
            <img
              src="/arcade-icon-192.png?v=2"
              alt="Footy Daily Arcade"
              width="36"
              height="36"
              className="vault-brand-logo"
            />
            <div>
              <div className="vault-kicker">Footy Daily Arcade</div>
              <h2 className="vault-title">{heading}</h2>
            </div>
          </div>
          <button
            type="button"
            className="nyt-howto-close"
            onClick={() => {
              hapticTap(5);
              onClose?.();
            }}
            aria-label="Close"
          >
            &times;
          </button>
        </div>

        <p className="vault-sub">
          Today&apos;s 12 daily games are always free. A single one-off pass
          unlocks the full archive and practice mode while helping keep the site
          running.
        </p>

        <ul className="vault-feature-list">
          <li>
            <span className="vault-check" aria-hidden="true">
              ✓
            </span>
            <div>
              <strong>45-Day Puzzle Archive</strong>
              <span>Catch up on previous daily puzzles across all 12 games.</span>
            </div>
          </li>
          <li>
            <span className="vault-check" aria-hidden="true">
              ✓
            </span>
            <div>
              <strong>Unlimited Practice Mode</strong>
              <span>Play extra unranked rounds whenever you like.</span>
            </div>
          </li>
          <li>
            <span className="vault-check" aria-hidden="true">
              ✓
            </span>
            <div>
              <strong>Supporter Badge</strong>
              <span>Subtle supporter mark beside your name on leaderboards.</span>
            </div>
          </li>
        </ul>

        <div className="vault-price-box">
          <div className="vault-price-row">
            <span className="vault-price-label">Archive Pass</span>
            <span className="vault-price-amt">
              $5 <small>one-off</small>
            </span>
          </div>
          <div className="vault-price-note">
            No subscription or recurring charges.
          </div>

          <a
            href={BMC_VAULT_ITEM_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="btn vault-cta-btn"
            onClick={() => hapticTap(8)}
          >
            Continue to Buy Me a Coffee &#8599;
          </a>

          <div className="vault-trust-note">
            Checkout is processed securely on buymeacoffee.com.
          </div>
        </div>

        <div className="vault-restore-sec">
          {!restoreOpen ? (
            <button
              type="button"
              className="vault-restore-toggle"
              onClick={() => {
                hapticTap(5);
                setRestoreOpen(true);
              }}
            >
              Already have a pass or access code? Restore access
            </button>
          ) : (
            <div className="vault-restore-box">
              <div className="vault-restore-label">Restore your pass</div>
              <form onSubmit={handleVerify} className="vault-form">
                <input
                  type="text"
                  className="inp"
                  placeholder="Checkout email or access code"
                  value={input}
                  onChange={(e) => {
                    setInput(e.target.value);
                    if (error) setError("");
                  }}
                  autoComplete="email"
                />
                <button
                  type="submit"
                  className="btn btn-sm"
                  disabled={checking}
                  style={{ whiteSpace: "nowrap", padding: "8px 14px" }}
                >
                  {checking ? "Checking..." : "Restore"}
                </button>
              </form>
              {error && (
                <div className="err" style={{ marginTop: 8 }}>
                  {error}
                </div>
              )}
              <p className="vault-restore-hint">
                Enter the email used on Buy Me a Coffee to unlock on any device.
              </p>
            </div>
          )}
        </div>

        <div className="vault-legal-disclaimer" role="note">
          <strong>Independent Fan Project — Not Affiliated with the AFL</strong>
          <span>
            Footy Daily Arcade is an unofficial, fan-made trivia project and is
            not endorsed by, sponsored by, or affiliated with the Australian
            Football League (AFL) or any AFL club. Supporter contributions help
            cover independent hosting and development costs.
          </span>
        </div>
      </div>
    </div>
  );
}
