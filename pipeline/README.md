# The build pipeline: inference and settlement planner

The build pipeline of Voxelborne, the agent for Minecraft ([README](../README.md)). This directory contains two
local services and a web page:

- `building-inference` exposes the stable asynchronous `/v1` generation API.
- `settlement-planner` plans settlements and drives the Minecraft world API plus `/v1`.
- `ui/` is the dashboard, served by the planner and by the agent's control service.

Production generation is deliberately simple: an LLM emits a small validated
voxel DSL, the service rasterizes it, resolves orientation and attachment
states from the finished neighbourhood, composes it with the captured world,
restores keep regions, and writes the result as a Sponge-v2 `.schem`.

There is no learned voxel backend, checkpoint, GPU runtime, finite block/state
vocabulary, or material-substitution table (but for a survival draft's sea
lantern or end rod, set as a lantern or glowstone). Valid namespaced block ids
and raw Sponge palette states pass through. Minecraft remains authoritative
when it decodes the returned schematic.

How the agent uses the pipeline, and how to switch building on, is in the guide:
[Building](../guide/building.md).

## Setup

From the repository's root, on Windows, macOS and Linux alike:

```bash
npm run pipeline:setup
```

It needs Python 3.12 or newer and Node.js. It makes `.venv` here with the project's requirements,
writes `.env` from `.env.example` when there is none (with OpenAI's models for the drafter and the
settlement composer; `npm run pipeline:setup -- --provider anthropic` keeps the example as it is:
an Anthropic drafter and no composer), and builds the web page. Nothing is started.

The same by hand, in this directory (on Windows `.venv\Scripts\python.exe` stands for
`.venv/bin/python`):

```bash
python3 -m venv .venv
.venv/bin/python -m pip install -e ".[dev]"
cp .env.example .env              # as --provider anthropic: an Anthropic drafter, no composer
(cd ui && npm ci && npm run build)
```

The web page is a Vite build and is **not** in the repository: the planner serves no page until
it has been built once. Rebuild after any change under `ui/`; `npm run dev` there serves it on
`:5173` instead, with live reload, and proxies `/api` to a running planner.

## Running

With building switched on (`BRAIN_BUILD=auto` in the root's `.env`), `npm run up` in the
repository's root starts both services with the agent and stops them with it. To run them by hand:

```bash
.venv/bin/building-inference
.venv/bin/settlement-planner
```

Three processes cooperate:

```text
a world API                   :8767  world capture and placement
building-inference            :8766  LLM draft + deterministic composition
settlement-planner            :8768  settlement orchestration and the web page
```

- **The model's key.** `PIPELINE_DRAFT_PROVIDER` and `PIPELINE_DRAFT_MODEL` in `.env` name the
  drafter's model. Its key is `PIPELINE_DRAFT_API_KEY`, else the provider's conventional
  `ANTHROPIC_API_KEY` or `OPENAI_API_KEY`; started by `npm run up`, the services get the agent's
  key from the root's `.env` while this `.env` names none. The settlement composer has its own
  `PIPELINE_PLANNER_LLM_*` settings; its key is `PIPELINE_PLANNER_LLM_API_KEY`, else the provider's
  conventional variable in the process's environment (not one written in this `.env`); with its
  provider blank automatic composition is off, and with it every settlement and town an agent
  asks for. Any of these keys written into this `.env` stops the root's keys for both services,
  so the composer then needs `PIPELINE_PLANNER_LLM_API_KEY` here.
- **The world API.** On a vanilla server it comes from the repository's root: `npm run world-api`
  serves the read side from an observer bot, `npm run admin` starts the whole admin mode (it
  needs `MC_VANILLA=build-assist`), and an agent with building on serves it from its own bot.
  The Fabric mod this pipeline began with is a separate project and not in this repository.
  Give `PIPELINE_PLANNER_WORLD_API_TOKEN` the API's token when authentication is configured.
- **Who places.** By default the planner applies each result through the world API (admin mode).
  With `PIPELINE_PLANNER_PLACEMENT=agents` it places nothing itself: the last step of every
  build becomes a work package under `/api/packages` that agents claim, build block by block in
  survival and report on.
- **Parallel drafts.** Released plans run up to six drafts at once
  (`PIPELINE_PLANNER_MAX_PARALLEL_BUILDS`, capped by the inference side's
  `PIPELINE_MAX_CONCURRENT_JOBS_PER_KEY`). Captures and placements stay serial.

Checks that the services answer:

```bash
curl -s http://127.0.0.1:8766/v1/health
curl -s http://127.0.0.1:8766/v1/capabilities
```

The health response should name `llm-draft-deterministic`. The planner's page is
`http://127.0.0.1:8768/`; a 404 (`{"detail":"Not Found"}`) there means the web page has not been
built.

**Who may call.** Both services answer under 127.0.0.1, localhost and the address a
connection came in on, and to no web page of another site in a browser: a request under
another name is refused with 421, one that a browser marks as another site's page with 403.
A client that reaches a service by a LAN name of the machine needs it to listen there
(`PIPELINE_HOST`, `PIPELINE_PLANNER_HOST`; 127.0.0.1 by default) and that name in
`PIPELINE_ALLOWED_HOSTS` (the planner's `PIPELINE_PLANNER_ALLOWED_HOSTS`). Whoever reaches a
service then spends its model key: set `PIPELINE_API_KEYS` for `/v1` (the planner has no token of
its own). The planner's own page, a link to it and the dashboard's dev server work as before.

**Persistence.** Inference jobs and replayable events live in `PIPELINE_DATABASE_PATH`; context
and result blobs below `PIPELINE_DATA_DIR`. Queued and running jobs are recovered on restart.
Results expire after `PIPELINE_RESULT_TTL_SECONDS`, while the job row and its usage remain.
Planner state lives below `PIPELINE_PLANNER_DATA_DIR`: keep those files with the world save if
undo and history matter.

## Generation behaviour

Every production request must use `generation.draft=true` and supply
`target.draft_region`. The outer target is the deterministic apply/blend box;
the draft region is the user-selected inner build box.

The backend:

1. decodes the context schematic without mapping palette entries through a
   repository-owned vocabulary;
2. summarizes the local world for the LLM;
3. validates and rasterizes the JSON draft DSL;
4. resolves inferred block states such as stair direction and attachment;
5. overlays only cells explicitly written by the draft;
6. restores `target.keep_regions` bit-exactly;
7. repairs beds and doors as atomic two-block structures;
8. restores original cells when a requested fitting cannot be placed safely;
9. encodes exactly the requested outer target as Sponge-v2.

Unknown-but-valid namespaced ids and state keys are retained. Structural
cleanup is intentionally conservative: it must not erase unrelated existing
world blocks.

## API contract

The public API remains model-agnostic:

- `GET /v1/health`
- `GET /v1/capabilities`
- `POST /v1/generations`
- `GET /v1/generations/{job_id}`
- `GET /v1/generations/{job_id}/events`
- `DELETE /v1/generations/{job_id}`
- `GET /v1/generations/{job_id}/result`

Jobs, usage, and replayable SSE events are persisted in SQLite. Context and
result schematics are stored as blobs on disk. The status endpoint is the
source of truth; SSE is a durable replay notification layer.

The reviewed protocol source is
[`openapi/building-inference-v1.yaml`](openapi/building-inference-v1.yaml). A request under a
name that is not the service's is answered 421 (`wrong_host`), one of another site's page in a
browser 403 (`from_a_web_page`), both as a Problem.

## Tests

```bash
.venv/bin/python -m pytest
```

Protocol-only tests inject `LocalPlaceholderBackend`; it is not selectable in
production configuration and exists only to keep API contract tests fast and
network-free.

The web page has its own checks, which need Node and are not part of pytest:

```bash
(cd ui && npm run check && npm run build)
```

The planner's SSE endpoint and the browser canvas need a manual smoke test with the planner
running:

```bash
curl -s --max-time 2 -N "http://127.0.0.1:8768/api/events?last_event_id=0"
```

Expect `retry: 1000` followed by replayed `id:`, `event:`, and `data:` frames.

## Main source layout

```text
src/building_inference/
  api/                 FastAPI routes
  draft/               LLM DSL, rasterizer, state and placement rules
  service.py           persistent generation control plane
  sqlite_repository.py SQLite jobs and replayable events
  schematic.py         bounded Sponge-v2 IO

src/settlement_planner/
  service/             planner API, persistence and orchestration
    routers/           one module per resource
    responses.py       response models -- the source of the UI's types
  *.py                 planning, roads, placement and service clients

ui/                    the dashboard's page (Svelte 5, TypeScript, built by Vite): the planner, the agents, the Control page, the overlay
tools/                 export_openapi.py     feeds the UI's types
                       plan_settlement.py    a layout on flat or surveyed ground, by hand
                       inspect_build.py      what a placed build changed outside its own box
                       walk_audit.py, town_series.py              measurements by hand
                       settlement_wall_series.py                  measurements by hand
                       agents_planner.py, placeholder_server.py   stand-ins for the tests
                                                                  (the first also npm run admin -- --drafter hut)
```

Runtime settings are listed in [`.env.example`](.env.example).
