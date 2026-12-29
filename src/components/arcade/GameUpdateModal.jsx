import { hapticTap } from "../../lib/haptics";

export function GameUpdateModal({ gameMeta, updateInfo, onClose }) {
  if (!gameMeta || !updateInfo) return null;

  return (
    <div
      className="bd bd-mob-sheet"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose?.();
      }}
    >
      <div
        className="mod mod-mob-sheet nyt-howto-mod"
        role="dialog"
        aria-modal="true"
        aria-label={`${gameMeta.name} update`}
        style={{ maxWidth: 460 }}
      >
        <div className="nyt-howto-head">
          <div>
            <span className="nyt-howto-kicker">
              ✨ GAME UPDATE · {updateInfo.badge}
            </span>
            <h2 style={{ margin: "3px 0 0", fontSize: 19, fontWeight: 900 }}>
              {gameMeta.icon} {updateInfo.title}
            </h2>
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

        {updateInfo.subtitle && (
          <p className="sub" style={{ fontSize: 13, margin: "4px 0 12px" }}>
            {updateInfo.subtitle}
          </p>
        )}

        <div className="arc-upd-list">
          {(updateInfo.bullets || []).map((b, idx) => (
            <div key={idx} className="arc-upd-item">
              <span className="arc-upd-ico" aria-hidden="true">
                {b.icon}
              </span>
              <div className="arc-upd-txt">
                <strong>{b.title}</strong>
                <span>{b.desc}</span>
              </div>
            </div>
          ))}
        </div>

        <button
          type="button"
          className="btn nyt-pill-dark"
          style={{ width: "100%", marginTop: 14 }}
          onClick={() => {
            hapticTap(8);
            onClose?.();
          }}
        >
          Got it, let&apos;s play &rarr;
        </button>
      </div>
    </div>
  );
}
