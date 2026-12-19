# sec2: the pipeline's two services answer under their own names only, and to no other site's page

The owner's word of 2026-12-11, after sec1: "Yes, secure them", to the question whether the build
pipeline's `/v1` service and planner should be mended as the world API was. The scale is the
owner's from sec1: the project runs on users' own PCs, and what counts is an attack from outside
(a web page in the user's browser, the LAN) and the packages.

## The case

sec1 found, while its record was checked, that neither Python service asks a request for its
`Host` or for where it comes from (no middleware in either). Measured in process before the change
(httpx's ASGI transport against the real apps, temp data, no model):

| Request | `/v1` | planner |
| --- | --- | --- |
| `GET` with `Host: evil.example:<port>` (what a rebinding page sends) | 200 | 200 |
| `GET` with another site's `Origin` and `Sec-Fetch-Site: cross-site` | 200 | 200 |
| A page's blind `POST /api/settlements`, the JSON sent as `text/plain` | | 422: FastAPI reads a JSON body only under a JSON type |
| `GET /docs` | 200, Swagger UI from `cdn.jsdelivr.net/npm/swagger-ui-dist@5` | the same |

What that leaves open:

- **DNS rebinding**: a page whose name its owner points at 127.0.0.1 is the planner's own page to
  the browser. It reads every plan and writes with JSON: settlements, plans, releases. Both services
  spend the owner's model key (a generation is a model call, a settlement dozens). `/v1` with no
  `PIPELINE_API_KEYS` (the local default) takes a generation from such a page too: under its own
  name the page may set `Idempotency-Key`.
- **Blind requests** of any page: the planner has eleven `POST` routes that read no body
  (`release`, `solve`, `reopen`, `roads`, a plot's `retry`, `redo`, `resolve`, `cancel` and `undo`,
  a plan's `undo`, a settlement's `resurvey`). A page may send such a request without asking. It
  needs the id, which is 16 random hex digits (`store.py`: `secrets.token_hex(8)`), so this was
  hard to use and not seen used; the JSON routes were held by FastAPI's type check alone.
- **The docs pages** run an unpinned major version of a third party's script in the service's own
  origin, the origin every check here trusts. Nothing of the project opens them (searched: no
  mention in `src`, `pipeline`, `guide`, the READMEs or AGENTS files).

## The change

`pipeline/src/building_inference/api/browser_guard.py`: the rule as a pure function,
`browser_refusal`, and as ASGI middleware, `BrowserGuard`, which both apps put in front of every
route (pure ASGI, so the planner's event stream passes untouched). The planner imports it from
`building_inference`, as it imports other modules of it.

- **Host.** A request is answered under a loopback name or address (`localhost`, `127.0.0.0/8`,
  `::1`), under the address the connection came in on (`scope["server"]`: under uvicorn the local
  IP of the socket, so a client in the LAN that names the machine by its address passes when the
  service is bound to it; a rebinding page's name is never one), or under a name of the new
  settings `PIPELINE_ALLOWED_HOSTS` and `PIPELINE_PLANNER_ALLOWED_HOSTS` (comma separated, no
  scheme or port; `*` turns the check off). Anything else is 421 `wrong_host`, whose words name
  the setting. The port is not compared: the name is what gives a rebinding page away, and a tunnel
  or a forwarder may give the service another port than its own. An in-process transport reports
  the URL's own name as the server's address, so the existing tests' `http://planner` and
  `http://test` pass as they are.
- **Origin.** A present `Origin` must be the service's own (`http://` or `https://` and the
  request's `Host`) or the dashboard's dev server (`http://127.0.0.1:5173`, `http://localhost:5173`,
  the control service's `DEV_ORIGINS`), else 403 `from_a_web_page`. `null` is refused.
- **Fetch metadata.** A `Sec-Fetch-Site` other than `same-origin` or `none` is 403
  `from_a_web_page`, but for a plain top-level navigation (`GET` or `HEAD`, mode `navigate`, dest
  `document`): a link followed to the planner's page passes, which cannot read what it gets, and
  the `GET` routes change nothing. A frame (`iframe`, `frame`) does not, so no other site lays the
  planner's page under its own. A `same-site` page (another port of 127.0.0.1) is another origin and
  is refused like any other.
- **Programs** send neither `Origin` nor `Sec-Fetch-Site` and are answered as before: Node's fetch
  sends `sec-fetch-mode: cors` and no `sec-fetch-site` (read off an echo server), httpx and curl
  neither. The control service and the supervisor pass `/api` on to the planner without the
  browser's `Origin` and with its fetch metadata (`requestHeaders` in `src/control/answerFilter.ts`),
  the dev server with both (`changeOrigin` rewrites only `Host`).
- **Answers.** `/v1` answers a refusal as every error, a Problem (`application/problem+json` with
  `code`, `detail`, `trace_id`; the handler's body moved into `_problem_response`, shared), and
  before authentication: a page learns nothing of the keys. The planner answers `{"detail": ...}`,
  as its other errors, which the UI's `ApiError` and the agent's `PlannerClient` read. A refusal is
  written to the service's log at most once a minute, with the count of the ones not written.
- **Docs pages off.** `docs_url=None, redoc_url=None` in both apps; `/openapi.json` stays (the
  planner's `tools/export_openapi.py` calls `app.openapi()` and is not touched).

Documented: `pipeline/.env.example` (both settings), `pipeline/AGENTS.md` (Configuration; API
details), `pipeline/README.md` (Running: who may call; API contract), the `/v1` contract
`pipeline/openapi/building-inference-v1.yaml` (`info.description`: the two refusals; no route and no
schema changed), the root `AGENTS.md` (section 9) and sec1's record (its open point points here).

## Tests

`pipeline/tests/test_browser_guard.py`, 15 tests: the rule as a table (every name of the machine,
the address of the connection as an IP and as a v4-mapped one, an in-process transport's name, a
rebinding name, no `Host`, the settings' names and `*`; the own page, a typed address, the dev
server, another site's page in every way it asks, `null`, a `same-site` page; a link, a frame, a
form's `POST`); the settings (names, addresses, `*`, refused with a port, a scheme or a space; read
from the environment); `/v1` in process (421 and 403 as Problems with `trace_id` and `X-Request-ID`,
before the 401 of a key, no `/docs`, `/openapi.json` kept); the planner in process (its page, the dev
server's and the control service's way and a program write; another site's page and a rebinding
page do not, and nothing of theirs is stored; a link passes, a frame and another page's event
stream do not; no `/docs`); the log line once a minute with the count.

The whole Python suite in `pipeline/`: under "Checks" below.

The first full run of the suite with the change failed 226 tests: the in-process transport names
the server by the URL's name (`planner`, `test`), and the guard compared the connection's address as
an IP only. It now compares it as text too (an IP under uvicorn, so nothing a page can choose).

## Tried with the real services

Both apps under uvicorn on scratch ports (`/v1` on 18866 with the placeholder backend, the planner
on 18868 with its built page), data in temp directories, started with an empty environment from a
directory with no `.env`: no model, no world, none of the owner's data.

- **Programs** (curl): health, capabilities, a settlement made, the event stream: as before. Under
  `Host: rebind.test` 421, with another site's headers 403, a frame 403, `/docs` 404.
- **The agent's clients** (`InferenceClient` and `PlannerClient` of `src/build`, Node's fetch):
  `/v1` health and capabilities under `127.0.0.1` and `localhost`, the planner's packages, a claim
  of no package (404 from the route, so past the guard), a settlement made by a plain fetch: 201.
- **The planner's own `/v1` client** (`settlement_planner/inference_client.py`, httpx):
  capabilities, then a whole generation (submit 202, the job followed, the result fetched: 395
  bytes of schematic).
- **A real browser** (Chrome 159 headless, driven over the DevTools protocol):
  - the planner's page at `127.0.0.1:18868` and at `localhost:18868`: rendered, a settlement made
    from the page (201), its event stream open;
  - another site's page (`localhost:18870`, another site than `127.0.0.1`): its blind `POST`s
    (`text/plain` and empty) went out and were refused (403 in the planner's log), its `cors` reads
    of both services failed, its frame of the planner's page was refused (403); no settlement of it
    was made;
  - DNS rebinding, made with `--host-resolver-rules="MAP rebind.test 127.0.0.1"`: the page at
    `http://rebind.test:18868/` got the 421 and nothing else, its own `POST` (now same-origin) 421;
    `/v1` the same;
  - the dashboard's dev server (`npm run dev`'s Vite on 5173, `DASHBOARD_PLANNER` the scratch
    planner) at `localhost:5173` and `127.0.0.1:5173`: the page, a `POST` through its proxy 201, the
    event stream through it open;
  - the control service (`startControlServer` on 18875 with the built page, `/api` passed on to the
    scratch planner): its page, a `POST` passed on 201, the stream passed on open.

### Through the box (2026-12-12, after the merge `191a6eeb`)

The owner's word after the round: the services started again so that the open checks end. Nothing
had listened at 8766 or 8768; the box ran (`voxelborne-box`, an image of 2026-12-11, before
sec1; `BOX_OUT_PORTS=8768 8766`, `BOX_IN_PORTS=8770 18770`) with no agent in it, and was left as it
was. On the PC `/v1` on 8766 (placeholder backend) and the planner on 8768 (agents mode, its world
`http://127.0.0.1:18770` as `npm run up` gives it), temp data, no model. In the box's network two
throwaway containers of the box's image (`--network container:voxelborne-box`, read-only, no
capabilities) with the committed `src` (`git archive HEAD`) mounted over the image's: sec1's world API
over a made-up world on 127.0.0.1:18770, where the agent serves it, and the agent's own clients.

- **From the box to the PC**, through the box's forwarder: `InferenceClient` health and capabilities
  (`local-placeholder`, protocol 1.0), `PlannerClient`'s packages, a settlement on flat ground 201,
  a settlement with `source: "world"` 201 with `hasTerrain` true: the planner on the PC surveyed it
  through the world API in the box (its log: `world_api_terrain` 40 x 40, no unknown column), the
  whole way of an agent's building task without the bot. The connections came in as from
  `127.0.0.1` (Docker Desktop), under the URL's name. From the box `Host: rebind.test` was 421 at
  both, a page's write to the planner 403, each logged once.
- **From the PC into the box**: the planner's `HttpWorldTransport` read `/world/blocks` (1,166,
  the registry) and a 16 x 16 survey through the published port; another name 421, a page's
  `Origin` 403.

### A building task through the box (2026-12-12, `ea5cfa01`)

The owner's word: "yes, do a small building task". `npm run up -- -- --goal` with the goal "Build a small
wooden hut nearby." in German, with the owner's `.env` (`BRAIN_BUILD=on`, `MC_VANILLA=strict`, gpt-6-luna;
the drafter gpt-6.2-sol): pool server 1 started on its world (nothing answered at 25565), `/v1` with
the real drafter, the box renewed from `0a1a105e` to this
checkout (no run in it), the planner, Toby in the box (`runs/2026-12-12_up_s1`, trace
`runs/2026-12-12_agent_Toby.jsonl`).

- The router gave the task `building`; Toby gathered birch, asked for a design (`/v1`
  capabilities 200, `POST /v1/generations` 202, the job followed and its result fetched, the draft
  in 10.8 s), started it, was cut off by a zombie at night with nothing placed, asked for a smaller
  design (6.7 s, mostly cached), gathered the rest and built it: design-2, 9 by 9 by 4 at
  (141, 72, 99), "built, every block as wanted, in 74 s (81 placed)". The task ended `finished`
  16 minutes after the start, with no death.
- `/v1` answered 27 requests from the box, the planner one (its health from `npm run up`): no
  refusal in either log. The connections came in as from `127.0.0.1`.
- The model: 40 calls of the task's model (1.73 M tokens in, 1.66 M of them cached, 13.6 k out) and
  two drafts. The owner's budget was not set (the start said so in red).
- The planner and the bot's world API were not asked: one building is no settlement, and the world
  API is started by `plan_settlement` only. That way was tried with a made-up world (above).
- Beside the round: design-1's box at (130, 74, 131), started and given up with nothing placed,
  stays in the world's `sites.json` (site3: a build's box closes at its start and opens at
  `build_take_down`).
- Afterwards `npm run up` was ended as Ctrl-C ends it (the agent, the planner and `/v1` stopped)
  and pool server 1 stopped again (`npm run server:down`); the box stays up, renewed.

## Checks

- `pipeline/`: the whole suite (`.venv/bin/python -m pytest`), 901 tests: 900 pass. The one that
  fails is w0's road test `test_a_portal_three_above_the_old_survey_descends_in_legal_steps`, failing
  as recorded in w8, ct12 and ct52, and on a clean copy of the commit before this round too
  (`git archive HEAD`, that copy first on the path): no request reaches it.
- TypeScript: nothing of it changed; `src/build/pipelinePaths.test.ts`, `src/core/guide.test.ts`,
  `src/core/setupSkill.test.ts` and `src/container/box.test.ts` (settings, the guide, the setup
  skill, the box's environment) 39 of 39.

## Not covered, open

- **A running service keeps its old code** until it is started again: `npm run up` leaves a `/v1`
  that answers as it is. Nothing listened at 8766 or 8768 on this Mac during the round.
- No settlement with a model: the planner and the world API of a real bot were not asked by an agent's
  task (one building through the box was, above; the planner's way was tried with a made-up world).
- The mod (Java's HttpClient) was not run against it. It sends its configured URL's name: a loopback
  name or the machine's address passes; a LAN name of the machine needs `PIPELINE_ALLOWED_HOSTS`, or
  its requests are 421 now.
- A service bound to every address and named by a LAN address was tried in unit tests only (the
  rule with `192.168.1.5`), not on a LAN.
- The dev server on another port than 5173 (Vite takes 5174 when 5173 is busy, the config has no
  `strictPort`): the planner refuses its writes, as the control service does.
- A browser without fetch metadata (Safari before 16.4) is held by `Host` and `Origin` alone: a
  blind `POST` there still carries another site's `Origin`, a frame of the planner's page is not
  refused.
- From sec1 and not this round's: with no key `/v1` admits every caller that reaches it, and no
  route of the planner asks for one (both bind 127.0.0.1 unless told otherwise).
