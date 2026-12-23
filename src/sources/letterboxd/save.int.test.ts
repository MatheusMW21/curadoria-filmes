import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import { startDatabase } from "../../../test/setup/db.js";
import type { PrismaClient } from "../../generated/prisma/client.js";
import type { LetterboxdEvent } from "./events.js";
import { replaceLetterboxdEvents } from "./save.js";

const aftersunUri = "https://boxd.it/film1";
const twinUri = "https://boxd.it/film2";

function event(overrides: Partial<LetterboxdEvent> = {}): LetterboxdEvent {
  return {
    filmUri: aftersunUri,
    kind: "rated",
    rating: 8,
    isRewatch: false,
    occurredAt: new Date("2024-03-02T00:00:00Z"),
    sourceRef: `rated:${aftersunUri}`,
    ...overrides,
  };
}

describe("saving Letterboxd events (FR-13)", () => {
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
    await prisma.movie.create({
      data: {
        imdbId: "tt19770238",
        tmdbId: 965150,
        title: "Aftersun",
        originalTitle: "Aftersun",
        year: 2022,
      },
    });
    await prisma.letterboxdFilmMatch.createMany({
      data: [
        {
          letterboxdUri: aftersunUri,
          name: "Aftersun",
          year: 2022,
          status: "matched",
          imdbId: "tt19770238",
        },
        {
          letterboxdUri: twinUri,
          name: "Twin",
          year: 2000,
          status: "ambiguous",
        },
      ],
    });
  });

  function savedEvents() {
    return prisma.userMovieEvent.findMany({
      where: { userId },
      select: {
        imdbId: true,
        kind: true,
        rating: true,
        source: true,
        sourceRef: true,
      },
      orderBy: { sourceRef: "asc" },
    });
  }

  it("saves the events of matched films with source letterboxd_csv [AC1]", async () => {
    await replaceLetterboxdEvents(prisma, userId, [event()]);

    expect(await savedEvents()).toEqual([
      {
        imdbId: "tt19770238",
        kind: "rated",
        rating: 8,
        source: "letterboxd_csv",
        sourceRef: `rated:${aftersunUri}`,
      },
    ]);
  });

  it("skips the events of films that are not matched", async () => {
    await replaceLetterboxdEvents(prisma, userId, [
      event({ filmUri: twinUri, sourceRef: `rated:${twinUri}` }),
      event({ filmUri: "https://boxd.it/unseen", sourceRef: "rated:unseen" }),
    ]);

    expect(await savedEvents()).toEqual([]);
  });

  it("does not duplicate events when the same export is imported twice [AC6]", async () => {
    const events = [
      event(),
      event({ kind: "liked", rating: null, sourceRef: `liked:${aftersunUri}` }),
    ];

    await replaceLetterboxdEvents(prisma, userId, events);
    await replaceLetterboxdEvents(prisma, userId, events);

    expect(await savedEvents()).toHaveLength(2);
  });

  it("replaces a changed rating and drops items removed since the last export [AC6]", async () => {
    await replaceLetterboxdEvents(prisma, userId, [
      event(),
      event({ kind: "liked", rating: null, sourceRef: `liked:${aftersunUri}` }),
    ]);

    await replaceLetterboxdEvents(prisma, userId, [event({ rating: 10 })]);

    expect(await savedEvents()).toEqual([
      expect.objectContaining({ kind: "rated", rating: 10 }),
    ]);
  });

  it("keeps events from other sources [AC6]", async () => {
    await prisma.userMovieEvent.create({
      data: {
        userId,
        imdbId: "tt19770238",
        kind: "watched",
        occurredAt: new Date("2024-05-01T00:00:00Z"),
        source: "letterboxd_rss",
        sourceRef: "guid-1:watched",
      },
    });

    await replaceLetterboxdEvents(prisma, userId, []);

    expect(await savedEvents()).toEqual([
      expect.objectContaining({ source: "letterboxd_rss" }),
    ]);
  });
});
