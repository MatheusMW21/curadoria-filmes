import type { DiaryRow, FilmRow, LetterboxdExport } from "./export.js";

export type EventKind = "watched" | "rated" | "watchlisted" | "liked";

export interface LetterboxdFilm {
  filmUri: string;
  name: string;
  year: number | null;
}

export interface LetterboxdEvent {
  filmUri: string;
  kind: EventKind;
  rating: number | null;
  isRewatch: boolean;
  occurredAt: Date;
  sourceRef: string;
}

export interface LetterboxdEvents {
  films: LetterboxdFilm[];
  events: LetterboxdEvent[];
  unresolvedDiary: DiaryRow[];
}

export function buildLetterboxdEvents(
  data: LetterboxdExport,
): LetterboxdEvents {
  const filmRows: FilmRow[] = [
    ...data.watched,
    ...data.ratings,
    ...data.watchlist,
    ...data.likes,
  ];
  const films = new Map<string, LetterboxdFilm>();
  for (const row of filmRows) {
    films.set(row.filmUri, {
      filmUri: row.filmUri,
      name: row.name,
      year: row.year,
    });
  }
  const uriByNameYear = indexByNameYear([...films.values()]);

  const events: LetterboxdEvent[] = [];
  const unresolvedDiary: DiaryRow[] = [];
  const filmsWithDiary = new Set<string>();

  for (const row of data.diary) {
    const filmUri = uriByNameYear.get(nameYearKey(row));
    if (filmUri === undefined || filmUri === null) {
      unresolvedDiary.push(row);
      continue;
    }
    filmsWithDiary.add(filmUri);
    const viewing = {
      filmUri,
      isRewatch: row.isRewatch,
      occurredAt: toDate(row.watchedDate),
    };
    events.push({
      ...viewing,
      kind: "watched",
      rating: null,
      sourceRef: `diary:${row.entryUri}`,
    });
    if (row.rating !== null) {
      events.push({
        ...viewing,
        kind: "rated",
        rating: row.rating,
        sourceRef: `diary:${row.entryUri}:rated`,
      });
    }
  }

  // A diary entry is a more precise record of the same viewing.
  for (const row of data.watched) {
    if (!filmsWithDiary.has(row.filmUri)) {
      events.push(filmEvent(row, "watched", null));
    }
  }
  for (const row of data.ratings) {
    events.push(filmEvent(row, "rated", row.rating));
  }
  for (const row of data.watchlist) {
    events.push(filmEvent(row, "watchlisted", null));
  }
  for (const row of data.likes) {
    events.push(filmEvent(row, "liked", null));
  }

  return { films: [...films.values()], events, unresolvedDiary };
}

function filmEvent(
  row: FilmRow,
  kind: EventKind,
  rating: number | null,
): LetterboxdEvent {
  return {
    filmUri: row.filmUri,
    kind,
    rating,
    isRewatch: false,
    occurredAt: toDate(row.date),
    sourceRef: `${kind}:${row.filmUri}`,
  };
}

// null marks a name + year shared by two different films: we can't tell which one.
function indexByNameYear(films: LetterboxdFilm[]): Map<string, string | null> {
  const index = new Map<string, string | null>();
  for (const film of films) {
    const key = nameYearKey(film);
    index.set(key, index.has(key) ? null : film.filmUri);
  }
  return index;
}

function nameYearKey(film: { name: string; year: number | null }): string {
  return `${film.name}|${String(film.year ?? "")}`;
}

// Letterboxd dates are calendar days with no time; store them as UTC midnight.
function toDate(isoDate: string): Date {
  return new Date(`${isoDate}T00:00:00Z`);
}
