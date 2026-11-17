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
      className={`fixed bg-paper p-0 text-ink ${
        center
          ? "dialog inset-0 m-auto h-fit w-[calc(100%-32px)] max-w-[420px] rounded-3xl"
          : "sheet inset-x-0 top-auto bottom-0 m-0 mx-auto w-full max-w-[520px] rounded-t-3xl"
      } ${className}`}
    >
      <div className="flex h-full max-h-[inherit] flex-col">
        {!center && (
          <span aria-hidden="true" className="mt-2.5 h-[5px] w-10 flex-none self-center rounded-[3px] bg-[#D9D9D3]" />
        )}
        {children}
      </div>
    </dialog>
  );
}
