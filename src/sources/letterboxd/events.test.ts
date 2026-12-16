import { describe, expect, it } from "vitest";
import { buildLetterboxdEvents } from "./events.js";
import type { DiaryRow, LetterboxdExport } from "./export.js";

const aftersun = {
  name: "Aftersun",
  year: 2022,
  filmUri: "https://boxd.it/film1",
};
const stalker = {
  name: "Stalker",
  year: 1979,
  filmUri: "https://boxd.it/film2",
};

function diaryRow(overrides: Partial<DiaryRow> = {}): DiaryRow {
  return {
    name: "Aftersun",
    year: 2022,
    entryUri: "https://boxd.it/entry1",
    rating: 9,
    isRewatch: false,
    watchedDate: "2024-03-01",
    ...overrides,
  };
}

function emptyExport(
  overrides: Partial<LetterboxdExport> = {},
): LetterboxdExport {
  return {
    diary: [],
    ratings: [],
    watched: [],
    watchlist: [],
    likes: [],
    ...overrides,
  };
}

describe("Letterboxd events (FR-13)", () => {
  it("turns each film-level file into events of its kind [AC1]", () => {
    const { events } = buildLetterboxdEvents(
      emptyExport({
        watched: [{ ...aftersun, date: "2024-03-02" }],
        ratings: [{ ...aftersun, date: "2024-03-02", rating: 8 }],
        watchlist: [{ ...stalker, date: "2024-06-01" }],
        likes: [{ ...aftersun, date: "2024-03-02" }],
      }),
    );

    expect(events).toEqual([
      {
        filmUri: aftersun.filmUri,
        kind: "watched",
        rating: null,
        isRewatch: false,
        occurredAt: new Date("2024-03-02T00:00:00Z"),
        sourceRef: "watched:https://boxd.it/film1",
      },
      {
        filmUri: aftersun.filmUri,
        kind: "rated",
        rating: 8,
        isRewatch: false,
        occurredAt: new Date("2024-03-02T00:00:00Z"),
        sourceRef: "rated:https://boxd.it/film1",
      },
      {
        filmUri: stalker.filmUri,
        kind: "watchlisted",
        rating: null,
        isRewatch: false,
        occurredAt: new Date("2024-06-01T00:00:00Z"),
        sourceRef: "watchlisted:https://boxd.it/film2",
      },
      {
        filmUri: aftersun.filmUri,
        kind: "liked",
        rating: null,
        isRewatch: false,
        occurredAt: new Date("2024-03-02T00:00:00Z"),
        sourceRef: "liked:https://boxd.it/film1",
      },
    ]);
  });

  it("turns a rated diary entry into a watched and a rated event on the watched date [AC8]", () => {
    const { events } = buildLetterboxdEvents(
      emptyExport({
        diary: [diaryRow({ isRewatch: true })],
        watched: [{ ...aftersun, date: "2024-03-02" }],
      }),
    );

    expect(events).toEqual([
      {
        filmUri: aftersun.filmUri,
        kind: "watched",
        rating: null,
        isRewatch: true,
        occurredAt: new Date("2024-03-01T00:00:00Z"),
        sourceRef: "diary:https://boxd.it/entry1",
      },
      {
        filmUri: aftersun.filmUri,
        kind: "rated",
        rating: 9,
        isRewatch: true,
        occurredAt: new Date("2024-03-01T00:00:00Z"),
        sourceRef: "diary:https://boxd.it/entry1:rated",
      },
    ]);
  });

  it("creates only a watched event for a diary entry without a rating", () => {
    const { events } = buildLetterboxdEvents(
      emptyExport({
        diary: [diaryRow({ rating: null })],
        watched: [{ ...aftersun, date: "2024-03-02" }],
      }),
    );

    expect(events.map((event) => event.kind)).toEqual(["watched"]);
  });

  it("keeps one watched event per diary entry when a film was watched twice", () => {
    const { events } = buildLetterboxdEvents(
      emptyExport({
        diary: [
          diaryRow({ rating: null }),
          diaryRow({
            entryUri: "https://boxd.it/entry2",
            rating: null,
            isRewatch: true,
            watchedDate: "2025-01-10",
          }),
        ],
        watched: [{ ...aftersun, date: "2024-03-02" }],
      }),
    );

    expect(events.map((event) => event.sourceRef)).toEqual([
      "diary:https://boxd.it/entry1",
      "diary:https://boxd.it/entry2",
    ]);
  });

  it("skips the watched.csv row of a film that has diary entries", () => {
    const { events } = buildLetterboxdEvents(
      emptyExport({
        diary: [diaryRow({ rating: null })],
        watched: [
          { ...aftersun, date: "2024-03-02" },
          { ...stalker, date: "2024-06-01" },
        ],
      }),
    );

    expect(events.map((event) => event.sourceRef)).toEqual([
      "diary:https://boxd.it/entry1",
      "watched:https://boxd.it/film2",
    ]);
  });

  it("reports a diary row whose film is not in any film-level file [AC9]", () => {
    const missing = diaryRow({ name: "Unknown Film" });

    const result = buildLetterboxdEvents(
      emptyExport({
        diary: [missing],
        watched: [{ ...aftersun, date: "2024-03-02" }],
      }),
    );

    expect(result.unresolvedDiary).toEqual([missing]);
    expect(result.events.map((event) => event.sourceRef)).toEqual([
      "watched:https://boxd.it/film1",
    ]);
  });

  it("reports a diary row when two different films share its name and year", () => {
    const row = diaryRow();

    const result = buildLetterboxdEvents(
      emptyExport({
        diary: [row],
        watched: [
          { ...aftersun, date: "2024-03-02" },
          { ...aftersun, filmUri: "https://boxd.it/other", date: "2024-03-02" },
        ],
      }),
    );

    expect(result.unresolvedDiary).toEqual([row]);
  });

  it("lists each film once, for matching", () => {
    const { films } = buildLetterboxdEvents(
      emptyExport({
        watched: [{ ...aftersun, date: "2024-03-02" }],
        ratings: [{ ...aftersun, date: "2024-03-02", rating: 8 }],
        likes: [{ ...aftersun, date: "2024-03-02" }],
        watchlist: [{ ...stalker, date: "2024-06-01" }],
      }),
    );

    expect(films).toEqual([aftersun, stalker]);
  });
});
