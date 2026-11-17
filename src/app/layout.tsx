import type { Metadata, Viewport } from "next";
import { Inter, Inter_Tight } from "next/font/google";
import { Suspense } from "react";
import { InstallLink } from "@/components/InstallLink";
import { ServiceWorker } from "@/components/ServiceWorker";
import "./globals.css";

const inter = Inter({
  variable: "--font-inter",
  subsets: ["latin"],
});

const interTight = Inter_Tight({
  variable: "--font-inter-tight",
  subsets: ["latin"],
  weight: ["600", "700"],
});

export const metadata: Metadata = {
  title: "Lappen – delad handlingslista",
  description: "En delad handlingslista för hushållet.",
  applicationName: "Lappen",
  // The name under the icon on an iPhone home screen.
  appleWebApp: { title: "Lappen", capable: true, statusBarStyle: "default" },
};

export const viewport: Viewport = {
  themeColor: "#f4f4f2",
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="sv"
      className={`${inter.variable} ${interTight.variable} h-full antialiased`}
    >
      <body className="min-h-full flex flex-col">
        {children}
        <Suspense>
          <ServiceWorker />
          <InstallLink />
        </Suspense>
      </body>
    </html>
  );
}
