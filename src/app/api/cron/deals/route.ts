import { fromCron, startDealsImport } from "@/server/startImport";

/**
 * Vercel's cron (vercel.json) calls this early Monday, to start the weekly deals import on
 * GitHub. GitHub's own schedule started the import ten hours late, or not at all, so the
 * clock is kept here instead. Vercel sends CRON_SECRET with the call; nobody else gets in.
 */
export async function GET(request: Request) {
  if (!fromCron(request.headers.get("authorization"), process.env.CRON_SECRET)) {
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  }
  const { status, body } = await startDealsImport({ DEALS_GITHUB_TOKEN: process.env.DEALS_GITHUB_TOKEN });
  if (!body.started) console.error(`Deals import not started: ${body.error}`);
  return Response.json(body, { status, headers: { "cache-control": "no-store" } });
}
