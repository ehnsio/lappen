"use client";

import { useEffect, useRef, type ReactNode, type RefObject } from "react";

/**
 * A bottom sheet built on <dialog>: the browser handles focus trapping,
 * Escape and making the page behind it inert.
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

  return (
    <dialog
      ref={ref}
      tabIndex={-1}
      aria-label={label}
      onClose={onClose}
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
