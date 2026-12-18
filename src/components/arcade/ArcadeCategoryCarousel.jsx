import { useRef, useState } from "react";
import { hapticTap } from "../../lib/haptics";

const DESKTOP_VISIBLE = 3;
const DESKTOP_GAP = 14;

export function ArcadeCategoryCarousel({
  title,
  subtitle,
  items = [],
  renderCard,
  marginTop = 0,
}) {
  const trackRef = useRef(null);
  const [scrollIdx, setScrollIdx] = useState(0);

  const hasCarousel = items.length > DESKTOP_VISIBLE;
  const maxIdx = Math.max(0, items.length - DESKTOP_VISIBLE);
  const safeIdx = Math.min(scrollIdx, maxIdx);

  const getStepPx = () => {
    const el = trackRef.current;
    if (!el) return 0;
    return (el.clientWidth + DESKTOP_GAP) / DESKTOP_VISIBLE;
  };

  const scrollToIndex = (targetIdx) => {
    const el = trackRef.current;
    const clamped = Math.max(0, Math.min(maxIdx, targetIdx));
    setScrollIdx(clamped);
    if (!el) return;
    const step = getStepPx();
    if (step > 0) {
      el.scrollTo({ left: clamped * step, behavior: "smooth" });
    }
  };

  const handleScroll = () => {
    if (!hasCarousel) return;
    const el = trackRef.current;
    if (!el) return;
    const step = getStepPx();
    if (step <= 0) return;
    const next = Math.max(0, Math.min(maxIdx, Math.round(el.scrollLeft / step)));
    if (next !== scrollIdx) setScrollIdx(next);
  };

  const rangeStart = safeIdx + 1;
  const rangeEnd = Math.min(items.length, safeIdx + DESKTOP_VISIBLE);

  return (
    <div style={marginTop ? { marginTop } : undefined}>
      <div className="nyt-sec-head arc-carousel-head">
        <div className="arc-carousel-head-text">
          <h3>{title}</h3>
          {subtitle && <span className="sub">{subtitle}</span>}
        </div>

        {hasCarousel && (
          <div className="arc-carousel-nav" aria-label="Carousel navigation">
            <span className="arc-carousel-count">
              {rangeStart}–{rangeEnd} of {items.length}
            </span>
            <div className="arc-carousel-dots" role="tablist" aria-label="Slide position">
              {Array.from({ length: maxIdx + 1 }, (_, i) => (
                <button
                  key={i}
                  type="button"
                  role="tab"
                  aria-selected={safeIdx === i}
                  aria-label={`Show games ${i + 1} to ${i + DESKTOP_VISIBLE}`}
                  className={`arc-carousel-dot ${safeIdx === i ? "active" : ""}`}
                  onClick={() => {
                    hapticTap(4);
                    scrollToIndex(i);
                  }}
                />
              ))}
            </div>
            <div className="arc-carousel-arrows">
              <button
                type="button"
                className="arc-carousel-arrow"
                disabled={safeIdx <= 0}
                aria-label="Previous games"
                onClick={() => {
                  hapticTap(5);
                  scrollToIndex(safeIdx - 1);
                }}
              >
                &#8249;
              </button>
              <button
                type="button"
                className="arc-carousel-arrow"
                disabled={safeIdx >= maxIdx}
                aria-label="Next games"
                onClick={() => {
                  hapticTap(5);
                  scrollToIndex(safeIdx + 1);
                }}
              >
                &#8250;
              </button>
            </div>
          </div>
        )}
      </div>

      <div
        ref={trackRef}
        onScroll={handleScroll}
        className={`nyt-tile-grid arc-carousel-track ${
          hasCarousel ? "has-carousel" : ""
        }`}
      >
        {items.map((item) => renderCard(item))}
      </div>
    </div>
  );
}
