"use client";

import { useRouter } from "next/navigation";
import { useEffect, useSyncExternalStore } from "react";
import { useKnownLists } from "@/store/device";
import { Start } from "./Start";

const never = () => () => {};

/**
 * The home page. Someone who has a list is taken to the one they opened last;
 * everyone else sees the start page. The chooser itself lives at /listor.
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
  const last = lists[0]?.slug;

  useEffect(() => {
    if (last) router.replace(`/l/${last}`);
  }, [last, router]);

  if (!inBrowser || last) return null;
  return <Start />;
}
