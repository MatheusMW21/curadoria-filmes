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
  const plausible: TmdbSearchResult[] = [];

  // Keep collecting across years: weak namesakes in the exact year must not
  // hide the real film one year away (festival year vs release year).
  for (const year of years) {
    const results = await searchMovies(film.name, year);
    for (const r of results) seen.set(r.tmdbId, r);
    plausible.push(
      ...results.filter(
        (r) => (year === null || r.year === year) && titleMatches(film.name, r),
      ),
    );

    const movie = pickDominant(plausible);
    if (movie) return { status: "matched", movie };
  }

  if (plausible.length > 0) {
    return { status: "ambiguous", candidates: byVotes(plausible) };
  }
  return seen.size > 0
    ? {
        status: "ambiguous",
        candidates: [...seen.values()].slice(0, MAX_CANDIDATES),
      }
    : { status: "not_found" };
}

// The most voted result, if it's the only one or clearly ahead of the next.
function pickDominant(plausible: TmdbSearchResult[]): TmdbSearchResult | null {
  const [first, second] = byVotes(plausible);
  if (!first) return null;
  return !second || dominates(first, second) ? first : null;
}

function byVotes(results: TmdbSearchResult[]): TmdbSearchResult[] {
  return [...results].sort((a, b) => b.voteCount - a.voteCount);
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
