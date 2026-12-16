import { strToU8, zipSync } from "fflate";
import { describe, expect, it } from "vitest";
import { readLetterboxdExport } from "./export.js";

const FILM_HEADER = "Date,Name,Year,Letterboxd URI";

const validFiles: Record<string, string> = {
  "diary.csv": [
    "Date,Name,Year,Letterboxd URI,Rating,Rewatch,Tags,Watched Date",
    "2024-03-02,Aftersun,2022,https://boxd.it/entry1,4.5,,,2024-03-01",
    '2024-05-10,"Paris, Texas",1984,https://boxd.it/entry2,,Yes,,2024-05-09',
  ].join("\n"),
  "ratings.csv": [
    "Date,Name,Year,Letterboxd URI,Rating",
    "2024-03-02,Aftersun,2022,https://boxd.it/film1,0.5",
    "2024-05-10,Parasite,2019,https://boxd.it/film2,5",
  ].join("\n"),
  "watched.csv": [
    FILM_HEADER,
    "2024-03-02,Aftersun,2022,https://boxd.it/film1",
    "2024-05-10,Untitled Film,,https://boxd.it/film3",
  ].join("\n"),
  "watchlist.csv": [
    FILM_HEADER,
    "2024-06-01,Stalker,1979,https://boxd.it/film4",
  ].join("\n"),
  "likes/films.csv": [
    FILM_HEADER,
    "2024-03-02,Aftersun,2022,https://boxd.it/film1",
  ].join("\n"),
  "profile.csv":
    "Date Joined,Username,Email Address\n2020-01-01,someone,someone@example.com",
};

function makeZip(files: Record<string, string>): Uint8Array {
  return zipSync(
    Object.fromEntries(
      Object.entries(files).map(([path, content]) => [path, strToU8(content)]),
    ),
  );
}

describe("Letterboxd export header (FR-13)", () => {
  it("reads the five film files into typed rows", () => {
    const result = readLetterboxdExport(makeZip(validFiles));

    expect(result.diary).toEqual([
      {
        name: "Aftersun",
        year: 2022,
        entryUri: "https://boxd.it/entry1",
        rating: 9,
        isRewatch: false,
        watchedDate: "2024-03-01",
      },
      {
        name: "Paris, Texas",
        year: 1984,
        entryUri: "https://boxd.it/entry2",
        rating: null,
        isRewatch: true,
        watchedDate: "2024-05-09",
      },
    ]);
    expect(result.likes).toHaveLength(1);
  });

  it("converts 0.5 to 5 stars into 1 to 10 [AC2]", () => {
    const result = readLetterboxdExport(makeZip(validFiles));

    expect(result.ratings.map((row) => row.rating)).toEqual([1, 10]);
  });

  it("reads an empty year as null", () => {
    const result = readLetterboxdExport(makeZip(validFiles));

    expect(result.watched[1]?.year).toBeNull();
  });

  it("ignores extra columns", () => {
    const files = {
      ...validFiles,
      "watchlist.csv": `${FILM_HEADER},Something New\n2024-06-01,Stalker,1979,https://boxd.it/film4,x`,
    };

    expect(readLetterboxdExport(makeZip(files)).watchlist).toHaveLength(1);
  });

  it("fails and names the file and the column when a column is missing [AC7]", () => {
    const files = {
      ...validFiles,
      "ratings.csv":
        "Date,Name,Year,Letterboxd URI\n2024-03-02,Aftersun,2022,https://boxd.it/film1",
    };

    expect(() => readLetterboxdExport(makeZip(files))).toThrow(
      'ratings.csv: missing column "Rating"',
    );
  });

  it("fails and names the file, the line and the column when a value is invalid [AC7]", () => {
    const files = {
      ...validFiles,
      "ratings.csv":
        "Date,Name,Year,Letterboxd URI,Rating\n2024-03-02,Aftersun,2022,https://boxd.it/film1,6",
    };

    expect(() => readLetterboxdExport(makeZip(files))).toThrow(
      /ratings\.csv line 2:[\s\S]*Rating/,
    );
  });

  it("fails and names the file when a file is missing", () => {
    const files = { ...validFiles };
    delete files["watched.csv"];

    expect(() => readLetterboxdExport(makeZip(files))).toThrow(
      "watched.csv: file not found in the export",
    );
  });
});
