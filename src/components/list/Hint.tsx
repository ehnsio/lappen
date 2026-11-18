"use client";

import type { ReactNode } from "react";
import { skipHints } from "@/store/device";

/** A tip shown once, where it applies. It can be closed, or all tips skipped. */
export function Hint({
  onClose,
  className = "mt-2.5",
  children,
}: {
  onClose(): void;
  /** Where it sits among its neighbours. */
  className?: string;
  children: ReactNode;
}) {
  return (
    <aside aria-label="Tips" className={`rounded-[14px] bg-accent-soft px-3.5 py-2.5 text-[13px] text-accent-ink ${className}`}>
      <div className="flex items-start gap-2">
        <div className="min-w-0 flex-1">{children}</div>
        <button
          onClick={onClose}
          aria-label="Stäng tipset"
          className="-mt-1.5 -mr-2 flex size-8 flex-none items-center justify-center text-lg leading-none"
        >
          ×
        </button>
      </div>
      <button onClick={skipHints} className="mt-1 text-xs underline underline-offset-2 opacity-80">
        Visa inga fler tips
      </button>
    </aside>
  );
}
