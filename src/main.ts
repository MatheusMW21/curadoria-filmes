import { serve } from "@hono/node-server";
import { createApp } from "./api/app.js";
import { parseConfig } from "./config.js";

const config = parseConfig(process.env);

const app = createApp({
  // Placeholder: always healthy until Prisma is added in step 7.
  checkDatabase: () => Promise.resolve(),
});

serve({ fetch: app.fetch, port: config.PORT }, (info) => {
  console.log(`Curador listening on http://localhost:${String(info.port)}`);
});
