import { useState } from "react";
import { ARCADE_GAMES } from "../../lib/arcadeEngine";
import { arcadeService } from "../../lib/arcadeService";
import { hapticTap } from "../../lib/haptics";

const FEEDBACK_TYPES = [
  { id: "bug", label: "🐛 Bug Report" },
  { id: "stat", label: "📊 Stat Error" },
  { id: "idea", label: "💡 Suggestion" },
];

export function ArcadeFeedbackModal({
  profile,
  activeGameId = null,
  dateKey = "",
  onToast,
  onSubmitted,
  onClose,
}) {
  const [type, setType] = useState("bug");
  const [gameId, setGameId] = useState(activeGameId || "general");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [sent, setSent] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    const clean = message.trim();
    if (clean.length < 5) {
      setErr("Please add a quick description (at least 5 characters).");
      return;
    }
    setBusy(true);
    setErr("");
    hapticTap(8);
    try {
      const device =
        typeof window !== "undefined" && window.innerWidth <= 640
          ? "Mobile"
          : "Desktop";
      const res = await arcadeService.submitFeedback({
        type,
        gameId,
        message: clean,
        nickname: profile?.nickname || "Anonymous",
        playerId: profile?.playerId || "",
        dateKey,
        device,
      });
      setSent(true);
      onSubmitted?.(res.feedback);
      onToast?.("✅ Thanks! Your report has been sent to Gunners.");
    } catch (ex) {
      setErr(ex?.message || "Could not send report. Please try again.");
    } finally {
      setBusy(false);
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
        className="mod mod-mob-sheet"
        role="dialog"
        aria-modal="true"
        aria-label="Report a bug or send feedback"
        style={{ maxWidth: 460 }}
      >
        <div className="mod-head">
          <div>
            <div className="arc-kicker">FOOTY DAILY ARCADE</div>
            <h2 style={{ margin: "2px 0 0", fontSize: 18, fontWeight: 900 }}>
              Report a Bug or Feedback
            </h2>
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

        {sent ? (
          <div style={{ textAlign: "center", padding: "18px 8px 10px" }}>
            <div style={{ fontSize: 34, marginBottom: 8 }}>🙌</div>
            <strong style={{ fontSize: 16, display: "block", marginBottom: 6 }}>
              Report Sent!
            </strong>
            <p className="sub" style={{ fontSize: 13, margin: "0 0 16px" }}>
              Thanks for helping make Footy Daily Arcade better — Gunners can
              now view this in the Admin Inbox.
            </p>
            <button
              type="button"
              className="btn btn-p"
              style={{ width: "100%" }}
              onClick={onClose}
            >
              Back to Games
            </button>
          </div>
        ) : (
          <form onSubmit={handleSubmit}>
            <div className="seg" style={{ width: "100%", marginBottom: 12 }}>
              {FEEDBACK_TYPES.map((t) => (
                <button
                  key={t.id}
                  type="button"
                  className={type === t.id ? "active" : ""}
                  style={{ flex: 1, fontSize: 12 }}
                  onClick={() => {
                    hapticTap(5);
                    setType(t.id);
                  }}
                >
                  {t.label}
                </button>
              ))}
            </div>

            <label
              htmlFor="fb-game-sel"
              style={{
                display: "block",
                fontSize: 12,
                fontWeight: 700,
                marginBottom: 5,
              }}
            >
              Which game?
            </label>
            <select
              id="fb-game-sel"
              className="inp"
              style={{ marginBottom: 12 }}
              value={gameId}
              onChange={(e) => setGameId(e.target.value)}
            >
              <option value="general">General / Site-wide</option>
              {ARCADE_GAMES.filter((g) => g.live).map((g) => (
                <option key={g.id} value={g.id}>
                  {g.icon} {g.name}
                </option>
              ))}
            </select>

            <label
              htmlFor="fb-msg-txt"
              style={{
                display: "block",
                fontSize: 12,
                fontWeight: 700,
                marginBottom: 5,
              }}
            >
              Details
            </label>
            <textarea
              id="fb-msg-txt"
              className="inp"
              rows={4}
              maxLength={600}
              placeholder={
                type === "stat"
                  ? "e.g. Player X played a GF for Sydney in 2016 but didn't count..."
                  : type === "idea"
                    ? "Share a game idea, UI tweak, or feature suggestion..."
                    : "Describe what happened and what you expected..."
              }
              value={message}
              onChange={(e) => {
                setMessage(e.target.value);
                if (err) setErr("");
              }}
              style={{ resize: "vertical", minHeight: 92 }}
            />
            <div
              style={{
                display: "flex",
                justifyContent: "space-between",
                fontSize: 11,
                marginTop: 4,
              }}
              className="sub"
            >
              <span>Sending as {profile?.nickname || "Anonymous"}</span>
              <span>{message.length}/600</span>
            </div>

            {err && (
              <div className="err" style={{ marginTop: 8 }}>
                {err}
              </div>
            )}

            <button
              type="submit"
              className="btn btn-p"
              disabled={busy}
              style={{ width: "100%", marginTop: 14 }}
            >
              {busy ? "Sending..." : "Send to Gunners"}
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
