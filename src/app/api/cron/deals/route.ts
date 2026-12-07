import { handleSchedule } from "@vercel/schedules";
import { startDealsImport } from "@/server/startImport";

/**
 * Vercel Schedules (vercel.json) runs this early Monday and Tuesday, to start the weekly deals
 * import on GitHub, and early every morning from Wednesday to Sunday, to look for next week's
 * offers, which some chains publish days ahead. GitHub's own schedule started the import ten
 * hours late, or not at all, so the clock is kept here instead.
 *
 * Nothing here checks who is calling: vercel.json gives this function the schedule trigger,
 * which takes away its public address, so only Vercel's scheduler reaches it. Do not remove
 * that trigger without putting a check back.
 *
 * A failure is thrown, so that the run shows as failed in the schedule's history. Vercel
 * does not try a failed run again; the later schedules of the week are the second chance.
 */
export const POST = handleSchedule(async (run) => {
  const { body } = await startDealsImport(
    { DEALS_GITHUB_TOKEN: process.env.DEALS_GITHUB_TOKEN },
    fetch,
    run.name === "deals-next-week" ? "next" : "week",
  );
  if (!body.started) throw new Error(`Deals import not started by ${run.name}: ${body.error}`);
  console.log(`Deals import started by ${run.name}`);
});
