import { z } from "zod";

const BASE_URL = "https://api.themoviedb.org/3";
const TIMEOUT_MS = 10_000;

const findResponseSchema = z.object({
  movie_results: z.array(z.object({ id: z.number().int() })),
});

const externalIdsSchema = z.object({
  imdb_id: z.string().nullable(), // TMDB sends null or "" when there is none
});

const searchResponseSchema = z.object({
  results: z.array(
    z.object({
      id: z.number().int(),
      title: z.string(),
      original_title: z.string(),
      release_date: z.string().optional(), // missing or "" for unreleased films
      vote_count: z.number().int(),
    }),
  ),
});

export type TmdbSearchResult = {
  tmdbId: number;
  title: string;
  originalTitle: string;
  year: number | null;
  voteCount: number;
};

export interface TmdbClient {
  getImdbId: (tmdb: number) => Promise<string | null>;
  findMovieIdByImdbId: (imdbId: string) => Promise<number | null>;
  searchMovies: (
    query: string,
    year: number | null,
  ) => Promise<TmdbSearchResult[]>;
}

export function createTmdbClient(token: string): TmdbClient {
  async function get(path: string): Promise<unknown> {
    const res = await fetch(`${BASE_URL}${path}`, {
      headers: { Authorization: `Bearer ${token}`, Accept: "application/json" },
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!res.ok) {
      throw new Error(
        `TMDB GET ${path} failed with status ${String(res.status)}`,
      );
    }
    return res.json();
  }
  return {
    async findMovieIdByImdbId(imdbId) {
      const body = findResponseSchema.parse(
        await get(
          `/find/${encodeURIComponent(imdbId)}?external_source=imdb_id`,
        ),
      );
      return body.movie_results[0]?.id ?? null;
    },
    async searchMovies(query, year) {
      const params = new URLSearchParams({ query });
      if (year !== null) params.set("primary_release_year", String(year));
      const body = searchResponseSchema.parse(
        await get(`/search/movie?${params.toString()}`),
      );
      return body.results.map((r) => ({
        tmdbId: r.id,
        title: r.title,
        originalTitle: r.original_title,
        year: r.release_date ? Number(r.release_date.slice(0, 4)) : null,
        voteCount: r.vote_count,
      }));
    },
    async getImdbId(tmdbId) {
      const body = externalIdsSchema.parse(
        await get(`/movie/${String(tmdbId)}/external_ids`),
      );
      return body.imdb_id === "" ? null : body.imdb_id;
    },
  };
}
