import { expect, type APIRequestContext } from "@playwright/test";

/**
 * A list that exists on the server, as after "Ny lista". Opening a link creates nothing,
 * so tests that start from a link make the list first. Returns its slug.
 */
export async function newList(request: APIRequestContext, name = "Hemma"): Promise<string> {
  const slug = `e2e${Date.now()}${Math.floor(Math.random() * 1e9)}`;
  const res = await request.post(`/api/l/${slug}`, {
    data: { since: 0, create: true, batches: [{ id: "new", ops: [{ type: "setName", name }] }] },
  });
  expect(res.ok()).toBe(true);
  return slug;
}
