# SPEC: HAL
 
A Stremio addon that shows personalized movie catalogs on the home screen, based on the user's watch history and ratings.
 
| Field | Value |
| --- | --- |
| Spec version | 0.5 |
| Status | Draft |
| Author | Matheus |
| Initial scope | Movies (TV series later) |
 
---
 
## 1. Problem
 
To watch something on Stremio, I already need to know which movie I want before I open it. The home screen shows generic catalogs (popular, trending) that ignore what I have already watched and what I like. What's missing is personal curation that suggests movies I haven't seen and will probably enjoy.
 
## 2. Goals
 
- **G1.** Show personalized catalogs of movies I haven't watched on the Stremio home screen.
- **G2.** Base recommendations on my history and ratings (Letterboxd and Trakt) and on rich metadata (TMDB).
- **G3.** Build a recommendation engine with interchangeable strategies, so approaches can be compared.
- **G4.** Measure recommendation quality with offline evaluation, in numbers, not by gut feeling.
- **G5.** Learn recommender systems, embeddings, model evaluation and the Stremio protocol.
- **G6.** Show curated collections on the home screen (a director, a studio, a movement), ordered from the most acclaimed movie, so I know where to start a marathon.
 
## 3. Non-goals
 
- Providing streams, torrents or any video source. The addon only declares the `catalog` resource.
- Supporting TV series in the first version.
- Being a public multi-user product. The design should allow more than one user, but the focus is personal use.
- Any web UI beyond a minimal configuration page.
- Training large models or using a GPU.
- Scraping Letterboxd pages. Only official channels: CSV export and RSS feed.
- Writing back to Letterboxd or Trakt. The integration is read-only.
 
## 4. Glossary
 
| Term | Meaning |
| --- | --- |
| Addon | HTTP service that Stremio consumes following the addon protocol. |
| Manifest | JSON that describes the addon, its resources and catalogs. |
| Catalog | List of items (`meta preview`) shown on the Board, in Discover and in search. |
| Board | The Stremio home screen. |
| Meta preview | Short version of an item: id, type, name, poster. |
| IMDb ID | Identifier like `tt1234567`. The common key between Stremio, Trakt and TMDB. |
| Scrobble | Automatic record of what was watched, sent by the player to Trakt. |
| Candidate | Movie eligible for recommendation (not watched yet and with metadata). |
| Strategy | Algorithm that generates and scores candidates for a catalog. |
| Taste profile | Representation of the user's preferences derived from history and ratings. |
| Holdout | Part of the history hidden from the model during evaluation. |
| Collection | A themed list of movies (by director, studio, movement or hand-picked) shown as its own catalog. |
| Active collection | A collection I'm currently watching through. Active collections appear on the home screen. |
| Weighted rating | A rating adjusted by the number of votes, so movies with few votes don't rank above well-known classics (section 8.7). |
 
## 5. Architecture
 
### 5.1 Overview
 
A single Node.js process with two roles: serving the addon and running scheduled jobs. Plus a command-line script for offline evaluation.
 
```
                 ┌──────────────────────────────────────────┐
  Stremio  ───►  │  Node.js process (src/main.ts)           │
  (Board)        │                                          │
                 │  api/        GET /{config}/manifest.json │
                 │              GET /{config}/catalog/...   │
                 │              /configure, Trakt OAuth     │
                 │                                          │
                 │  jobs/       (scheduled with node-cron)  │
                 │              letterboxdRssSync           │
                 │              traktSync                   │
                 │              enrichMetadata              │
                 │              buildCollections            │
                 │              buildRecommendations        │
                 └──────┬───────────────────────┬───────────┘
                        │ reads / writes        │ uses
                 ┌──────▼──────────┐   ┌────────▼────────────┐
                 │ PostgreSQL      │   │ recommender/         │
                 │ + pgvector      │   │ pure functions,      │
                 └─────────────────┘   │ no I/O               │
                                       └────────▲────────────┘
                                                │ uses
                                       ┌────────┴────────────┐
                                       │ eval/ (npm run eval) │
                                       │ offline evaluation   │
                                       └─────────────────────┘
```
 
### 5.2 Principles
 
- **The catalog endpoint computes nothing.** It only reads recommendations already materialized in the database. Heavy computation runs in the jobs. This keeps responses fast and the catalog stable between home screen visits.
- **The recommendation engine is a pure library.** It takes data in and returns an ordered list. No database, no HTTP, no hidden clock. This makes everything testable with in-memory data and lets the offline evaluation reuse the same code.
- **External integrations live in their own modules** (`sources/trakt`, `sources/tmdb`, `sources/letterboxd`) and are passed to the jobs as dependencies, so tests can replace them with fakes.
- **All external input is validated at the boundary** with Zod (API responses, CSV, RSS, route parameters). Inside the system, types can be trusted.
- **Simplicity first.** One package, one process, few dependencies. Only split into more pieces when there is a concrete reason.
- **Collections are defined in a config file** (`config/collections.json`), versioned in git and validated with Zod at startup. No UI to create them in the first version.
 
### 5.3 Stack
 
| Layer | Choice | Reason |
| --- | --- | --- |
| Runtime | Node.js 24 LTS, TypeScript in `strict` mode, ESM | One language for everything; the Stremio ecosystem is JavaScript. |
| HTTP | Hono (with `@hono/node-server`) | Small, typed, simple API. The Stremio protocol is just JSON over HTTP, so we implement it by hand instead of using `stremio-addon-sdk`: easier to test, and it teaches the protocol. |
| Validation | Zod | Validate external data and derive types from it. |
| Database | PostgreSQL 16 + pgvector (Docker) | Relational for the domain, vector for the embeddings phase, in one place. |
| Data access | Prisma | Already familiar. For pgvector (phase 6), the column is `Unsupported("vector")` and similarity queries use raw SQL (`$queryRaw`), which is also good for learning. |
| Jobs | `node-cron` in the same process | No queue or extra infrastructure. |
| Tests | Vitest, MSW (HTTP mocking), Testcontainers for Node | Fast unit tests, API mocks at the network level, real Postgres in integration tests. |
| Parsing | `csv-parse`, `fast-xml-parser`, `fflate` (zip) | Suggestions. Discuss before adding. |
| Embeddings (phase 6) | Local model via Ollama | No per-call cost; final decision in an ADR. |
| Deploy | Docker container | See phase 8. |
 
## 6. External integrations
 
### 6.1 Stremio addon protocol
 
Stremio consumes the addon through HTTP GET requests. Every response is JSON and needs **open CORS** (`Access-Control-Allow-Origin: *`), because the Stremio web client makes requests from the browser.
 
**Per-user configuration in the URL.** Stremio has no concept of login for addons. Configuration is embedded in the first path segment: `https://host/{config}/manifest.json`. In HAL, `{config}` is an **opaque token** that identifies the user in the database. Never put Trakt tokens or personal data in the URL, because it can be shared or appear in logs.
 
**Routes to implement:**
 
| Route | Purpose |
| --- | --- |
| `GET /configure` | Configuration page: connect sources, generate the install URL. |
| `GET /{config}/manifest.json` | Addon manifest for that user. |
| `GET /{config}/catalog/movie/{catalogId}.json` | Catalog items. |
| `GET /{config}/catalog/movie/{catalogId}/{extra}.json` | Items with extra parameters, e.g. `skip=100`. |
 
**Manifest (example):**
 
```json
{
  "id": "dev.matheuspinheiro.hal",
  "version": "0.1.0",
  "name": "HAL",
  "description": "Personal movie curation based on your history.",
  "resources": ["catalog"],
  "types": ["movie"],
  "idPrefixes": ["tt"],
  "catalogs": [
    { "type": "movie", "id": "hal-for-you", "name": "For you", "extra": [{ "name": "skip" }] },
    { "type": "movie", "id": "hal-because-you-watched", "name": "Because you watched ..." },
    { "type": "movie", "id": "hal-col-godard", "name": "Godard: where to start (6/14)" }
  ],
  "behaviorHints": { "configurable": true }
}
```
 
Since items use IMDb IDs (`tt...`) and the addon does not declare the `meta` resource, Stremio fetches movie details (synopsis, cast, trailer) from Cinemeta, the official metadata addon, when the user opens an item. We don't need to implement the details page.
 
**Catalog response:**
 
```json
{
  "metas": [
    {
      "id": "tt0075314",
      "type": "movie",
      "name": "Taxi Driver",
      "poster": "https://image.tmdb.org/t/p/w342/....jpg",
      "releaseInfo": "1976",
      "description": "Because you rated Martin Scorsese movies highly."
    }
  ]
}
```
 
Use the `description` field to explain the recommendation (requirement FR-09).
 
**References:** the `stremio-addon-sdk` docs on GitHub (`docs/api` folder) and the guide at `stremio.github.io/stremio-addon-guide`. Confirm the fields in the current documentation before implementing.
 
### 6.2 Trakt
 
Source of watch history and ratings. Stremio has an official Trakt integration (scrobbling), so what I watch on Stremio ends up there.
 
- Authentication: OAuth 2.0. For personal use, the **device flow** is the simplest (the user types a code at trakt.tv/activate). Store `access_token`, `refresh_token` and expiry; refresh before it expires.
- Required headers: `trakt-api-version: 2`, `trakt-api-key: {client_id}`, `Authorization: Bearer {token}`.
- Endpoints used:
  - `GET /sync/history/movies`: history with watch dates (paginated).
  - `GET /sync/ratings/movies`: ratings from 1 to 10.
  - `GET /sync/watchlist/movies`: watchlist (weak positive signal and a source of candidates).
  - `GET /sync/last_activities`: enables incremental sync (only fetch what changed).
- Respect pagination (`X-Pagination-*`) and rate limits (429 response with `Retry-After`).
 
### 6.3 TMDB
 
Source of metadata and candidates.
 
- Authentication: API v4 read access token in the `Authorization: Bearer` header.
- Endpoints used:
  - `GET /find/{imdb_id}?external_source=imdb_id`: convert an IMDb ID to a TMDB ID.
  - `GET /movie/{id}?append_to_response=credits,keywords,external_ids`: full metadata in one call.
  - `GET /movie/{id}/recommendations` and `/similar`: candidate sources.
  - `GET /discover/movie`: candidates by genre, decade, director, minimum rating.
  - `GET /search/movie?query={name}&primary_release_year={year}`: matching Letterboxd CSV rows (section 6.4). `primary_release_year`, not `year`: `year` matches any release date, re-releases included, while Letterboxd's year is TMDB's primary release year.
  - `GET /movie/{id}/external_ids`: the IMDb ID of a film matched by search, so the import can create its `movies` row before enrichment.
  - `GET /person/{id}/movie_credits`: a person's filmography, for director collections (filter `crew` by `job = "Director"`).
  - `GET /discover/movie?with_companies={id}` and `?with_keywords={id}`: studio and keyword collections (paginated).
  - `GET /search/person`, `/search/company`, `/search/keyword`: to find the TMDB IDs used in `config/collections.json`.
  - Images: `https://image.tmdb.org/t/p/{size}{poster_path}`.
- Cache aggressively: movie metadata rarely changes. Revalidate after 30 days.
- Respect rate limits and the terms of use, including TMDB attribution on the configuration page.
 
### 6.4 Letterboxd
 
**Main source of ratings.** It's where I log and rate what I watch, so it's the richest taste signal. Trakt is still useful because it automatically receives what I watch on Stremio, even when I don't log it on Letterboxd.
 
**There is no public API.** The official Letterboxd API is only available on request (by email, describing the use case), with no guarantee of approval. Scraping HTML pages is out of scope: it goes against the spirit of the terms of use and is fragile (there is bot protection). So the integration uses two official, public channels:
 
**Channel 1: CSV export (full load).**
- Generated by the user in Settings > Data > Export your data. It comes as a `.zip` with several CSV files.
- Files read (confirmed with a real export in December 2026):
 
  | File | Columns | Meaning |
  | --- | --- | --- |
  | `diary.csv` | Date, Name, Year, Letterboxd URI, Rating, Rewatch, Tags, Watched Date | One row per viewing. `Rating` is the rating given at that viewing. `Rewatch` is `Yes` or empty. |
  | `ratings.csv` | Date, Name, Year, Letterboxd URI, Rating | Current rating per film. |
  | `watched.csv` | Date, Name, Year, Letterboxd URI | Films marked as watched, with or without a diary entry. |
  | `watchlist.csv` | Date, Name, Year, Letterboxd URI | Watchlist. |
  | `likes/films.csv` | Date, Name, Year, Letterboxd URI | Liked films. |
 
- Files ignored: `reviews.csv` (every row is also in `diary.csv`), `comments.csv`, `likes/lists.csv`, `likes/reviews.csv` and the `deleted/` and `orphaned/` folders. **`profile.csv` contains personal data (name, email) and is never read.**
- Dates are ISO (`YYYY-MM-DD`). Ratings go from 0.5 to 5 in half steps.
- **Two kinds of `Letterboxd URI`.** All URIs are short links (`https://boxd.it/...`). In `ratings`, `watched`, `watchlist` and `likes/films` the link points to the **film**, and the same film has the same URI in all of them. In `diary` (and `reviews`) the link points to the **diary entry**: each viewing has its own URI, even for the same film. So the film URI is the key for matching (`letterboxd_film_matches`), and the entry URI identifies a viewing (`source_ref`). A diary row finds its film URI by name + year in the film-level files of the same export.
- **Diary first, `watched.csv` second.** Every film with a diary entry also appears in `watched.csv`. The diary entry is the more precise record of that viewing (it has the watched date), so `watched.csv` only creates `watched` events for films with no diary entry.
- **The CSVs have no IMDb or TMDB ID**, only name, year and a Letterboxd link. Each movie must be matched through TMDB `GET /search/movie` and then mapped to its IMDb ID. This matching is a real data quality problem (translated titles, remakes with the same name, years off by one) and must be handled carefully (FR-13).
- Used for the initial load and whenever I want to reprocess everything.
 
**Channel 2: RSS feed (incremental).**
- Public URL: `https://letterboxd.com/{username}/rss/`. Only works if the profile is public.
- Each item includes, in custom namespaces, the title, year, watch date, rating, rewatch flag and the **movie's TMDB ID**. With the TMDB ID, matching is exact. Confirm the element names (`letterboxd:*`, `tmdb:movieId`) with a real feed and save it as a fixture.
- Limitation: the feed only contains the most recent entries. It keeps the history up to date between exports; it is not for the initial load. The job must run often enough not to miss entries.
- Use conditional requests (`ETag` / `If-Modified-Since`) to avoid downloading the whole feed for nothing.
 
**Scale conversion.** Letterboxd uses half stars from 0.5 to 5. Multiplying by 2 gives exactly Trakt's 1 to 10 scale, with no loss.
 
**Like (heart).** A positive signal independent of the rating. Store it as its own event and decide its weight in phase 4.
 
## 7. Data model
 
```
users
  id                uuid pk
  addon_token       text unique      -- the {config} in the URL, random, 32+ bytes
  created_at        timestamptz
 
trakt_credentials                    -- optional per user
  user_id           uuid pk fk users
  access_token      text             -- encrypted at rest
  refresh_token     text             -- encrypted at rest
  expires_at        timestamptz
  last_synced_at    timestamptz null
 
letterboxd_accounts                  -- optional per user
  user_id           uuid pk fk users
  username          text
  rss_etag          text null
  rss_last_modified text null
  last_rss_sync_at  timestamptz null
  last_import_at    timestamptz null
 
letterboxd_film_matches              -- cache of Letterboxd film -> movie matching
  letterboxd_uri    text pk          -- film link (not diary entry link); unique per film, even with no year
  name              text
  year              int null
  imdb_id           text null fk movies
  status            text             -- matched | ambiguous | not_found | manual
  candidates        jsonb null       -- TMDB options when ambiguous
 
movies
  imdb_id           text pk          -- tt...
  tmdb_id           int unique
  title             text
  original_title    text
  year              int null
  runtime_min       int null
  overview          text null
  poster_path       text null
  original_language text null
  vote_average      numeric null
  vote_count        int null
  popularity        numeric null
  metadata_fetched_at timestamptz null  -- null until enrichment (FR-05); the import creates the row with only ids, titles and year
  embedding         vector(N) null   -- phase 6
 
movie_genres      (imdb_id, genre)
movie_keywords    (imdb_id, keyword)
movie_people      (imdb_id, person_tmdb_id, name, role)   -- role: director, writer, cast (top 5)
 
user_movie_events
  id                bigserial pk
  user_id           uuid fk
  imdb_id           text fk movies
  kind              text             -- watched | rated | watchlisted | liked
  rating            int null         -- 1..10, only when kind = rated
  is_rewatch        bool default false
  occurred_at       timestamptz
  source            text             -- trakt | letterboxd_csv | letterboxd_rss
  source_ref        text             -- never null; see "source_ref rules" below
  unique (user_id, source, source_ref)
 
recommendations
  user_id           uuid fk
  catalog_id        text
  position          int              -- starts at 0
  imdb_id           text fk movies
  score             double precision
  reason            text
  strategy          text             -- strategy name and version
  generated_at      timestamptz
  pk (user_id, catalog_id, position)
 
recommendation_feedback       -- phase 7
  user_id, imdb_id, kind (shown | ignored | watched_after_shown), occurred_at
```
 
Design notes:
- `user_movie_events` is an event log, not state. The "current taste" is derived from it. This allows reprocessing with another strategy and evaluating with a time-based split.
- Exception: `letterboxd_csv` events are a snapshot of the latest export, not a log. The export is a full copy of the account with no record of removals, so each import replaces them (FR-13 AC6). The `source_ref` unique constraint still guards against duplicates within an import.
- The same movie can arrive from several sources (watched on Stremio, scrobbled to Trakt and logged on Letterboxd). The log keeps everything; unification happens on read (FR-15), not on write.
- `recommendations` is materialized: the job replaces a catalog's whole set in one transaction.
- `letterboxd_film_matches` is keyed by the Letterboxd film URI, not by name + year, because the year can be missing and two films can share a name and year. Diary rows link to the diary entry, not the film, so they get their film URI by name + year from the film-level files of the same export (section 6.4).
 
**`source_ref` rules.** `source_ref` is required. Idempotency depends on the unique constraint, and Postgres treats nulls as distinct, so a null `source_ref` would allow duplicates. When the source has no id, the job builds a deterministic one:
 
| Source | Event | `source_ref` |
| --- | --- | --- |
| `trakt` | watched (history) | `history:{traktHistoryId}` |
| `trakt` | rated | `rated:{imdbId}` (one current rating per movie; a new rating updates the row) |
| `trakt` | watchlisted | `watchlisted:{imdbId}` |
| `letterboxd_rss` | watched / rated / liked | `{itemGuid}:{kind}` (one item can produce several events) |
| `letterboxd_csv` | rated (`ratings.csv`), watched (`watched.csv`), watchlisted, liked | `{kind}:{filmUri}` (the film URI is known before TMDB matching, and stays the same if a film is matched again to another IMDb ID) |
| `letterboxd_csv` | watched (diary entry) | `diary:{entryUri}` (the entry URI is unique per viewing and stays the same across exports) |
| `letterboxd_csv` | rated (diary entry with a rating) | `diary:{entryUri}:rated` (the rating given at that viewing, dated on the watched date) |
- Collections reuse the `recommendations` table: each collection is a catalog with `catalog_id = hal-col-{collectionId}`, and `strategy` records the ordering used (e.g. `collection:weighted-rating@1`). There is no separate collections table, because the definitions live in the config file. The `reason` column holds the short text shown in `description` (e.g. "Weighted rating 8.1 from 12,400 votes").
 
## 8. Recommendation engine
 
### 8.1 Pipeline
 
Every strategy follows the same steps:
 
1. **Candidate generation.** Build a broad set (hundreds) of possible movies: TMDB recommendations for highly rated movies, discover by strong directors and genres, watchlist.
2. **Filtering.** Remove already watched movies, movies without a poster or metadata, and movies below a minimum vote count.
3. **Scoring.** Give each candidate a score.
4. **Re-ranking.** Adjust the final list for diversity (don't show 10 movies by the same director).
5. **Explanation.** Generate the main reason for each recommendation.
 
### 8.2 Contract
 
```ts
export interface RecommendationStrategy {
  readonly name: string; // e.g. "content-based@1"
  recommend(context: RecommendationContext, limit: number): ScoredMovie[];
}
 
export interface RecommendationContext {
  history: readonly UserMovieEvent[]; // only events up to asOf
  candidates: readonly Movie[];
  asOf: Date;
}
 
export interface ScoredMovie {
  imdbId: string;
  score: number;
  reason: string;
}
```
 
`asOf` is required: a strategy must never see events after it. This is what keeps the offline evaluation honest.
 
### 8.3 Planned strategies
 
| Id | Phase | Idea |
| --- | --- | --- |
| `popularity@1` | 4 | Baseline: candidates sorted by TMDB popularity/rating. Used as a yardstick. |
| `random@1` | 4 | Random baseline with a fixed seed. Every serious strategy must beat it. |
| `content-based@1` | 4 | Taste profile weighted by attributes (director, genre, keyword, decade, language). Score = similarity between the profile and the candidate's attributes. |
| `embedding@1` | 6 | An embedding per movie (synopsis + metadata). Profile = weighted average of the embeddings of highly rated movies. Score = cosine similarity. |
| `hybrid@1` | 6 | Weighted combination of the previous ones, with weights chosen by the evaluation. |
| `collaborative@1` | optional | Matrix factorization trained on MovieLens, with the user projected into the latent space. |
 
### 8.4 Taste profile (content-based)
 
Points to decide during implementation (good exercises for `pair` mode):
- **Weight of each event.** A 9 to 10 rating is strongly positive, 1 to 4 is negative, watched without a rating is slightly positive. Which function turns a rating into a weight?
- **Normalization.** A genre that appears in almost every movie (Drama) shouldn't dominate. TF-IDF is a classic answer.
- **Time decay.** Do movies watched 5 years ago say less about current taste? Configurable half-life.
- **Cold start.** With fewer than N events, fall back to `popularity@1` and say so in the catalog.
 
### 8.5 Diversity
 
Use **MMR (Maximal Marginal Relevance)**: at each position, pick the candidate that maximizes `λ · relevance − (1 − λ) · max similarity to already picked items`. `λ` is configurable and must be evaluated (see section 9).
 
### 8.6 Catalogs
 
| Catalog | Rule |
| --- | --- |
| `hal-for-you` | Best strategy according to the evaluation, with MMR. Up to 100 items. |
| `hal-because-you-watched` | Anchored on the highest rated movie of the last 30 days. The catalog name includes its title. Up to 30 items. |
| `hal-directors` | Unwatched movies by the 5 directors with the highest weight in the profile. Phase 5. |
| `hal-hidden-gems` | High rating and low popularity. Phase 5. |
 
The dynamic name ("Because you watched Taxi Driver") requires building the manifest from the user's state. Check in the documentation how often Stremio reloads the manifest before relying on this.
 
### 8.7 Collections
 
Collections are themed catalogs for marathons. They don't use the recommendation engine: membership comes from TMDB, and the order comes from a weighted rating.
 
**Definition.** Each collection is an entry in `config/collections.json`:
 
```json
{
  "collections": [
    {
      "id": "godard",
      "name": "Godard: where to start",
      "active": true,
      "source": { "type": "person", "tmdbId": 3776, "job": "Director" },
      "filters": { "excludeShorts": true, "minVoteCount": 20 },
      "watched": "hide"
    },
    {
      "id": "nouvelle-vague",
      "name": "Nouvelle Vague",
      "active": true,
      "source": { "type": "people", "tmdbIds": [3776, 1650, 6014], "job": "Director" },
      "filters": { "originCountry": "FR", "yearFrom": 1958, "yearTo": 1970, "excludeShorts": true }
    },
    {
      "id": "ghibli",
      "name": "Studio Ghibli",
      "active": false,
      "source": { "type": "company", "tmdbId": 10342 }
    },
    {
      "id": "my-picks",
      "name": "Hand-picked",
      "active": false,
      "source": { "type": "manual", "imdbIds": ["tt0053472", "tt0054389"] }
    }
  ]
}
```
 
The TMDB IDs above are illustrative. Look them up with the TMDB search endpoints before using them.
 
**Source types:**
 
| Type | Membership |
| --- | --- |
| `person` | Movies where the person has the given `job` (default `Director`). |
| `people` | Union of several `person` sources. Useful for movements defined by a group of directors. |
| `company` | Movies produced by the company. |
| `keyword` | Movies tagged with a TMDB keyword. Coverage varies, so combine it with filters and check the result. |
| `manual` | A fixed list of IMDb IDs, in any order. |
 
**Filters (all optional):** `yearFrom`, `yearTo`, `originCountry`, `minVoteCount`, `excludeShorts` (runtime under 40 minutes), `excludeImdbIds` (to remove wrong matches by hand), `includeImdbIds` (to add movies the source missed).
 
**Ordering: most acclaimed first.** Raw average ratings are misleading: a movie with 5 votes and an average of 9.0 would rank above a classic with 20,000 votes and an 8.2. Use a weighted (Bayesian) rating, the same idea behind IMDb's Top 250:
 
```
WR = (v / (v + m)) · R + (m / (v + m)) · C
 
R = the movie's average rating (TMDB vote_average)
v = the movie's number of votes (TMDB vote_count)
C = the average rating across the collection
m = the median vote count across the collection
```
 
Using the collection's own median for `m` (instead of a fixed number) keeps the formula fair for less-known directors, whose movies all have few votes. Movies with no votes go to the end. Ties break by `v`, then by release year (oldest first).
 
**Watched movies.** `watched: "hide"` (default) removes watched movies from the catalog, so the first item is always the next one to watch. `watched: "end"` keeps them at the end of the list. "Watched" means any `watched` event in the unified history (FR-15).
 
**Progress.** The catalog name shows progress, e.g. "Godard: where to start (6/14)", where 14 is the collection size after filters. Because this makes the manifest dynamic, check how often Stremio reloads it (open decision 5). If the name doesn't refresh reliably, show the progress in the `description` of the first item instead.
 
**Home screen.** Only collections with `active: true` are included in the manifest, after the recommendation catalogs and in the order they appear in the config file. To keep the home screen readable, aim for 2 or 3 active collections at a time; the system logs a warning above `maxActiveCollections` (default 5).
 
## 9. Offline evaluation
 
The goal is to answer "is strategy B better than A?" with numbers.
 
### 9.1 Method
 
- **Time-based split (leave-last-N-out).** Sort the history by date. The last N highly rated movies (rating 7 or higher, N = 20 by default) are the holdout. The model only receives events before the first holdout item (`asOf`).
- **Hit** = a holdout movie appears in the recommended top K.
- Run all strategies on the same split and the same candidate set.
- Repeat with splits at different dates (sliding window) so conclusions don't depend on a single point.
 
### 9.2 Metrics
 
| Metric | What it measures |
| --- | --- |
| Precision@K | Fraction of the top K that is in the holdout. |
| Recall@K | Fraction of the holdout that appeared in the top K. |
| nDCG@K | Like Recall, but rewards hits in the first positions. |
| Catalog coverage | How many distinct movies the strategy ever recommends. Detects strategies that only recommend blockbusters. |
| Intra-list diversity | Average dissimilarity between pairs in the top K. |
| Novelty | Average inverse popularity of the top K. |
 
K = 10, 20 and 50.
 
### 9.3 Output
 
The `npm run eval` script produces a Markdown table (strategy × metric) and a CSV in `eval/results/{date}.csv`, to track progress between versions.
 
### 9.4 Known limitation
 
The holdout only contains movies I actually watched. A great movie I never watched counts as a miss. Offline evaluation measures something close to real quality, not real quality itself. Phase 7 (feedback) complements it.
 
## 10. Functional requirements
 
Each requirement has acceptance criteria in Given/When/Then format. Each criterion becomes at least one test.
 
### FR-00: Project foundation
The project has the tooling to build every later feature with tests from the start. Each test type from section 13 has one small, real example.
- **AC1.** `npm run check` runs typecheck, lint, unit tests and integration tests, and exits with a non-zero code if any of them fails.
- **AC2.** Given a missing or invalid required environment variable, when the app starts, then it refuses to start and the error names the variable.
- **AC3.** A unit test uses a fixed `Clock` and gives the same result on every run.
- **AC4.** An HTTP contract test uses MSW with a fixture from `test/fixtures`. A request without a matching handler fails the test, so no real network call can happen.
- **AC5.** An integration test runs against Postgres + pgvector started by Testcontainers, with the schema from the Prisma migrations, and checks that the `vector` extension is installed.
- **AC6.** Given the database check succeeds, when `GET /health`, then it returns 200. Given the check fails, then it returns 503. The test calls the route with `app.request()` and a fake database check.
- **AC7.** GitHub Actions runs `npm run check` on every push and pull request to `master`.
 
### FR-01: Manifest
The addon returns the manifest for a valid user.
- **AC1.** Given a valid `addon_token`, when `GET /{token}/manifest.json`, then it returns 200 with JSON containing `id`, `version`, `name`, `resources = ["catalog"]`, `types = ["movie"]` and the active catalogs.
- **AC2.** Given an unknown token, when `GET /{token}/manifest.json`, then it returns 404.
- **AC3.** Every response includes `Access-Control-Allow-Origin: *`.
 
### FR-02: Catalog
The addon returns the materialized items of a catalog.
- **AC1.** Given a user with recommendations for `hal-for-you`, when `GET /{token}/catalog/movie/hal-for-you.json`, then it returns `metas` ordered by `position`, each with `id`, `type`, `name` and `poster`.
- **AC2.** Positions start at 0. Given `skip=20` in the extra segment, then items start at position 20 (the 21st item).
- **AC3.** Given an unknown `catalogId`, then it returns 200 with empty `metas`. (Confirm the expected behavior in the Stremio documentation.)
- **AC4.** Given a user with no generated recommendations, then it returns empty `metas`, without an error.
- **AC5.** p95 latency is below 200 ms with a local database.
 
### FR-03: Configuration and source connection
- **AC1.** When I open `/configure`, then I can connect Trakt and enter my Letterboxd username. At least one of the two sources is required.
- **AC2.** Given I completed the Trakt device flow, then the credentials are stored encrypted.
- **AC3.** Given I entered a Letterboxd username, then the system checks that the RSS feed exists and is public before saving, and shows a clear error if it isn't.
- **AC4.** Given I configured at least one source, then the page shows the install URL `https://host/{token}/manifest.json` and a `stremio://` link.
- **AC5.** The `addon_token` has at least 32 bytes of entropy and cannot be derived from the Trakt or Letterboxd user.
- **AC6.** The configuration page allows uploading the Letterboxd export `.zip` (FR-13).
 
### FR-04: Trakt history sync
- **AC1.** Given a connected user, when the `traktSync` job runs, then history, ratings and watchlist are stored in `user_movie_events`.
- **AC2.** Given the job runs twice with no changes on Trakt, then no duplicate events are created (idempotency).
- **AC3.** Given `last_activities` hasn't changed since `last_synced_at`, then the job doesn't fetch the full history.
- **AC4.** Given an expired token, then the job refreshes it with the `refresh_token` before calling the API.
- **AC5.** Given a 429 response, then the job waits for `Retry-After` and tries again, up to a retry limit.
 
### FR-05: Metadata enrichment
- **AC1.** Given an IMDb ID without metadata (`metadata_fetched_at` is null), when the `enrichMetadata` job runs, then the movie is stored with genres, keywords, director, writers and the top 5 cast members.
- **AC2.** Given a movie with `metadata_fetched_at` less than 30 days ago, then it isn't fetched again.
- **AC3.** Given an IMDb ID that TMDB can't find, then this is logged and the movie is ignored in recommendations, without crashing the job.
 
### FR-06: Candidate generation
- **AC1.** Given a profile with highly rated movies, then the candidates include TMDB recommendations for those movies.
- **AC2.** No candidate is a movie the user has already watched.
- **AC3.** Candidates with fewer than `minVoteCount` votes (configurable) or without a poster are discarded.
 
### FR-07: Strategies and baselines
- **AC1.** Every strategy implements `RecommendationStrategy` and is registered by name.
- **AC2.** Given the same context, the same strategy always returns the same result (determinism; randomness only with a seed).
- **AC3.** No strategy reads events after `asOf`. A test injects a future event and checks that the result doesn't change.
 
### FR-08: Diversity
- **AC1.** With `λ = 1`, the order is the pure score order.
- **AC2.** With `λ < 1` and candidates by the same director at the top, then the top 10 has at most `maxPerDirector` movies by the same director.
 
### FR-09: Explanation
- **AC1.** Every recommendation has a non-empty `reason`, generated from the attribute that contributed most to the score.
- **AC2.** The `reason` appears in the meta preview's `description` field.
 
### FR-10: Materialization
- **AC1.** When the `buildRecommendations` job runs, then a catalog's set is replaced in a single transaction.
- **AC2.** Given generation fails halfway, then the previous set stays intact.
 
### FR-11: Offline evaluation
- **AC1.** Given a user with at least 50 rated events, when I run `npm run eval -- --user {id}`, then I get the metrics table from section 9.2 for all registered strategies.
- **AC2.** Metrics are computed by pure functions with unit tests on examples calculated by hand.
 
### FR-12: Cold start
- **AC1.** Given fewer than `coldStartThreshold` events, then `hal-for-you` uses `popularity@1` and the `reason` says the curation will improve as the history grows.
 
### FR-13: Letterboxd export import
- **AC1.** Given a valid export `.zip`, when I import it, then diary, ratings, watched, watchlist and likes become events with `source = letterboxd_csv`.
- **AC2.** Ratings from 0.5 to 5 are converted to 1 to 10 by multiplying by 2.
- **AC3.** Each film is searched on TMDB by name with `primary_release_year`. A result is *plausible* when its normalized title (case, accents and punctuation ignored) equals the TMDB title or original title, and its primary release year equals the searched year. Plausible results are collected year by year (exact year, then year − 1, then year + 1), because Letterboxd sometimes uses the festival year while TMDB uses the release year. As soon as one plausible result is the only one, or has at least 10× the votes of the next (0 votes counts as 1), it becomes `matched`. If no year gives a clear winner, the film is `ambiguous` with the plausible results as candidates, sorted by votes. If no year gives a plausible result, the film is `ambiguous` with the results seen as candidates, or `not_found` when TMDB returned nothing. A film with no year is searched once, without a year.
- **AC4.** The match result is stored in `letterboxd_film_matches`. Re-importing doesn't call TMDB again for films already resolved (same Letterboxd URI).
- **AC5.** At the end, the import shows a report: total rows, matched, ambiguous and not found, listing the last two groups. Nothing is silently discarded.
- **AC6.** Re-importing replaces the user's `letterboxd_csv` events with those from the new export, in a single transaction. Importing the same file twice gives the same events. A changed rating replaces the old one, and items removed on Letterboxd disappear. Events from other sources are not touched. Events of films that aren't matched are not saved; they appear in the report (AC5) and are saved by a later import once the film is resolved.
- **AC7.** A file with unexpected columns fails with a message naming the file and the column, without importing anything halfway.
- **AC8.** Given a diary entry with a rating, then it becomes a `watched` event and a `rated` event, both dated on the watched date, with `is_rewatch` from the `Rewatch` column. This keeps the rating history for the time-based evaluation; `ratings.csv` still provides the current rating.
- **AC9.** Given a diary row whose name + year is not in any film-level file of the same export, then it appears in the report as not found.
 
### FR-14: Letterboxd RSS sync
- **AC1.** Given a user with Letterboxd configured, when the `letterboxdRssSync` job runs, then each feed entry becomes `watched` events (plus `rated`/`liked` when present) with `source = letterboxd_rss`.
- **AC2.** The movie is resolved by the TMDB ID in the item, without a name search.
- **AC3.** Entries already processed are skipped, using the item GUID as `source_ref`.
- **AC4.** Given the server answers 304 to a conditional request, then the job ends without processing anything.
- **AC5.** Items that are not diary entries (e.g. lists) are ignored.
- **AC6.** Given an unreachable feed (private profile or unknown user), then the job logs the error and doesn't delete previous data.
 
### FR-15: Source unification
The recommendation engine receives a single view of the history, not the raw events from each source.
- **AC1.** Given the same movie watched on Trakt and logged on Letterboxd up to 2 days apart, then it counts as a single viewing.
- **AC2.** Given different ratings for the same movie from different sources, then the most recent one wins. On a date tie, Letterboxd wins.
- **AC3.** Rewatches are separate viewings and reinforce the taste signal (weight decided in phase 4).
- **AC4.** Unification is a pure function with unit tests covering each rule above.
 
### FR-16: Collection definitions
- **AC1.** Given a valid `config/collections.json`, when the app starts, then every collection is loaded and available to the jobs.
- **AC2.** Given an invalid file (unknown source type, duplicate `id`, missing required field), then the app refuses to start and the error names the collection and the field.
- **AC3.** Given more active collections than `maxActiveCollections`, then the app logs a warning but still starts.
 
### FR-17: Collection membership
- **AC1.** Given a `person` source, when the `buildCollections` job runs, then the collection contains the person's movies for the given `job`, and no movies where the person had another role.
- **AC2.** Given a `people` source, then the collection is the union of each person's movies, without duplicates.
- **AC3.** Given a `company` or `keyword` source, then the collection contains all pages of the TMDB discover results.
- **AC4.** Given `filters`, then movies outside the year range, the country, the vote minimum or under 40 minutes (with `excludeShorts`) are removed; `excludeImdbIds` are removed and `includeImdbIds` are added.
- **AC5.** Movies without an IMDb ID or without a poster are left out and logged.
- **AC6.** Membership is cached and refreshed at most once a week, so new releases eventually appear without calling TMDB on every run.
 
### FR-18: Weighted rating order
- **AC1.** Movies are ordered by the weighted rating in section 8.7, highest first.
- **AC2.** Given a collection whose average rating `C` is below 8.2, with one movie that has 5 votes and an average of 9.0 and another with 20,000 votes and an average of 8.2, then the second one ranks higher. Calculate the expected values by hand for the test. (The condition on `C` matters: with very few votes, a movie's weighted rating is close to `C`, so in a collection where `C` is above 8.2 the result can flip. Understanding why is part of the exercise.)
- **AC3.** Movies with no votes come last. Ties break by vote count, then by release year.
- **AC4.** The weighted rating is a pure function with unit tests, including a collection where every movie has few votes.
 
### FR-19: Collection catalogs on the home screen
- **AC1.** Given active collections, then the manifest includes one catalog per active collection, with id `hal-col-{collectionId}`, after the recommendation catalogs and in config order.
- **AC2.** Inactive collections don't appear in the manifest.
- **AC3.** Given `watched: "hide"`, then watched movies don't appear in the catalog; given `watched: "end"`, they appear after all unwatched movies, in the same weighted order.
- **AC4.** The catalog name includes the progress as `(watched/total)`.
- **AC5.** Given I log a movie on Letterboxd, then after the next RSS sync and `buildCollections` run, the movie is hidden (or moved) and the progress count goes up.
- **AC6.** Each item's `description` shows why it is in that position (e.g. "Weighted rating 8.1 from 12,400 votes").
 
## 11. Non-functional requirements
 
| Id | Requirement |
| --- | --- |
| NFR-01 | Catalog and manifest endpoints with p95 below 200 ms (reading materialized data). |
| NFR-02 | Trakt tokens encrypted at rest (AES-256-GCM with `node:crypto` and a key from an environment variable). |
| NFR-03 | No secrets in the repository. A `.env` file outside git in dev (with a versioned `.env.example`), environment variables in production. Configuration validated with Zod at startup. |
| NFR-04 | Structured logs. Never log tokens or the full `addon_token`. |
| NFR-05 | HTTP clients with timeouts, retries with exponential backoff, and 429 handling. |
| NFR-06 | Idempotent jobs: running twice produces the same state. |
| NFR-07 | No bare `new Date()` in logic: the current time is passed as a parameter or through an injected `Clock`, for deterministic tests. |
| NFR-08 | Health check at `/health`, covering the database. |
 
## 12. Repository structure
 
A single package. Tests live next to the code (`*.test.ts`); integration tests use the `*.int.test.ts` suffix.
 
```
curadoria-filmes/
├── CLAUDE.md
├── SPEC.md
├── docs/adr/                     # architecture decisions (0001-*.md)
├── config/collections.json       # collection definitions
├── prisma/schema.prisma
├── src/
│   ├── main.ts                   # starts the server and schedules the jobs
│   ├── config.ts                 # environment variables validated with Zod
│   ├── domain/                   # domain types, no dependencies
│   ├── recommender/              # strategies, profile, MMR, unification (pure)
│   ├── collections/              # config loading, membership, weighted rating
│   ├── sources/
│   │   ├── letterboxd/           # CSV, RSS, TMDB matching
│   │   ├── trakt/
│   │   └── tmdb/
│   ├── jobs/                     # sync, enrichment, recommendation building
│   ├── api/                      # addon routes, /configure, OAuth
│   ├── db/                       # Prisma client and repositories
│   └── eval/                     # offline evaluation and metrics
├── test/
│   ├── fixtures/                 # recorded responses from Trakt, TMDB and Letterboxd (RSS and CSV)
│   └── setup/                    # MSW, Testcontainers
├── eval/results/
├── docker-compose.yml            # postgres + pgvector
├── .env.example
└── package.json
```
 
## 13. Testing strategy
 
| Type | Where | Tools | Notes |
| --- | --- | --- | --- |
| Unit | `recommender/`, `collections/`, `domain/`, `eval/`, parsers | Vitest | Most of the tests. In-memory data, fast. |
| HTTP contract | `sources/` | Vitest + MSW + fixtures | Record real responses once, anonymize them, commit them to `test/fixtures`. Test pagination, 429, 401, 404 and 304 (RSS). For the CSV, a small anonymized sample `.zip`. |
| Integration | `db/`, `jobs/` | Vitest + Testcontainers (Postgres + pgvector) | Real database, schema from Prisma migrations. Files named `*.int.test.ts`. |
| API | `api/` | Vitest + Hono's `app.request()` | Calls routes without starting a server. Checks JSON, status, CORS. Manifest snapshot. |
| Property (optional) | MMR, metrics | fast-check | E.g. Recall@K never decreases when K increases. |
 
Rules:
- No automated test calls a real API.
- Every acceptance criterion has at least one test. Test names describe the behavior first, so they make sense without reading this spec. The requirement ID goes at the end as a tag: `describe("catalog (FR-02)")` with `it("starts at the given position when skip is set [AC2]")`. Tests that don't map to a criterion have no tag.
- Never renumber acceptance criteria, because tests point to them. If a criterion is removed, mark it as removed and keep its number.
- Evaluation metrics are tested with examples calculated by hand (e.g. an nDCG@3 computed on paper).
 
## 14. Phases
 
Each phase ends with something working end to end. The agent should present the listed concepts at the start of each phase.
 
### Phase 0: Foundation (FR-00)
- `package.json`, strict `tsconfig`, Vitest, ESLint, `docker-compose` with Postgres + pgvector, Prisma, CI on GitHub Actions running typecheck, lint and tests.
- **Concepts:** strict TypeScript, configuration validation with Zod, MSW, Testcontainers, simple dependency injection with functions, the `Clock`.
- **Done when:** `npm run check` passes in CI and every acceptance criterion of FR-00 has a test.
 
### Phase 1: Hello, Stremio (FR-01, part of FR-02)
- Manifest and one catalog with 5 movies hardcoded, no database and no user.
- Install it in my local Stremio and see the catalog on the home screen.
- **Concepts:** addon protocol, meta preview, CORS, how Stremio resolves metadata through Cinemeta.
- **Done when:** the catalog shows up in my Stremio.
 
### Phase 2: Real data (FR-03, FR-05, FR-13, FR-14, FR-15, FR-04)
Suggested order: Letterboxd first (it's the source with the most ratings and needs no OAuth), then Trakt.
- 2a. Letterboxd CSV import with TMDB matching and a report. Until the configure page exists (FR-03), the import runs as a dev command, `npm run import:letterboxd -- <path-to-zip>`, into a single local user created on the first run. The configure page upload (FR-03 AC6) reuses the same import code.
- 2b. Letterboxd RSS sync.
- 2c. Metadata enrichment through TMDB.
- 2d. Trakt device flow and incremental sync.
- 2e. Source unification.
- **Concepts:** robust CSV and namespaced XML parsing, entity resolution (matching records without a shared key), HTTP conditional requests, OAuth device flow, refresh tokens, incremental sync, idempotency, rate limiting, retry with backoff, event log versus state.
- **Done when:** my full Letterboxd and Trakt history is in the database, unified and with metadata, and I have reviewed the report of unmatched movies.
 
### Phase 3: Collections (FR-16, FR-17, FR-18, FR-19)
- Config file with Zod validation, membership from TMDB, weighted rating order, watched filtering, progress in the catalog name.
- Start with one collection (e.g. Godard), then add the others.
- **Concepts:** configuration as code, Bayesian averages and why raw averages mislead with small samples, pagination through TMDB discover, caching with a refresh window, dynamic manifests.
- **Done when:** my active collections show on the Stremio home screen in acclaimed order, and logging a movie on Letterboxd updates them.
 
### Phase 4: First curation (FR-06, FR-07, FR-09, FR-10, FR-12)
- Candidate generation, baselines, `content-based@1`, materialization, the `hal-for-you` catalog with real data.
- **Concepts:** recommendation pipeline (candidates, filtering, ranking), content-based filtering, TF-IDF, time decay, cold start, explainability.
- **Done when:** the home screen shows my recommendations, with reasons.
 
### Phase 5: Measure (FR-11) and diversify (FR-08)
- Evaluation script, metrics, comparison against baselines, MMR, extra catalogs.
- **Concepts:** offline evaluation, data leakage, time-based split, Precision/Recall/nDCG, the relevance versus diversity trade-off.
- **Done when:** `content-based@1` beats `popularity@1` and `random@1` on nDCG@20, or I understand why it doesn't.
 
### Phase 6: Embeddings
- Generate movie embeddings, store them in pgvector, `embedding@1`, `hybrid@1`, compare in the evaluation.
- **Concepts:** text embeddings, cosine similarity, vector indexes (HNSW), choosing and running a local model, combining signals.
- **Done when:** there is an ADR justifying which strategy powers `hal-for-you`, with numbers.
 
### Phase 7: Feedback
- Record what was shown and what was watched afterwards. Penalize items that are repeatedly ignored.
- **Concepts:** implicit feedback, exposure bias, explore/exploit.
 
### Phase 8: Deploy
- Container, deploy, automated migrations, basic observability.
- **Concepts:** scheduled jobs in production, secret management, cost.
 
### Optional phase
- `collaborative@1` with MovieLens, TV series support.
- Request access to the official Letterboxd API. If approved, it replaces the RSS feed and removes name matching.
- A screen to manually resolve `ambiguous` and `not_found` matches (status `manual`).
- Create and edit collections from the `/configure` page instead of the config file.
- Other collection orders: chronological, personalized (most similar to my taste first) and "gateway" (accessible movies first).
- Show inactive collections in Stremio's Discover tab only, without taking space on the home screen.
- Import a Letterboxd list as a `manual` collection.
 
## 15. Open decisions
 
Record them as ADRs once decided.
 
1. Where to run the jobs in production: in the same process (default) or separately, if the chosen hosting shuts the process down when idle.
2. Embedding model and how to run it (Ollama, Transformers.js, external API).
3. How often to run the Letterboxd RSS job, given that the feed only has recent entries.
4. How often to rebuild recommendations (daily, or triggered by new activity).
5. Stremio's behavior with a dynamic manifest (catalog names that change). Affects the "Because you watched" catalog and collection progress.
6. Weighted rating tuning: whether the collection median is a good `m`, or a percentile works better for very large collections (e.g. a studio).
 
## 16. References
 
- Stremio Addon SDK: github.com/Stremio/stremio-addon-sdk (`docs` folder)
- Addon guide: stremio.github.io/stremio-addon-guide
- Trakt API: trakt.docs.apiary.io
- TMDB API: developer.themoviedb.org
- Letterboxd: data import and export page (Settings > Data) and letterboxd.com/api-beta (API access on request)
- *Recommender Systems Handbook* (Ricci et al.): chapters on content-based filtering and evaluation
- *Practical Recommender Systems* (Kim Falk): applied approach, a good starting point
- Carbonell and Goldstein (1998): the original MMR paper
- MovieLens dataset: grouplens.org/datasets/movielens
 
