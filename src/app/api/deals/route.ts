import { connection } from "next/server";
import { db } from "@/db";
import { currentDeals } from "@/server/deals";

/** This week's deals for every chain. The same for everyone, so shared caches may keep it for an hour. */
export async function GET() {
  // Read at request time: the deals change weekly and the database is not there at build time.
  await connection();
  try {
    return Response.json(
      { deals: await currentDeals(await db()) },
      // Browsers ask again after a minute (the device keeps its own copy anyway); the CDN answers for an hour.
      { headers: { "cache-control": "public, max-age=60, s-maxage=3600" } },
    );
  } catch (e) {
    console.error(e);
    return Response.json({ error: "Server error" }, { status: 500 });
  }
}
