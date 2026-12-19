# AGENTS.md — the build pipeline: inference and planner

## Scope

These instructions apply to `pipeline/`, the build pipeline inside the
Voxelborne repository (it began as a repository of its own). It contains the asynchronous inference service, the separate
settlement planner, and the dashboard's page (`ui/`). The map of the whole
repository is the root [AGENTS.md](../AGENTS.md). Below, "the agent
repository" (or "the parent repository") means this repository outside
`pipeline/`.

The Fabric Mod named below is a separate project and not part of this
repository. On a vanilla server its part, the world API, is served by the
agent's side instead (`npm run world-api` and the admin backend in
`src/build`). Treat `/v1` and the world API as contracts with clients outside
this directory, and change neither without their clients.

## Current architecture

The production generation path is:

```text
Minecraft context .schem
  -> FastAPI /v1 control plane
  -> LLM JSON draft DSL
  -> validation and deterministic rasterization
  -> neighbourhood-based state resolution
  -> world overlay + keep restoration + multiblock repair
  -> target .schem
```

There is one production backend: `DraftBackend` (`llm-draft-deterministic`).
It has no learned voxel stage, checkpoint, GPU runtime, finite block/state
vocabulary, or material substitution layer. The raw Sponge palette is the
request-local source of truth. `LocalPlaceholderBackend` exists only for fast
protocol tests and is injected explicitly; it is not a configurable runtime
backend.

## Non-negotiable rules

1. The public `/v1` API is implementation-agnostic. Provider payloads, tokens,
   internal arrays, and provider secrets never enter public request schemas.
2. `.schem` is the Minecraft boundary. SSE never carries schematic bytes.
3. The status endpoint is canonical. Events are persisted and replayable;
   `EventNotifier` only wakes subscribers.
4. Idempotency is checked before concurrent-job quota. Same key plus different
   request data is a conflict.
5. Jobs and correctness-relevant state are persistent. Local tasks can be
   reconstructed after restart.
6. Compressed and decompressed schematic sizes are bounded before processing.
7. Target offset, size, margins, inner draft region, and keeps must agree
   geometrically.
8. Production requests require `generation.draft=true` and
   `target.draft_region`. The outer target is the deterministic apply box.
9. Keep regions are bit-identical. Existing blocks outside explicitly written
   cells must not be erased by cleanup.
10. Beds and doors are atomic two-block structures. A draft must never leave a
    lone half, and partial overwrites of an existing pair are rejected.
11. Block ids of another namespace pass through, with their states; a
    `minecraft:` id the version does not have is read as the one block it can
    mean (a plural; a bed named for a wood, ct24: `oak_bed` came again at the
    repair) or sent to the repair (round ct16: a building of
    `minecraft:glass_panes` was refused whole by its builder). Never
    reintroduce a list of blocks a draft may use, or a block substitution of
    any kind, beyond the one the owner asked for: a survival draft's sea
    lantern or end rod is set as an ordinary lantern (the agent repository's
    round ct14, `draft/block_policy.py` `SURVIVAL_LIGHT_FALLBACKS`). The one
    table of the game this side holds is of *states*
    (`draft/block_state_table.py`, the agent repository's round ct9): for a
    block it lists, a state the block cannot hold never reaches a `.schem`;
    a block it does not list is not judged.
    A fitting leans on, stands on or hangs under a *full* block
    (`draft/block_rules.py` `is_full_block`, round ct17), a lamp with none is
    taken away by the resolver's last pass, and a `staircase` is drawn again
    after the last op with room to walk it (round ct18) and mended where it
    still has none (round ct25: the floor over its foot opened, the flight
    carried on, begun later or moved a cell; never the roof's skin or the
    building's outer wall); and a draft whose entrance the planner fixed is
    walked from it, a room nobody can enter given a doorway through a wall
    one cell thick or named to the repair with its box (round ct27), and a
    storey one cell high given the roof space over it by taking its ceiling
    out, or raised by a cell where a room stands on it and the box has a
    layer free at its top, or else drafted again (rounds ct29, ct49;
    `draft/raise_storey.py`): no game stands behind this side
    any more to delete what cannot be.
12. Whoever places a result (the world API, an agent that builds it, or the
    Mod) is authoritative when decoding and applying it. Never emit entities
    or block entities.
13. API breaking changes require a new protocol version. Additive v1 fields
    remain optional and static OpenAPI, routes, Python tests, the agent's
    contract test (`src/build/inference.contract.test.ts`) and, outside this
    repository, the Fabric mod's Java contract tests move together.
14. Do not clean up unrelated worktree changes.

## Service responsibilities

`GenerationService` owns validation, job ownership, quotas, idempotent job
creation, state transitions, persistent usage, cancel, restart recovery,
result retention, and cleanup. The bearer check is `authenticate` in
`api/app.py`.

Public states:

```text
queued -> running -> succeeded
                  -> failed
queued/running -> cancelled
succeeded -> expired
```

The local adapters are `SqliteJobRepository`, `FileSystemBlobStorage`, and
`EventNotifier`. SQLite and the local filesystem are single-process defaults;
do not claim multi-replica safety.

## Deterministic draft rules

The `draft/` package owns the production generation logic:

- `dsl.py`: strict JSON DSL and namespaced resource-id validation;
- `prompt_builder.py`: the system prompt, split at its cache breakpoint;
- `provider.py` / `service.py`: provider calls, repair retry, usage;
- `metrics.py`: `DraftUsage` and the per-request/per-process usage sinks;
- `interpreter.py`: rasterization and exact write mask;
- `walkability.py`: where a player can stand and step in a finished volume
  (the staircase finisher reads cells through it), the flood from the
  entrance, which unreached space is a room and which a roof void, a cavity
  or a ledge, and the doorway a room is given (`open_rooms`, called by the
  validator on a first reply and by the backend before the states are
  resolved). `tools/walk_audit.py` counts all of it on the service's stored
  results; its thresholds (`MIN_ROOM_CELLS`, `ROOF_VOID_EAVES`, `LEDGE_OPEN`)
  were read off those results, so run it again before changing one;
- `block_states.py`: generic state parse/format/canonicalization;
- `block_table.py`: a draft's states held to those its blocks have
  (`block_state_table.py`, generated, is the table);
- `block_rules.py`: conservative suffix/predicate attachment rules;
- `state_resolver.py`: neighbourhood-derived facing/axis/shape;
- `placement_rules.py`: atomic bed/door protection and repair;
- `backend.py`: world composition and Sponge IO.

The rasterizer may infer geometry states, but it must not replace a chosen
block id. Geometry helpers use the explicitly selected role; for example, a
roof's stairs are produced only from an explicit `*_stairs` role. The one
exception beside the ridge (below) is a `staircase` op's treads (the agent
repository's round ct26): they are the stairs of the material the role names
(`interpreter.stairs_of_block`: planks and logs as the wood's stairs, a
plural as its singular, `_block` taken off, and only a name the state table
has), because a flight of full blocks cannot be walked without jumping and
the op's own text had promised stairs since w10. A material the game has no
stairs for goes to the repair and is never exchanged for another; a landing
row is the material's full block.

A `place` cell naming a `*_stairs` role must carry a horizontal `facing`, and
`attach` refuses a stairs block outright. A free-standing decorative stair is
the one orientation a finished volume cannot imply, and an unstated `facing`
decodes as vanilla's `facing=north` for every stair in the build.
`state_resolver` is only the net under that rule: it backs an unturned stair
onto a single unambiguous solid neighbour and leaves the rest alone.

A stairs `roof_gable` ends in `stair, ridge, stair`: on its last layer the two
outer rows stay slope stairs and only the rows between them are the ridge, and
the lone top row of an odd span is not drawn. The ridge is the full block of
the roof's own material: `ridge_block` when the draft names it, else the
declared role holding that block, else the block read from the stairs' name
(`full_block_of_stairs`: planks for a wood, the plural for bricks and tiles,
`_block` for quartz and purpur, otherwise the bare name). That is the one
block id the rasterizer derives, by the owner's decision of 2026-11-29, and
only for `minecraft:` ids; a stairs id of another namespace takes a full
`gable_block` or the roof's stairs upside down. Everywhere else but a
`staircase`'s treads and landing the rule stands: no chosen id is replaced,
and no stairs are made from a plain block.

A request carries a materials level (`generation.materials`, additive to v1;
`draft/block_policy.py`): `any`, the default, or `survival`, which leaves out
what takes silk touch to pick up, cannot be had at all, or costs a boss or a
monument. The level is said in the request's part of the prompt, never in the
cached prefix, and held against `palette_roles` by the validator: a draft
naming such a block is rejected with every role in one message and repaired;
one that keeps it fails whole, because the failure is at the palette and no
dropped op mends it. Nothing is substituted but a lamp: a sea lantern or an end
rod of a survival draft is not sent to the repair (in a town of fifty modern
buildings every second draft was), its cells are set as a lantern where one can
stand or hang and as glowstone where it can do neither
(`draft/state_resolver.py` `_fall_back_lights`). The lists are deny patterns over
names, not a registry: an unmatched id and every id of another namespace pass.
The first two are the agent's (`src/build/materials.ts`), and the agent
repository's `src/build/materialsPolicy.test.ts` fails when the copies differ.

Every state a draft gives a block is held to the states that block has in
the game (`block_table.settle_states`). The table is generated from the
minecraft-data the agent's builder reads, by the agent repository's
`src/build/blockStatesExport.ts`, whose test fails when the checked-in module
differs; it is of the one version the servers run (1.21.11) and is applied
whatever a request's data version says, since a block keeps its properties
from version to version with very few exceptions. Three places, from the
model's reply to the file: the validator settles the hints of every `place`
cell (and notes what it did in `DraftDsl.state_notes`), the state resolver's
first pass settles what the rasterizer produced, and the backend settles each
written cell once more as it formats the palette entry. A property the block
does not have is taken off (`oak_planks[half=lower]`, which no server
places). The same half under its other name is rewritten (`lower`/`bottom`,
`upper`/`top`), and `half` on a slab is its `type`. A value the property does
not take (`facing=up` on a ladder) is a validation error on the first reply,
with the values it does take, so the one repair can say what was meant; in
the repair's own reply it is taken off, because the other way out there is to
drop the whole op.

The prompt asks for at most `MAX_ROLES` palette roles and the validator
takes up to `MAX_ROLES_TAKEN`: nothing downstream counts roles, and a draft
with one too many is not worth a second model call or a failed building.

`attach` fills its candidates by `pattern`: under a ceiling an even grid,
centred under each connected ceiling of its own (`interpreter.spread_on_grid`,
the agent repository's round ct38), on a wall and a floor every `spacing`-th
by the sum of its coordinates, as the op began. That first rule hung a
ceiling's lanterns in diagonal lines across the room; do not make it the
ceiling's default again.

Cleanup must be scoped to the draft write mask. If a requested fitting is
invalid, restore the original target cell instead of punching an unrelated
hole. Unknown blocks are treated conservatively and preserved.

`DSL_VERSION` marks the contract's revision. Nothing gates on it now that no
draft response outlives its request; keep it accurate for readers and for
whatever reads a stored artifact next.

### Prompt caching

Every draft is designed fresh -- there is no cache of finished drafts, and a
retry regenerates. What is cached is the *prompt*, so the calls that do happen
are cheaper.

`build_split_system_prompt` returns a `SystemPrompt(static, dynamic)`. Every
byte that depends on the request -- box size, `grade_y`, world context, the
entrance the road planner fixed -- lives in `dynamic`, which is why the box
contract sits at the END of the prompt instead of in its header. `static` is
~90% of the prompt and byte-identical across requests, so both providers put an
explicit breakpoint at its end and a second one after the tail, which the
repair retry reads back. Anthropic uses `cache_control` on the `system` blocks
plus a `max_tokens=0` prefill (`warm_cache`); OpenAI uses
`prompt_cache_options.mode="explicit"` with `prompt_cache_breakpoint` markers
plus a stable `prompt_cache_key` derived from the prefix digest, so editing the
prompt rotates the key instead of colliding with stale entries. Implicit
breakpoints are useless here: they land after the varying user message, at a
position no second request shares. A server that rejects the fields is
downgraded once (`_downgrade_cache_mode`) rather than failing the run.

The prefix ends with a worked example: one complete two-storey house, without
`size` or `grade_y` so neither can be copied. It is not prose --
`tests/test_draft.py` parses it back out of the prompt, validates it, rasterizes
it and asserts the claims its own commentary makes (staircase enterable and
leavable, storeys walkable, every placed stair carrying a `facing`). A broken
example teaches broken geometry and the model cannot tell.

**Anything request-dependent that moves into `static` silently costs a full
re-read of the whole prefix on every request.** `DraftUsage` is the only signal
that this happened, which is why the split is carried all the way through:
`/v1` job `usage`, the planner's build rows, and the plan's `tokensUsed` in the
UI. `input_tokens` means the UNCACHED remainder on both providers -- OpenAI
reports the full prompt and the provider subtracts -- so `total_tokens` keeps
meaning "billed at the full rate" and the budget does not start counting cheap
cache reads.

## Configuration

Core settings use `PIPELINE_*`; provider settings use `PIPELINE_DRAFT_*`,
including the prompt-cache group (`_PROMPT_CACHE`, `_CACHE_TTL`,
`_OPENAI_CACHE_MODE`, `_CACHE_KEY_NAMESPACE`, `_CACHE_KEY_SHARDS`,
`_PREWARM_CACHE`).
When adding settings, update `config.py`, `draft/settings.py` or the planner's
`service/config.py`, validation, `.env.example`, tests, and operational docs.
A name with KEY, TOKEN, SECRET or PASSWORD in it goes into `PLAIN_SETTINGS` or
`PIPELINE_SECRETS` of `src/core/plainSettings.ts` too (round ct11;
`src/build/pipelinePaths.test.ts` fails until it does).

Provider keys are server-to-server secrets. They may come from
`PIPELINE_DRAFT_API_KEY` or `PIPELINE_PLANNER_LLM_API_KEY`, else
`ANTHROPIC_API_KEY` or `OPENAI_API_KEY` (the planner reads those two from the
process's environment only, not from `.env`); never log their values.

Both services answer under their own names only and to no other site's page
(the agent repository's round sec2; `building_inference/api/browser_guard.py`,
which the planner imports too). A browser on the same PC reaches 127.0.0.1, so
a page of any site could send them requests, and a page whose name is pointed
at 127.0.0.1 (DNS rebinding) could read and write as their own page; both spend
the owner's model key. So `Host` is a loopback name, the address the
connection came in on, or a name of `PIPELINE_ALLOWED_HOSTS` /
`PIPELINE_PLANNER_ALLOWED_HOSTS` (else 421 `wrong_host`), and an `Origin` other
than the service's own or the dashboard's dev server (:5173), or a
`Sec-Fetch-Site` other than `same-origin` or `none`, is 403 `from_a_web_page`;
a plain top-level navigation (a link followed) passes from anywhere, a frame
does not. Programs send neither header and are answered as before; the control
service and the supervisor pass `/api` on without the browser's `Origin` and
with its fetch metadata. A test client's base URL names the host it sends
(`http://planner`), and an in-process transport reports that name as the
server's address, which the guard takes as its own. FastAPI's `/docs` and
`/redoc` are off in both: they load unpinned scripts from a CDN into the
service's own origin. `/openapi.json` stays.

## Planner

`settlement-planner` is a separate process and a `/v1` client like the agent
(`src/build/inference.ts`) and the Mod. It owns site survey, zoning, roads,
deterministic foundation preparation, placement orchestration, history, and
its web UI. All building requests use the required LLM-draft path with
`seam_mode="none"`.

### HTTP layer

`create_app` builds the app and puts store, bus, settings and orchestrator on
`app.state`; the routes read them back off the request through `deps.py` and
close over nothing. That is what lets them live in `routers/` as plain modules,
one per resource, so a route is found by the URL it serves rather than by
scrolling one file. Adding a resource means a new module and one line in
`routers/__init__.py`.

The routers carry `prefix="/api"`, so their paths are written without it.

Every route that answers with JSON declares a `response_model` from
`responses.py`, and that document is what types the UI. The models are
declared rather than constructed: the routes still return the dicts
`serializers.py` builds and FastAPI validates them against the model on the
way out, with `response_model_exclude_unset` so an optional field that was
never set stays absent instead of becoming an explicit null. **A field added
to a serializer but not to its model is dropped silently** -- that is what the
filtering does -- so the two move together.

Regenerating after a model change is two commands, and
`test_the_committed_schema_matches_the_service` fails until they have been run:

```powershell
python tools/export_openapi.py
cd ui; npm run types
```

### Web UI

The UI lives in `ui/` and is a Svelte 5 + TypeScript application built by Vite.
`npm run build` writes into `src/settlement_planner/service/static`, which is
build output and gitignored: `service/app.py` mounts that directory unchanged,
so a checkout that has never been built serves no page at all rather than a
stale one. `npm run dev` serves it on :5173 and proxies `/api` to the planner
on :8768.

`ui/src/app.css` is the stylesheet, moved out of `static/` when that directory
became output. It stays the single source of the palette and of the plot status
colours, which the map canvas reads back through `getComputedStyle` so a legend
swatch and a rectangle cannot drift apart. Since the agent repository's round
ui1 it also holds the scales (type, space, radius, control height) as tokens:
new markup reads `var(--text-md)` or `var(--space-4)` instead of writing a
pixel value, and is put together from the components in `ui/src/ui/` (`Card`,
`Field`, `Badge`, `Tabs`, `Switch`, `ask()`, `toast()`, ...), which `#/kit`
shows on one page.

Reactivity is the point of the framework here, not decoration. `plot.updated`
arrives several times a second while a settlement builds, so an update must
reach one row and nothing else: `lib/planner.svelte.ts` holds the state as
runes and the components derive from it, which is what keeps a half-typed
prompt and the caret inside it alive while the building it describes changes
status. Form fields are seeded from the plot or the revision they belong to and
never from an update -- the predecessor reseeded them on every event and wiped
what was being typed.

The 3D viewer turns on a left drag, moves on a right drag or a Shift-drag and
zooms on the wheel. It opens on the building, not on the stored apply box: the
geometry response carries the draft box as `focus`.

The map and the 3D viewer stay imperative. `lib/map.ts` draws the canvas and is
called from a single `$effect`, so nothing has to remember to redraw; three.js
is a dynamic `import("three")` in `lib/viewer.ts`, which makes it a separate
chunk that arrives only when the 3D tab is opened.

`ui/src/lib/api-schema.d.ts` is generated from `ui/openapi.json` and
`types.ts` only renames what it exports, so the UI's types are the service's
response models rather than a second description of them. Narrow unions come
across: a plot status is `"planned" | "queued" | ...` in TypeScript too, which
is what makes a typo in one a compile error rather than a blank badge.

`tests/test_planner_ui.py` reads `ui/`, not the built bundle, so it runs
without Node. Controls and the endpoints they call move together with it.

Since the agent repository's round w7 the same build carries a second view,
the agents (`ui/src/agents/`), beside the planner's: `Shell.svelte` switches
between them and mounts the planner's `App.svelte` only when it is opened. The
agents' data comes from the agent process's control service (`/control`, in
the parent repository's `src/control/`), typed by importing its
`src/control/types.ts` as types only, the way the planner's are generated from
its OpenAPI document. That service serves this same build and passes `/api` on
to the planner; a page the planner serves has no `/control` and opens on the
planner as before. `npm run dev` proxies `/control` to :8770.

Since round ui1 `Shell.svelte` names the views in a sidebar and by the address:
`#/agents`, `#/usage`, `#/runs`, `#/build` (`lib/router.svelte.ts`; the reading
and writing of an address is the parent repository's `src/control/route.ts`,
with a test there). A view keeps its own part behind its name -- the planner
its selection as `#/build?settlement=…&plan=…` -- through `router.keep`, never
by writing `location.hash` itself: that is what once replaced another view's
name with the planner's selection. The addresses of before (`#planner`,
`#settlement=…&plan=…`) still open the same view.

Since round ui2 every view is drawn from the tokens and the kit. With the
control service there the page opens on `#/overview` (figures, then every
server's processes; a process opens in Agents); the settings form
(`agents/SettingsForm.svelte`) is the page `#/settings`, keyed by the process
chosen, or this dashboard's own service when none is, and says whose file it
shows. The agents' detail has the page's full width, and the structures are
its seventh tab (`DETAIL_TABS`). The charts' palette, `--viz-1` to `--viz-7`
and `--viz-grid`, is in `app.css` once, validated against `--panel`. A
question before what cannot be taken back is `ask()`, never the browser's
`confirm()`; what an action came to is a `toast()` as well as the status line.
Nothing a person reads is written below `--text-xs`, and no component writes a
colour of its own. The overlay (`ui/src/overlay/`) is drawn over video and is
left as it is.

`npm run dev` takes its proxies' targets from `DASHBOARD_PLANNER` and
`DASHBOARD_CONTROL` (defaults :8768 and :8770), so the page can be tried
against a planner and a control service of one's own. The control service
takes writes from its own page and from the dev server's (`DEV_ORIGINS` in
`src/control/server.ts`), so a save tried there is written by the service
`DASHBOARD_CONTROL` names: by default the one a run is using. Point
`DASHBOARD_CONTROL` at a control service of one's own to try writes.

A building's site is never refused over what nature left on it, and never
solved onto what somebody built. The terraformer fells whole trees, and since
the settlement run of 2026-11-29 also deadwood: a leafless straight run of
natural logs (a fallen tree's stump and trunk, a trunk whose crown is gone)
that touches nothing built. The solver offers a footprint only ground whose
every column the survey found natural (`Terrain.natural_ground`), so a plot
lands beside a structure instead of failing on it; a column of the transition
ring that has been built on since stays as captured and ends the grade there;
and a road keeps its shoulder, kerb and lamps off every building footprint of
its plan, built or not (`pave(keep_clear=...)`). A settlement's stored survey follows the planner's own earthwork (the agent
repository's round ct34): when a site's ground is prepared, its heights are
written into the survey and its footprint is marked not editable
(`Orchestrator._survey_follows`), because a foundation is bare earth until
its building stands and the next plot's grade would take it for a hill. A
site whose capture is still off the survey past the tolerance is solved once
more on the capture's own terrain (`terraform.capture_ground`) before it may
fail. Do not widen the tolerance instead: the plan would stay what it was. A plot that names no
clearance keeps five free blocks round it (`placement.DEFAULT_CLEARANCE`):
room for the stock road with a kerb each side, where three put the kerb on a
footprint.

Where two roads of a plan share ground, each column has one road: the one
that comes first in the plan's order (the agent repository's round ct7). The
router is told the height roads laid before hold across their bands
(`roads.road_levels`, `planning.laid_levels`) and a later road comes through
them at that height or pays `LEVEL_CLASH_COST`; the paver is told their columns
(`paving.road_claim`, read from the plan and never from the world) and writes,
clears and checks nothing there (`pave(yield_to=...)`). So no cell is in two
roads' work packages, and the result does not depend on which was built first.
A caller that paves a road without `yield_to` gets the town run's failures
back: a lane's slab refused as a protected block in a main street's headroom,
or two targets that want one cell two ways.

Nothing one plot's package does to the world may turn a later plot's stage
into an error (the agent repository's rounds ct34 to ct37; its
`docs/phases/ct36.md` lists every refusal and what becomes of it). The rules:
the planner's own earthwork is in the survey; whose a column is that two
plots could reshape is read from the plan, never from the world
(`Orchestrator._others_ground`: a footprint, a road's band, a wall's columns
are their plot's, built or not, and another site's grade ends there, at
the height that ground has by its plan: the ring's columns between a
building and a neighbour's floor or a lane lie on the line from one height
to the other, `terraform.plan_terraform(levels=...)`, and a town's other
districts' plots are neighbours as the plan's own are, round ct50); a
foreign block is context, cleared only when it is a builder's left-over
(`terraform.left_behind`), and a road leaves a column of its line to what
stands on it (`pave(leave_standing=...)`). A plot that fails all the same is
tried again by the orchestrator (`_fail`, `plot_tries`), then given up, and a
plot given up holds neither its plan's acceptance nor its district nor the
town. `tests/test_planner_neighbours.py` is the proof to keep green: a dense
quarter on a slope, in both build orders, with no try failed.

A helper block somebody left is not ground (the agent repository's round
ct35): a block of dirt, cobblestone, cobbled deepslate or netherrack with
nothing solid on any of its four sides (`paving.Canvas._left_behind`) is read
through by `ground_at` and cleared with a road's headroom. A bank of earth
and a lone block of anything else read as they did.

Paving runs against the world, not the survey, so it must survive ground that
moved since. Only the centreline is mandatory: a shoulder or kerb column the
world will not have is dropped and counted, and a column with no ground left
at all gets a bed the road builds for itself out of a block that does not
fall. Water is refused there, because a wet crossing is a deck or a bridge.

Crossings split at `MIN_BRIDGE_SPAN`. A shorter one stays in the road profile
with `shape="deck"` and the paver lays a boardwalk at the height the router
carried the road across at, writing nothing underneath. A longer one becomes a
`BRIDGE` plot. A deck follows the route's own grades, so a crossing between
banks of different heights is a ramp rather than a step at one end.

A bridge plot is applied like any other, so its box deletes what it covers.
Three rules keep that safe and none of them is a prompt: the box is trimmed
until it covers no building footprint and the site is dropped if it cannot be;
its apply box equals its draft box, because a blend ring would grow it back
over the neighbour it was cut away from; and the ground its deck lands on
travels as `/v1` keep regions, so the road surface at the landing, the
doorstep it may end at and the head height over both come back bit-exact.

A bridge box reaches its landing along the run and no further, and its
shoulder is measured across the deck only and scales with the span. Growing
both axes by it made every approach run three cells beside the deck and join
it sideways, and gave a 21-block crossing a 7-wide box for a 3-wide path.

Road materials default to `program.AUTO`. The survey carries heights, water
and editability and has never seen a block id, so `paving.resolve_road_style`
picks one family per segment from the ground the capture actually holds --
planks over sand, gravel through a forest, stone bricks on rock. The resolved
family is what the protected-block rule then reads: widening it to every
material the table can produce would make stone bricks unprotected everywhere.
`validate_road_style` is the one rule for a style, whether it came from the
composer or from the UI form.

Roads can be edited by hand. `planning.move_road` slides a road plot and
re-derives its whole profile against the ground it lands on -- a translation
is not a road -- snapping an end onto a doorway within `ROAD_SNAP`, which is
what makes attaching and detaching a connection a drag. `planning.add_road`
routes one between two chosen points through the ordinary router, so a
hand-drawn road goes around what a routed one does. Both are draft-time edits
and both refuse rather than approximate.

`PIPELINE_PLANNER_PLACEMENT=agents` makes agents the world (the agent
repository's round w5). The orchestrator's last step is then not
`world.apply` but `_hand_out`: a `WorkPackage` (models.py, the `packages`
table) with the target schematic of its box, served by
`routers/packages.py`. A building comes as two packages -- its prepared
ground (`prepare_terraform_capture`), handed out under the capture's world
lock while the draft runs, and the draft rebased onto the world as built --
and a road as one. `_world_clear` replaces the bare world lock: it is taken
only once no open package overlaps the box, because until then the world is
not in the state the planner decided. Claims and reports go through the
orchestrator (`claim_package`, `report_package`), which moves the plot and
build row with them; a stopped package is open again with its progress, a
failed one fails its plot. A plot whose packages are out is `building`
(models.py has its edges); a restart leaves it so, since the packages are rows,
and queues again what lost its worker (`recover`). Roads are claimed only once
every building of their plan has its package out (in admin mode: has been
placed or has ended; a road paved first leaves its cobblestone and lamps in a
building's site, which the terraform then refuses). The planner's undo hands
out an `undo` package (the build's layer toggled off against a fresh capture);
redo is a retry there. Admin mode (`world`, the default) is otherwise unchanged.

Admin mode needs no Fabric mod on a vanilla server since the agent
repository's round w8: its `src/build/adminWorld.ts` serves the same world
API from an observer bot (capture) and server commands (`setblock`/`fill ...
strict`, placement and undo), started with the planner by `npm run admin`. Each start
gives the planner an empty database in its own run folder; `--resume last`
(or `--resume <run folder>`) goes on with an earlier run's instead, used where
it lies, so a restart to load changed code keeps the settlement and its undo.
After every placement the planner reads the box back (`_settled_after`) and
keeps that as the build's after layer: a world API names every block with its
whole state, while a result may name one bare (`minecraft:lantern`), and a
history compared as text took such a cell for newer work and left it standing
on undo.

With `PIPELINE_PLANNER_OWNER_BUDGET_URL` (the agent repository's round w9;
`service/owner_budget.py`), the planner shares the owner's one budget, which
the agent's control service keeps. It asks before every model call it starts:
a spent budget keeps the plot queued like a plan's own `token_budget`, and a
composition is refused with 402. It reports every call it made (composer,
drafter per building, all input tokens with the cached ones) to
`POST /control/usage`. A service that does not answer never stops the planner.

The materials level is a plan's own (`Plan.materials`, the "Rare blocks" switch
of the plan panel), never a setting of the process: a setting meant a restart
for every settlement that wanted the other level. A new plan starts where the
placement puts it -- `survival` when agents build by hand, `any` in admin mode
(`PlannerSettings.default_materials`) -- and a revision keeps its parent's. It
is not geometry, so it may be switched on a released plan; it then holds for
the next composition and every building drafted after. The composer is told
the same level, because it writes the buildings' prompts.

A town is planned in districts (the agent repository's round ct1; its
`docs/plans/town-districts.md`). `town.py` is one model call that names the
districts and no building; `town_layout.py` lays them out as squares side by
side and sets a gate (two cells that touch) on every edge two of them share;
`service/towns.py` keeps the town as one document under one lock and plans a
district, when its site manager asks, as the ordinary settlement it is: one
composition, the fit to its buildings by placing the same program again (no
second model call), lanes, a main street from each gate, release. The fit is
a search (the agent repository's round ct31, `town_layout.Fit`): the first
ground is what the footprints need inside the border and beside their
streets' ways (`side_for_plots`), not the sketch from their number; a try on
ground inside the district's own is cut from the survey and writes nothing,
one that reaches past it is made the district's and read; the search ends on
the smallest ground it saw hold every building. Do not put a growth factor
back: a third more a side a try made a market of 110 by 110 out of one that
stands on 76. A district's area is its rectangle, so the solver and the router know
no ground outside it, and a plan that is a district says so in its note
(`models.DISTRICT_NOTE`), by which the orchestrator drafts districts in turn.

How close a settlement's buildings stand is a level, not a constant (the
agent repository's round ct21; `density.py`, which says why each number):
`dense`, `normal` (the default, and every number as it was) or `loose`. The
town call chooses it for a town and may give a district its own; a
settlement's composition chooses its own. It sets the ground a district is
first given, the clearance of a plot that names none (a plot's own always
wins) and the gap the fit loop reckons with, and the plan carries it. A
composition whose caller sized the ground for a level is told that level and
not asked. The agent's side holds the same table (`DENSITIES` in its
`src/build/packageTools.ts`); change both, and the two tests that hold them.

A district is a rectangle (the agent repository's round ct22): the town call
may give it a `proportion`, east-west to north-south. The layout keeps a
district's *area* as the side of its square (`side_length`, which the number
of buildings, the density and the fit loop set) and takes the rectangle from
area and proportion (`town_layout.size_for`), so nothing that sizes a district
knows of its shape. `LONG_SIDE_MAX` is not taste: a district's ground is read
by a site manager standing in its middle.

A plot is a box and its axes are free of each other (the agent repository's
round ct23): nothing forces a square, the solver does not turn a plot, and a
shape inside the box (an L, a yard) is what the plot's prompt says, because
the drafter reads nothing else. The composer is asked for footprints that fit
the building; keep its examples varied, since a model copies them. A district
is sized for its longest building too (`town_layout.side_for_plots`).

A town can have a wall (the agent repository's rounds ct19 and ct20). The
town call says whether, of what block and how high; `town_wall.py` works out
the rest from the districts' rectangles: the line (every cell of a district
that touches ground no district has, so it is closed for any shape), its
height (the wall walk a fixed height above the ground, never more than one off
its neighbour's, over all districts at once), towers, gates, and the pieces.
Three rules hold it together and none is a prompt. **The line is laid when the
last district is planned** (`Towns._lay_wall`), never district by district: a
district that is not fixed may still move, and a stretch on an edge a
neighbour then grows along would stand inside the town. The pieces are added
to plans that are released and at work, by `store.append_plots`, never by a
whole-list write. **A cell is the district's whose ground it is**, and inside
a district the earlier piece's, so no cell is in two plots. **Where a road and
the wall share a column the road has it up to its headroom** and the wall
begins above (`walling.raise_wall`), which is all a gate is; a road's kerb and
lamps keep off the wall's columns. A walled district's stored survey has the
ring along its edges marked not editable (`reserve_ground`): that one mask is
what keeps lanes and earthwork off the wall, so do not "repair" it. A `wall`
plot goes the way a road does (`_build_laid`, `LAID_KINDS`): after its plan's
buildings, onto the ground as captured, accepted by its own package once more.

A settlement that is no district can have a wall of its own (the agent
repository's round swall1): a choice of whoever asks for the settlement, not of
a town. `service/settlement_wall.py` is all of it and adds no geometry: the
line, its height, towers, gates and pieces are `town_wall.lay_wall` over the
settlement's one rectangle, the pieces are `wall` plots of its one plan and are
built as a town's are. The settlement keeps the choice (`Settlement.wall`:
material, height, the sides with a gate; `POST /settlements` with `wall`, or
`POST /plans/{id}/wall` with a body later), and four things follow from it.
Its stored survey has the ring reserved, as a walled district's has. Its
composition is told in the *request* that the wall is code's (`said`: a
sentence after the description, never in the system prompt, which stays the
cached one), and keeps the border and a way from each gate to the middle free
of buildings (`keep_room`, with `towns.keep_ways`). `POST /plans/{id}/wall`
lays the pieces and a street through each gate to the nearest road, after the
roads and before the release; it can be asked again and lays the same. And
because a road pass drops every planned plot that is no building, **the
release lays a wall that is missing**: do not count on the pieces being there
between the two. A building in the wall's line refuses a wall given later
(`wall_line_taken`, with the keys to move); a wall whose pieces are at work is
not laid anew (`wall_begun`); a district's plan has no wall of its own and is
refused. The agent repository repeats four of the numbers (`BORDER`,
`MIN_SIDE`, the height's range: `WALL` in its `src/build/packageTools.ts`);
`tests/test_planner_settlement_wall.py` fails when they change here.
`settlement_wall.said` is model-facing text: `tools/settlement_wall_series.py`
asks the real model with it, on flat ground or a stored survey.

A district's main streets are part of what its ground has to hold (the agent
repository's round ct30). Before the first building is placed, a way from
every gate the district would have on that ground to its middle is marked as
taken (`towns.keep_ways`), so buildings stand along the streets and not in
them; each gate's street then leads to that crossing (`_crossing`) and the
focal building is joined to it by `main-street-heart`. A street that finds no
way at the town's width is laid at a lane's width or one block wide and the
district's notes say so (`_street`): the castle town of 2026-12-01 placed
buildings first and found no way five wide between buildings three apart,
eight times. A walled district's buildings keep the ring and a lane's width
from its edge (`town_wall.BORDER`), so a street can run along the inside of
the wall. `tests/castle_town.py` plans that run's town again offline, with
the model's own answers and on the ground its site managers read; hold a
change of the layout, the fit or the streets against it.

The site managers are agent processes of their own and share only this
service: which district is whose (`claim`, held while its manager gives a
sign), their messages (`town_messages`), and a district's ground. For that
ground the planner calls no agent: `service/world_relay.py` keeps the question
(the world API's own request) under the district's channel until an agent
fetches and answers it, and `RoutedWorld` sends a build's world calls there
for a settlement that has a `world_channel` and to the one world API for every
other. Keep it that way: nothing between managers may need a file both can
read or a port an agent opens, because a manager may run on another machine.
Since eyes1 a settlement an agent asks for by itself is read the same way:
`POST /settlements` takes a `world_channel` (the agent's own,
`agent:<name>@<its world>`; `AGENT_CHANNEL`), surveys through it and keeps it
on the settlement, whose JSON says it as `worldChannel` so that an agent
tells whose world a settlement is. Two agents of one planner each read their
own ground so, in one world or two. Without a channel a settlement is read
through the one world API as before: the planner's own page, `npm run
world-api`, the admin mode. `tests/test_planner_settlement_eyes.py` holds it.
The world API's `not_loaded` is a world to wait for (`WorldNotLoaded`), not a
failed plot. `tools/town_series.py` measures the town call's prompt and a
district's description against the real model; run it when either changes.

Planner settings use `PIPELINE_PLANNER_*`. Its SQLite data and stored snapshots
are operational state; preserve them across restarts when history matters.

Released plans generate up to `PIPELINE_PLANNER_MAX_PARALLEL_BUILDS` drafts in
parallel (default 6), capped by the inference service's advertised per-key job
limit. The first generation of a process runs alone (`_generation_slot`): a
provider cache entry only becomes readable once the request writing it starts
responding, so fanning out cold has every parallel call pay the write premium
and read nothing. The gate opens even when that first build fails, or one bad
plot would serialise the settlement behind it. Built by agents, a plot keeps
its slot from its claim until it is applied or failed, so also while its work
packages wait for a builder; whose plot is next is `_claim`'s. A town's
districts take turns and share the slots among the site managers at work
(ct3). Since eyes2 the settlements agents asked for by themselves do the same,
by channel (`agents_channel`): the agent with the fewest plots at work is next,
none holds more than the slots divided by the agents whose settlements have
plots to build, one agent's plans go oldest first, and a settlement whose agent
does not fetch its channel's questions (`channel_listening`, the relay's
`listening`) is not tried and counts for no share: before, the oldest plan's
plot was claimed first whoever read its ground, so the first agent's buildings
held every slot and a settlement whose agent had left was tried for ever, each
try a worker waiting for ground nobody reads. A settlement with no channel
(the planner's page, the admin mode) is "oldest plan first" as before.
World capture and placement remain serial. Individual undo/redo layers
all overlapping before/after masks in the recorded placement order and toggles
only the selected structure against a fresh capture. Newer structures and
non-planner world edits are preserved, so a structure does not have to be
removed first merely because it was placed later.

## API and persistence details

- `GET /v1/health` and `/v1/capabilities` are unauthenticated discovery.
- A request under a name not the service's is 421 `wrong_host`, one of another
  site's page 403 `from_a_web_page`, both a Problem, before authentication
  (sec2; see Configuration).
- `POST /v1/generations` is multipart `request` + `context` and requires
  `Idempotency-Key`.
- SSE event ids come from SQLite and `Last-Event-ID` resumes replay.
- Result download is separate and carries ETag plus `X-Content-SHA256`.
- Context is deleted after success, failure, or cancel.
- Expiry deletes result blobs but preserves the job and usage record.
- SQLite schema additions must be nullable and listed in `_ADDED_COLUMNS`.

## Source map

```text
src/building_inference/
  api/app.py              HTTP routes and capability document
  config.py               core settings
  domain.py               public schemas and job values
  draft/                  production generation backend
  ports.py                backend/repository/storage interfaces
  service.py              control plane
  schematic.py            bounded Sponge-v2 IO
  sqlite_repository.py    durable jobs/events

src/settlement_planner/
  inference_client.py     /v1 client
  world_client.py         world API client
  service/                planner API, persistence and orchestrator
    app.py                composition root: lifespan, routers, static UI
    routers/              one module per resource, no state of its own
    deps.py               what a route reads off `app.state`
    schemas.py            request bodies
    responses.py          response models -- the source of the UI's types
    serializers.py        the dicts those models describe
    helpers.py            work the routers share

ui/                       the dashboard's page (Svelte 5, built by Vite): the planner, the agents, the Control page, the overlay
  src/lib/                state, API types, canvas map, 3D viewer
  src/components/         panels, dialogs and the three centre views
  src/ui/                 the page's own building blocks (ui1), shown at #/kit
```

The reviewed API contract is `openapi/building-inference-v1.yaml`.

## Tests and manual checks

Run:

```powershell
.\.venv\Scripts\python.exe -m pytest
```

The planner UI has its own checks, which need Node and are not part of pytest:

```powershell
cd ui; npm run check; npm run build
```

Provider calls use fakes in tests. The live LLM, planner browser UI, planner
SSE `StreamingResponse`, and full Minecraft/inference integration require
manual smoke tests; see "Running" and "Tests" in [README.md](README.md).

Preserve existing user changes. Avoid model/provider initialization at import
time.
