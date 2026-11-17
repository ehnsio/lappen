import { db } from "@/db";
import { deleteList, SyncError, syncList } from "@/server/sync";

const fail = (e: unknown) => {
  if (e instanceof SyncError) return Response.json({ error: e.message }, { status: e.status });
  console.error(e);
  return Response.json({ error: "Server error" }, { status: 500 });
};

/** Sync: send this device's changes, get back anything newer. */
export async function POST(request: Request, ctx: RouteContext<"/api/l/[slug]">) {
  try {
    const { slug } = await ctx.params;
    const body: unknown = await request.json().catch(() => null);
    return Response.json(await syncList(await db(), slug, body));
  } catch (e) {
    return fail(e);
  }
}

/** Delete the list for everyone. */
export async function DELETE(_request: Request, ctx: RouteContext<"/api/l/[slug]">) {
  try {
    const { slug } = await ctx.params;
    await deleteList(await db(), slug);
    return new Response(null, { status: 204 });
  } catch (e) {
    return fail(e);
  }
}
