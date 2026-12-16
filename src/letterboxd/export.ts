import { parse } from "csv-parse/sync";
import { strFromU8, unzipSync } from "fflate";
import { z } from "zod";

const isoDate = z.iso.date();
const name = z.string().min(1);
const uri = z.url();
const year = z
  .string()
  .regex(/^(\d{4})?$/, "Expected a 4-digit year or an empty value")
  .transform((value) => (value === "" ? null : Number(value)));
// Letterboxd stars (0.5 to 5, half steps) become 1 to 10.
const stars = z.coerce
  .number()
  .min(0.5)
  .max(5)
  .multipleOf(0.5)
  .transform((value) => value * 2);

const filmColumns = z.object({
  Date: isoDate,
  Name: name,
  Year: year,
  "Letterboxd URI": uri,
});

const ratingColumns = filmColumns.extend({ Rating: stars });

const diaryColumns = z.object({
  Name: name,
  Year: year,
  "Letterboxd URI": uri,
  Rating: z.union([z.literal("").transform(() => null), stars]),
  Rewatch: z.enum(["Yes", ""]).transform((value) => value === "Yes"),
  "Watched Date": isoDate,
});

function toFilmRow(row: z.output<typeof filmColumns>) {
  return {
    date: row.Date,
    name: row.Name,
    year: row.Year,
    filmUri: row["Letterboxd URI"],
  };
}

function toRatingRow(row: z.output<typeof ratingColumns>) {
  return { ...toFilmRow(row), rating: row.Rating };
}

function toDiaryRow(row: z.output<typeof diaryColumns>) {
  return {
    name: row.Name,
    year: row.Year,
    entryUri: row["Letterboxd URI"],
    rating: row.Rating,
    isRewatch: row.Rewatch,
    watchedDate: row["Watched Date"],
  };
}

export type FilmRow = ReturnType<typeof toFilmRow>;
export type RatingRow = ReturnType<typeof toRatingRow>;
export type DiaryRow = ReturnType<typeof toDiaryRow>;

export interface LetterboxdExport {
  diary: DiaryRow[];
  ratings: RatingRow[];
  watched: FilmRow[];
  watchlist: FilmRow[];
  likes: FilmRow[];
}

export function readLetterboxdExport(zip: Uint8Array): LetterboxdExport {
  const files = unzipSync(zip);
  return {
    diary: readCsv(files, "diary.csv", diaryColumns).map(toDiaryRow),
    ratings: readCsv(files, "ratings.csv", ratingColumns).map(toRatingRow),
    watched: readCsv(files, "watched.csv", filmColumns).map(toFilmRow),
    watchlist: readCsv(files, "watchlist.csv", filmColumns).map(toFilmRow),
    likes: readCsv(files, "likes/films.csv", filmColumns).map(toFilmRow),
  };
}

function readCsv<S extends z.ZodObject>(
  files: Record<string, Uint8Array>,
  fileName: string,
  schema: S,
): z.output<S>[] {
  const content = files[fileName];
  if (content === undefined) {
    throw new Error(`${fileName}: file not found in the export`);
  }

  const [header = [], ...records] = parse(strFromU8(content), {
    bom: true,
    skip_empty_lines: true,
  });

  for (const column of Object.keys(schema.shape)) {
    if (!header.includes(column)) {
      throw new Error(`${fileName}: missing column "${column}"`);
    }
  }

  return records.map((record, index) => {
    const row = Object.fromEntries(
      header.map((column, i) => [column, record[i] ?? ""]),
    );
    const result = schema.safeParse(row);
    if (!result.success) {
      // +2: one for the header line, one because lines start at 1.
      throw new Error(
        `${fileName} line ${String(index + 2)}: ${z.prettifyError(result.error)}`,
      );
    }
    return result.data;
  });
}
