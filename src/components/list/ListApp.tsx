"use client";

import { useParams } from "next/navigation";
import { useSyncExternalStore } from "react";
import { DesktopList } from "./Desktop";
import { MobileList } from "./Mobile";
import { useListController } from "./use-list";

/** From this width the three-column desktop layout has room. */
const DESKTOP = "(min-width: 900px)";

function useIsDesktop(): boolean {
  return useSyncExternalStore(
    (listener) => {
      const mq = window.matchMedia(DESKTOP);
      mq.addEventListener("change", listener);
      return () => mq.removeEventListener("change", listener);
    },
    () => window.matchMedia(DESKTOP).matches,
    () => false,
  );
}

export function ListApp() {
  const { slug } = useParams<{ slug: string }>();
  const list = useListController(slug);
  const desktop = useIsDesktop();

  // The list lives on the device, so there is nothing to show until hydration.
  if (!list) return null;
  return desktop ? <DesktopList list={list} /> : <MobileList list={list} />;
}
