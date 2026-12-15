import { serve } from "@hono/node-server";
import { createApp } from "./api/app.js";
import { parseConfig } from "./config.js";
import { checkDatabase, createPrismaClient } from "./db/client.js";

const config = parseConfig(process.env);
const prisma = createPrismaClient(config.DATABASE_URL);

const app = createApp({
  checkDatabase: () => checkDatabase(prisma),
});

serve({ fetch: app.fetch, port: config.PORT }, (info) => {
  console.log(`Curador listening on http://localhost:${String(info.port)}`);
});
