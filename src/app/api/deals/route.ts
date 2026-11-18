import { MAX_STORES, STORE_ID_PATTERN } from "@/core/types";
import { db } from "@/db";
import { currentDeals } from "@/server/deals";

/**
 * This week's deals in the stores asked for: /api/deals?stores=willys,ica-1004599.
 * The same for everyone who asks for the same stores, so shared caches may keep it for an hour.
 */
export async function GET(request: Request) {
  const asked = new URL(request.url).searchParams.get("stores") ?? "";
  const ids = [...new Set(asked.split(",").filter(Boolean))];
  if (ids.length > MAX_STORES || ids.some((id) => !STORE_ID_PATTERN.test(id))) {
    return Response.json({ error: "Bad stores" }, { status: 400 });
  }
  try {
    return Response.json(
      { deals: await currentDeals(await db(), ids) },
      // Browsers ask again after a minute (the device keeps its own copy anyway); the CDN answers for an hour.
      { headers: { "cache-control": "public, max-age=60, s-maxage=3600" } },
    );
  } catch (e) {
    console.error(e);
    return Response.json({ error: "Server error" }, { status: 500 });
  }
}
