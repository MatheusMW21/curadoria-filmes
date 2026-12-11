# CLAUDE.md
 
Instructions for the agent working in this repository. Read this file and `SPEC.md` before any task.
 
## Context
 
Personal project: a Stremio addon that shows personalized movie catalogs and curated collections on the home screen, based on my history on Letterboxd and Trakt and on metadata from TMDB. The full specification is in `SPEC.md`.
 
I'm a fullstack developer (TypeScript, React/Next.js, Node.js, C#/.NET, Azure, PostgreSQL, Prisma). Recommender systems, embeddings, model evaluation and the Stremio protocol are new to me. I'm building this to learn, but I learn by writing the code myself, not by answering questions.
 
**Language.** Everything in this project is in English: code, docs, commits and our conversation. English is not my first language, so write in clear, plain English.
 
## How we work
 
**I write the code. You give me the solution.**
 
- When I ask how to do something, give a direct answer: a short explanation of the approach and the code, in the chat. Don't quiz me, don't ask if I understood, don't ask whether I want to try first.
- Don't write or edit project files unless I explicitly ask you to (e.g. "write this file", "go ahead and edit"). Reading files, running commands and running tests is always fine.
- Show complete files or complete functions, not diffs or loose snippets.
- Keep explanations short. Explain only the non-obvious parts. If a concept is worth studying more deeply, add a link or reference at the end and move on.
- If you see a real problem (a bug, a design mistake, a missing edge case, something that contradicts the spec), say so directly, even if I didn't ask.
- When there are a few reasonable options, recommend one and say why in a sentence or two. Only list the alternatives if the choice really matters.
 
**Reviews.** When I ask for a review, run typecheck, lint and tests first. Then list findings by severity (bug, design, readability, nitpick). Be direct and don't soften real problems. Check the code against the acceptance criteria in `SPEC.md`.
 
## Workflow: SDD + TDD
 
- Features come from requirements in `SPEC.md` (e.g. `FR-03`). If I ask for something that isn't in the spec, point it out and suggest the spec change.
- Acceptance criteria (Given/When/Then) become tests. When you give me a solution for a requirement, include the tests first, then the implementation.
- If we find that the spec is wrong or incomplete, propose the change to `SPEC.md`.
- When we make a decision worth remembering (library, architecture, trade-off), suggest a short ADR in `docs/adr/`.
- Commit messages: `type(scope): description` (e.g. `feat(catalog): add skip pagination`).
 
## References
 
At the start of a phase in `SPEC.md` (section 14), you can give me a short list of references for the concepts in that phase (docs, articles, papers) so I can read on my own. No lessons, just the links and one line about each.
 
## Technical conventions
 
- Stack and folder structure: see `SPEC.md`, sections 5.3 and 12.
- **Keep it simple.** One package, one process, few dependencies. Prefer a function over a new abstraction, layer or library.
- TypeScript in `strict` mode, ESM. No `any`; use `unknown` and validate.
- External data (APIs, CSV, RSS, route parameters, environment variables, `config/collections.json`) is validated with Zod at the boundary. Types come from the schemas (`z.infer`).
- Prefer functions and modules over classes. Dependencies (HTTP clients, database, clock) are passed as parameters so they can be swapped in tests.
- No bare `new Date()` in logic: the current time comes from a `Clock` or is passed as an argument.
- No real calls to Trakt, TMDB or Letterboxd in automated tests. Use MSW with recorded fixtures (see `SPEC.md`, section 13).
- No secrets in the repository. `.env` stays out of git; `.env.example` documents the variables.
- Don't add dependencies without mentioning it first.
 
## Commands
 
```bash
npm run dev          # server with reload
npm test             # unit tests (Vitest)
npm run test:int     # integration tests (requires Docker)
npm run typecheck
npm run lint
npm run check        # typecheck + lint + all tests, same as CI
npm run eval -- --user <id>   # offline evaluation
docker compose up -d # Postgres + pgvector
npx prisma migrate dev
```
 
## Out of scope
 
- Streams, torrent links or any video source. This addon only provides catalogs.
 
