import type { PrismaClient } from "../../generated/prisma/client.js";
import type { TmdbClient } from "../tmdb/client.js";
import type { LetterboxdFilm } from "./events.js";
import { matchFilm } from "./match.js";

export async function resolveFilms(
  prisma: PrismaClient,
  tmdb: TmdbClient,
  films: LetterboxdFilm[],
): Promise<void> {
  const cached = await prisma.letterboxdFilmMatch.findMany({
    where: { letterboxdUri: { in: films.map((f) => f.filmUri) } },
    select: { letterboxdUri: true },
  });
  const cachedUris = new Set(cached.map((m) => m.letterboxdUri));

  for (const film of films) {
    if (!cachedUris.has(film.filmUri)) {
      await resolveFilm(prisma, tmdb, film);
    }
  }
}

async function resolveFilm(
  prisma: PrismaClient,
  tmdb: TmdbClient,
  film: LetterboxdFilm,
): Promise<void> {
  const row = { letterboxdUri: film.filmUri, name: film.name, year: film.year };
  const match = await matchFilm(film, tmdb.searchMovies);

  if (match.status === "ambiguous") {
    await prisma.letterboxdFilmMatch.create({
      data: { ...row, status: "ambiguous", candidates: match.candidates },
    });
    return;
  }

  const imdbId =
    match.status === "matched"
      ? await tmdb.getImdbId(match.movie.tmdbId)
      : null;
  if (match.status === "not_found" || imdbId === null) {
    await prisma.letterboxdFilmMatch.create({
      data: { ...row, status: "not_found" },
    });
    return;
  }

  // Create the movie only if missing: enrichment owns its other fields.
  const { movie } = match;
  await prisma.$transaction([
    prisma.movie.upsert({
      where: { imdbId },
      create: {
        imdbId,
        tmdbId: movie.tmdbId,
        title: movie.title,
        originalTitle: movie.originalTitle,
        year: movie.year,
      },
      update: {},
    }),
    prisma.letterboxdFilmMatch.create({
      data: { ...row, status: "matched", imdbId },
    }),
  ]);
}
