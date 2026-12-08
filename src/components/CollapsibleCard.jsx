import { useState } from "react";

function isMobileViewport() {
  return typeof window !== "undefined" && window.innerWidth < 768;
}

/**
 * Reusable collapsible card section that defaults open on desktop and optionally
 * collapsed on mobile so users can choose what to expand without long scrolling.
 */
export function CollapsibleCard({
  title,
  subtitle,
  badge,
  headerRight,
  defaultOpenMobile = false,
  defaultOpenDesktop = true,
  className = "",
  style,
  children,
}) {
  const [open, setOpen] = useState(() =>
    isMobileViewport() ? defaultOpenMobile : defaultOpenDesktop
  );

  return (
    <div className={`card coll-card ${open ? "is-open" : "is-closed"} ${className}`} style={style}>
      <div className="coll-head">
        <button
          type="button"
          className="coll-trigger"
          aria-expanded={open}
          onClick={() => setOpen((o) => !o)}
        >
          <div className="coll-title-wrap">
            <div className="coll-title-row">
              <h3>{title}</h3>
              {badge && <span className="pill p-no coll-badge">{badge}</span>}
            </div>
            {subtitle && <p className="sub">{subtitle}</p>}
          </div>
          <span className={`chev ${open ? "chev-open" : ""}`} aria-hidden="true">
            &#9662;
          </span>
        </button>
        {open && headerRight && <div className="coll-right">{headerRight}</div>}
      </div>

      {open && <div className="coll-body">{children}</div>}
    </div>
  );
}
