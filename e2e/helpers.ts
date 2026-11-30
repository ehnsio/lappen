import { expect, type APIRequestContext } from "@playwright/test";

/**
 * A list that exists on the server, as after "Ny lista". Opening a link creates nothing,
 * so tests that start from a link make the list first. Returns its slug.
 */
/** Lidl, a chain followed as a whole: for tests that want a second store next to Willys, which every list follows. */
export const LIDL = { id: "lidl", chain: "Lidl", name: "Lidl" };

export async function newList(request: APIRequestContext, name = "Hemma", stores: { id: string; chain: string; name: string }[] = []): Promise<string> {
  const slug = `e2e${Date.now()}${Math.floor(Math.random() * 1e9)}`;
  const ops = [{ type: "setName", name }, ...stores.map((store) => ({ type: "setStore", store, on: true }))];
  const res = await request.post(`/api/l/${slug}`, {
    data: { since: 0, create: true, batches: [{ id: "new", ops }] },
  });
  expect(res.ok()).toBe(true);
  return slug;
}
