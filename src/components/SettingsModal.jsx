import { CONFIG } from "../data/config";

export function SettingsModal({
  currentSeat,
  profile,
  isAdmin,
  isCloudMode,
  onSwitchSeat,
  onToggleDark,
  onClose,
}) {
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
        aria-label="Predictor Settings"
      >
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
          }}
        >
          <div>
            <strong>Dark Mode</strong>
            <div className="sub">Saved for {currentSeat}</div>
          </div>
          <input
            type="checkbox"
            checked={Boolean(profile?.dark_mode)}
            onChange={(e) => onToggleDark(e.target.checked)}
            style={{ width: 19, height: 19, cursor: "pointer" }}
          />
        </div>

        <div style={{ display: "flex", justifyContent: "flex-end", marginTop: 10 }}>
          <button type="button" className="btn btn-p" onClick={onClose}>
            Done
          </button>
        </div>
      </div>
    </div>
  );
}
