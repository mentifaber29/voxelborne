"""SQLite persistence for the planner.

Everything the planner knows lives here, because everything it knows has to
survive a restart. That is not a general preference -- it is the one property
that makes the planner able to own undo. The mod hands back a pre-placement
snapshot and forgets it; if this process lost the row that points at that
snapshot, the building would be unbuildable-back forever.

Blobs (terrain surveys, undo snapshots) go to the filesystem beside the
database rather than into it, matching the sibling inference service: the rows
stay small enough to read in one go, and a hundred-building settlement's
snapshots do not end up in every copy of the database file.
"""
from __future__ import annotations

import hashlib
import json
import secrets
from dataclasses import replace
from datetime import datetime
from pathlib import Path
from typing import Any, Iterable

import aiosqlite

from settlement_planner.placement import TerrainFit
from settlement_planner.program import EntranceIntent, RoadStyle
from settlement_planner.service.models import (
    Build,
    BuildStage,
    CompositionRecord,
    PackageKind,
    PackageStatus,
    Plan,
    PlanStatus,
    Plot,
    PlotKind,
    PlotStatus,
    ResolvedEntrance,
    RoadPoint,
    Region,
    Settlement,
    WorkPackage,
    decode_json,
    encode_json,
    utcnow,
)

SCHEMA = """
PRAGMA journal_mode = WAL;

CREATE TABLE IF NOT EXISTS settlements (
    id           TEXT PRIMARY KEY,
    name         TEXT NOT NULL,
    dimension    TEXT NOT NULL,
    origin_x     INTEGER NOT NULL,
    origin_z     INTEGER NOT NULL,
    size_x       INTEGER NOT NULL,
    size_z       INTEGER NOT NULL,
    terrain_key  TEXT,
    created_at   TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS plans (
    id            TEXT PRIMARY KEY,
    settlement_id TEXT NOT NULL REFERENCES settlements(id) ON DELETE CASCADE,
    revision      INTEGER NOT NULL,
    status        TEXT NOT NULL,
    parent_id     TEXT,
    note          TEXT NOT NULL DEFAULT '',
    blend_margin  INTEGER NOT NULL DEFAULT 8,
    token_budget  INTEGER,
    road_style    TEXT,
    materials     TEXT,
    density       TEXT,
    created_at    TEXT NOT NULL,
    released_at   TEXT,
    UNIQUE (settlement_id, revision)
);

CREATE TABLE IF NOT EXISTS plots (
    id            TEXT PRIMARY KEY,
    plan_id       TEXT NOT NULL REFERENCES plans(id) ON DELETE CASCADE,
    key           TEXT NOT NULL,
    prompt        TEXT NOT NULL,
    size          TEXT NOT NULL,
    grade_y       INTEGER NOT NULL DEFAULT 1,
    labels        TEXT NOT NULL DEFAULT '[]',
    anchor        TEXT,
    clearance     INTEGER NOT NULL DEFAULT 3,
    priority      INTEGER NOT NULL DEFAULT 0,
    flatness_pull REAL NOT NULL DEFAULT 2.0,
    water_pull    REAL NOT NULL DEFAULT 24.0,
    max_relief    INTEGER,
    pinned        INTEGER NOT NULL DEFAULT 0,
    origin        TEXT,
    ground        INTEGER,
    fit           TEXT,
    status        TEXT NOT NULL DEFAULT 'planned',
    status_detail TEXT NOT NULL DEFAULT '',
    rejection     TEXT NOT NULL DEFAULT '',
    source_plot_id TEXT,
    position      INTEGER NOT NULL DEFAULT 0,
    kind          TEXT NOT NULL DEFAULT 'building',
    zone          TEXT NOT NULL DEFAULT '',
    avoid         TEXT NOT NULL DEFAULT '[]',
    road_cells    TEXT NOT NULL DEFAULT '[]',
    entrance      TEXT NOT NULL DEFAULT '{}',
    resolved_entrance TEXT,
    connect       INTEGER NOT NULL DEFAULT 1,
    road_profile  TEXT NOT NULL DEFAULT '[]',
    keeps         TEXT NOT NULL DEFAULT '[]',
    updated_at    TEXT NOT NULL,
    UNIQUE (plan_id, key)
);

CREATE TABLE IF NOT EXISTS compositions (
    id            TEXT PRIMARY KEY,
    plan_id       TEXT NOT NULL REFERENCES plans(id) ON DELETE CASCADE,
    prompt        TEXT NOT NULL,
    model         TEXT NOT NULL DEFAULT '',
    input_tokens  INTEGER NOT NULL DEFAULT 0,
    output_tokens INTEGER NOT NULL DEFAULT 0,
    cache_read_tokens  INTEGER NOT NULL DEFAULT 0,
    cache_write_tokens INTEGER NOT NULL DEFAULT 0,
    plots         INTEGER NOT NULL DEFAULT 0,
    zones         INTEGER NOT NULL DEFAULT 0,
    program_key   TEXT,
    detail        TEXT NOT NULL DEFAULT '',
    created_at    TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS builds (
    id            TEXT PRIMARY KEY,
    plot_id       TEXT NOT NULL REFERENCES plots(id) ON DELETE CASCADE,
    plan_id       TEXT NOT NULL,
    stage         TEXT NOT NULL,
    detail        TEXT NOT NULL DEFAULT '',
    job_id        TEXT,
    request_id    TEXT,
    apply_box     TEXT,
    draft_box     TEXT,
    snapshot_key  TEXT,
    result_key    TEXT,
    placement_id  TEXT,
    model         TEXT NOT NULL DEFAULT '',
    input_tokens  INTEGER NOT NULL DEFAULT 0,
    output_tokens INTEGER NOT NULL DEFAULT 0,
    cache_read_tokens  INTEGER NOT NULL DEFAULT 0,
    cache_write_tokens INTEGER NOT NULL DEFAULT 0,
    applied_at    TEXT,
    created_at    TEXT NOT NULL,
    updated_at    TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS packages (
    id               TEXT PRIMARY KEY,
    plan_id          TEXT NOT NULL,
    plot_id          TEXT NOT NULL,
    build_id         TEXT NOT NULL,
    plot_key         TEXT NOT NULL,
    kind             TEXT NOT NULL,
    box              TEXT NOT NULL,
    schematic_key    TEXT NOT NULL,
    schematic_sha256 TEXT NOT NULL,
    to_do            INTEGER NOT NULL DEFAULT 0,
    status           TEXT NOT NULL,
    agent            TEXT NOT NULL DEFAULT '',
    placed           INTEGER NOT NULL DEFAULT 0,
    left_to_do       INTEGER NOT NULL DEFAULT 0,
    missing          TEXT NOT NULL DEFAULT '{}',
    problems         TEXT NOT NULL DEFAULT '[]',
    detail           TEXT NOT NULL DEFAULT '',
    created_at       TEXT NOT NULL,
    updated_at       TEXT NOT NULL,
    claimed_at       TEXT,
    finished_at      TEXT
);

-- ct1: a town is its districts, each an ordinary settlement. The town is one
-- document (the districts' rectangles, states, managers and gates change
-- together, under one lock); the managers' messages are rows, because they
-- are fetched by number.
CREATE TABLE IF NOT EXISTS towns (
    id          TEXT PRIMARY KEY,
    name        TEXT NOT NULL,
    created_at  TEXT NOT NULL,
    doc         TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS town_messages (
    seq         INTEGER PRIMARY KEY AUTOINCREMENT,
    town_id     TEXT NOT NULL REFERENCES towns(id) ON DELETE CASCADE,
    sender      TEXT NOT NULL,
    recipient   TEXT NOT NULL DEFAULT '',
    text        TEXT NOT NULL,
    created_at  TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS town_messages_by_town ON town_messages (town_id, seq);
CREATE INDEX IF NOT EXISTS plans_by_settlement ON plans (settlement_id, revision DESC);
CREATE INDEX IF NOT EXISTS packages_by_status ON packages (status, created_at);
CREATE INDEX IF NOT EXISTS packages_by_build ON packages (build_id);
CREATE INDEX IF NOT EXISTS plots_by_plan ON plots (plan_id, position);
CREATE INDEX IF NOT EXISTS builds_by_plot ON builds (plot_id, created_at DESC);
CREATE INDEX IF NOT EXISTS builds_by_plan ON builds (plan_id);
CREATE INDEX IF NOT EXISTS compositions_by_plan ON compositions (plan_id, created_at DESC);
"""

#: Columns added after the first release. ``CREATE TABLE IF NOT EXISTS`` leaves
#: an existing database on its old schema, so a new column has to be added
#: explicitly or a planner that has already planned something stops opening.
#: Deliberately not a schema-version system: every entry must be nullable or
#: carry a literal default, which keeps the migration a one-liner and keeps it
#: honest about what it can express. Matches the sibling inference repository's
#: ``_ADDED_COLUMNS``.
_ADDED_COLUMNS: tuple[tuple[str, str, str], ...] = (
    ("plots", "kind", "TEXT NOT NULL DEFAULT 'building'"),
    ("plots", "zone", "TEXT NOT NULL DEFAULT ''"),
    ("plots", "avoid", "TEXT NOT NULL DEFAULT '[]'"),
    ("plots", "road_cells", "TEXT NOT NULL DEFAULT '[]'"),
    ("plots", "grade_y", "INTEGER NOT NULL DEFAULT 1"),
    ("plots", "entrance", "TEXT NOT NULL DEFAULT '{}'"),
    ("plots", "resolved_entrance", "TEXT"),
    ("plots", "road_profile", "TEXT NOT NULL DEFAULT '[]'"),
    ("plots", "connect", "INTEGER NOT NULL DEFAULT 1"),
    ("plots", "keeps", "TEXT NOT NULL DEFAULT '[]'"),
    ("plans", "road_style", "TEXT"),
    # NULL in a row written before the column: read as the process's default.
    ("plans", "materials", "TEXT"),
    # NULL in a row written before the column: normal, which is what it was planned with.
    ("plans", "density", "TEXT"),
    ("builds", "applied_at", "TEXT"),
    ("builds", "cache_read_tokens", "INTEGER NOT NULL DEFAULT 0"),
    ("builds", "cache_write_tokens", "INTEGER NOT NULL DEFAULT 0"),
    ("compositions", "cache_read_tokens", "INTEGER NOT NULL DEFAULT 0"),
    ("compositions", "cache_write_tokens", "INTEGER NOT NULL DEFAULT 0"),
    # ct1: NULL for every settlement that is no district: its world is the one world API.
    ("settlements", "world_channel", "TEXT"),
    # swall1: NULL for every settlement without a wall of its own, which is every one of before.
    ("settlements", "wall", "TEXT"),
)


def new_id(prefix: str) -> str:
    """Short, sortable-enough, and readable in a URL and a log line."""
    return f"{prefix}_{secrets.token_hex(8)}"


class BlobStore:
    """Terrain surveys and undo snapshots, on disk beside the database."""

    def __init__(self, directory: Path) -> None:
        self.directory = Path(directory)
        self.directory.mkdir(parents=True, exist_ok=True)

    def put(self, payload: bytes, *, suffix: str = "bin") -> str:
        # Content-addressed: re-storing an identical survey costs nothing, and
        # a key is enough to verify what it points at.
        digest = hashlib.sha256(payload).hexdigest()
        key = f"{digest}.{suffix}"
        path = self.directory / key
        if not path.exists():
            temporary = path.with_suffix(path.suffix + ".part")
            temporary.write_bytes(payload)
            temporary.replace(path)
        return key

    def get(self, key: str) -> bytes:
        path = self._resolve(key)
        if not path.exists():
            raise KeyError(key)
        return path.read_bytes()

    def exists(self, key: str) -> bool:
        try:
            return self._resolve(key).exists()
        except ValueError:
            return False

    def delete(self, key: str) -> None:
        self._resolve(key).unlink(missing_ok=True)

    def _resolve(self, key: str) -> Path:
        # Keys are ours, but they arrive back through HTTP round trips, so a
        # traversal attempt is refused rather than trusted.
        if "/" in key or "\\" in key or key.startswith("."):
            raise ValueError(f"invalid blob key: {key!r}")
        return self.directory / key


class PlannerStore:
    """Async SQLite access. One connection, one local process."""

    def __init__(self, database_path: Path, blobs: BlobStore) -> None:
        self.database_path = Path(database_path)
        self.blobs = blobs
        #: What a plan stored without a materials level is read as: the level
        #: a new plan of this process starts with (the app sets it from who
        #: places the blocks). Only rows older than the column have none.
        self.default_materials = "any"
        self._connection: aiosqlite.Connection | None = None

    async def open(self) -> "PlannerStore":
        self.database_path.parent.mkdir(parents=True, exist_ok=True)
        self._connection = await aiosqlite.connect(self.database_path)
        self._connection.row_factory = aiosqlite.Row
        await self._connection.execute("PRAGMA foreign_keys = ON")
        await self._connection.executescript(SCHEMA)
        await self._migrate()
        await self._connection.commit()
        return self

    async def _migrate(self) -> None:
        """Add columns a database created before them is missing."""
        for table, column, definition in _ADDED_COLUMNS:
            cursor = await self.connection.execute(f"PRAGMA table_info({table})")
            existing = {row["name"] for row in await cursor.fetchall()}
            await cursor.close()
            if column not in existing:
                await self.connection.execute(
                    f"ALTER TABLE {table} ADD COLUMN {column} {definition}"
                )

    async def close(self) -> None:
        if self._connection is not None:
            await self._connection.close()
            self._connection = None

    @property
    def connection(self) -> aiosqlite.Connection:
        if self._connection is None:
            raise RuntimeError("store is not open")
        return self._connection

    # ------------------------------------------------------------ settlements

    async def create_settlement(self, settlement: Settlement) -> Settlement:
        await self.connection.execute(
            "INSERT INTO settlements (id, name, dimension, origin_x, origin_z,"
            " size_x, size_z, terrain_key, created_at, world_channel, wall) VALUES (?,?,?,?,?,?,?,?,?,?,?)",
            (
                settlement.id,
                settlement.name,
                settlement.dimension,
                settlement.region.origin[0],
                settlement.region.origin[1],
                settlement.region.size[0],
                settlement.region.size[1],
                settlement.terrain_key,
                _iso(settlement.created_at),
                settlement.world_channel,
                json.dumps(settlement.wall) if settlement.wall else None,
            ),
        )
        await self.connection.commit()
        return settlement

    async def update_settlement(self, settlement: Settlement) -> Settlement:
        await self.connection.execute(
            "UPDATE settlements SET name=?, dimension=?, origin_x=?, origin_z=?,"
            " size_x=?, size_z=?, terrain_key=?, world_channel=?, wall=? WHERE id=?",
            (
                settlement.name,
                settlement.dimension,
                settlement.region.origin[0],
                settlement.region.origin[1],
                settlement.region.size[0],
                settlement.region.size[1],
                settlement.terrain_key,
                settlement.world_channel,
                json.dumps(settlement.wall) if settlement.wall else None,
                settlement.id,
            ),
        )
        await self.connection.commit()
        return settlement

    async def settlement(self, settlement_id: str) -> Settlement | None:
        row = await self._fetch_one("SELECT * FROM settlements WHERE id=?", (settlement_id,))
        return _settlement(row) if row else None

    async def settlements(self) -> list[Settlement]:
        rows = await self._fetch_all("SELECT * FROM settlements ORDER BY created_at DESC")
        return [_settlement(row) for row in rows]

    async def delete_settlement(self, settlement_id: str) -> None:
        await self.connection.execute("DELETE FROM settlements WHERE id=?", (settlement_id,))
        await self.connection.commit()

    # ------------------------------------------------------------------ towns

    async def save_town(self, town_id: str, name: str, doc: dict[str, Any], created_at: datetime) -> None:
        """A town's document, written whole (ct1). The caller holds the towns' lock."""
        await self.connection.execute(
            "INSERT INTO towns (id, name, created_at, doc) VALUES (?,?,?,?)"
            " ON CONFLICT(id) DO UPDATE SET name=excluded.name, doc=excluded.doc",
            (town_id, name, _iso(created_at), json.dumps(doc, separators=(",", ":"))),
        )
        await self.connection.commit()

    async def town_doc(self, town_id: str) -> dict[str, Any] | None:
        row = await self._fetch_one("SELECT doc FROM towns WHERE id=?", (town_id,))
        return json.loads(row["doc"]) if row else None

    async def town_docs(self) -> list[dict[str, Any]]:
        rows = await self._fetch_all("SELECT doc FROM towns ORDER BY created_at DESC")
        return [json.loads(row["doc"]) for row in rows]

    async def delete_town(self, town_id: str) -> None:
        await self.connection.execute("DELETE FROM towns WHERE id=?", (town_id,))
        await self.connection.commit()

    async def add_town_message(self, town_id: str, sender: str, recipient: str, text: str, at: datetime) -> int:
        cursor = await self.connection.execute(
            "INSERT INTO town_messages (town_id, sender, recipient, text, created_at) VALUES (?,?,?,?,?)",
            (town_id, sender, recipient, text, _iso(at)),
        )
        await self.connection.commit()
        seq = int(cursor.lastrowid or 0)
        await cursor.close()
        return seq

    async def town_messages(self, town_id: str, *, after: int = 0, limit: int = 200) -> list[dict[str, Any]]:
        rows = await self._fetch_all(
            "SELECT seq, sender, recipient, text, created_at FROM town_messages"
            " WHERE town_id=? AND seq>? ORDER BY seq LIMIT ?",
            (town_id, int(after), int(limit)),
        )
        return [
            {"seq": int(row["seq"]), "from": row["sender"], "to": row["recipient"], "text": row["text"], "at": row["created_at"]}
            for row in rows
        ]

    # ------------------------------------------------------------------ plans

    async def create_plan(self, plan: Plan) -> Plan:
        await self.connection.execute(
            "INSERT INTO plans (id, settlement_id, revision, status, parent_id, note,"
            " blend_margin, token_budget, road_style, materials, density, created_at, released_at)"
            " VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)",
            (
                plan.id,
                plan.settlement_id,
                plan.revision,
                str(plan.status),
                plan.parent_id,
                plan.note,
                plan.blend_margin,
                plan.token_budget,
                encode_json(_road_style_json(plan.road_style)),
                plan.materials,
                plan.density,
                _iso(plan.created_at),
                _iso(plan.released_at),
            ),
        )
        await self.connection.commit()
        return plan

    async def update_plan(self, plan: Plan) -> Plan:
        await self.connection.execute(
            "UPDATE plans SET status=?, note=?, blend_margin=?, token_budget=?,"
            " road_style=?, materials=?, density=?, released_at=? WHERE id=?",
            (
                str(plan.status),
                plan.note,
                plan.blend_margin,
                plan.token_budget,
                encode_json(_road_style_json(plan.road_style)),
                plan.materials,
                plan.density,
                _iso(plan.released_at),
                plan.id,
            ),
        )
        await self.connection.commit()
        return plan

    async def plan(self, plan_id: str) -> Plan | None:
        row = await self._fetch_one("SELECT * FROM plans WHERE id=?", (plan_id,))
        return _plan(row, self.default_materials) if row else None

    async def plans(self, settlement_id: str) -> list[Plan]:
        rows = await self._fetch_all(
            "SELECT * FROM plans WHERE settlement_id=? ORDER BY revision DESC",
            (settlement_id,),
        )
        return [_plan(row, self.default_materials) for row in rows]

    async def latest_plan(self, settlement_id: str) -> Plan | None:
        row = await self._fetch_one(
            "SELECT * FROM plans WHERE settlement_id=? ORDER BY revision DESC LIMIT 1",
            (settlement_id,),
        )
        return _plan(row, self.default_materials) if row else None

    async def delete_plan(self, plan_id: str) -> None:
        """Drop one revision, taking its plots, builds and compositions along.

        By foreign key, like :meth:`delete_settlement`. The revision numbers of
        the surviving plans are left alone, and the next one is still one above
        the highest that remains: a settlement that loses r2 gets r4 next
        rather than reusing a number one of its plans was known by. Emptying it
        completely does start again at r1, which is the one case where there is
        nothing left to be confused with.
        """
        await self.connection.execute("DELETE FROM plans WHERE id=?", (plan_id,))
        await self.connection.commit()

    async def next_revision(self, settlement_id: str) -> int:
        row = await self._fetch_one(
            "SELECT COALESCE(MAX(revision), 0) AS highest FROM plans WHERE settlement_id=?",
            (settlement_id,),
        )
        return int(row["highest"]) + 1

    # ------------------------------------------------------------------ plots

    async def replace_plots(self, plan_id: str, plots: Iterable[Plot]) -> list[Plot]:
        """Write the whole plot list for a plan, preserving its order.

        A whole-list write rather than per-row updates because a solve changes
        many plots at once and a half-applied solve is a layout with overlaps
        in it.
        """
        ordered = list(plots)
        await self.connection.execute("DELETE FROM plots WHERE plan_id=?", (plan_id,))
        await self.connection.executemany(
            "INSERT INTO plots (id, plan_id, key, prompt, size, grade_y, labels, anchor, clearance,"
            " priority, flatness_pull, water_pull, max_relief, pinned, origin, ground, fit,"
            " status, status_detail, rejection, source_plot_id, position, kind, zone, avoid,"
            " road_cells, entrance, resolved_entrance, connect, road_profile, keeps,"
            " updated_at)"
            " VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)",
            [_plot_row(plot, index) for index, plot in enumerate(ordered)],
        )
        await self.connection.commit()
        return ordered

    async def append_plots(self, plan_id: str, plots: Iterable[Plot]) -> list[Plot]:
        """Add plots after a plan's last one, leaving every other row as it is.

        For a plan that is released and being built (ct19: a town's wall is laid
        when its last district is planned, into plans whose plots are at work):
        a whole-list write there would put back what a build wrote in between.
        """
        added = list(plots)
        row = await self._fetch_one(
            "SELECT COALESCE(MAX(position), -1) AS last FROM plots WHERE plan_id=?", (plan_id,)
        )
        first = int(row["last"]) + 1
        await self.connection.executemany(
            "INSERT INTO plots (id, plan_id, key, prompt, size, grade_y, labels, anchor, clearance,"
            " priority, flatness_pull, water_pull, max_relief, pinned, origin, ground, fit,"
            " status, status_detail, rejection, source_plot_id, position, kind, zone, avoid,"
            " road_cells, entrance, resolved_entrance, connect, road_profile, keeps,"
            " updated_at)"
            " VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)",
            [_plot_row(plot, first + index) for index, plot in enumerate(added)],
        )
        await self.connection.commit()
        return added

    async def update_plot(self, plot: Plot) -> Plot:
        await self.connection.execute(
            "UPDATE plots SET prompt=?, size=?, grade_y=?, labels=?, anchor=?, clearance=?, priority=?,"
            " flatness_pull=?, water_pull=?, max_relief=?, pinned=?, origin=?, ground=?, fit=?,"
            " status=?, status_detail=?, rejection=?, kind=?, zone=?, avoid=?, road_cells=?,"
            " entrance=?, resolved_entrance=?, connect=?, road_profile=?, keeps=?,"
            " updated_at=? WHERE id=?",
            (
                plot.prompt,
                encode_json(list(plot.size)),
                plot.grade_y,
                encode_json(list(plot.labels)),
                encode_json(list(plot.anchor)) if plot.anchor else None,
                plot.clearance,
                plot.priority,
                plot.flatness_pull,
                plot.water_pull,
                plot.max_relief,
                int(plot.pinned),
                encode_json(list(plot.origin)) if plot.origin else None,
                plot.ground,
                encode_json(_fit_json(plot.fit)) if plot.fit else None,
                str(plot.status),
                plot.status_detail,
                plot.rejection,
                str(plot.kind),
                plot.zone,
                encode_json([list(point) for point in plot.avoid]),
                encode_json([list(point) for point in plot.road_cells]),
                encode_json(
                    {"side": plot.entrance.side, "alignment": plot.entrance.alignment}
                ),
                encode_json(
                    {
                        "side": plot.resolved_entrance.side,
                        "offset": plot.resolved_entrance.offset,
                    }
                )
                if plot.resolved_entrance
                else None,
                int(plot.connect),
                encode_json(
                    [
                        {
                            "x": point.x,
                            "y": point.y,
                            "z": point.z,
                            "shape": point.shape,
                            "facing": point.facing,
                            "width": point.width,
                        }
                        for point in plot.road_profile
                    ]
                ),
                _keeps_json(plot),
                _iso(plot.updated_at),
                plot.id,
            ),
        )
        await self.connection.commit()
        return plot

    async def plots(self, plan_id: str) -> list[Plot]:
        rows = await self._fetch_all(
            "SELECT * FROM plots WHERE plan_id=? ORDER BY position", (plan_id,)
        )
        return [_plot(row) for row in rows]

    async def plot(self, plot_id: str) -> Plot | None:
        row = await self._fetch_one("SELECT * FROM plots WHERE id=?", (plot_id,))
        return _plot(row) if row else None

    # ----------------------------------------------------------------- builds

    async def create_build(self, build: Build) -> Build:
        await self.connection.execute(
            "INSERT INTO builds (id, plot_id, plan_id, stage, detail, job_id, request_id,"
            " apply_box, draft_box, snapshot_key, result_key, placement_id, model, input_tokens,"
            " output_tokens, cache_read_tokens, cache_write_tokens, applied_at, created_at,"
            " updated_at)"
            " VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)",
            _build_row(build),
        )
        await self.connection.commit()
        return build

    async def update_build(self, build: Build) -> Build:
        build = replace(build, updated_at=utcnow())
        await self.connection.execute(
            "UPDATE builds SET stage=?, detail=?, job_id=?, request_id=?, apply_box=?,"
            " draft_box=?, snapshot_key=?, result_key=?, placement_id=?, model=?, input_tokens=?,"
            " output_tokens=?, cache_read_tokens=?, cache_write_tokens=?, applied_at=?,"
            " updated_at=? WHERE id=?",
            (
                str(build.stage),
                build.detail,
                build.job_id,
                build.request_id,
                encode_json(_box_json(build.apply_box)) if build.apply_box else None,
                encode_json(_box_json(build.draft_box)) if build.draft_box else None,
                build.snapshot_key,
                build.result_key,
                build.placement_id,
                build.model,
                build.input_tokens,
                build.output_tokens,
                build.cache_read_tokens,
                build.cache_write_tokens,
                _iso(build.applied_at),
                _iso(build.updated_at),
                build.id,
            ),
        )
        await self.connection.commit()
        return build

    async def build(self, build_id: str) -> Build | None:
        row = await self._fetch_one("SELECT * FROM builds WHERE id=?", (build_id,))
        return _build(row) if row else None

    async def builds_for_plot(self, plot_id: str) -> list[Build]:
        rows = await self._fetch_all(
            "SELECT * FROM builds WHERE plot_id=? ORDER BY created_at DESC", (plot_id,)
        )
        return [_build(row) for row in rows]

    async def builds_for_plan(self, plan_id: str) -> list[Build]:
        rows = await self._fetch_all(
            "SELECT * FROM builds WHERE plan_id=? ORDER BY created_at DESC", (plan_id,)
        )
        return [_build(row) for row in rows]

    async def applied_builds_for_settlement(self, settlement_id: str) -> list[Build]:
        """Every build still standing in this settlement's world, newest first.

        Scoped to the settlement rather than the plan on purpose: a revision
        cuts a new plan, but the buildings it inherited are still in the same
        ground, and an undo has to reckon with all of them.
        """
        rows = await self._fetch_all(
            "SELECT b.* FROM builds b JOIN plans p ON p.id = b.plan_id"
            " WHERE p.settlement_id = ? AND b.stage = 'applied' AND b.snapshot_key IS NOT NULL"
            " ORDER BY b.created_at DESC, b.rowid DESC",
            (settlement_id,),
        )
        return [_build(row) for row in rows]

    async def latest_build(self, plot_id: str) -> Build | None:
        row = await self._fetch_one(
            "SELECT * FROM builds WHERE plot_id=? ORDER BY created_at DESC LIMIT 1",
            (plot_id,),
        )
        return _build(row) if row else None

    # --------------------------------------------------------------- packages

    async def create_package(self, package: WorkPackage) -> WorkPackage:
        await self.connection.execute(
            "INSERT INTO packages (id, plan_id, plot_id, build_id, plot_key, kind, box,"
            " schematic_key, schematic_sha256, to_do, status, agent, placed, left_to_do, missing,"
            " problems, detail, created_at, updated_at, claimed_at, finished_at)"
            " VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)",
            (
                package.id,
                package.plan_id,
                package.plot_id,
                package.build_id,
                package.plot_key,
                str(package.kind),
                encode_json(_box_json(package.box)),
                package.schematic_key,
                package.schematic_sha256,
                package.to_do,
                str(package.status),
                package.agent,
                package.placed,
                package.left,
                encode_json(package.missing),
                encode_json(list(package.problems)),
                package.detail,
                _iso(package.created_at),
                _iso(package.updated_at),
                _iso(package.claimed_at),
                _iso(package.finished_at),
            ),
        )
        await self.connection.commit()
        return package

    async def update_package(self, package: WorkPackage) -> WorkPackage:
        package = replace(package, updated_at=utcnow())
        await self.connection.execute(
            "UPDATE packages SET status=?, agent=?, placed=?, left_to_do=?, missing=?,"
            " problems=?, detail=?, updated_at=?, claimed_at=?, finished_at=? WHERE id=?",
            (
                str(package.status),
                package.agent,
                package.placed,
                package.left,
                encode_json(package.missing),
                encode_json(list(package.problems)),
                package.detail,
                _iso(package.updated_at),
                _iso(package.claimed_at),
                _iso(package.finished_at),
                package.id,
            ),
        )
        await self.connection.commit()
        return package

    async def package(self, package_id: str) -> WorkPackage | None:
        row = await self._fetch_one("SELECT * FROM packages WHERE id=?", (package_id,))
        return _package(row) if row else None

    async def packages(
        self,
        *,
        statuses: Iterable[PackageStatus] | None = None,
        plan_id: str | None = None,
        build_id: str | None = None,
        plot_id: str | None = None,
    ) -> list[WorkPackage]:
        """Packages oldest first: the order the planner made them in is the order to build."""
        clauses: list[str] = []
        parameters: list[Any] = []
        if statuses is not None:
            wanted = [str(status) for status in statuses]
            if not wanted:
                return []
            clauses.append(f"status IN ({','.join('?' for _ in wanted)})")
            parameters.extend(wanted)
        for column, value in (("plan_id", plan_id), ("build_id", build_id), ("plot_id", plot_id)):
            if value is not None:
                clauses.append(f"{column}=?")
                parameters.append(value)
        where = f" WHERE {' AND '.join(clauses)}" if clauses else ""
        rows = await self._fetch_all(
            f"SELECT * FROM packages{where} ORDER BY created_at, rowid", tuple(parameters)
        )
        return [_package(row) for row in rows]

    # ---------------------------------------------------------- compositions

    async def create_composition(self, record: CompositionRecord) -> CompositionRecord:
        await self.connection.execute(
            "INSERT INTO compositions (id, plan_id, prompt, model, input_tokens,"
            " output_tokens, cache_read_tokens, cache_write_tokens, plots, zones, program_key,"
            " detail, created_at)"
            " VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)",
            (
                record.id,
                record.plan_id,
                record.prompt,
                record.model,
                record.input_tokens,
                record.output_tokens,
                record.cache_read_tokens,
                record.cache_write_tokens,
                record.plots,
                record.zones,
                record.program_key,
                record.detail,
                _iso(record.created_at),
            ),
        )
        await self.connection.commit()
        return record

    async def compositions(self, plan_id: str) -> list[CompositionRecord]:
        rows = await self._fetch_all(
            "SELECT * FROM compositions WHERE plan_id=? ORDER BY created_at", (plan_id,)
        )
        return [_composition(row) for row in rows]

    async def plan_token_usage(self, plan_id: str) -> tuple[int, int]:
        """Input and output tokens a plan has spent, on anything.

        Summed from the rows rather than kept as a counter on the plan: a
        counter can drift, and the thing a budget must never do is under-report.

        Compositions count. The abstract planning stage is an LLM call like any
        other, it is charged to the plan it planned, and a budget that only saw
        the buildings would report a settlement as cheaper than it was.
        """
        totals = [0, 0]
        for table in ("builds", "compositions"):
            row = await self._fetch_one(
                "SELECT COALESCE(SUM(input_tokens), 0) AS input_total,"
                f" COALESCE(SUM(output_tokens), 0) AS output_total FROM {table} WHERE plan_id=?",
                (plan_id,),
            )
            totals[0] += int(row["input_total"])
            totals[1] += int(row["output_total"])
        return (totals[0], totals[1])

    async def plan_cache_usage(self, plan_id: str) -> tuple[int, int]:
        """Prompt tokens a plan read from, and wrote to, the provider cache.

        Deliberately separate from :meth:`plan_token_usage`: that one is the
        budget and must keep meaning "what was billed at the full rate". These
        two are the rest of the prompt, and what they are for is telling a
        cheap settlement from an expensive one -- the same buildings with a
        cold cache cost several times as much.
        """
        totals = [0, 0]
        for table in ("builds", "compositions"):
            row = await self._fetch_one(
                "SELECT COALESCE(SUM(cache_read_tokens), 0) AS read_total,"
                f" COALESCE(SUM(cache_write_tokens), 0) AS write_total FROM {table}"
                " WHERE plan_id=?",
                (plan_id,),
            )
            totals[0] += int(row["read_total"])
            totals[1] += int(row["write_total"])
        return (totals[0], totals[1])

    # --------------------------------------------------------------- plumbing

    async def _fetch_one(self, sql: str, parameters: tuple = ()) -> aiosqlite.Row | None:
        async with self.connection.execute(sql, parameters) as cursor:
            return await cursor.fetchone()

    async def _fetch_all(self, sql: str, parameters: tuple = ()) -> list[aiosqlite.Row]:
        async with self.connection.execute(sql, parameters) as cursor:
            return list(await cursor.fetchall())


# --------------------------------------------------------------------- rows


def _iso(value: datetime | None) -> str | None:
    return value.isoformat() if value else None


def _parse_time(raw: str | None) -> datetime | None:
    return datetime.fromisoformat(raw) if raw else None


def _settlement(row: aiosqlite.Row) -> Settlement:
    return Settlement(
        id=row["id"],
        name=row["name"],
        dimension=row["dimension"],
        region=Region(
            origin=(int(row["origin_x"]), int(row["origin_z"])),
            size=(int(row["size_x"]), int(row["size_z"])),
        ),
        terrain_key=row["terrain_key"],
        created_at=_parse_time(row["created_at"]),
        world_channel=row["world_channel"],
        wall=json.loads(row["wall"]) if row["wall"] else None,
    )


def _plan(row: aiosqlite.Row, default_materials: str = "any") -> Plan:
    return Plan(
        id=row["id"],
        settlement_id=row["settlement_id"],
        revision=int(row["revision"]),
        status=PlanStatus(row["status"]),
        parent_id=row["parent_id"],
        note=row["note"] or "",
        blend_margin=int(row["blend_margin"]),
        token_budget=row["token_budget"],
        road_style=_road_style(decode_json(row["road_style"], None)),
        materials=row["materials"] or default_materials,
        density=row["density"] or "normal",
        created_at=_parse_time(row["created_at"]),
        released_at=_parse_time(row["released_at"]),
    )


def _road_style_json(style: RoadStyle) -> dict[str, Any]:
    return {
        "surface": style.surface,
        "edge": style.edge,
        "width": style.width,
        "lamp": style.lamp,
        "lamp_spacing": style.lamp_spacing,
        "slope_mode": style.slope_mode,
        "slab": style.slab,
        "stairs": style.stairs,
    }


def _road_style(raw: dict | None) -> RoadStyle:
    """A plan written before road styles existed simply gets the default."""
    if not raw:
        return RoadStyle()
    return RoadStyle(
        surface=str(raw.get("surface", RoadStyle.surface)),
        edge=str(raw.get("edge", "")),
        width=int(raw.get("width", RoadStyle.width)),
        lamp=str(raw.get("lamp", "")),
        lamp_spacing=int(raw.get("lamp_spacing", 0)),
        slope_mode=str(raw.get("slope_mode", "auto")),
        slab=str(raw.get("slab", "minecraft:cobblestone_slab")),
        stairs=str(raw.get("stairs", "minecraft:cobblestone_stairs")),
    )


def _plot_row(plot: Plot, position: int) -> tuple:
    return (
        plot.id,
        plot.plan_id,
        plot.key,
        plot.prompt,
        encode_json(list(plot.size)),
        plot.grade_y,
        encode_json(list(plot.labels)),
        encode_json(list(plot.anchor)) if plot.anchor else None,
        plot.clearance,
        plot.priority,
        plot.flatness_pull,
        plot.water_pull,
        plot.max_relief,
        int(plot.pinned),
        encode_json(list(plot.origin)) if plot.origin else None,
        plot.ground,
        encode_json(_fit_json(plot.fit)) if plot.fit else None,
        str(plot.status),
        plot.status_detail,
        plot.rejection,
        plot.source_plot_id,
        position,
        str(plot.kind),
        plot.zone,
        encode_json([list(point) for point in plot.avoid]),
        encode_json([list(point) for point in plot.road_cells]),
        encode_json({"side": plot.entrance.side, "alignment": plot.entrance.alignment}),
        encode_json(
            {"side": plot.resolved_entrance.side, "offset": plot.resolved_entrance.offset}
        )
        if plot.resolved_entrance
        else None,
        int(plot.connect),
        encode_json(
            [
                {
                    "x": point.x,
                    "y": point.y,
                    "z": point.z,
                    "shape": point.shape,
                    "facing": point.facing,
                    "width": point.width,
                }
                for point in plot.road_profile
            ]
        ),
        _keeps_json(plot),
        _iso(plot.updated_at),
    )


def _keeps_json(plot: Plot) -> str:
    return encode_json([[list(origin), list(size)] for origin, size in plot.keeps])


def _plot(row: aiosqlite.Row) -> Plot:
    fit_raw = decode_json(row["fit"], None)
    origin = decode_json(row["origin"], None)
    anchor = decode_json(row["anchor"], None)
    entrance = decode_json(row["entrance"], {})
    resolved_entrance = decode_json(row["resolved_entrance"], None)
    return Plot(
        id=row["id"],
        plan_id=row["plan_id"],
        key=row["key"],
        prompt=row["prompt"],
        size=tuple(decode_json(row["size"], [0, 0, 0])),
        grade_y=int(row["grade_y"]),
        entrance=EntranceIntent(
            side=str(entrance.get("side", "auto")),
            alignment=str(entrance.get("alignment", "center")),
        ),
        resolved_entrance=(
            ResolvedEntrance(
                side=str(resolved_entrance["side"]),
                offset=int(resolved_entrance["offset"]),
            )
            if resolved_entrance
            else None
        ),
        connect=bool(row["connect"]),
        labels=tuple(decode_json(row["labels"], [])),
        anchor=tuple(anchor) if anchor else None,
        clearance=int(row["clearance"]),
        priority=int(row["priority"]),
        flatness_pull=float(row["flatness_pull"]),
        water_pull=float(row["water_pull"]),
        max_relief=row["max_relief"],
        pinned=bool(row["pinned"]),
        origin=tuple(origin) if origin else None,
        ground=row["ground"],
        fit=_fit(fit_raw),
        status=PlotStatus(row["status"]),
        status_detail=row["status_detail"] or "",
        rejection=row["rejection"] or "",
        source_plot_id=row["source_plot_id"],
        kind=PlotKind(row["kind"] or PlotKind.BUILDING),
        zone=row["zone"] or "",
        avoid=tuple(tuple(int(value) for value in point) for point in decode_json(row["avoid"], [])),
        road_cells=tuple(
            tuple(int(value) for value in point) for point in decode_json(row["road_cells"], [])
        ),
        road_profile=tuple(
            RoadPoint(
                x=int(point["x"]),
                y=int(point["y"]),
                z=int(point["z"]),
                shape=str(point.get("shape", "surface")),
                facing=str(point.get("facing", "")),
                width=int(point.get("width", 1)),
            )
            for point in decode_json(row["road_profile"], [])
        ),
        keeps=tuple(
            (
                tuple(int(value) for value in box[0]),
                tuple(int(value) for value in box[1]),
            )
            for box in decode_json(row["keeps"], [])
        ),
        updated_at=_parse_time(row["updated_at"]),
    )


def _composition(row: aiosqlite.Row) -> CompositionRecord:
    return CompositionRecord(
        id=row["id"],
        plan_id=row["plan_id"],
        prompt=row["prompt"],
        model=row["model"] or "",
        input_tokens=int(row["input_tokens"]),
        output_tokens=int(row["output_tokens"]),
        plots=int(row["plots"]),
        zones=int(row["zones"]),
        program_key=row["program_key"],
        detail=row["detail"] or "",
        created_at=_parse_time(row["created_at"]),
    )


def _fit_json(fit: TerrainFit) -> dict[str, Any]:
    return {
        "ground": fit.ground,
        "lowest": fit.lowest,
        "relief": fit.relief,
        "waterFraction": fit.water_fraction,
        "cutVolume": fit.cut_volume,
        "fillVolume": fit.fill_volume,
        "earthworkPerBlock": fit.earthwork_per_block,
        "maxCutDepth": fit.max_cut_depth,
        "maxFillDepth": fit.max_fill_depth,
        "deepCutFraction": fit.deep_cut_fraction,
        "deepFillFraction": fit.deep_fill_fraction,
    }


def _fit(raw: dict | None) -> TerrainFit | None:
    if not raw:
        return None
    ground = int(raw["ground"])
    lowest = int(raw["lowest"])
    relief = int(raw["relief"])
    # Legacy fits used the highest column as ``ground``. Preserve that geometry
    # when reading a pre-foundation row instead of claiming it was perfectly
    # flat merely because the additive cut/fill fields did not exist yet.
    legacy_fill_depth = max(0, ground - lowest)
    max_fill_depth = int(raw.get("maxFillDepth", legacy_fill_depth))
    max_cut_depth = int(raw.get("maxCutDepth", max(0, relief - max_fill_depth)))
    return TerrainFit(
        ground=ground,
        lowest=lowest,
        relief=relief,
        water_fraction=float(raw["waterFraction"]),
        cut_volume=int(raw.get("cutVolume", 0)),
        fill_volume=int(raw.get("fillVolume", 0)),
        earthwork_per_block=float(raw.get("earthworkPerBlock", 0.0)),
        max_cut_depth=max_cut_depth,
        max_fill_depth=max_fill_depth,
        deep_cut_fraction=float(raw.get("deepCutFraction", 0.0)),
        deep_fill_fraction=float(raw.get("deepFillFraction", 0.0)),
    )


def _box_json(box) -> list[list[int]]:
    return [list(box[0]), list(box[1])]


def _box(raw) -> tuple[tuple[int, int, int], tuple[int, int, int]] | None:
    if not raw:
        return None
    return (tuple(int(v) for v in raw[0]), tuple(int(v) for v in raw[1]))


def _build_row(build: Build) -> tuple:
    return (
        build.id,
        build.plot_id,
        build.plan_id,
        str(build.stage),
        build.detail,
        build.job_id,
        build.request_id,
        encode_json(_box_json(build.apply_box)) if build.apply_box else None,
        encode_json(_box_json(build.draft_box)) if build.draft_box else None,
        build.snapshot_key,
        build.result_key,
        build.placement_id,
        build.model,
        build.input_tokens,
        build.output_tokens,
        build.cache_read_tokens,
        build.cache_write_tokens,
        _iso(build.applied_at),
        _iso(build.created_at),
        _iso(build.updated_at),
    )


def _package(row: aiosqlite.Row) -> WorkPackage:
    return WorkPackage(
        id=row["id"],
        plan_id=row["plan_id"],
        plot_id=row["plot_id"],
        build_id=row["build_id"],
        plot_key=row["plot_key"],
        kind=PackageKind(row["kind"]),
        box=_box(decode_json(row["box"], None)),
        schematic_key=row["schematic_key"],
        schematic_sha256=row["schematic_sha256"],
        to_do=int(row["to_do"]),
        status=PackageStatus(row["status"]),
        agent=row["agent"] or "",
        placed=int(row["placed"]),
        left=int(row["left_to_do"]),
        missing={str(k): int(v) for k, v in decode_json(row["missing"], {}).items()},
        problems=tuple(str(p) for p in decode_json(row["problems"], [])),
        detail=row["detail"] or "",
        created_at=_parse_time(row["created_at"]),
        updated_at=_parse_time(row["updated_at"]),
        claimed_at=_parse_time(row["claimed_at"]),
        finished_at=_parse_time(row["finished_at"]),
    )


def _build(row: aiosqlite.Row) -> Build:
    return Build(
        id=row["id"],
        plot_id=row["plot_id"],
        plan_id=row["plan_id"],
        stage=BuildStage(row["stage"]),
        detail=row["detail"] or "",
        job_id=row["job_id"],
        request_id=row["request_id"],
        apply_box=_box(decode_json(row["apply_box"], None)),
        draft_box=_box(decode_json(row["draft_box"], None)),
        snapshot_key=row["snapshot_key"],
        result_key=row["result_key"],
        placement_id=row["placement_id"],
        model=row["model"] or "",
        input_tokens=int(row["input_tokens"]),
        output_tokens=int(row["output_tokens"]),
        cache_read_tokens=int(row["cache_read_tokens"] or 0),
        cache_write_tokens=int(row["cache_write_tokens"] or 0),
        applied_at=_parse_time(row["applied_at"]),
        created_at=_parse_time(row["created_at"]),
        updated_at=_parse_time(row["updated_at"]),
    )


__all__ = ["BlobStore", "PlannerStore", "SCHEMA", "new_id"]
