import { useState } from "react";
import { CONFIG } from "../data/config";
import { hapticTap } from "../lib/haptics";

function readDismissed(storageKey) {
  try {
    return localStorage.getItem(storageKey) === "1";
  } catch {
    return false;
  }
}

export function ModelExplainerStrip({
  id = "rundown",
  lead = "A live consensus, not a final count.",
  body = "Standings blend 90% Gunners, Rags, Niko & Jarrod with 10% AFL.com.au Control. As each 2027 round is tipped, projections, club vote edges, and form movers update automatically.",
  defaultCollapsed = false,
}) {
  const storageKey = `${CONFIG.LOCAL_STORAGE_KEY}_explainer_${id}`;
  const [collapsed, setCollapsed] = useState(
    () => defaultCollapsed || readDismissed(storageKey)
  );

  const toggle = () => {
    hapticTap(5);
    setCollapsed((prev) => {
      const next = !prev;
      try {
        localStorage.setItem(storageKey, next ? "1" : "0");
      } catch {
        // ignore storage restrictions
      }
      return next;
    });
  };

  if (collapsed) {
    return (
      <div className="tf-note tf-note-min">
        <button
          type="button"
          className="tf-note-min-btn"
          onClick={toggle}
          aria-expanded="false"
        >
          <span className="tf-note-dot" aria-hidden="true" />
          <strong>{lead}</strong>
          <span className="tf-note-toggle">How the model works &#9662;</span>
        </button>
      </div>
    );
  }

  return (
    <div className="tf-note" role="note">
      <div className="tf-note-body">
        <strong>{lead}</strong> {body}
      </div>
      <button
        type="button"
        className="tf-note-dismiss"
        onClick={toggle}
        aria-label="Collapse model explainer"
        title="Collapse note"
      >
        Hide
      </button>
    </div>
  );
}
