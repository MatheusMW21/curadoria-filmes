import { Hono } from "hono";
import { cors } from "hono/cors";
import { z } from "zod";
import type { MetaPreview } from "../domain/meta-preview.js";
import { manifest } from "./manifest.js";

export const PAGE_SIZE = 100;

export interface AppDeps {
  checkDatabase: () => Promise<void>;
  listCatalog: (
    catalogId: string,
    skip: number,
    limit: number,
  ) => Promise<MetaPreview[]>;
}

const extraSchema = z.object({
  skip: z.coerce.number().int().min(0).default(0),
});

const knownCatalogIds = new Set(manifest.catalogs.map((catalog) => catalog.id));

export function createApp(deps: AppDeps): Hono {
  const app = new Hono();

  app.use("*", cors());

  app.get("/health", async (c) => {
    try {
      await deps.checkDatabase();
      return c.json({ status: "ok" });
    } catch {
      return c.json({ status: "error" }, 503);
    }
  });

  app.get("/manifest.json", (c) => c.json(manifest));

  // Stremio calls /catalog/{type}/{id}.json or /catalog/{type}/{id}/{extra}.json
  app.get("/catalog/:type/:id/:extra?", async (c) => {
    const type = c.req.param("type");
    const rawId = c.req.param("id");
    const rawExtra = c.req.param("extra");
    const catalogId = rawExtra === undefined ? stripJson(rawId) : rawId;
    const extra = rawExtra === undefined ? "" : stripJson(rawExtra);

    const parsed = extraSchema.safeParse(
      Object.fromEntries(new URLSearchParams(extra)),
    );
    if (!parsed.success) {
      return c.json({ error: "Invalid extra parameters" }, 400);
    }

    if (type !== "movie" || !knownCatalogIds.has(catalogId)) {
      return c.json({ metas: [] });
    }

    const metas = await deps.listCatalog(
      catalogId,
      parsed.data.skip,
      PAGE_SIZE,
    );
    return c.json({ metas });
  });

  return app;
}

function stripJson(segment: string): string {
  return segment.endsWith(".json")
    ? segment.slice(0, -".json".length)
    : segment;
}
