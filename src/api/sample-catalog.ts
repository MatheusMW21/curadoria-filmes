import type { MetaPreview } from "../domain/meta-preview.js";

function poster(imdbId: string): string {
  return `https://images.metahub.space/poster/medium/${imdbId}/img`;
}

const sampleMovies: MetaPreview[] = [
  {
    id: "tt0075314",
    type: "movie",
    name: "Taxi Driver",
    poster: poster("tt0075314"),
    releaseInfo: "1976",
    description: "Sample item: hardcoded in phase 1.",
  },
  {
    id: "tt0047478",
    type: "movie",
    name: "Seven Samurai",
    poster: poster("tt0047478"),
    releaseInfo: "1954",
    description: "Sample item: hardcoded in phase 1.",
  },
  {
    id: "tt0245429",
    type: "movie",
    name: "Spirited Away",
    poster: poster("tt0245429"),
    releaseInfo: "2001",
    description: "Sample item: hardcoded in phase 1.",
  },
  {
    id: "tt0110912",
    type: "movie",
    name: "Pulp Fiction",
    poster: poster("tt0110912"),
    releaseInfo: "1994",
    description: "Sample item: hardcoded in phase 1.",
  },
  {
    id: "tt0068646",
    type: "movie",
    name: "The Godfather",
    poster: poster("tt0068646"),
    releaseInfo: "1972",
    description: "Sample item: hardcoded in phase 1.",
  },
];

export function listSampleCatalog(
  _catalogId: string,
  skip: number,
  limit: number,
): Promise<MetaPreview[]> {
  return Promise.resolve(sampleMovies.slice(skip, skip + limit));
}
