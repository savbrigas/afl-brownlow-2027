import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { hapticTap } from "../lib/haptics";
import { useSheetDragDismiss } from "../lib/useSheetDragDismiss";

const TOUR_STEPS = [
  {
    kicker: "STEP 1 OF 4 · TIPPING",
    title: "Fast 3-2-1 Tipping on Any Screen",
    badge: "Fixtures",
    icon: "🏈",
    summary:
      "Tap any vote slot to open the streamlined 3 → 2 → 1 picker. Use Focus Mode to swipe one game at a time, and confirm to unlock what the rest of the boys picked.",
    tips: [
      "Venue badges flag genuine Home Ground vs Neutral / Derby / Gather Round fixtures.",
      "Pre-game Winning-Team Vote Edge shows which club is projected to dominate votes.",
      "Tap 'Confirm Ready Matches' to lock in an entire round in one tap.",
    ],
    actionTab: "fixtures",
    actionLabel: "Go to Fixtures",
  },
  {
    kicker: "STEP 2 OF 4 · MATCH INTEL",
    title: "Live Match Stats & Toss-Up Recommender",
    badge: "Stats & AI Verdict",
    icon: "📊",
    summary:
      "Hit 'Sync Stats' on any round to load real match box scores (Disposals, Kicks, Handballs, Tackles, Goals) directly inside each fixture card.",
    tips: [
      "Tossing up between two midfielders for 3 vs 2 votes? Open Match Stats → Toss-Up Compare.",
      "The recommender blends match stats, umpire history, winning-team bias & home venue edge.",
      "Assign or swap 3-2-1 votes directly inside the Match Stats card.",
    ],
    actionTab: "fixtures",
    actionLabel: "Try in Fixtures",
  },
  {
    kicker: "STEP 3 OF 4 · LIVE RACE",
    title: "Consensus Rundown & Split-Screen Workbench",
    badge: "Rundown",
    icon: "🏆",
    summary:
      "Track the 90% Crew + 10% AFL.com.au leaderboard, scrub back through any round with the Time Machine, and inspect Risers & Fallers over the last 3 rounds.",
    tips: [
      "Toggle between Cards and ultra-clean Compact Ladder view to scan Top 15–20 at a glance.",
      "Click any game in the Round by Round panel to jump straight to its Match Stats or Fixture.",
      "Test custom crew weightings anytime with the What-If Sandbox.",
    ],
    actionTab: "rundown",
    actionLabel: "Open Rundown",
  },
  {
    kicker: "STEP 4 OF 4 · DEEP DIVES",
    title: "Insights Centre, Club Depth & Spotlight Search",
    badge: "Insights",
    icon: "🧠",
    summary:
      "Explore 2027 Season Projections, Club Vote Depth Charts, Tipster Profiles, 2026 Past Results, and Bet Builder value edges from the unified Insights Centre.",
    tips: [
      "Click any club badge to open its Club Vote Depth Chart (Primary / Vote Stealers / Smokies).",
      "Press ⌘K (or tap 🔍) anywhere to jump straight to any player, club, or round.",
      "Your votes stay safe with automatic cloud sync and one-tap Admin Backup exports.",
    ],
    actionTab: "insights",
    actionLabel: "Explore Insights",
  },
];

export function CrewTourModal({ currentSeat, onJumpTab, onClose }) {
  const [stepIdx, setStepIdx] = useState(0);
  const sheetRef = useSheetDragDismiss(onClose);
  const step = TOUR_STEPS[stepIdx];
  const isLast = stepIdx === TOUR_STEPS.length - 1;

  useEffect(() => {
    const onKey = (e) => {
      if (e.key === "Escape") onClose();
      if (e.key === "ArrowRight" && stepIdx < TOUR_STEPS.length - 1) {
        setStepIdx((i) => i + 1);
      }
      if (e.key === "ArrowLeft" && stepIdx > 0) {
        setStepIdx((i) => i - 1);
      }
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onClose, stepIdx]);

  if (typeof document === "undefined") return null;

  return createPortal(
    <div
      className="bd bd-mob-sheet tour-bd"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        ref={sheetRef}
        className="mod mod-mob-sheet tour-mod"
        role="dialog"
        aria-modal="true"
        aria-label="2027 Brownlow Predictor Crew Tour"
      >
        <div className="sheet-handle mob-only-handle" aria-hidden="true" />
        <div className="tour-head">
          <div>
            <div className="bc-kicker" style={{ marginBottom: 2 }}>
              {step.kicker}
            </div>
            <h3 className="tour-title">{step.title}</h3>
          </div>
          <button
            type="button"
            className="btn btn-sm"
            onClick={onClose}
            aria-label="Close site tour"
          >
            &times;
          </button>
        </div>

        <div className="tour-dots" role="tablist" aria-label="Tour steps">
          {TOUR_STEPS.map((s, idx) => (
            <button
              key={s.badge}
              type="button"
              role="tab"
              aria-selected={idx === stepIdx}
              className={`tour-step-pill ${idx === stepIdx ? "is-active" : ""} ${
                idx < stepIdx ? "is-done" : ""
              }`}
              onClick={() => {
                hapticTap(5);
                setStepIdx(idx);
              }}
            >
              <span>{idx + 1}.</span>
              <span>{s.badge}</span>
            </button>
          ))}
        </div>

        <div className="tour-body">
          <div className="tour-hero-row">
            <span className="tour-icon" aria-hidden="true">
              {step.icon}
            </span>
            <p className="tour-summary">
              {stepIdx === 0 && currentSeat ? `Welcome ${currentSeat} — ` : ""}
              {step.summary}
            </p>
          </div>
          <ul className="tour-tips">
            {step.tips.map((tip) => (
              <li key={tip}>{tip}</li>
            ))}
          </ul>
        </div>

        <div className="tour-foot">
          <button
            type="button"
            className="btn btn-sm"
            onClick={() => {
              hapticTap(5);
              if (stepIdx > 0) setStepIdx((i) => i - 1);
              else onClose();
            }}
          >
            {stepIdx > 0 ? "← Back" : "Skip Tour"}
          </button>

          <div className="bar-group" style={{ gap: 6 }}>
            {onJumpTab && (
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => {
                  hapticTap(8);
                  onJumpTab(step.actionTab);
                  onClose();
                }}
              >
                {step.actionLabel}
              </button>
            )}
            <button
              type="button"
              className="btn btn-sm btn-p"
              onClick={() => {
                hapticTap(8);
                if (isLast) onClose();
                else setStepIdx((i) => i + 1);
              }}
            >
              {isLast ? "Done ✓" : "Next →"}
            </button>
          </div>
        </div>
      </div>
    </div>,
    document.body
  );
}
