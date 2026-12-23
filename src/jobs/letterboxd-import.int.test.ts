import { strToU8, zipSync } from "fflate";
import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import { startDatabase } from "../../test/setup/db.js";
import { fakeTmdb } from "../../test/setup/fake-tmdb.js";
import type { PrismaClient } from "../generated/prisma/client.js";
import type { TmdbSearchResult } from "../sources/tmdb/client.js";
import { importLetterboxdExport } from "./letterboxd-import.js";

const FILM_HEADER = "Date,Name,Year,Letterboxd URI";

function exportZip(overrides: Record<string, string> = {}): Uint8Array {
  const files: Record<string, string> = {
    "diary.csv": [
      "Date,Name,Year,Letterboxd URI,Rating,Rewatch,Tags,Watched Date",
      "2024-03-02,Aftersun,2022,https://boxd.it/entry1,4.5,,,2024-03-01",
      "2024-04-01,Ghost Film,2001,https://boxd.it/entry2,,,,2024-04-01",
    ].join("\n"),
    "ratings.csv": [
      "Date,Name,Year,Letterboxd URI,Rating",
      "2024-03-02,Aftersun,2022,https://boxd.it/film1,4.5",
    ].join("\n"),
    "watched.csv": [
      FILM_HEADER,
      "2024-03-02,Aftersun,2022,https://boxd.it/film1",
      "2024-05-10,Twin,2000,https://boxd.it/film2",
    ].join("\n"),
    "watchlist.csv": [
      FILM_HEADER,
      "2024-06-01,Nowhere,1990,https://boxd.it/film3",
    ].join("\n"),
    "likes/films.csv": FILM_HEADER,
    ...overrides,
  };
  return zipSync(
    Object.fromEntries(
      Object.entries(files).map(([path, content]) => [path, strToU8(content)]),
    ),
  );
}

function searchResult(overrides: Partial<TmdbSearchResult>): TmdbSearchResult {
  return {
    tmdbId: 1,
    title: "Twin",
    originalTitle: "Twin",
    year: 2000,
    voteCount: 5,
    ...overrides,
  };
}

function tmdbForExport() {
  return fakeTmdb(
    {
      Aftersun: [
        searchResult({
          tmdbId: 965150,
          title: "Aftersun",
          originalTitle: "Aftersun",
          year: 2022,
          voteCount: 2107,
        }),
      ],
      Twin: [searchResult({ tmdbId: 1 }), searchResult({ tmdbId: 2 })],
    },
    { 965150: "tt19770238" },
  );
}

describe("Letterboxd import (FR-13)", () => {
  let prisma: PrismaClient;
  let userId: string;

  beforeAll(async () => {
    const db = await startDatabase();
    prisma = db.prisma;
    return db.stop;
  });

  beforeEach(async () => {
    await prisma.$executeRaw`TRUNCATE user_movie_events, letterboxd_film_matches, movies, users CASCADE`;
    userId = (await prisma.user.create({ data: { addonToken: "token" } })).id;
  });

  it("reports matched, ambiguous and not found films, and the events saved [AC5]", async () => {
    const report = await importLetterboxdExport(
      prisma,
      tmdbForExport(),
      userId,
      exportZip(),
    );

    expect(report).toEqual({
      films: 3,
      matched: 1,
      ambiguous: [
        { name: "Twin", year: 2000, letterboxdUri: "https://boxd.it/film2" },
      ],
      notFound: [
        { name: "Nowhere", year: 1990, letterboxdUri: "https://boxd.it/film3" },
      ],
      unlinkedDiary: [
        {
          name: "Ghost Film",
          year: 2001,
          letterboxdUri: "https://boxd.it/entry2",
        },
      ],
      // Aftersun: diary watched + diary rated + ratings.csv rated
      eventsSaved: 3,
    });
  });

  it("reports a diary row whose film is not in any film-level file [AC9]", async () => {
    const report = await importLetterboxdExport(
      prisma,
      tmdbForExport(),
      userId,
      exportZip(),
    );

    expect(report.unlinkedDiary).toEqual([
      {
        name: "Ghost Film",
        year: 2001,
        letterboxdUri: "https://boxd.it/entry2",
      },
    ]);
  });

  it("writes nothing and calls no API when a file has a missing column [AC7]", async () => {
    const tmdb = tmdbForExport();
    const zip = exportZip({
      "ratings.csv": `${FILM_HEADER}\n2024-03-02,Aftersun,2022,https://boxd.it/film1`,
    });

    await expect(
      importLetterboxdExport(prisma, tmdb, userId, zip),
    ).rejects.toThrow('ratings.csv: missing column "Rating"');
    expect(tmdb.searchMovies).not.toHaveBeenCalled();
    expect(await prisma.letterboxdFilmMatch.count()).toBe(0);
    expect(await prisma.userMovieEvent.count()).toBe(0);
  });
});
