import type { MetadataRoute } from "next";

/**
 * What makes the site installable. `startUrl` is where the installed app opens:
 * the home page, optionally with the person's lists and name to carry over.
 */
export function appManifest(startUrl = "/"): MetadataRoute.Manifest {
  return {
    name: "Lappen – delad handlingslista",
    short_name: "Lappen",
    description: "En delad handlingslista för hushållet.",
    lang: "sv",
    id: startUrl,
    start_url: startUrl,
    scope: "/",
    display: "standalone",
    background_color: "#f4f4f2",
    theme_color: "#f4f4f2",
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icons/icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
