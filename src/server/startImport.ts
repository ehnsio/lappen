import { createHash, timingSafeEqual } from "node:crypto";

/** Where the weekly import lives: .github/workflows/deals.yml, run from main. */
const DISPATCH_URL = "https://api.github.com/repos/ehnsio/lappen/actions/workflows/deals.yml/dispatches";

export type StartEnv = { DEALS_GITHUB_TOKEN?: string };

/** True when the request carries the secret Vercel sends with its cron calls. */
export function fromCron(authorization: string | null, secret: string | undefined): boolean {
  if (!secret || !authorization) return false;
  const digest = (s: string) => createHash("sha256").update(s).digest();
  return timingSafeEqual(digest(authorization), digest(`Bearer ${secret}`));
}

/**
 * Starts the weekly deals import on GitHub, as a run that leaves out what this week's
 * earlier runs already fetched. Answers with what to tell the caller: GitHub's refusal is
 * passed on as a failure, so that Vercel's cron log shows a run that did not start.
 */
export async function startDealsImport(
  env: StartEnv,
  send: typeof fetch = fetch,
): Promise<{ status: number; body: { started: boolean; error?: string } }> {
  if (!env.DEALS_GITHUB_TOKEN) return { status: 500, body: { started: false, error: "DEALS_GITHUB_TOKEN is not set" } };
  let response: Response;
  try {
    response = await send(DISPATCH_URL, {
      method: "POST",
      headers: {
        authorization: `Bearer ${env.DEALS_GITHUB_TOKEN}`,
        accept: "application/vnd.github+json",
        "x-github-api-version": "2022-11-28",
        "user-agent": "lappen-cron",
        "content-type": "application/json",
      },
      body: JSON.stringify({ ref: "main", inputs: { skip_fresh: "true" } }),
      cache: "no-store",
    });
  } catch {
    return { status: 502, body: { started: false, error: "GitHub could not be reached" } };
  }
  if (response.ok) return { status: 200, body: { started: true } };
  return { status: 502, body: { started: false, error: `GitHub answered ${response.status}` } };
}
