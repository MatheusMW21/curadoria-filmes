-- CreateEnum
CREATE TYPE "match_status" AS ENUM ('matched', 'ambiguous', 'not_found', 'manual');

-- CreateTable
CREATE TABLE "movies" (
    "imdb_id" TEXT NOT NULL,
    "tmdb_id" INTEGER NOT NULL,
    "title" TEXT NOT NULL,
    "original_title" TEXT NOT NULL,
    "year" INTEGER,
    "metadata_fetched_at" TIMESTAMPTZ,

    CONSTRAINT "movies_pkey" PRIMARY KEY ("imdb_id")
);

-- CreateTable
CREATE TABLE "letterboxd_film_matches" (
    "letterboxd_uri" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "year" INTEGER,
    "imdb_id" TEXT,
    "status" "match_status" NOT NULL,
    "candidates" JSONB,

    CONSTRAINT "letterboxd_film_matches_pkey" PRIMARY KEY ("letterboxd_uri")
);

-- CreateIndex
CREATE UNIQUE INDEX "movies_tmdb_id_key" ON "movies"("tmdb_id");

-- AddForeignKey
ALTER TABLE "letterboxd_film_matches" ADD CONSTRAINT "letterboxd_film_matches_imdb_id_fkey" FOREIGN KEY ("imdb_id") REFERENCES "movies"("imdb_id") ON DELETE SET NULL ON UPDATE CASCADE;
