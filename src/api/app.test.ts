import { describe, expect, it } from "vitest";
import { createApp } from "./app.js";

describe("GET /health (FR-00)", () => {
  it("returns 200 when the database check succeeds [AC6]", async () => {
    const app = createApp({ checkDatabase: () => Promise.resolve() });

    const res = await app.request("/health");

    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ status: "ok" });
  });

  it("returns 503 when the database check fails [AC6]", async () => {
    const app = createApp({
      checkDatabase: () => Promise.reject(new Error("connection refused")),
    });

    const res = await app.request("/health");

    expect(res.status).toBe(503);
    expect(await res.json()).toEqual({ status: "error" });
  });
});
