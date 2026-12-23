import type { Prisma, PrismaClient } from "../../generated/prisma/client.js";
import type { LetterboxdEvent } from "./events.js";

export async function replaceLetterboxdEvents(
  prisma: PrismaClient,
  userId: string,
  events: LetterboxdEvent[],
): Promise<number> {
  const matches = await prisma.letterboxdFilmMatch.findMany({
    where: {
      letterboxdUri: { in: [...new Set(events.map((e) => e.filmUri))] },
      imdbId: { not: null },
    },
    select: { letterboxdUri: true, imdbId: true },
  });
  const imdbIdByUri = new Map(matches.map((m) => [m.letterboxdUri, m.imdbId]));

  const rows = events.flatMap((e): Prisma.UserMovieEventCreateManyInput[] => {
    const imdbId = imdbIdByUri.get(e.filmUri);
    if (!imdbId) return [];
    return [
      {
        userId,
        imdbId,
        kind: e.kind,
        rating: e.rating,
        isRewatch: e.isRewatch,
        occurredAt: e.occurredAt,
        source: "letterboxd_csv",
        sourceRef: e.sourceRef,
      },
    ];
  });

  await prisma.$transaction([
    prisma.userMovieEvent.deleteMany({
      where: { userId, source: "letterboxd_csv" },
    }),
    prisma.userMovieEvent.createMany({ data: rows }),
  ]);

  const [, created] = await prisma.$transaction([
    prisma.userMovieEvent.deleteMany({
      where: { userId, source: "letterboxd_csv" },
    }),
    prisma.userMovieEvent.createMany({ data: rows }),
  ]);
  
  return created.count;
}
