/** Where the weekly import lives: .github/workflows/deals.yml, run from main. */
const DISPATCH_URL = "https://api.github.com/repos/ehnsio/lappen/actions/workflows/deals.yml/dispatches";

export type StartEnv = { DEALS_GITHUB_TOKEN?: string };

/**
 * Which import to start. "week": the weekly import, leaving out what this week's earlier
 * runs already fetched. "sunday": next week's offers, from the chains that publish them
 * early. Sunday belongs to the old week, so nothing counts as already fetched; ICA is left
 * out, since its page cannot tell next week's offers from this week's.
 */
export type ImportRun = "week" | "sunday";

const INPUTS: Record<ImportRun, Record<string, string>> = {
  week: { skip_fresh: "true" },
  sunday: { skip_fresh: "false", ica: "false" },
};

/**
 * Starts the deals import on GitHub. Answers with what to tell the caller: GitHub's refusal
 * is passed on as a failure, so that the schedule's history shows a run that did not start.
 */
export async function startDealsImport(
  env: StartEnv,
  send: typeof fetch = fetch,
  run: ImportRun = "week",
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
      body: JSON.stringify({ ref: "main", inputs: INPUTS[run] }),
      cache: "no-store",
    });
  } catch {
    return { status: 502, body: { started: false, error: "GitHub could not be reached" } };
  }
  if (response.ok) return { status: 200, body: { started: true } };
  return { status: 502, body: { started: false, error: `GitHub answered ${response.status}` } };
}
