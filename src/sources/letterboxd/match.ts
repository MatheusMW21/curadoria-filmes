import type { TmdbClient, TmdbSearchResult } from "../tmdb/client.js";
import type { LetterboxdFilm } from "./events.js";

const MAX_CANDIDATES = 3;
const DOMINANCE_RATIO = 10;

export type FilmMatch =
  | { status: "matched"; movie: TmdbSearchResult }
  | { status: "ambiguous"; candidates: TmdbSearchResult[] }
  | { status: "not_found" };

export async function matchFilm(
  film: LetterboxdFilm,
  searchMovies: TmdbClient["searchMovies"],
): Promise<FilmMatch> {
  const years =
    film.year === null ? [null] : [film.year, film.year - 1, film.year + 1];
  const seen = new Map<number, TmdbSearchResult>();

  for (const year of years) {
    const results = await searchMovies(film.name, year);
    for (const r of results) seen.set(r.tmdbId, r);

    const plausible = results
      .filter(
        (r) => (year === null || r.year === year) && titleMatches(film.name, r),
      )
      .sort((a, b) => b.voteCount - a.voteCount);
    const [first, second] = plausible;
    if (first && (!second || dominates(first, second))) {
      return { status: "matched", movie: first };
    }
    if (first) {
      return { status: "ambiguous", candidates: plausible };
    }
  }

  return seen.size > 0
    ? {
        status: "ambiguous",
        candidates: [...seen.values()].slice(0, MAX_CANDIDATES),
      }
    : { status: "not_found" };
}

// A famous film and an obscure short often share title and year; take the
// famous one when it has far more votes. 0 votes counts as 1.
function dominates(first: TmdbSearchResult, second: TmdbSearchResult): boolean {
  return first.voteCount >= DOMINANCE_RATIO * Math.max(second.voteCount, 1);
}

function titleMatches(name: string, r: TmdbSearchResult): boolean {
  const target = normalizeTitle(name);
  return (
    normalizeTitle(r.title) === target ||
    normalizeTitle(r.originalTitle) === target
  );
}

function normalizeTitle(title: string): string {
  return title
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
}
