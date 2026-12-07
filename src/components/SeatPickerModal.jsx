import { CONFIG } from "../data/config";

export function SeatPickerModal({ onSelectSeat, isCloudMode }) {
  return (
    <div className="bd">
      <div
        className="mod"
        role="dialog"
        aria-modal="true"
        aria-label="Choose your predictor"
      >
        <div className="mod-head" style={{ marginBottom: 8 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
            <div
              className="mark"
              style={{ width: 34, height: 34, fontSize: 12 }}
              aria-hidden="true"
            >
              BM
            </div>
            <div>
              <h2 style={{ margin: 0, fontSize: 18, fontWeight: 800 }}>
                Who&apos;s Tipping?
              </h2>
              <p className="sub" style={{ fontSize: 12 }}>
                Tap your name to enter 3-2-1 votes (you can switch anytime).
              </p>
            </div>
          </div>
        </div>

        <div className="seat-grid">
          {CONFIG.USERS.map((seat) => {
            const isPrimary = CONFIG.ADMINS.includes(seat);
            return (
              <button
                key={seat}
                type="button"
                className="seat-card"
                onClick={() => onSelectSeat(seat)}
              >
                <span className="av" style={{ width: 38, height: 38, fontSize: 15 }}>
                  {seat[0]}
                </span>
                <strong>{seat}</strong>
                {isPrimary && <span className="role">Admin</span>}
              </button>
            );
          })}
        </div>

        <p className="sub" style={{ marginTop: 14, fontSize: 12, textAlign: "center" }}>
          {isCloudMode
            ? "Connected to live multi-device sync — no login needed."
            : "Saved locally on this device."}
        </p>
      </div>
    </div>
  );
}
