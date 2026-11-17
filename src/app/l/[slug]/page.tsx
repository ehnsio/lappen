import type { Metadata } from "next";
import { Suspense } from "react";
import { ListApp } from "@/components/list/ListApp";

// The URL is the key to the list: keep it out of search engines.
export const metadata: Metadata = {
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};

export default function ListPage() {
  return (
    <Suspense>
      <ListApp />
    </Suspense>
  );
}
