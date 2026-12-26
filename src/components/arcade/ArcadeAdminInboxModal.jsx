import { useState } from "react";
import { ARCADE_GAMES } from "../../lib/arcadeEngine";
import {
  DEFAULT_CREW_PIN,
  arcadeService,
  readVerifiedCrewPin,
  saveVerifiedCrewPin,
} from "../../lib/arcadeService";
import { hapticTap } from "../../lib/haptics";

const TYPE_META = {
  bug: { label: "Bug", icon: "🐛", cls: "p-err" },
  stat: { label: "Stat Error", icon: "📊", cls: "p-warn" },
  idea: { label: "Idea", icon: "💡", cls: "p-info" },
};

function fmtTime(iso) {
  if (!iso) return "";
  try {
    return new Intl.DateTimeFormat("en-AU", {
      timeZone: "Australia/Melbourne",
      day: "numeric",
      month: "short",
      hour: "numeric",
      minute: "2-digit",
    }).format(new Date(iso));
  } catch {
    return iso.slice(0, 16);
  }
}

export function ArcadeAdminInboxModal({
  profile,
  feedbackList = [],
  onFeedbackUpdated,
  onCrewLinked,
  onToast,
  onClose,
}) {
  const [pinVerified, setPinVerified] = useState(
    () =>
      readVerifiedCrewPin() === DEFAULT_CREW_PIN ||
      profile?.playerId === "crew:Gunners"
  );
  const [pinInput, setPinInput] = useState("");
  const [pinErr, setPinErr] = useState("");
  const [filter, setFilter] = useState("open");
  const [busyId, setBusyId] = useState("");
  const [linking, setLinking] = useState(false);

  const isLinkedCrew = profile?.playerId === "crew:Gunners";

  const handleVerifyPin = (e) => {
    e.preventDefault();
    if (pinInput.trim() === DEFAULT_CREW_PIN) {
      saveVerifiedCrewPin(DEFAULT_CREW_PIN);
      setPinVerified(true);
      setPinErr("");
      hapticTap(10);
    } else {
      setPinErr("Incorrect Crew PIN.");
    }
  };

  const handleLinkGunners = async () => {
    if (!profile) return;
    setLinking(true);
    hapticTap(10);
    try {
      const res = await arcadeService.linkCrewAccount(profile, "Gunners");
      onCrewLinked?.(res);
      onToast?.(
        `✅ Linked to Brownlow Gunners! (${res.mergedCount} score${res.mergedCount === 1 ? "" : "s"} unified)`
      );
    } catch (ex) {
      onToast?.(ex?.message || "Could not link Gunners account.");
    } finally {
      setLinking(false);
    }
  };

  const handleToggleStatus = async (item) => {
    setBusyId(item.id);
    hapticTap(6);
    try {
      const nextStatus = item.status === "resolved" ? "open" : "resolved";
      const nextList = await arcadeService.updateFeedbackStatus(
        item.id,
        nextStatus
      );
      onFeedbackUpdated?.(nextList);
    } catch (ex) {
      onToast?.(ex?.message || "Could not update status.");
    } finally {
      setBusyId("");
    }
  };

  const handleDelete = async (item) => {
    setBusyId(item.id);
    hapticTap(6);
    try {
      const nextList = await arcadeService.deleteFeedback(item.id);
      onFeedbackUpdated?.(nextList);
      onToast?.("Deleted report.");
    } catch (ex) {
      onToast?.(ex?.message || "Could not delete report.");
    } finally {
      setBusyId("");
    }
  };

  const openCount = feedbackList.filter((f) => f.status !== "resolved").length;
  const resolvedCount = feedbackList.length - openCount;
  const visible = feedbackList.filter((f) => {
    if (filter === "open") return f.status !== "resolved";
    if (filter === "resolved") return f.status === "resolved";
    return true;
  });

  const gameNameMap = Object.fromEntries(
    ARCADE_GAMES.map((g) => [g.id, `${g.icon} ${g.short}`])
  );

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
        aria-label="Gunners Admin Inbox"
        style={{ maxWidth: 560 }}
      >
        <div className="mod-head">
          <div>
            <div className="arc-kicker">GUNNERS ADMIN</div>
            <h2 style={{ margin: "2px 0 0", fontSize: 18, fontWeight: 900 }}>
              📬 Feedback &amp; Account Link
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

        {!pinVerified ? (
          <form onSubmit={handleVerifyPin} style={{ paddingTop: 4 }}>
            <p className="sub" style={{ fontSize: 12.5, margin: "0 0 10px" }}>
              Enter the Brownlow Crew PIN to open Gunners&apos; Admin Inbox &amp;
              account linker.
            </p>
            <input
              type="password"
              inputMode="numeric"
              className="inp"
              autoFocus
              placeholder="Crew PIN"
              value={pinInput}
              onChange={(e) => {
                setPinInput(e.target.value);
                if (pinErr) setPinErr("");
              }}
            />
            {pinErr && (
              <div className="err" style={{ marginTop: 6 }}>
                {pinErr}
              </div>
            )}
            <button
              type="submit"
              className="btn btn-p"
              style={{ width: "100%", marginTop: 12 }}
            >
              Unlock Admin Inbox
            </button>
          </form>
        ) : (
          <>
            {/* Brownlow Crew Account Link Card */}
            <div
              className="card"
              style={{
                padding: "11px 13px",
                marginBottom: 12,
                background: isLinkedCrew
                  ? "rgba(22, 163, 74, 0.08)"
                  : "rgba(245, 158, 11, 0.1)",
                borderColor: isLinkedCrew
                  ? "rgba(22, 163, 74, 0.35)"
                  : "rgba(245, 158, 11, 0.4)",
              }}
            >
              {isLinkedCrew ? (
                <div
                  style={{
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    gap: 8,
                    flexWrap: "wrap",
                  }}
                >
                  <span style={{ fontSize: 12.5, fontWeight: 700 }}>
                    ✅ Linked to Brownlow Crew (<code>crew:Gunners</code>)
                  </span>
                  <button
                    type="button"
                    className="btn btn-sm"
                    disabled={linking}
                    onClick={handleLinkGunners}
                  >
                    {linking ? "Merging..." : "Re-scan & Merge"}
                  </button>
                </div>
              ) : (
                <div>
                  <strong style={{ fontSize: 13, display: "block" }}>
                    🔗 Link Brownlow &amp; Arcade Gunners Accounts
                  </strong>
                  <p
                    className="sub"
                    style={{ fontSize: 12, margin: "3px 0 9px" }}
                  >
                    Unify all your Footy Daily Arcade scores with your Brownlow
                    site <code>Gunners</code> scores into one account so you only
                    appear once on every leaderboard.
                  </p>
                  <button
                    type="button"
                    className="btn btn-p btn-sm"
                    disabled={linking}
                    onClick={handleLinkGunners}
                  >
                    {linking
                      ? "Linking & Merging..."
                      : "Link & Merge Gunners Scores Now"}
                  </button>
                </div>
              )}
            </div>

            {/* Feedback Filter Tabs */}
            <div className="seg" style={{ width: "100%", marginBottom: 10 }}>
              <button
                type="button"
                className={filter === "open" ? "active" : ""}
                style={{ flex: 1 }}
                onClick={() => setFilter("open")}
              >
                Open ({openCount})
              </button>
              <button
                type="button"
                className={filter === "resolved" ? "active" : ""}
                style={{ flex: 1 }}
                onClick={() => setFilter("resolved")}
              >
                Resolved ({resolvedCount})
              </button>
              <button
                type="button"
                className={filter === "all" ? "active" : ""}
                style={{ flex: 1 }}
                onClick={() => setFilter("all")}
              >
                All ({feedbackList.length})
              </button>
            </div>

            {/* Feedback List */}
            <div
              style={{
                maxHeight: "min(48vh, 380px)",
                overflowY: "auto",
                display: "flex",
                flexDirection: "column",
                gap: 8,
              }}
            >
              {visible.length === 0 ? (
                <div
                  className="sub"
                  style={{ textAlign: "center", padding: "24px 8px", fontSize: 13 }}
                >
                  {filter === "open"
                    ? "🎉 Inbox zero! No open bug reports or feedback."
                    : "No reports in this view."}
                </div>
              ) : (
                visible.map((item) => {
                  const tm = TYPE_META[item.type] || TYPE_META.bug;
                  const gameLbl =
                    item.gameId && item.gameId !== "general"
                      ? gameNameMap[item.gameId] || item.gameId
                      : "General";
                  const isBusy = busyId === item.id;
                  return (
                    <div
                      key={item.id}
                      className="card"
                      style={{
                        padding: "10px 12px",
                        opacity: item.status === "resolved" ? 0.72 : 1,
                      }}
                    >
                      <div
                        style={{
                          display: "flex",
                          alignItems: "center",
                          justifyContent: "space-between",
                          gap: 6,
                          flexWrap: "wrap",
                          marginBottom: 6,
                        }}
                      >
                        <div style={{ display: "flex", gap: 5, alignItems: "center", flexWrap: "wrap" }}>
                          <span className={`pill ${tm.cls}`} style={{ fontSize: 10.5 }}>
                            {tm.icon} {tm.label}
                          </span>
                          <span className="pill" style={{ fontSize: 10.5 }}>
                            {gameLbl}
                          </span>
                        </div>
                        <span className="sub" style={{ fontSize: 11 }}>
                          {fmtTime(item.ts)}
                        </span>
                      </div>

                      <p
                        style={{
                          margin: "0 0 8px",
                          fontSize: 13,
                          lineHeight: 1.4,
                          whiteSpace: "pre-wrap",
                          wordBreak: "break-word",
                        }}
                      >
                        {item.message}
                      </p>

                      <div
                        style={{
                          display: "flex",
                          alignItems: "center",
                          justifyContent: "space-between",
                          gap: 8,
                          flexWrap: "wrap",
                        }}
                      >
                        <span className="sub" style={{ fontSize: 11 }}>
                          From <strong>{item.nickname || "Anonymous"}</strong>
                          {item.device ? ` · ${item.device}` : ""}
                          {item.dateKey ? ` · ${item.dateKey}` : ""}
                        </span>
                        <div style={{ display: "flex", gap: 6 }}>
                          <button
                            type="button"
                            className="btn btn-sm"
                            disabled={isBusy}
                            onClick={() => handleToggleStatus(item)}
                          >
                            {item.status === "resolved"
                              ? "Reopen"
                              : "✓ Resolve"}
                          </button>
                          <button
                            type="button"
                            className="btn btn-sm"
                            disabled={isBusy}
                            onClick={() => handleDelete(item)}
                            title="Delete report"
                          >
                            🗑
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </>
        )}
      </div>
    </div>
  );
}
