import { beforeAll, expect, test, vi } from "vitest";
import { localEnv, resetAndSeed } from "./helpers";

let call: (headers: Record<string, string>) => Promise<Response>;

beforeAll(async () => {
  await resetAndSeed();
  const env = localEnv();
  vi.stubEnv("SUPABASE_URL", env.url);
  vi.stubEnv("SUPABASE_PUBLISHABLE_KEY", env.publishable);
  vi.stubEnv("SUPABASE_SECRET_KEY", env.secret);
  const { default: tick } = await import("../../supabase/functions/tick/index");
  call = (headers) => tick.fetch(new Request("http://localhost/tick", { method: "POST", headers }));
});

test("the function refuses callers without the secret key", async () => {
  expect((await call({})).status).toBe(401);
  expect((await call({ apikey: "wrong" })).status).toBe(401);
  expect((await call({ apikey: localEnv().publishable })).status).toBe(401);
});

test("the function runs for the secret key", async () => {
  const response = await call({ apikey: localEnv().secret });
  expect(response.status).toBe(200);
  expect(await response.json()).toEqual({ done: expect.any(Number), failed: expect.any(Number) });
});
