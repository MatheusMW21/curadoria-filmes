import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { startDatabase } from "../../../test/setup/db.js";
import type { PrismaClient } from "../../generated/prisma/client.js";
import type { TmdbClient, TmdbSearchResult } from "../tmdb/client.js";
import { resolveFilms } from "./resolve.js";

const aftersun = {
  filmUri: "https://boxd.it/film1",
  name: "Aftersun",
  year: 2022,
};
const unknown = {
  filmUri: "https://boxd.it/film2",
  name: "Unknown Film",
  year: 1990,
};

const aftersunResult: TmdbSearchResult = {
  tmdbId: 965150,
  title: "Aftersun",
  originalTitle: "Aftersun",
  year: 2022,
  voteCount: 2107,
};

function fakeTmdb(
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

describe("Letterboxd film resolution (FR-13)", () => {
  let prisma: PrismaClient;

  beforeAll(async () => {
    const db = await startDatabase();
    prisma = db.prisma;
    return db.stop;
  });

  beforeEach(async () => {
    await prisma.$executeRaw`TRUNCATE letterboxd_film_matches, movies CASCADE`;
  });

  it("stores a matched film and creates its movie without metadata [AC4]", async () => {
    const tmdb = fakeTmdb(
      { Aftersun: [aftersunResult] },
      { 965150: "tt19770238" },
    );

    await resolveFilms(prisma, tmdb, [aftersun]);

    expect(
      await prisma.letterboxdFilmMatch.findUnique({
        where: { letterboxdUri: aftersun.filmUri },
      }),
    ).toMatchObject({
      status: "matched",
      imdbId: "tt19770238",
      candidates: null,
    });
    expect(
      await prisma.movie.findUnique({ where: { imdbId: "tt19770238" } }),
    ).toEqual({
      imdbId: "tt19770238",
      tmdbId: 965150,
      title: "Aftersun",
      originalTitle: "Aftersun",
      year: 2022,
      metadataFetchedAt: null,
    });
  });

  it("stores an ambiguous film with its candidates [AC4]", async () => {
    const twin = { ...aftersunResult, tmdbId: 1, voteCount: 2000 };
    const tmdb = fakeTmdb({ Aftersun: [aftersunResult, twin] }, {});

    await resolveFilms(prisma, tmdb, [aftersun]);

    expect(
      await prisma.letterboxdFilmMatch.findUnique({
        where: { letterboxdUri: aftersun.filmUri },
      }),
    ).toMatchObject({
      status: "ambiguous",
      imdbId: null,
      candidates: [aftersunResult, twin],
    });
  });

  it("stores a film as not found when TMDB has no IMDb id for the match", async () => {
    const tmdb = fakeTmdb({ Aftersun: [aftersunResult] }, {});

    await resolveFilms(prisma, tmdb, [aftersun]);

    expect(
      await prisma.letterboxdFilmMatch.findUnique({
        where: { letterboxdUri: aftersun.filmUri },
      }),
    ).toMatchObject({ status: "not_found", imdbId: null });
    expect(await prisma.movie.count()).toBe(0);
  });

  it("does not call TMDB again for films already resolved, whatever their status [AC4]", async () => {
    const tmdb = fakeTmdb(
      { Aftersun: [aftersunResult] },
      { 965150: "tt19770238" },
    );

    await resolveFilms(prisma, tmdb, [aftersun, unknown]);
    await resolveFilms(prisma, tmdb, [aftersun, unknown]);

    // first run only: 1 search for Aftersun + 3 (year, -1, +1) for the unknown film
    expect(tmdb.searchMovies).toHaveBeenCalledTimes(4);
    expect(tmdb.getImdbId).toHaveBeenCalledTimes(1);
  });
});
