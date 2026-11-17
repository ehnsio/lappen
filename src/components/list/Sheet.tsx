"use client";

import { useEffect, useRef, type ReactNode, type RefObject } from "react";

/** How far a sheet must be pulled down to close, and how fast a short flick must be (px per ms). */
const CLOSE_DISTANCE = 120;
const FLICK_SPEED = 0.5;
const SETTLE = "transform 180ms ease-out, bottom 180ms ease-out";

/**
 * A bottom sheet built on <dialog>: the browser handles focus trapping,
 * Escape and making the page behind it inert. Like a native sheet it can be
 * pulled down to close.
 */
export function Sheet({
  label,
  onClose,
  className = "",
  center = false,
  initialFocus,
  children,
}: {
  label: string;
  onClose(): void;
  className?: string;
  /** Show as a centred dialog instead of a bottom sheet: for wide screens. */
  center?: boolean;
  /** Element to focus when the sheet opens. Without it nothing is focused, so no keyboard pops up. */
  initialFocus?: RefObject<HTMLElement | null>;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog || dialog.open) return;
    dialog.showModal();
    (initialFocus?.current ?? dialog).focus();
    // An open modal makes everything else on the page untouchable, also when the sheet itself
    // is no longer shown: after moving to another page Next keeps this one, hidden, and its
    // sheet would block every tap on the new page. So a sheet that goes away closes.
    return () => {
      if (dialog.open) dialog.close();
    };
  }, [initialFocus]);

  // On phones the on-screen keyboard covers the bottom of the page without resizing it.
  // Lift the sheet by the keyboard's height so it sits on top of the keyboard, not under it.
  useEffect(() => {
    const dialog = ref.current;
    const viewport = window.visualViewport;
    if (!dialog || !viewport) return;
    const place = () => {
      // The page's own height, which the sheet is placed against, does not change when the
      // keyboard opens. (window.innerHeight does on iOS, so it cannot be used here.)
      const page = document.documentElement.clientHeight;
      const covered = Math.max(0, page - viewport.height - viewport.offsetTop);
      dialog.style.setProperty("--keyboard", `${Math.round(covered)}px`);
      // What can actually be seen. iOS may also have scrolled the page to reach a field,
      // so the room above the keyboard is this, not the page height minus the keyboard.
      dialog.style.setProperty("--visible", `${Math.round(viewport.height)}px`);
    };
    place();
    viewport.addEventListener("resize", place);
    viewport.addEventListener("scroll", place);
    return () => {
      viewport.removeEventListener("resize", place);
      viewport.removeEventListener("scroll", place);
    };
  }, []);

  // Pull down to close. The sheet follows the finger; let go far enough down, or flick, and it
  // closes, otherwise it settles back. A pull only moves the sheet when its content is scrolled
  // to the top, so scrolling back up through long content never closes it. Taking the gesture
  // also keeps the browser from treating it as "pull to refresh".
  useEffect(() => {
    const dialog = ref.current;
    if (!dialog || center) return;
    let startX = 0;
    let startY = 0;
    let startTime = 0;
    let pulled = 0;
    let eligible = false;
    let dragging = false;

    const scrolledDown = (from: Element) => {
      for (let el: Element | null = from; el && el !== dialog; el = el.parentElement) {
        if (el.scrollTop > 0) return true;
      }
      return false;
    };
    const onStart = (e: TouchEvent) => {
      dragging = false;
      pulled = 0;
      // Decided afresh for every touch: nothing may be left over from the one before.
      eligible = false;
      // Safari can report the text under the finger, not its element, as what was touched.
      const node = e.target as Node;
      const target = node instanceof Element ? node : node.parentElement;
      // Only the sheet on top moves. One with another sheet open on top of it stays put,
      // and a sheet opened from inside this one handles its own touches.
      const onTop = !dialog.querySelector("dialog[open]") && target?.closest("dialog") === dialog;
      eligible = e.touches.length === 1 && !!target && onTop && !scrolledDown(target);
      startX = e.touches[0].clientX;
      startY = e.touches[0].clientY;
      startTime = e.timeStamp;
    };
    const onMove = (e: TouchEvent) => {
      if (!eligible) return;
      const dx = e.touches[0].clientX - startX;
      const dy = e.touches[0].clientY - startY;
      if (!dragging) {
        if (dx === 0 && dy === 0) return;
        // Upwards or sideways is scrolling, of the content or of a row of chips. So is a move
        // the browser has already claimed. Browsers decide whose gesture it is on the first
        // move, so a downward one is taken at once, not after a few pixels.
        if (dy <= 0 || Math.abs(dx) > dy || !e.cancelable) {
          eligible = false;
          return;
        }
        dragging = true;
        dialog.style.transition = "none";
      }
      e.preventDefault();
      pulled = Math.max(0, dy);
      dialog.style.transform = `translateY(${pulled}px)`;
    };
    const onEnd = (e: TouchEvent) => {
      eligible = false;
      if (!dragging) return;
      dragging = false;
      const flicked = pulled > 30 && pulled / Math.max(1, e.timeStamp - startTime) > FLICK_SPEED;
      if (e.type === "touchend" && (pulled > Math.min(CLOSE_DISTANCE, dialog.offsetHeight / 3) || flicked)) {
        dialog.style.transition = "transform 160ms ease-in";
        dialog.style.transform = "translateY(100%)";
        setTimeout(() => dialog.close(), 160);
      } else {
        dialog.style.transition = SETTLE;
        dialog.style.transform = "";
      }
    };
    dialog.addEventListener("touchstart", onStart, { passive: true });
    // Not passive: the move has to be taken from the browser while the sheet is being pulled.
    dialog.addEventListener("touchmove", onMove, { passive: false });
    dialog.addEventListener("touchend", onEnd);
    dialog.addEventListener("touchcancel", onEnd);
    return () => {
      dialog.removeEventListener("touchstart", onStart);
      dialog.removeEventListener("touchmove", onMove);
      dialog.removeEventListener("touchend", onEnd);
      dialog.removeEventListener("touchcancel", onEnd);
    };
  }, [center]);

  return (
    <dialog
      ref={ref}
      tabIndex={-1}
      aria-label={label}
      onClose={(e) => {
        // React passes a sheet's "close" on to the sheets it was opened from. Only this
        // sheet closing counts: closing an offer must not close the item editor under it.
        // And a sheet that is open again by the time its "close" arrives was not closed
        // by anyone: it was put away and brought back.
        if (e.target === e.currentTarget && !e.currentTarget.open) onClose();
      }}
      onClick={(e) => {
        // A click that lands on the dialog itself is a click on the backdrop.
        if (e.target === e.currentTarget) onClose();
      }}
      // The dialog itself is the column: a wrapper sized in percent collapses to nothing in Safari 18.
      className={`fixed flex-col bg-paper p-0 text-ink open:flex ${
        center
          ? "dialog inset-0 bottom-(--keyboard) m-auto h-fit w-[calc(100%-32px)] max-w-[420px] rounded-3xl"
          : "sheet inset-x-0 top-auto bottom-(--keyboard) m-0 mx-auto w-full max-w-[560px] rounded-t-3xl"
      } ${className}`}
    >
      {!center && (
        <span aria-hidden="true" className="mt-2.5 h-[5px] w-10 flex-none self-center rounded-[3px] bg-[#D9D9D3]" />
      )}
      {children}
    </dialog>
  );
}
