import Link from "next/link";
import { ChecklistIcon } from "./icons";
import { TagIcon } from "./list/deals";

/**
 * The tab bar on pages outside a list: the same two tabs as inside one, so
 * the offers are reachable before anyone has made a list.
 */
export function SiteNav({ current }: { current: "list" | "deals" }) {
  const tab = (active: boolean) =>
    `flex flex-col items-center justify-center gap-[3px] text-[11px] font-semibold ${active ? "text-ink" : "text-faint"}`;
  const dot = (active: boolean) => `size-1 rounded-full ${active ? "bg-accent" : "bg-transparent"}`;
  return (
    <nav
      aria-label="Vyer"
      className="sticky bottom-0 z-[2] mx-auto grid h-16 w-full max-w-[560px] flex-none grid-cols-2 border-t border-[#ECECE8] bg-white/[0.92] backdrop-blur-md"
    >
      <Link href="/" aria-current={current === "list" ? "page" : undefined} className={tab(current === "list")}>
        <ChecklistIcon size={21} strokeWidth={2.1} />
        Lista
        <span className={dot(current === "list")} />
      </Link>
      <Link href="/kampanjer" aria-current={current === "deals" ? "page" : undefined} className={tab(current === "deals")}>
        <TagIcon size={21} />
        Kampanjer
        <span className={dot(current === "deals")} />
      </Link>
    </nav>
  );
}
