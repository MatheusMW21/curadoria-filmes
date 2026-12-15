import { serve } from "@hono/node-server";
import { createApp } from "./api/app.js";
import { listSampleCatalog } from "./api/sample-catalog.js";
import { parseConfig } from "./config.js";
import { checkDatabase, createPrismaClient } from "./db/client.js";

const config = parseConfig(process.env);
const prisma = createPrismaClient(config.DATABASE_URL);

const app = createApp({
  checkDatabase: () => checkDatabase(prisma),
  // Phase 1: hardcoded sample movies. Replaced by the database in phase 4.
  listCatalog: listSampleCatalog,
});

serve({ fetch: app.fetch, port: config.PORT }, (info) => {
  console.log(`HAL listening on http://localhost:${String(info.port)}`);
});
