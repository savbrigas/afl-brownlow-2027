import { useState } from "react";
import { hapticTap } from "../lib/haptics";

export function CrewPinModal({ expectedPin = "1993", onUnlock, onOpenPublicArcade }) {
  const [pin, setPin] = useState("");
  const [error, setError] = useState("");

  const handleSubmit = (e) => {
    e.preventDefault();
    const cleaned = pin.trim();
    if (!cleaned) {
      setError("Enter the Crew PIN to continue.");
      return;
    }
    if (cleaned === String(expectedPin)) {
      hapticTap([10, 20, 12]);
      setError("");
      onUnlock(cleaned);
    } else {
      hapticTap(16);
      setError("Incorrect Crew PIN — try again.");
      setPin("");
    }
  };

  return (
    <div className="bd pin-gate-bd">
      <div
        className="mod pin-gate-mod"
        role="dialog"
        aria-modal="true"
        aria-label="Brownlow Crew PIN"
      >
        <div className="pin-gate-head">
          <img
            src="/logo.png"
            alt="AFL Brownlow Predictor"
            className="mark-img"
            style={{ width: 46, height: 46 }}
          />
          <div>
            <div className="arc-kicker">PRIVATE PREDICTOR</div>
            <h2 style={{ margin: "2px 0 0", fontSize: 20, fontWeight: 900 }}>
              Brownlow Crew Access
            </h2>
          </div>
        </div>

        <p className="sub" style={{ fontSize: 13, margin: "10px 0 14px" }}>
          Enter the crew PIN to unlock 2027 Brownlow tipping, standings &amp;
          markets (saved on your device once unlocked).
        </p>

        <form onSubmit={handleSubmit} className="pin-form">
          <input
            type="password"
            inputMode="numeric"
            pattern="[0-9]*"
            autoComplete="one-time-code"
            autoFocus
            className="inp pin-inp"
            placeholder="Enter Crew PIN"
            value={pin}
            onChange={(e) => {
              setPin(e.target.value.replace(/\D/g, "").slice(0, 8));
              if (error) setError("");
            }}
            aria-label="Crew PIN"
          />
          {error && <div className="err">{error}</div>}
          <button type="submit" className="btn btn-p" style={{ width: "100%" }}>
            Unlock Brownlow Predictor
          </button>
        </form>

        <div className="pin-gate-divider">
          <span>OR</span>
        </div>

        <div className="pin-arcade-promo">
          <div style={{ fontSize: 12.5 }}>
            <strong>Here for the Daily AFL Games?</strong>
            <div className="sub" style={{ fontSize: 11.5 }}>
              Footydle, Top-10 Blitz, 3×3 Footy Grid &amp; 6 more — open to everyone, no PIN needed.
            </div>
          </div>
          <button
            type="button"
            className="btn btn-sm"
            style={{ width: "100%" }}
            onClick={() => {
              hapticTap(8);
              if (onOpenPublicArcade) {
                onOpenPublicArcade();
              } else if (typeof window !== "undefined") {
                window.location.assign("/arcade");
              }
            }}
          >
            &#127918; Open Public Daily AFL Arcade &rarr;
          </button>
        </div>
      </div>
    </div>
  );
}
