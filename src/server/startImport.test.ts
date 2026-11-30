import { describe, expect, it, vi } from "vitest";
import { fromCron, startDealsImport } from "./startImport";

describe("fromCron", () => {
  it("accepts only the secret, as a bearer token", () => {
    expect(fromCron("Bearer s3cret", "s3cret")).toBe(true);
    expect(fromCron("Bearer wrong", "s3cret")).toBe(false);
    expect(fromCron("s3cret", "s3cret")).toBe(false);
    expect(fromCron(null, "s3cret")).toBe(false);
  });

  it("lets nobody in when no secret is set", () => {
    expect(fromCron("Bearer undefined", undefined)).toBe(false);
    expect(fromCron("Bearer ", "")).toBe(false);
  });
});

describe("startDealsImport", () => {
  it("starts the workflow on main, skipping what is fresh", async () => {
    const send = vi.fn(async () => new Response(null, { status: 204 }));
    const result = await startDealsImport({ DEALS_GITHUB_TOKEN: "t0ken" }, send as unknown as typeof fetch);
    expect(result).toEqual({ status: 200, body: { started: true } });
    const [url, init] = send.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("https://api.github.com/repos/ehnsio/lappen/actions/workflows/deals.yml/dispatches");
    expect(init.method).toBe("POST");
    expect((init.headers as Record<string, string>).authorization).toBe("Bearer t0ken");
    expect(JSON.parse(init.body as string)).toEqual({ ref: "main", inputs: { skip_fresh: "true" } });
  });

  it("fails without a token, and asks GitHub nothing", async () => {
    const send = vi.fn();
    const result = await startDealsImport({}, send as unknown as typeof fetch);
    expect(result.status).toBe(500);
    expect(result.body.started).toBe(false);
    expect(send).not.toHaveBeenCalled();
  });

  it("fails when GitHub refuses or cannot be reached", async () => {
    const refused = await startDealsImport(
      { DEALS_GITHUB_TOKEN: "t0ken" },
      (async () => new Response("Bad credentials", { status: 401 })) as unknown as typeof fetch,
    );
    expect(refused).toEqual({ status: 502, body: { started: false, error: "GitHub answered 401" } });
    const down = await startDealsImport({ DEALS_GITHUB_TOKEN: "t0ken" }, (async () => {
      throw new Error("offline");
    }) as unknown as typeof fetch);
    expect(down.status).toBe(502);
  });
});
