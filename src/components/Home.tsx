"use client";

import { useRouter } from "next/navigation";
import { useEffect, useSyncExternalStore } from "react";
import { decodeCarried } from "@/core/install";
import { takeInCarried, useChooserAsked, useKnownLists } from "@/store/device";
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

  // An installed app starts with the browser's lists and name in its address.
  useEffect(() => {
    const text = new URLSearchParams(window.location.search).get("med");
    const carried = decodeCarried(text);
    if (text && carried) takeInCarried(text, carried);
  }, []);

  useEffect(() => {
    if (last) router.replace(`/l/${last}`);
  }, [last, router]);

  if (!inBrowser || last) return null;
  return <Start />;
}
