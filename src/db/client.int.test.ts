import { execSync } from "node:child_process";
import { PostgreSqlContainer } from "@testcontainers/postgresql";
import { beforeAll, describe, expect, it } from "vitest";
import type { PrismaClient } from "../generated/prisma/client.js";
import { checkDatabase, createPrismaClient } from "./client.js";

describe("database (FR-00)", () => {
  let prisma: PrismaClient;

  beforeAll(async () => {
    const container = await new PostgreSqlContainer(
      "pgvector/pgvector:pg16",
    ).start();
    const databaseUrl = container.getConnectionUri();

    execSync("npx prisma migrate deploy", {
      env: { ...process.env, DATABASE_URL: databaseUrl },
      stdio: "inherit",
    });

    prisma = createPrismaClient(databaseUrl);

    return async () => {
      await prisma.$disconnect();
      await container.stop();
    };
  });

  it("installs the pgvector extension through the migrations [AC5]", async () => {
    const rows = await prisma.$queryRaw<{ extname: string }[]>`
      SELECT extname FROM pg_extension WHERE extname = 'vector'
    `;

    expect(rows).toEqual([{ extname: "vector" }]);
  });

  it("passes the health check against a real database [AC5]", async () => {
    await expect(checkDatabase(prisma)).resolves.toBeUndefined();
  });
});
