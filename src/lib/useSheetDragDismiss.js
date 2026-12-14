import { useEffect, useRef, useState } from "react";
import { hapticTap } from "./haptics";

const HEADER_DRAG_SELECTOR =
  ".sheet-handle, .pm-hero-banner, .cmp-hero-banner, .mod-head, .tour-head, .pp-sheet-head";

function findScrollableParent(target, root) {
  let node = target;
  while (node && node !== root) {
    if (node instanceof HTMLElement) {
      const style = window.getComputedStyle(node);
      const oy = style.overflowY;
      if (
        (oy === "auto" || oy === "scroll") &&
        node.scrollHeight > node.clientHeight + 2
      ) {
        return node;
      }
    }
    node = node.parentElement;
  }
  if (root && root.scrollHeight > root.clientHeight + 2) {
    return root;
  }
  return null;
}

/**
 * Native-feeling iOS & Android swipe-down-to-dismiss gesture for bottom sheets.
 * Uses a non-passive native touchmove listener so iOS Safari does not hijack
 * the downward drag as page bounce / pull-to-refresh.
 *
 * Returns a callback ref to attach directly to the `.mod-mob-sheet` / `.mod-sheet` element.
 */
export function useSheetDragDismiss(onClose, enabled = true) {
  const [sheetEl, setSheetEl] = useState(null);
  const onCloseRef = useRef(onClose);

  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  useEffect(() => {
    if (!enabled || !sheetEl || typeof window === "undefined") return undefined;

    let startY = 0;
    let startX = 0;
    let startTime = 0;
    let lastDy = 0;
    let dragging = false;
    let lockedOut = false;
    let canDrag = false;
    let closing = false;
    let scrollEl = null;

    const isBottomSheetActive = () =>
      window.innerWidth < 768 || sheetEl.classList.contains("mod-sheet");

    const resetTransform = (animate) => {
      if (animate) {
        sheetEl.style.transition =
          "transform 0.22s cubic-bezier(0.22, 1, 0.36, 1)";
        sheetEl.style.transform = "translateY(0px)";
        window.setTimeout(() => {
          if (!closing) {
            sheetEl.style.transition = "";
            sheetEl.style.transform = "";
          }
        }, 230);
      } else {
        sheetEl.style.transition = "";
        sheetEl.style.transform = "";
      }
    };

    const onTouchStart = (e) => {
      if (closing || !isBottomSheetActive()) return;
      if (!e.touches || e.touches.length !== 1) return;

      const t = e.touches[0];
      const target = e.target;

      // Never intercept touch on range sliders or text inputs
      if (
        target instanceof HTMLElement &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.tagName === "SELECT")
      ) {
        canDrag = false;
        return;
      }

      startY = t.clientY;
      startX = t.clientX;
      startTime = Date.now();
      lastDy = 0;
      dragging = false;
      lockedOut = false;

      const startedInHeader =
        target instanceof HTMLElement &&
        Boolean(target.closest(HEADER_DRAG_SELECTOR));
      scrollEl = findScrollableParent(target, sheetEl);
      const atScrollTop = !scrollEl || scrollEl.scrollTop <= 1;

      canDrag = startedInHeader || atScrollTop;
    };

    const onTouchMove = (e) => {
      if (closing || !canDrag || lockedOut) return;
      if (!e.touches || e.touches.length !== 1) return;

      const t = e.touches[0];
      const dy = t.clientY - startY;
      const dx = t.clientX - startX;

      if (!dragging) {
        // Ignore tiny jitter
        if (Math.abs(dy) < 6 && Math.abs(dx) < 6) return;
        // If user is scrolling up or swiping sideways, yield to native scroll
        if (dy <= 0 || Math.abs(dx) > Math.abs(dy) * 1.15) {
          lockedOut = true;
          return;
        }
        // Re-check scrollTop in case inner list scrolled
        if (
          scrollEl &&
          scrollEl.scrollTop > 1 &&
          !(
            e.target instanceof HTMLElement &&
            e.target.closest(HEADER_DRAG_SELECTOR)
          )
        ) {
          lockedOut = true;
          return;
        }
        dragging = true;
        sheetEl.style.transition = "none";
      }

      if (dragging) {
        e.preventDefault();
        lastDy = Math.max(0, dy);
        sheetEl.style.transform = `translateY(${lastDy}px)`;
      }
    };

    const onTouchEnd = () => {
      if (!dragging || closing) {
        canDrag = false;
        dragging = false;
        lockedOut = false;
        return;
      }

      const elapsed = Math.max(1, Date.now() - startTime);
      const velocity = lastDy / elapsed;
      const shouldDismiss = lastDy > 82 || (lastDy > 34 && velocity > 0.42);

      dragging = false;
      canDrag = false;
      lockedOut = false;

      if (shouldDismiss) {
        closing = true;
        hapticTap(8);
        sheetEl.style.transition =
          "transform 0.18s cubic-bezier(0.22, 1, 0.36, 1)";
        sheetEl.style.transform = "translateY(105%)";
        window.setTimeout(() => {
          onCloseRef.current?.();
        }, 165);
      } else {
        resetTransform(true);
      }
    };

    sheetEl.addEventListener("touchstart", onTouchStart, { passive: true });
    sheetEl.addEventListener("touchmove", onTouchMove, { passive: false });
    sheetEl.addEventListener("touchend", onTouchEnd, { passive: true });
    sheetEl.addEventListener("touchcancel", onTouchEnd, { passive: true });

    return () => {
      sheetEl.removeEventListener("touchstart", onTouchStart);
      sheetEl.removeEventListener("touchmove", onTouchMove);
      sheetEl.removeEventListener("touchend", onTouchEnd);
      sheetEl.removeEventListener("touchcancel", onTouchEnd);
      sheetEl.style.transition = "";
      sheetEl.style.transform = "";
    };
  }, [sheetEl, enabled]);

  return setSheetEl;
}
