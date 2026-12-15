import { z } from "zod";

const BASE_URL = "https://api.themoviedb.org/3";
const TIMEOUT_MS = 10_000;

const findResponseSchema = z.object({
  movie_results: z.array(z.object({ id: z.number().int() })),
});

export interface TmdbClient {
  findMovieIdByImdbId: (imdbId: string) => Promise<number | null>;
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
  };
}
