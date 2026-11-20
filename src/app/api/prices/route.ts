import { cleanQuery } from "@/core/price";
import { allow, PriceError, shelfPrices } from "@/server/prices";

/** Searches one visitor may start in a minute, and all visitors together on one server. */
const PER_VISITOR = 20;
const PER_SERVER = 120;

/**
 * What a thing costs on the shelf in one store: /api/prices?store=willys&q=kvarg.
 * The store's own search is asked, once, when a person asks. The answer is the same for
 * everyone who asks the same, so shared caches keep it for a day: the same question
 * reaches the store at most once a day, however many ask.
 */
export async function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  const store = params.get("store") ?? "";
  const query = cleanQuery(params.get("q") ?? "");
  if (!query) return Response.json({ error: "Bad search" }, { status: 400 });
  const visitor = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "unknown";
  if (!allow(`visitor:${visitor}`, PER_VISITOR, 60_000) || !allow("all", PER_SERVER, 60_000)) {
    return Response.json({ error: "Too many searches" }, { status: 429, headers: { "retry-after": "60" } });
  }
  try {
    return Response.json(
      { products: await shelfPrices(store, query) },
      { headers: { "cache-control": "public, max-age=3600, s-maxage=86400" } },
    );
  } catch (e) {
    if (e instanceof PriceError) return Response.json({ error: e.message }, { status: e.status });
    console.error(e);
    return Response.json({ error: "Server error" }, { status: 500 });
  }
}
