"use client";

import { useEffect } from "react";
import { encodeCarried } from "@/core/install";
import { useDeviceName, useKnownLists } from "@/store/device";

/**
 * Keeps the page's manifest link pointing at a manifest that carries this
 * device's lists and name, so that "Add to Home Screen" brings them along.
 * It is placed first in the head: browsers use the first manifest link.
 */
export function InstallLink() {
  const lists = useKnownLists();
  const name = useDeviceName();

  useEffect(() => {
    if (lists.length === 0 && !name) return;
    const link = document.createElement("link");
    link.rel = "manifest";
    link.href = `/install.webmanifest?med=${encodeURIComponent(encodeCarried({ name, lists }))}`;
    document.head.prepend(link);
    return () => link.remove();
  }, [lists, name]);

  return null;
}
