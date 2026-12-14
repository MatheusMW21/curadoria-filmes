import { describe, expect, it } from "vitest";
import { createApp } from "./app.js";

describe("health check", () => {
  it("returns 200 when the database check succeeds", async () => {
    const app = createApp({ checkDatabase: () => Promise.resolve() });

    const res = await app.request("/health");

    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ status: "ok" });
  });

  it("returns 503 when database check fails", async () => {
    const app = createApp({
      checkDatabase: () => Promise.reject(new Error("connection refused")),
    });

    const res = await app.request("/health");

    expect(res.status).toBe(503);
    expect(await res.json()).toEqual({ status: "error" });
  });
});
