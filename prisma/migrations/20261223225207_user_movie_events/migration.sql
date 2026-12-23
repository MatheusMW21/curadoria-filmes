-- CreateEnum
CREATE TYPE "event_kind" AS ENUM ('watched', 'rated', 'watchlisted', 'liked');

-- CreateEnum
CREATE TYPE "event_source" AS ENUM ('trakt', 'letterboxd_csv', 'letterboxd_rss');

-- CreateTable
CREATE TABLE "users" (
    "id" UUID NOT NULL,
    "addon_token" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "users_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "user_movie_events" (
    "id" BIGSERIAL NOT NULL,
    "user_id" UUID NOT NULL,
    "imdb_id" TEXT NOT NULL,
    "kind" "event_kind" NOT NULL,
    "rating" INTEGER,
    "is_rewatch" BOOLEAN NOT NULL DEFAULT false,
    "occurred_at" TIMESTAMPTZ NOT NULL,
    "source" "event_source" NOT NULL,
    "source_ref" TEXT NOT NULL,

    CONSTRAINT "user_movie_events_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "users_addon_token_key" ON "users"("addon_token");

-- CreateIndex
CREATE UNIQUE INDEX "user_movie_events_user_id_source_source_ref_key" ON "user_movie_events"("user_id", "source", "source_ref");

-- AddForeignKey
ALTER TABLE "user_movie_events" ADD CONSTRAINT "user_movie_events_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "user_movie_events" ADD CONSTRAINT "user_movie_events_imdb_id_fkey" FOREIGN KEY ("imdb_id") REFERENCES "movies"("imdb_id") ON DELETE RESTRICT ON UPDATE CASCADE;
