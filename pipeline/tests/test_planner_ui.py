"""What the UI is built from and what it asks for.

The page itself cannot be tested here -- it needs a browser -- but everything
it depends on can be: the controls exist and are wired to the endpoints they
claim, the map data has the shape the canvas draws from, and the geometry
payload matches what the reused viewer expects.

These read `ui/`, not the served bundle. The UI is a Vite build now, so
`service/static/` is output rather than source and may not exist at all on a
checkout that has never run `npm run build`; the sources are what a reviewer
changes and what these assertions are about. The one test that does need the
build says so and skips without it.
"""
from __future__ import annotations

import gzip
import pathlib
import re

import numpy as np
import pytest
from httpx import ASGITransport, AsyncClient

from building_inference.schematic import write_sponge_schematic
from settlement_planner.service.app import create_app
from settlement_planner.service.config import PlannerSettings
from settlement_planner.service.geometry import build_geometry, colour_for_block
from settlement_planner.service.terrain_io import shade
from settlement_planner.site import Terrain, UNKNOWN_SURFACE


UI = pathlib.Path(__file__).resolve().parents[1] / "ui"
BUILD = pathlib.Path(__file__).resolve().parents[1] / "src/settlement_planner/service/static"


def _read(*globs: str) -> str:
    """Everything under ui/src matching these globs, as one blob to grep."""
    parts = []
    for pattern in globs:
        for file in sorted((UI / "src").rglob(pattern)):
            parts.append(file.read_text(encoding="utf-8"))
    assert parts, globs
    return "\n".join(parts)


@pytest.fixture(scope="module")
def markup() -> str:
    """The component templates: what the page offers a person."""
    return _read("*.svelte")


@pytest.fixture(scope="module")
def source() -> str:
    """Everything: templates and the modules behind them."""
    return _read("*.svelte", "*.ts")


@pytest.fixture
def app(tmp_path):
    return create_app(
        PlannerSettings(_env_file=None, data_dir=tmp_path / "planner"), run_orchestrator=False
    )


@pytest.fixture
async def client(app):
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://planner") as http:
        async with app.router.lifespan_context(app):
            yield http


# ------------------------------------------------------------------ serving


def test_the_built_page_is_served_when_it_has_been_built():
    """The Vite build lands where FastAPI already mounts it."""
    index = BUILD / "index.html"
    if not index.is_file():
        pytest.skip("ui/ has not been built; run `npm run build` in ui/")
    page = index.read_text(encoding="utf-8")
    assert "Voxelborne" in page
    # The asset URLs must carry the mount prefix. Vite defaults to writing
    # /assets/..., which 404s behind a /static mount -- the one failure that
    # shows up in production and never in the dev server.
    assert '"/static/assets/' in page or "'/static/assets/" in page
    for asset in (BUILD / "assets").iterdir():
        assert asset.stat().st_size > 0, asset


def test_the_undo_controls_are_present_and_wired(markup, source):
    for label in ("Undo everything", "Undo", "Redo (free)"):
        assert label in markup, label
    assert "undoPlan" in source and "plotAction(\"undo\"" in source
    # Redo is free and says so, because the alternative (Retry) is not.
    assert "no tokens spent" in source


def test_the_revising_controls_are_present_and_wired(markup, source):
    for control in ("Reopen", "Revise", "Delete"):
        assert control in markup, control
    assert "reopenPlan" in source and "deletePlan" in source
    assert "deleteSettlement" in source
    # Both rules are the server's; the UI must not re-derive them, or it would
    # offer a button the server is about to refuse.
    assert "plan?.reopenable" in source
    assert "plan?.deletable" in source
    # A 204 returns null, which is what guard() returns on failure, so
    # deletions need their own wrapper rather than reusing it.
    assert "private async remove(" in source


def test_the_road_connection_toggle_is_present_and_wired(markup):
    assert "Joins the road network" in markup
    assert "draft.connect" in markup
    # The wet-facade fallback is worth saying out loud next to the control it
    # explains: an entrance over water is a jetty, not a failure.
    assert "jetty" in markup


def test_ground_floor_height_is_editable_manually(markup, source):
    assert "Ground floor (local Y)" in markup
    assert "draft.gradeY" in markup and "grade_y" in source
    assert "Compose" in markup and "/compose" in source
    # This is the one button in the plan panel that spends money, so it is the
    # one that has to say so before it is pressed.
    assert "costs tokens" in markup
    # Composition notes are not failures -- a harbour in a dry region, a
    # relation that could not be applied -- but they are the difference between
    # a surprising map and an explained one, so the page must surface them.
    assert "composed.notes" in source


def test_entrance_edits_survive_reload_and_do_not_echo_immutable_geometry(markup, source):
    assert "Main entrance facade" in markup and "Facade alignment" in markup
    assert "body.entrance = entrance" in source
    assert 'plot.kind === "building" && plot.movable' in source
    assert "selectionFromHash()" in source
    assert "rememberSelection()" in source


def test_the_editor_draft_is_not_overwritten_by_a_status_change(source):
    """A half-typed prompt has to survive its own building starting to build.

    app.js called showPlotEditor() from its plot.updated handler, which reset
    every field from the plot -- including the prompt someone was in the middle
    of typing, at exactly the moment they were most likely to be typing it. The
    seed is keyed to the selection here, so an update moves the status and
    leaves the draft alone. Same rule for the road-style form, which app.js
    reseeded from recountPlanStatuses() on every event.
    """
    assert "seededId" in source and "plot.id === seededId" in source
    assert "seededPlanId" in source and "plan.id === seededPlanId" in source


def test_the_roads_control_is_present_and_wired(markup, source):
    assert "Roads" in markup
    assert "layRoads" in source and "/roads" in source
    # Free, and the button says so: it sits beside one that is not.
    assert "a road is geometry" in markup
    # Drawn as the line it is. A diagonal segment's bounding box is mostly not
    # road, and filling it would say a settlement is paved over.
    assert "drawRoadPlot" in source
    assert "roadCells" in source


def test_the_road_style_editor_is_present_and_wired(markup, source):
    for field in ("Road surface block", "Road slab block", "Road stairs block", "Road width"):
        assert field in markup, field
    assert "saveRoadStyle" in source and "road_style" in source
    # "Match the ground" is the default and the reason the editor is worth
    # having: gravel is a fine forest path and a poor desert one.
    assert "Match the ground" in markup
    assert "ROAD_PRESETS" in source and '"auto"' in source


def test_roads_can_be_moved_and_drawn_by_hand(markup, source):
    assert "Draw road" in markup
    assert "/roads/draw/check" in source and "/roads/draw" in source
    # The check runs before anything is added, and draws the route it found
    # rather than a straight rubber band between the two clicks.
    assert "drawDrawnRoad" in source
    # A road is pinned, so the drag gate cannot be `movable`: that one is about
    # whether the solver may move it.
    assert "plot.draggable" in source


def test_the_program_tab_is_present_and_wired(markup, source):
    assert "Program" in markup
    assert "/compositions" in source
    # Lazily, like three.js: a plan made by hand has no program to fetch.
    assert "this.compositions = null" in source
    # The prompts are long, so they go behind a native disclosure rather than
    # being pasted into the panel.
    assert "<details" in markup


def test_three_is_bundled_and_loaded_only_when_the_3d_tab_is_opened(source):
    """The map must not pay for the viewer, and must not need a CDN.

    app.js had no build step and imported three.js straight from unpkg, with a
    comment about a LAN Minecraft server having no route to it. There is a
    bundler now, so the honest version of that rule is: three.js ships with the
    app, and still arrives only when someone asks for it.
    """
    # No module may be fetched from a URL at runtime -- that is what tied the
    # viewer to a CDN. Written as the import form rather than as the hostname,
    # so a comment explaining the history does not fail its own test.
    assert 'import("http' not in source
    assert 'import "http' not in source
    assert 'from "http' not in source
    # Dynamic, so Vite splits it into its own chunk and the map never loads it.
    assert 'await import("three")' in source
    assert 'from "three"' not in source


def test_editor_help_is_compact_hoverable_and_keyboard_accessible(markup):
    styles = (UI / "src/app.css").read_text(encoding="utf-8")
    assert 'class="info-tip' in markup
    assert 'role="tooltip"' in markup
    assert 'tabindex="0"' in markup
    assert "<small>" not in markup and 'class="hint"' not in markup
    assert ".info-tip:hover > .info-popover" in styles
    assert ".info-tip:focus > .info-popover" in styles
    # Runtime terrain and placement details also live behind their two icons,
    # rather than adding ever more lines above the action buttons.
    assert "Terrain fit information" in markup
    assert "Placement intent information" in markup
    # Cancel stays in the same compact action grid even for decomposed plans.
    assert 'class="plot-actions"' in markup
    assert "Cancel" in markup


def test_clickable_rows_can_be_reached_with_a_keyboard(markup):
    """The lists are how you pick a plot, so they cannot be mouse-only.

    The <li> rows in app.js carried a click listener and nothing else: tab
    never landed on them and Enter did nothing. They are listbox options now,
    which is what a single-select list of things actually is.
    """
    assert 'role="listbox"' in markup
    assert 'role="option"' in markup
    assert "onkeydown" in markup


def test_every_response_is_described_by_a_schema():
    """No route may answer with an undescribed object.

    Before the response models the planner's OpenAPI document said
    `{"type": "object", "additionalProperties": true}` for every single route,
    which is the same as saying nothing -- and it is why `ui/` had to be typed
    by hand. A route added without a `response_model` puts that back one
    endpoint at a time, so it fails here instead.
    """
    from settlement_planner.service.app import create_app
    from settlement_planner.service.config import PlannerSettings

    spec = create_app(PlannerSettings(_env_file=None), run_orchestrator=False).openapi()
    # The event stream is text/event-stream, not a JSON body -- its shape is
    # the events themselves, which the status endpoints stay canonical for.
    streaming = {"/api/events"}
    vague = []
    for path, ops in spec["paths"].items():
        if path in streaming:
            continue
        for method, op in ops.items():
            ok = op.get("responses", {}).get("200") or op.get("responses", {}).get("201")
            if not ok:
                continue
            content = ok.get("content", {})
            if content and "application/json" not in content:
                # A download (a package's schematic) declares its own media
                # type: bytes, not an object to describe.
                continue
            schema = content.get("application/json", {}).get("schema", {})
            if not schema.get("$ref"):
                vague.append(f"{method.upper()} {path}")
    assert not vague, f"responses with no schema: {vague}"


def test_the_committed_schema_matches_the_service():
    """`ui/openapi.json` is generated, and the UI's types come from it.

    A response model edited without re-exporting leaves the UI typed against
    the old shape -- which typechecks, and is wrong. Regenerate with
    `python tools/export_openapi.py` (then `npm run types` in ui/).
    """
    import json

    from settlement_planner.service.app import create_app
    from settlement_planner.service.config import PlannerSettings

    committed = json.loads((UI / "openapi.json").read_text())
    current = create_app(PlannerSettings(_env_file=None), run_orchestrator=False).openapi()
    assert committed == current, "ui/openapi.json is stale; run tools/export_openapi.py"


def test_the_ui_types_are_generated_from_that_schema(source):
    """The hand-written type list is gone, and must not come back."""
    generated = (UI / "src/lib/api-schema.d.ts").read_text()
    assert "PlotOut" in generated and "PlanOut" in generated
    # The narrow unions are the point: a status typo has to be a type error.
    assert '"planned" | "queued"' in generated
    assert 'from "./api-schema"' in source


def test_a_plot_with_the_agents_has_its_colour_its_swatch_its_badge_and_can_be_cancelled():
    """Built by agents a plot stays ``building`` for minutes: it is seen as such."""
    generated = (UI / "src/lib/api-schema.d.ts").read_text()
    assert '"preview" | "building" | "applied"' in generated
    css = (UI / "src/app.css").read_text()
    assert "--s-building:" in css and ".s-building" in css and ".item-badge" in css
    legend = (UI / "src/components/MapStage.svelte").read_text()
    assert 'class="swatch s-building"' in legend
    row = (UI / "src/components/PlotRow.svelte").read_text()
    assert 'plot.status === "building"' in row and 'class="item-badge"' in row
    editor = (UI / "src/components/PlotEditor.svelte").read_text()
    assert '["queued", "generating", "preview", "building"]' in editor


# ---------------------------------------------------------------- map data


def test_shading_normalises_height_and_keeps_unknown_separate():
    surface = np.full((8, 8), 64, dtype=np.int64)
    surface[0, 0] = 60
    surface[7, 7] = 100
    surface[4, 4] = UNKNOWN_SURFACE
    water = np.zeros((8, 8), dtype=bool)
    water[1, 1] = True

    payload = shade(Terrain(origin=(10, 20), surface=surface, water=water))

    assert payload["origin"] == [10, 20]
    assert payload["size"] == [8, 8]
    assert payload["heightRange"] == [60, 100]
    # The canvas draws relief, so the ramp is normalised server-side rather
    # than making the client scan the array to find the extremes first.
    assert payload["shade"][0][0] == 0
    assert payload["shade"][7][7] == 255
    # Unsurveyed is the one hard refusal the solver makes, so it stays a
    # separate channel instead of being folded into "dark ground".
    assert payload["known"][4][4] == 0
    assert payload["known"][0][0] == 1
    assert payload["water"][1][1] == 1


def test_shading_survives_terrain_nobody_has_looked_at():
    surface = np.full((4, 4), UNKNOWN_SURFACE, dtype=np.int64)
    payload = shade(Terrain(origin=(0, 0), surface=surface, water=np.zeros((4, 4), dtype=bool)))

    assert payload["knownFraction"] == 0.0
    assert payload["heightRange"] == [0, 0]


async def test_terrain_is_downsampled_on_request(client):
    created = (
        await client.post(
            "/api/settlements",
            json={"name": "Big", "origin": [0, 0], "size": [200, 160], "source": "flat"},
        )
    ).json()
    settlement_id = created["settlement"]["id"]

    coarse = (await client.get(f"/api/settlements/{settlement_id}/terrain?step=8")).json()

    assert coarse["size"] == [25, 20]
    assert coarse["step"] == 8
    assert len(coarse["shade"]) == 25 and len(coarse["shade"][0]) == 20


# ---------------------------------------------------------------- geometry


def house_schematic() -> bytes:
    """A 6x5x6 hollow box of planks with a stone floor."""
    width, height, length = 6, 5, 6
    palette = ["minecraft:air", "minecraft:oak_planks", "minecraft:stone"]
    data = [0] * (width * height * length)

    def put(x, y, z, value):
        data[y * length * width + z * width + x] = value

    for x in range(width):
        for z in range(length):
            put(x, 0, z, 2)
            put(x, height - 1, z, 1)
            for y in range(1, height - 1):
                if x in (0, width - 1) or z in (0, length - 1):
                    put(x, y, z, 1)
    return write_sponge_schematic(width, height, length, 3465, palette, data)


def test_geometry_is_the_shape_the_reused_viewer_draws():
    geometry = build_geometry(house_schematic(), geometry_id="bld_1", max_bytes=1 << 20)

    assert geometry["dimensions"] == [6, 5, 6]
    assert geometry["groups"]
    for group in geometry["groups"]:
        # The viewer's flat-colour path: empty texture names plus a colour int.
        # Taking it is what lets the planner reuse the viewer with no Minecraft
        # asset extraction at all.
        assert group["textures"] == ["", "", "", "", "", ""]
        assert isinstance(group["color_int"], int)
        assert group["count"] * 3 == len(group["positions"])
        assert len(group["info_indices"]) == group["count"]


def test_the_camera_is_told_where_the_building_is_inside_its_apply_box():
    """A stored result is the whole apply box, and the building a small part of it.

    The net-loft of the settlement run of 2026-11-29: a box of 41 by 74 by 43
    for a loft of 11 by 9 by 13. Framed whole, the building was a speck near
    the floor of the view.
    """
    from settlement_planner.service.geometry import geometry_focus

    apply_box = ((216, 39, -40), (256, 112, 2))
    draft_box = ((231, 61, -25), (241, 69, -13))

    assert geometry_focus(apply_box, draft_box, [41, 74, 43]) == [[15, 22, 15], [25, 30, 27]]
    # A road is its whole box, and a build without boxes has nothing narrower either.
    assert geometry_focus(apply_box, apply_box, [41, 74, 43]) is None
    assert geometry_focus(None, draft_box, [41, 74, 43]) is None


def test_the_materials_level_is_switched_on_the_plan_panel_not_in_an_environment_file():
    """The owner's rule of 2026-11-29: it goes through the dashboard.

    A setting of the process meant a restart for every settlement that wanted
    the other level, so the planner has none; the plan carries it and the plan
    panel switches it, with the endpoint it calls.
    """
    panel = (UI / "src" / "components" / "PlanPanel.svelte").read_text(encoding="utf-8")
    assert 'label="Rare blocks"' in panel and "planner.saveMaterials(" in panel
    state = (UI / "src" / "lib" / "planner.svelte.ts").read_text(encoding="utf-8")
    assert "{ materials: level }" in state
    env_example = (UI.parent / ".env.example").read_text(encoding="utf-8")
    assert "PIPELINE_PLANNER_MATERIALS" not in env_example


def test_a_building_is_drawn_with_its_seam_and_not_with_its_whole_site():
    """The owner's wish of 2026-11-29: "only buildings with the seam edge, not everything".

    The net-loft again: an apply box of 41 by 74 by 43 for a building of 11 by
    9 by 13. Its own view is the building, the seam ring round it and three
    layers of ground under it.
    """
    from settlement_planner.service.geometry import BUILDING_VIEW_DEPTH, building_window

    apply_box = ((216, 39, -40), (256, 112, 2))
    draft_box = ((231, 61, -25), (241, 69, -13))
    window = building_window(apply_box, draft_box, [41, 74, 43], margin=2)
    assert window == ((13, 22 - BUILDING_VIEW_DEPTH, 13), (27, 30, 29))
    # A seam wider than the stored box is cut at the box, never read past it.
    assert building_window(apply_box, draft_box, [41, 74, 43], margin=40) == ((0, 19, 0), (40, 30, 42))
    # A road is its whole box: nothing narrower to draw.
    assert building_window(apply_box, apply_box, [41, 74, 43], margin=2) is None
    assert building_window(None, draft_box, [41, 74, 43], margin=2) is None

    whole = build_geometry(house_schematic(), geometry_id="bld_1", max_bytes=1 << 20)
    part = build_geometry(
        house_schematic(), geometry_id="bld_1", max_bytes=1 << 20, window=((1, 0, 1), (4, 2, 4))
    )
    assert part["dimensions"] == [4, 3, 4]
    assert 0 < part["rendered_blocks"] < whole["rendered_blocks"]
    for group in part["groups"]:
        xs, ys, zs = group["positions"][0::3], group["positions"][1::3], group["positions"][2::3]
        assert max(xs) <= 3 and max(ys) <= 2 and max(zs) <= 3 and min(xs + ys + zs) >= 0


def test_the_3d_view_follows_the_chosen_plot_and_asks_for_the_building_alone():
    """A building was only reachable through its row in the History, and then
    drawn with its whole site. Choosing a plot shows its newest build; the
    viewer asks for the building's own view unless the surroundings are wanted."""
    state = (UI / "src" / "lib" / "planner.svelte.ts").read_text(encoding="utf-8")
    assert "showSelectedBuild()" in state.split("select(key: string | null): void {", 1)[1].split("}", 1)[0]
    viewer = (UI / "src" / "lib" / "viewer.ts").read_text(encoding="utf-8")
    assert "/geometry?scope=${scope}" in viewer and 'scope: GeometryScope = "building"' in viewer
    stage = (UI / "src" / "components" / "ViewerStage.svelte").read_text(encoding="utf-8")
    assert "Show surroundings" in stage and "has not been built yet" in stage


def test_the_3d_view_can_be_moved_as_well_as_turned():
    """Turning alone left a build that was off centre out of reach.

    The right button (or Shift with the left) slides the view, so the browser's
    menu over the canvas has to stay shut; and the canvas is laid out at the
    stage's size, not at its drawing size, which on a screen of two device
    pixels to one was twice the stage and showed a quarter of the picture.
    """
    viewer = (UI / "src" / "lib" / "viewer.ts").read_text(encoding="utf-8")
    assert "function panBy(" in viewer
    assert '"contextmenu"' in viewer
    assert "geometry.focus" in viewer
    css = (UI / "src" / "app.css").read_text(encoding="utf-8")
    rule = css[css.index("#viewer canvas {") :].split("}", 1)[0]
    assert "width: 100%" in rule and "height: 100%" in rule


def test_geometry_sends_the_surface_not_the_volume():
    geometry = build_geometry(house_schematic(), geometry_id="bld_1", max_bytes=1 << 20)

    # A building is mostly interior. Every solid voxel here happens to be on a
    # face, but the enclosed-voxel cull must not have dropped any of them.
    assert geometry["rendered_blocks"] == geometry["total_solid_blocks"]
    assert geometry["total_solid_blocks"] > 0


def test_a_fully_enclosed_voxel_is_never_sent():
    # 3x3x3 of solid stone: the middle one can never be seen from anywhere.
    palette = ["minecraft:air", "minecraft:stone"]
    data = [1] * 27
    payload = write_sponge_schematic(3, 3, 3, 3465, palette, data)

    geometry = build_geometry(payload, geometry_id="bld_1", max_bytes=1 << 20)

    assert geometry["total_solid_blocks"] == 27
    assert geometry["rendered_blocks"] == 26


def test_an_empty_build_draws_nothing_rather_than_failing():
    payload = write_sponge_schematic(4, 4, 4, 3465, ["minecraft:air"], [0] * 64)

    geometry = build_geometry(payload, geometry_id="bld_1", max_bytes=1 << 20)

    assert geometry["groups"] == []
    assert geometry["total_solid_blocks"] == 0


def test_colours_are_recognisable_without_any_asset_lookup():
    assert colour_for_block("minecraft:water") == "#2d77c8"
    assert colour_for_block("minecraft:oak_planks") == "#b9844c"
    # Colour words win over material words, so red wool is red and not grey.
    assert colour_for_block("minecraft:red_wool") == "#b93a36"
    # Specific before generic: deepslate must not resolve as stone.
    assert colour_for_block("minecraft:deepslate_bricks") == "#4a4a52"
    assert colour_for_block("minecraft:some_unknown_thing") == "#9aa1a8"


async def test_the_geometry_endpoint_reports_a_build_with_nothing_to_draw(client, app):
    created = (
        await client.post(
            "/api/settlements",
            json={"name": "Riverbend", "origin": [0, 0], "size": [64, 64], "source": "flat"},
        )
    ).json()
    plan_id = created["plan"]["id"]
    await client.post(
        f"/api/plans/{plan_id}/plots",
        json={"key": "hall", "prompt": "a hall", "size": [8, 6, 8]},
    )
    store = app.state.store
    plot = (await store.plots(plan_id))[0]
    from settlement_planner.service.models import Build
    from settlement_planner.service.store import new_id

    build = await store.create_build(
        Build(id=new_id("bld"), plot_id=plot.id, plan_id=plan_id)
    )

    missing = await client.get(f"/api/builds/{build.id}/geometry")
    assert missing.status_code == 409

    build.result_key = store.blobs.put(house_schematic(), suffix="schem")
    await store.update_build(build)
    ready = await client.get(f"/api/builds/{build.id}/geometry")

    assert ready.status_code == 200
    assert ready.json()["dimensions"] == [6, 5, 6]


async def test_an_unknown_build_is_a_clean_404(client):
    assert (await client.get("/api/builds/bld_nope/geometry")).status_code == 404


def test_every_dialog_can_be_cancelled_with_its_fields_empty():
    """A Cancel that is a submit button runs the form's validation first, so a
    required field left empty kept the dialog open. Every dialog form's Cancel
    skips validation; the primary button still validates."""
    dialogs = [
        file
        for file in sorted((UI / "src").rglob("*.svelte"))
        if 'method="dialog"' in file.read_text(encoding="utf-8")
    ]
    assert len(dialogs) >= 3, dialogs
    for file in dialogs:
        text = file.read_text(encoding="utf-8")
        cancels = re.findall(r'<button[^>]*value="cancel"[^>]*>', text)
        assert cancels, file.name
        for button in cancels:
            assert 'type="button"' in button or "formnovalidate" in button, (file.name, button)
        primaries = re.findall(r'<button[^>]*class="primary"[^>]*>', text)
        assert primaries and all("formnovalidate" not in b for b in primaries), file.name
        # Escape leaves returnValue as it was, so it must be cleared on close.
        assert 'returnValue = ""' in text, file.name
