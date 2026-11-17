"use client";

import { useRouter } from "next/navigation";
import { useEffect, useSyncExternalStore } from "react";
import { useChooserAsked, useKnownLists } from "@/store/device";
import { Start } from "./Start";

const never = () => () => {};

/**
 * The home page. Loading it, or refreshing it, takes someone who has a list
 * straight to the one they opened last. It only shows the list chooser when
 * they asked for it from inside the app ("Byt lista"), or have no list yet.
 */
export function Home() {
  const router = useRouter();
  const lists = useKnownLists();
  // The lists are only known in the browser, so nothing can be decided while rendering on the server.
  const inBrowser = useSyncExternalStore(
    never,
    () => true,
    () => false,
  );
  const chooser = useChooserAsked();
  const last = chooser ? undefined : lists[0]?.slug;

  useEffect(() => {
    if (last) router.replace(`/l/${last}`);
  }, [last, router]);

  if (!inBrowser || last) return null;
  return <Start />;
}
