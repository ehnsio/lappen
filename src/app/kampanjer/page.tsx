import type { Metadata } from "next";
import { DealsPage } from "@/components/DealsPage";

export const metadata: Metadata = {
  title: "Veckans kampanjer – Lappen",
  description: "Veckans erbjudanden från Willys, Hemköp och ICA, sökbara och sorterade per avdelning.",
};

export default function Page() {
  return <DealsPage />;
}
