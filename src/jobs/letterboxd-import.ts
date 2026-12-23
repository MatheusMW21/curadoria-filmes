import type { PrismaClient } from "../generated/prisma/client.js";
import { buildLetterboxdEvents } from "../sources/letterboxd/events.js";
import { readLetterboxdExport } from "../sources/letterboxd/export.js";
import { resolveFilms } from "../sources/letterboxd/resolve.js";
import { replaceLetterboxdEvents } from "../sources/letterboxd/save.js";
import type { TmdbClient } from "../sources/tmdb/client.js";

export interface ReportFilm {
    name: string;
    year: number | null;
    letterboxdUri: string;
}

export interface ImportReport {
    films: number;
    matched: number;
    ambiguous: ReportFilm[];
    notFound: ReportFilm[];
    unlinkedDiary: ReportFilm[];
    eventsSaved: number;
}

export async function importLetterboxdExport(
    prisma: PrismaClient,
    tmdb: TmdbClient,
    userId: string,
    zip: Uint8Array,
): Promise<ImportReport> {
    // Parses and validates every file before anything is written (AC7).
    const { films, events, unresolvedDiary } = buildLetterboxdEvents(
        readLetterboxdExport(zip),
    );

    await resolveFilms(prisma, tmdb, films);
    const eventsSaved = await replaceLetterboxdEvents(prisma, userId, events);

    const matches = await prisma.letterboxdFilmMatch.findMany({
        where: { letterboxdUri: { in: films.map((f) => f.filmUri) } },
        orderBy: { name: "asc" },
    });
    const toReportFilm = (m: (typeof matches)[number]): ReportFilm => ({
        name: m.name,
        year: m.year,
        letterboxdUri: m.letterboxdUri,
    });

    return {
        films: films.length,
        matched: matches.filter((m) => m.imdbId !== null).length,
        ambiguous: matches.filter((m) => m.status === "ambiguous").map(toReportFilm),
        notFound: matches.filter((m) => m.status === "not_found").map(toReportFilm),
        unlinkedDiary: unresolvedDiary.map((row) => ({
            name: row.name,
            year: row.year,
            letterboxdUri: row.entryUri,
        })),
        eventsSaved,
    };
}