import { vi } from "vitest";
import type { TmdbClient, TmdbSearchResult } from "../../src/sources/tmdb/client.js";

export function fakeTmdb(
    results: Record<string, TmdbSearchResult[]>,
    imdbIds: Record<number, string>,
) {
    return {
        findMovieIdByImdbId: () => Promise.reject(new Error("not used")),
        searchMovies: vi.fn((query: string) =>
            Promise.resolve(results[query] ?? []),
        ),
        getImdbId: vi.fn((tmdbId: number) =>
            Promise.resolve(imdbIds[tmdbId] ?? null),
        ),
    } satisfies TmdbClient;
}