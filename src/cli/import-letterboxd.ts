import { randomBytes } from "node:crypto";
import { readFile } from "node:fs/promises";
import { parseConfig } from "../config.js";
import { createPrismaClient } from "../db/client.js";
import type { PrismaClient } from "../generated/prisma/client.js";
import {
    importLetterboxdExport,
    type ImportReport,
    type ReportFilm,
} from "../jobs/letterboxd-import.js";
import { createTmdbClient } from "../sources/tmdb/client.js";

const zipPath = process.argv[2];
if (zipPath === undefined) {
    console.error("Usage: npm run import:letterboxd -- <path-to-zip>");
    process.exit(1);
}

const config = parseConfig(process.env);
const prisma = createPrismaClient(config.DATABASE_URL);
const tmdb = createTmdbClient(config.TMDB_READ_API_TOKEN);

try {
    const user = await getOrCreateLocalUser(prisma);
    const report = await importLetterboxdExport(prisma, tmdb, user.id, await readFile(zipPath));
    console.log(formatReport(report));
} finally {
    await prisma.$disconnect();
}

// Phase 2a has one local user until the configure page exists (FR-03).
async function getOrCreateLocalUser(prisma: PrismaClient) {
    const existing = await prisma.user.findFirst({ orderBy: { createdAt: "asc" } });
    return (
        existing ??
        prisma.user.create({
            data: { addonToken: randomBytes(32).toString("base64url") },
        })
    );
}

function formatReport(report: ImportReport): string {
    const list = (films: ReportFilm[]) =>
        films.map(
            (f) => `  - ${f.name} (${f.year === null ? "no year" : String(f.year)}) ${f.letterboxdUri}`,
        );
    return [
        `Films: ${String(report.films)}`,
        `Matched: ${String(report.matched)}`,
        `Events saved: ${String(report.eventsSaved)}`,
        `Ambiguous: ${String(report.ambiguous.length)}`,
        ...list(report.ambiguous),
        `Not found: ${String(report.notFound.length)}`,
        ...list(report.notFound),
        `Diary rows with no film: ${String(report.unlinkedDiary.length)}`,
        ...list(report.unlinkedDiary),
    ].join("\n");
}