import { Hono } from "hono";

export interface AppDeps {
  checkDatabase: () => Promise<void>;
}

export function createApp(deps: AppDeps): Hono {
  const app = new Hono();

  app.get("/health", async (c) => {
    try {
      await deps.checkDatabase();
      return c.json({ status: "ok" });
    } catch {
      return c.json({ status: "error" }, 503);
    }
  });

  return app;
}
