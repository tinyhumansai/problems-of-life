# 04: Toolchain, checks, release order, acceptance

## 1. Toolchain on this Mac (once)

Checked 2026-12-18: Go is not installed and Docker is not running.

```sh
brew install go                 # the backend's go.mod asks for Go 1.26; Homebrew's stable (1.27.x) builds it
go version
open -a Docker                  # Docker Desktop; install with `brew install --cask docker` if it is missing
docker info >/dev/null && echo docker ok
```

Backend services (MongoDB as a replica set on 127.0.0.1:27027, Moto S3 on 127.0.0.1:4566):

```sh
cd /Users/cyrus/Desktop/Code/pol-golang-backend-activity   # the worktree from 01, section 0
make services                   # docker compose -f compose.dev.yaml up -d --wait
make check                      # gofmt, go vet, every test including the MongoDB ones
```

**Never** run `docker compose up` with the backend's `compose.yaml` (no `.dev`): on the server that name is the
live project. Only `compose.dev.yaml`, through `make services`.

Running the API locally for the site: `cp .env.example .env` (fill nothing secret; the defaults run locally),
then `make dev` (API on :8080). In another terminal, from this repo's `web/`: `npm run dev` (site on :5173,
`/api` proxied to :8080). A fresh local database is empty, so the strip shows its empty state; the
integration tests are where the events are checked.

Site toolchain: Node and `npm` already work in `web/` (`npm ci` once).

## 2. The checks

Backend, from the backend worktree:

```sh
make graphql     # after any .graphqls or gqlgen.yml change; commit what it generates
make check
```

Site, from `web/`:

```sh
npm run codegen  # after any .graphql or schema copy change; commit what it generates
npx tsc -b && npx eslint . && npm run check && npm test && npm run build
npx vite preview # and open the pages listed in 02, section 11
```

If a check fails, fix the cause. Do not skip, disable or loosen a test or a lint rule to get through.

## 3. Pull requests

Open every PR as a **draft**, then stop and tell the person. **Never push to `main`, never merge, never deploy**
(both repos' rules: "Push or merge without a person saying so" is under Never). Never commit `.env`.

| # | Repo | Branch | Title |
|---|---|---|---|
| 1 | pol-golang-backend | `feat/activity-feed` | `feat(api): public activity feed (GET /api/activity, GraphQL activity)` |
| 2 | problems-of-life | `feat/activity-strip` | `feat(site): live activity strip under the header` |
| 3 | pol-golang-backend | `chore/bump-site-activity` | `chore: bump problems-of-life for the Activity query` |
| 4+ | problems-of-life | `feat/site-alive-wave-1`, `-2` | one per wave (`03`) |

PR bodies: what changed, why, how it was checked (the commands above and their result), screenshots at
390/768/1440px for site PRs, and the privacy rules for PR 1.

## 4. Release order (a person does each step)

In production the API answers only the GraphQL query ids it was built with: the Docker image copies
`third_party/problems-of-life/web/src/shared/graphql/generated/persisted-queries.json` (backend `Dockerfile`
line 14). So the order matters:

1. **Merge PR 1 and deploy the API.** Check: `curl -s https://api.problemsoflife.xyz/api/activity | jq '.items[0]'`
   shows an item, and the response has `cache-control: public, max-age=10`.
2. **Merge PR 2** (the site with the `Activity` query). Do not deploy the site yet.
3. **PR 3**: in the backend, move the `third_party/problems-of-life` gitlink to PR 2's merge commit
   (`cd third_party/problems-of-life && git fetch && git checkout <sha> && cd ../.. && git add third_party/problems-of-life`).
   Merge it and deploy the API again. Now the API knows the `Activity` id.
4. **Deploy the site** (`deploy-site` workflow).
5. Check on the live site: the strip shows on `/`, not on `/login`; the Network panel shows
   `GET /api/graphql?id=<activity id>` every 15 s with a 200, and `cf-cache-status: HIT` on most of them.

If the site went out before step 3, nothing breaks: the API refuses the unknown id, the strip gets an error
before any data and renders nothing (`02`, 8.1). Finish step 3 and it appears.

Rollback: revert PR 2 and deploy the site; the API field can stay.

## 5. Acceptance list (tick every line before calling it done)

Backend

- [ ] `GET /api/activity` returns `{items, generatedAt}`; `items` is `[]` when empty, never `null`
- [ ] the five kinds come from the sources in `01` §2, newest first
- [ ] privacy: pending/rejected/withheld proposals, failed answers, pipeline tests, archived problems,
      drafts, unfunded bounties and inactive sponsors never appear; no private keys in the JSON (tested)
- [ ] bursts by one account within 30 minutes are one item with a count; first proofs, bounties, sponsors never grouped
- [ ] `countAtLeast` set when a burst reaches the read limit
- [ ] `limit` 1 to 50, default 20; anything else is 400 (REST) or an error (GraphQL)
- [ ] `Cache-Control: public, max-age=10` on REST and GraphQL; server cache 10 s; one load per 10 s per process
- [ ] index `bounties.by_status_funded` created at start
- [ ] `TestEveryRESTKeyIsInTheSchema` lists the four new types
- [ ] `docs/api.md` has the section and the GraphQL field
- [ ] `make check` passes

Site

- [ ] the strip is directly under the header on every page but `/login` and `/welcome`, and scrolls away
- [ ] it reserves 36px while loading; nothing on the page moves when the data arrives
- [ ] it scrolls at about 40px/s without a jump at the loop point; new data swaps in at the loop point
- [ ] hover, keyboard focus and the button pause it; the button says pause/play and has `aria-pressed`
- [ ] reduced motion: no scrolling; one item at a time every 6 s; pausable
- [ ] the hidden copy is `aria-hidden` with untabbable links; no `aria-live`
- [ ] words: "proved", "first proof", "200+"; no "solved", no exclamation marks; all strings in `en.json`
- [ ] polls every 15 s while the tab is visible, not while hidden
- [ ] 503 or a first error renders nothing; a later error keeps the last items
- [ ] no horizontal overflow at 390, 768, 1440px; dark and light themes readable
- [ ] `tsc`, `eslint`, `npm run check`, `npm test`, `npm run build` pass
- [ ] a dated entry in `notes.md`

## 6. Handing this to an implementing model

Give it one document at a time, in this order, with this prompt:

> Implement `docs/projects/2026-12-18-live-activity/0N-….md` exactly. Read `notes.md` in that folder and the
> repository's `CLAUDE.md` / `AGENTS.md` first. Where the doc says "check" or "read first", do that before
> writing code. If something in the code does not match the doc (a file moved, a helper has another name), follow
> the code, keep the doc's intent, and write the difference in your final message. Do not push, merge or
> deploy. Stop after opening a draft PR and list: what you built, the check commands and their output, and
> anything you could not do.

Order: `01` (backend), then `02` (site), then the release steps in §4 (a person), then `03` wave by wave.
