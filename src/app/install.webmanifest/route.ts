import { appManifest } from "@/app/app-manifest";
import { startUrl } from "@/core/install";

/**
 * The manifest a page points at once it knows what is on the device. It makes
 * the installed app open with the person's lists and name in the address, so
 * they follow into the app's own storage. See `core/install.ts`.
 */
export async function GET(request: Request) {
  const carried = new URL(request.url).searchParams.get("med");
  // One app whatever it carries: the id stays the home page.
  const manifest = { ...appManifest(startUrl(carried)), id: "/" };
  return new Response(JSON.stringify(manifest), {
    headers: { "content-type": "application/manifest+json", "cache-control": "private, no-store" },
  });
}
