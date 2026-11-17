import type { Metadata } from "next";
import { Start } from "@/components/Start";

export const metadata: Metadata = { title: "Mina listor – Lappen" };

/** The list chooser. The home page skips it and goes straight to the last list. */
export default function ListsPage() {
  return <Start />;
}
