import { beforeAll, describe, expect, it } from "vitest";
import { startDatabase } from "../../test/setup/db.js";
import type { PrismaClient } from "../generated/prisma/client.js";
import { checkDatabase } from "./client.js";

describe("database (FR-00)", () => {
  let prisma: PrismaClient;

  beforeAll(async () => {
    const db = await startDatabase();
    prisma = db.prisma;
    return db.stop;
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
