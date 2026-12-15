import { describe, expect, it } from "vitest";
import type { MetaPreview } from "../domain/meta-preview.js";
import { createApp, type AppDeps } from "./app.js";

const movies: MetaPreview[] = ["tt0000001", "tt0000002", "tt0000003"].map(
  (id, position) => ({
    id,
    type: "movie",
    name: `Movie ${String(position)}`,
    poster: `https://example.com/${id}.jpg`,
  }),
);

function createTestApp(overrides: Partial<AppDeps> = {}) {
  return createApp({
    checkDatabase: () => Promise.resolve(),
    listCatalog: (_catalogId, skip, limit) =>
      Promise.resolve(movies.slice(skip, skip + limit)),
    ...overrides,
  });
}

describe("GET /health (FR-00)", () => {
  it("returns 200 when the database check succeeds [AC6]", async () => {
    const res = await createTestApp().request("/health");

    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ status: "ok" });
  });

  it("returns 503 when the database check fails [AC6]", async () => {
    const app = createTestApp({
      checkDatabase: () => Promise.reject(new Error("connection refused")),
    });

    const res = await app.request("/health");

    expect(res.status).toBe(503);
    expect(await res.json()).toEqual({ status: "error" });
  });
});

describe("GET /manifest.json (FR-01)", () => {
  it("returns the manifest with the catalog resource and the For you catalog [AC1]", async () => {
    const res = await createTestApp().request("/manifest.json");

    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({
      id: "dev.matheuspinheiro.hal",
      version: "0.1.0",
      name: "HAL",
      resources: ["catalog"],
      types: ["movie"],
      catalogs: [{ type: "movie", id: "hal-for-you", name: "For you" }],
    });
  });

  it.each([
    "/manifest.json",
    "/catalog/movie/hal-for-you.json",
    "/health",
    "/unknown",
  ])("allows any origin on %s [AC3]", async (path) => {
    const res = await createTestApp().request(path);

    expect(res.headers.get("Access-Control-Allow-Origin")).toBe("*");
  });
});

describe("GET /catalog (FR-02)", () => {
  it("returns the items in position order with id, type, name and poster [AC1]", async () => {
    const res = await createTestApp().request(
      "/catalog/movie/hal-for-you.json",
    );

    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ metas: movies });
  });

  it("starts at the given position when skip is set [AC2]", async () => {
    const res = await createTestApp().request(
      "/catalog/movie/hal-for-you/skip=1.json",
    );

    expect(await res.json()).toEqual({ metas: movies.slice(1) });
  });

  it("returns empty metas for an unknown catalog [AC3]", async () => {
    const res = await createTestApp().request("/catalog/movie/unknown.json");

    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ metas: [] });
  });

  it("returns empty metas for a type other than movie", async () => {
    const res = await createTestApp().request(
      "/catalog/series/hal-for-you.json",
    );

    expect(await res.json()).toEqual({ metas: [] });
  });

  it("returns 400 when skip is not a valid number", async () => {
    const res = await createTestApp().request(
      "/catalog/movie/hal-for-you/skip=abc.json",
    );

    expect(res.status).toBe(400);
  });
});
