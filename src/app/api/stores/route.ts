import { db } from "@/db";
import { findStores } from "@/server/deals";

/**
 * Stores to pick from: /api/stores?q=kungsholmen, or the nearest ones with
 * /api/stores?lat=59.33&lng=18.04. The device rounds its position before asking, so the
 * answer is the same for everyone in the same few blocks and can be cached.
 */
export async function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  const query = (params.get("q") ?? "").slice(0, 60);
  const lat = Number(params.get("lat") ?? NaN);
  const lng = Number(params.get("lng") ?? NaN);
  const near = Number.isFinite(lat) && Number.isFinite(lng) && Math.abs(lat) <= 90 && Math.abs(lng) <= 180;
  if (!near && !query.trim()) return Response.json({ error: "Give q, or lat and lng" }, { status: 400 });
  try {
    const stores = await findStores(await db(), near ? { near: { lat, lng } } : { query });
    return Response.json(
      { stores },
      // Kept only briefly, and not at all when nothing was found: while the weekly import is
      // under way, a store that is missing now may be there a minute later.
      { headers: { "cache-control": stores.length > 0 ? "public, max-age=60, s-maxage=300" : "no-store" } },
    );
  } catch (e) {
    console.error(e);
    return Response.json({ error: "Server error" }, { status: 500 });
  }
}
