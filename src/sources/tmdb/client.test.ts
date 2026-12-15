import { http, HttpResponse } from "msw";
import { describe, expect, it } from "vitest";
import fixture from "../../../test/fixtures/tmdb/find-by-imdb-id.json" with { type: "json" };
import { server } from "../../../test/setup/msw.js";
import { createTmdbClient } from "./client.js";

const FIND_URL = "https://api.themoviedb.org/3/find/:imdbId";

describe("TMDB client (FR-00)", () => {
  it("returns the TMDB id for an IMDB id, using a recorded fixture [AC4]", async () => {
    server.use(
      http.get(FIND_URL, ({ request, params }) => {
        const url = new URL(request.url);
        if (
          params.imdbId !== "tt0075314" ||
          url.searchParams.get("external_source") !== "imdb_id" ||
          request.headers.get("Authorization") !== "Bearer test-token"
        ) {
          return HttpResponse.json({}, { status: 400 });
        }
        return HttpResponse.json(fixture);
      }),
    );
    const tmdb = createTmdbClient("test-token");

    expect(await tmdb.findMovieIdByImdbId("tt0075314")).toBe(103);
  });

  it("returns null when TMDB has no movie for the IMDb id", async () => {
    server.use(
      http.get(FIND_URL, () =>
        HttpResponse.json({ ...fixture, movie_results: [] }),
      ),
    );
    const tmdb = createTmdbClient("test-token");

    expect(await tmdb.findMovieIdByImdbId("tt0000000")).toBeNull();
  });

  it("throws when TMDB answers with an error status", async () => {
    server.use(
      http.get(FIND_URL, () => HttpResponse.json({}, { status: 401 })),
    );
    const tmdb = createTmdbClient("bad-token");

    await expect(tmdb.findMovieIdByImdbId("tt0075314")).rejects.toThrow(/401/);
  });

  it("blocks requests that have no handler, so no real call is made [AC4]", async () => {
    const tmdb = createTmdbClient("test-token");

    await expect(tmdb.findMovieIdByImdbId("tt0075314")).rejects.toThrow(
      "fetch failed",
    );
  });
});
