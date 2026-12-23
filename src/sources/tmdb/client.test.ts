import { http, HttpResponse } from "msw";
import { describe, expect, it } from "vitest";
import fixture from "../../../test/fixtures/tmdb/find-by-imdb-id.json" with { type: "json" };
import { server } from "../../../test/setup/msw.js";
import { createTmdbClient } from "./client.js";
import searchFixture from "../../../test/fixtures/tmdb/search-movie.json" with { type: "json" };
import externalIdsFixture from "../../../test/fixtures/tmdb/external-ids.json" with { type: "json" };

const SEARCH_URL = "https://api.themoviedb.org/3/search/movie";
const FIND_URL = "https://api.themoviedb.org/3/find/:imdbId";
const EXTERNAL_IDS_URL = "https://api.themoviedb.org/3/movie/:id/external_ids";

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

  it("searches movies by name and primary release year, using a recorded fixture", async () => {
    server.use(
      http.get(SEARCH_URL, ({ request }) => {
        const url = new URL(request.url);
        if (
          url.searchParams.get("query") !== "Aftersun" ||
          url.searchParams.get("primary_release_year") !== "2022"
        ) {
          return HttpResponse.json({}, { status: 400 });
        }
        return HttpResponse.json(searchFixture);
      }),
    );
    const tmdb = createTmdbClient("test-token");

    const results = await tmdb.searchMovies("Aftersun", 2022);

    expect(results).toEqual([
      {
        tmdbId: 965150,
        title: "Aftersun",
        originalTitle: "Aftersun",
        year: 2022,
        voteCount: 2107,
      },
      {
        tmdbId: 969829,
        title: "Aftersun",
        originalTitle: "Aftersun",
        year: 2022,
        voteCount: 1,
      },
    ]);
  });

  it("returns a null year when the release date is empty", async () => {
    server.use(
      http.get(SEARCH_URL, () =>
        HttpResponse.json({
          results: [
            {
              id: 1,
              title: "X",
              original_title: "X",
              release_date: "",
              vote_count: 0,
            },
          ],
        }),
      ),
    );
    const tmdb = createTmdbClient("test-token");

    expect((await tmdb.searchMovies("X", null))[0]?.year).toBeNull();
  });

  it("returns the IMDb id of a TMDB movie, using a recorded fixture", async () => {
    server.use(
      http.get(EXTERNAL_IDS_URL, ({ params }) =>
        params.id === "965150"
          ? HttpResponse.json(externalIdsFixture)
          : HttpResponse.json({}, { status: 404 }),
      ),
    );
    const tmdb = createTmdbClient("test-token");

    expect(await tmdb.getImdbId(965150)).toBe(externalIdsFixture.imdb_id);
  });

  it.each([null, ""])(
    "returns null when the movie has no IMDb id (%j)",
    async (imdbId) => {
      server.use(
        http.get(EXTERNAL_IDS_URL, () =>
          HttpResponse.json({ id: 1, imdb_id: imdbId }),
        ),
      );

      const tmdb = createTmdbClient("test-token");

      expect(await tmdb.getImdbId(1)).toBeNull();
    },
  );
});
