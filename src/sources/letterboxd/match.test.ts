import { describe, expect, it, vi } from "vitest";
import type { TmdbSearchResult } from "../tmdb/client.js";
import { matchFilm } from "./match.js";

function result(overrides: Partial<TmdbSearchResult> = {}): TmdbSearchResult {
  return {
    tmdbId: 1,
    title: "Aftersun",
    originalTitle: "Aftersun",
    year: 2022,
    voteCount: 100,
    ...overrides,
  };
}

function fakeSearch(byYear: Record<string, TmdbSearchResult[]>) {
  return vi.fn((_query: string, year: number | null) =>
    Promise.resolve(byYear[String(year)] ?? []),
  );
}

const aftersun = {
  filmUri: "https://boxd.it/film1",
  name: "Aftersun",
  year: 2022,
};

describe("Letterboxd film matching (FR-13)", () => {
  it("matches a single result with the same title and year [AC3]", async () => {
    const movie = result({ tmdbId: 965150 });
    const search = fakeSearch({ "2022": [movie] });

    expect(await matchFilm(aftersun, search)).toEqual({
      status: "matched",
      movie,
    });
    expect(search).toHaveBeenCalledWith("Aftersun", 2022);
  });

  it("matches on the original title, ignoring case, accents and punctuation", async () => {
    const film = { filmUri: "u", name: "cleo de 5 a 7!", year: 1962 };
    const movie = result({
      tmdbId: 499,
      title: "Cléo from 5 to 7",
      originalTitle: "Cléo de 5 à 7",
      year: 1962,
    });
    const search = fakeSearch({ "1962": [movie] });

    expect(await matchFilm(film, search)).toEqual({
      status: "matched",
      movie,
    });
  });

  it("is ambiguous when more than one result has the same title and year [AC3]", async () => {
    const a = result({ tmdbId: 1 });
    const b = result({ tmdbId: 2 });
    const search = fakeSearch({ "2022": [a, b] });

    expect(await matchFilm(aftersun, search)).toEqual({
      status: "ambiguous",
      candidates: [a, b],
    });
  });

  it("matches the clearly most voted result when title and year tie [AC3]", async () => {
    const film = result({ tmdbId: 965150, voteCount: 2107 });
    const short = result({ tmdbId: 969829, voteCount: 1 });
    const search = fakeSearch({ "2022": [short, film] });

    expect(await matchFilm(aftersun, search)).toEqual({
      status: "matched",
      movie: film,
    });
  });

  it("is ambiguous when the most voted result is not far ahead, counting 0 votes as 1", async () => {
    const a = result({ tmdbId: 1, voteCount: 5 });
    const b = result({ tmdbId: 2, voteCount: 0 });
    const search = fakeSearch({ "2022": [b, a] });

    expect(await matchFilm(aftersun, search)).toEqual({
      status: "ambiguous",
      candidates: [a, b],
    });
  });

  it("looks at the year before and after when the exact year only has weak namesakes [AC3]", async () => {
    const shortA = result({ tmdbId: 1, voteCount: 2 });
    const shortB = result({ tmdbId: 2, voteCount: 1 });
    const film = result({ tmdbId: 3, year: 2023, voteCount: 3000 });
    const search = fakeSearch({ "2022": [shortA, shortB], "2023": [film] });

    expect(await matchFilm(aftersun, search)).toEqual({
      status: "matched",
      movie: film,
    });
  });

  it("is not found when TMDB returns nothing for any year [AC3]", async () => {
    const search = fakeSearch({});

    expect(await matchFilm(aftersun, search)).toEqual({ status: "not_found" });
    expect(search.mock.calls.map(([, year]) => year)).toEqual([
      2022, 2021, 2023,
    ]);
  });

  it("tries the year before and after when the exact year has no match [AC3]", async () => {
    const movie = result({ tmdbId: 7, year: 2023 });
    const search = fakeSearch({ "2023": [movie] });

    expect(await matchFilm(aftersun, search)).toEqual({
      status: "matched",
      movie,
    });
  });

  it("is ambiguous, keeping the results, when none of them has a matching title", async () => {
    const other = result({
      tmdbId: 9,
      title: "After Sun",
      originalTitle: "After Sun",
    });
    const search = fakeSearch({ "2022": [other] });

    expect(await matchFilm(aftersun, search)).toEqual({
      status: "ambiguous",
      candidates: [other],
    });
  });

  it("searches once without a year when the film has no year", async () => {
    const film = { filmUri: "u", name: "Aftersun", year: null };
    const movie = result({ tmdbId: 3, year: 2022 });
    const search = fakeSearch({ null: [movie] });

    expect(await matchFilm(film, search)).toEqual({
      status: "matched",
      movie,
    });
    expect(search).toHaveBeenCalledTimes(1);
  });
});
