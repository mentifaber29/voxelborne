"""Client for the world API (the agent side's on a vanilla server, src/build/worldApi.ts).

Two things only the running game can answer -- what the ground looks like over
a few hundred blocks, and which block ids exist in this Minecraft version --
and two things only the running game may do: read the world context around a
plot, and change blocks.

The planner never touches blocks itself. It asks the mod, which is the single
process with world access and the one that already owns the placement rules,
keep regions and the threading. What it gets back from an apply is the
pre-placement snapshot, and *storing* that is the planner's job: the mod hands
it over and forgets it, so an undo that survives a restart of both processes
depends on this side keeping it.

Capture is likewise never something the planner does for itself. It has a
heightmap, not a world: it cannot see the boulder the house would be half
inside. In ``model`` mode the eight-voxel halo is the world API's
(``planCapture`` in src/build/worldApi.ts; the 32/48 snapping was the mod's).
In ``exact`` mode a deterministic caller has already computed the full edit
envelope and asks the mod to read that box byte-for-byte without adding model
geometry.
"""
from __future__ import annotations

import base64
from dataclasses import dataclass
from typing import Any, Protocol

import numpy as np

from settlement_planner.site import Terrain, UNKNOWN_SURFACE


class WorldTransport(Protocol):
    """The calls the client makes, so tests need no network."""

    def get(self, path: str, params: dict[str, Any]) -> dict: ...

    def post(self, path: str, body: dict[str, Any]) -> dict: ...


@dataclass(frozen=True)
class BlockRegistry:
    """Block ids that exist, straight from the server's registry.

    ``authoritative`` is what separates this from the shipped bootstrap file:
    the game knows every block, so absence really is proof of non-existence and
    a draft naming an invented block can be rejected instead of quietly
    resolved to something else.
    """

    blocks: frozenset[str]
    authoritative: bool
    source: str

    def to_registry_file(self) -> dict:
        """The exact shape ``WorldBlockRegistry.from_file`` reads."""
        return {
            "authoritative": self.authoritative,
            "source": self.source,
            "blocks": sorted(self.blocks),
        }


class WorldClient:
    """Reads terrain and the block registry from a running server."""

    def __init__(self, transport: WorldTransport) -> None:
        self._transport = transport

    def blocks(self) -> BlockRegistry:
        payload = self._transport.get("/world/blocks", {})
        return BlockRegistry(
            blocks=frozenset(payload.get("blocks", ())),
            authoritative=bool(payload.get("authoritative", False)),
            source=str(payload.get("source", "world api")),
        )

    def terrain(
        self,
        origin: tuple[int, int],
        size: tuple[int, int],
        *,
        dimension: str | None = None,
    ) -> Terrain:
        """Survey a region into the planner's own :class:`Terrain`.

        The mod reports columns in unloaded chunks as unknown rather than
        generating them -- surveying must not be a lasting change to the save.
        Those columns arrive as the sentinel and are never buildable, so a
        sparse survey degrades into a smaller usable area instead of a wrong
        one.
        """
        params: dict[str, Any] = {
            "x": int(origin[0]),
            "z": int(origin[1]),
            "sizeX": int(size[0]),
            "sizeZ": int(size[1]),
        }
        if dimension:
            params["dimension"] = dimension
        payload = self._transport.get("/world/terrain", params)

        surface = np.asarray(payload["surface"], dtype=np.int64)
        water = np.asarray(payload["water"], dtype=bool)
        water_surface_raw = payload.get("waterSurface")
        water_surface = (
            np.asarray(water_surface_raw, dtype=np.int64)
            if water_surface_raw is not None
            else None
        )
        editable_raw = payload.get("editable")
        editable = (
            np.asarray(editable_raw, dtype=bool) if editable_raw is not None else None
        )
        reported = tuple(int(value) for value in payload["size"])
        if (
            surface.shape != reported
            or water.shape != reported
            or (water_surface is not None and water_surface.shape != reported)
            or (editable is not None and editable.shape != reported)
        ):
            raise ValueError(
                f"world API returned {surface.shape} surface for a {reported} survey"
            )
        # The sentinel is part of the contract, but read it from the response
        # rather than assuming: a mismatch would silently make unknown ground
        # look like a very deep valley.
        sentinel = int(payload.get("unknownSurface", UNKNOWN_SURFACE))
        if sentinel != UNKNOWN_SURFACE:
            surface = np.where(surface == sentinel, UNKNOWN_SURFACE, surface)
            if water_surface is not None:
                water_surface = np.where(
                    water_surface == sentinel, UNKNOWN_SURFACE, water_surface
                )
        return Terrain(
            origin=(int(payload["origin"][0]), int(payload["origin"][1])),
            surface=surface,
            water=water,
            editable=editable,
            water_surface=water_surface,
        )

    # ------------------------------------------------------------ write side

    def arming(self) -> "ArmingState":
        payload = self._transport.get("/world/arm", {})
        return ArmingState(
            placement_enabled=bool(payload.get("placementEnabled", False)),
            armed=bool(payload.get("armed", False)),
            seconds_remaining=int(payload.get("secondsRemaining", 0)),
            max_arm_seconds=int(payload.get("maxArmSeconds", 0)),
        )

    def disarm(self) -> "ArmingState":
        """Close the placement window early.

        There is deliberately no ``arm``: the mod refuses it over HTTP. Arming
        is an in-game operator command, because the planner is a client of this
        very connection -- a gate the guarded process could open for itself
        would guard nothing.
        """
        payload = self._transport.post("/world/arm", {"enabled": False})
        return ArmingState(
            placement_enabled=bool(payload.get("placementEnabled", False)),
            armed=bool(payload.get("armed", False)),
            seconds_remaining=int(payload.get("secondsRemaining", 0)),
            max_arm_seconds=int(payload.get("maxArmSeconds", 0)),
        )

    def capture(
        self,
        apply_box: tuple[tuple[int, int, int], tuple[int, int, int]],
        *,
        draft_box: tuple[tuple[int, int, int], tuple[int, int, int]] | None = None,
        capture_mode: str = "model",
        dimension: str | None = None,
    ) -> "Capture":
        """Context schematic around an apply box, plus the geometry for it."""
        mode = str(capture_mode).strip().lower()
        if mode not in {"model", "exact"}:
            raise ValueError("capture_mode must be 'model' or 'exact'")
        body: dict[str, Any] = {"applyBox": _box(apply_box), "captureMode": mode}
        if draft_box is not None:
            body["draftBox"] = _box(draft_box)
        if dimension:
            body["dimension"] = dimension
        payload = self._transport.post("/world/capture", body)
        draft_region = payload.get("draftRegion")
        returned_apply = _unbox(payload["applyBox"])
        returned_capture = _unbox(payload["captureBox"])
        target_offset = tuple(int(v) for v in payload["targetOffset"])
        target_size = tuple(int(v) for v in payload["targetSize"])
        context_size = tuple(int(v) for v in payload["contextSize"])
        context_margins = {str(key): int(value) for key, value in payload["contextMargins"].items()}
        returned_mode = str(payload.get("captureMode", mode)).strip().lower()
        if returned_mode != mode:
            raise WorldApiError(
                f"world API returned captureMode={returned_mode!r} for requested {mode!r}"
            )
        if returned_apply != apply_box:
            raise WorldApiError("world API returned a different applyBox than requested")
        if mode == "exact" and (
            returned_capture != returned_apply
            or target_offset != (0, 0, 0)
            or context_size != target_size
            or any(context_margins.values())
        ):
            raise WorldApiError(
                "world API did not honour captureMode='exact'; update and restart the Fabric mod"
            )
        return Capture(
            schematic=base64.b64decode(payload["schematic"]),
            schematic_sha256=str(payload.get("schematicSha256", "")),
            apply_box=returned_apply,
            capture_box=returned_capture,
            target_offset=target_offset,
            target_size=target_size,
            context_size=context_size,
            context_margins=context_margins,
            draft_offset=None
            if draft_region is None
            else tuple(int(v) for v in draft_region["offset"]),
            draft_size=None
            if draft_region is None
            else tuple(int(v) for v in draft_region["size"]),
            capture_mode=returned_mode,
        )

    def apply(
        self,
        apply_box: tuple[tuple[int, int, int], tuple[int, int, int]],
        schematic: bytes,
        *,
        keeps: list[tuple[tuple[int, int, int], tuple[int, int, int]]] | None = None,
        placement_id: str | None = None,
        dimension: str | None = None,
    ) -> "Placed":
        """Place a schematic and take custody of the state it replaced."""
        body: dict[str, Any] = {
            "applyBox": _box(apply_box),
            "schematic": base64.b64encode(schematic).decode("ascii"),
        }
        if keeps:
            body["keeps"] = [_box(keep) for keep in keeps]
        if placement_id:
            body["placementId"] = placement_id
        if dimension:
            body["dimension"] = dimension
        payload = self._transport.post("/world/apply", body)
        return Placed(
            placement_id=str(payload["placementId"]),
            box=_unbox(payload["box"]),
            changed_blocks=int(payload["changedBlocks"]),
            snapshot=base64.b64decode(payload["snapshot"]),
            snapshot_sha256=str(payload.get("snapshotSha256", "")),
        )

    def undo(
        self,
        box: tuple[tuple[int, int, int], tuple[int, int, int]],
        snapshot: bytes,
        *,
        dimension: str | None = None,
    ) -> int:
        """Write a stored snapshot back. Returns the number of blocks restored."""
        body: dict[str, Any] = {
            "box": _box(box),
            "snapshot": base64.b64encode(snapshot).decode("ascii"),
        }
        if dimension:
            body["dimension"] = dimension
        return int(self._transport.post("/world/undo", body)["restoredBlocks"])


@dataclass(frozen=True)
class ArmingState:
    """Whether the mod will accept a placement right now."""

    placement_enabled: bool
    armed: bool
    seconds_remaining: int
    max_arm_seconds: int

    @property
    def blocked_reason(self) -> str | None:
        """Why a placement would be refused, phrased for someone who can fix it."""
        if not self.placement_enabled:
            return (
                "this world API places nothing (agents build, or admin mode places: "
                "npm run admin; with the separate mod, worldApiPlacementEnabled in its "
                "server config)"
            )
        if not self.armed:
            return (
                "placement is disarmed; arm it where the admin backend runs "
                "(arm <seconds> in its terminal), or in game with the mod's arm command"
            )
        return None


@dataclass(frozen=True)
class Capture:
    """One capture: the context bytes plus every number the manifest needs.

    Everything here is confirmed by the mod. The planner forwards these values
    into its `/v1` manifest rather than re-deriving them. In exact mode the
    returned capture/apply boxes match and all margins are zero.
    """

    schematic: bytes
    schematic_sha256: str
    apply_box: tuple[tuple[int, int, int], tuple[int, int, int]]
    capture_box: tuple[tuple[int, int, int], tuple[int, int, int]]
    target_offset: tuple[int, int, int]
    target_size: tuple[int, int, int]
    context_size: tuple[int, int, int]
    context_margins: dict[str, int]
    draft_offset: tuple[int, int, int] | None = None
    draft_size: tuple[int, int, int] | None = None
    capture_mode: str = "model"


@dataclass(frozen=True)
class Placed:
    """A finished placement and the undo record it produced."""

    placement_id: str
    box: tuple[tuple[int, int, int], tuple[int, int, int]]
    changed_blocks: int
    snapshot: bytes
    snapshot_sha256: str


def _box(box) -> dict[str, list[int]]:
    return {"min": [int(v) for v in box[0]], "max": [int(v) for v in box[1]]}


def _unbox(raw) -> tuple[tuple[int, int, int], tuple[int, int, int]]:
    return (
        tuple(int(v) for v in raw["min"]),
        tuple(int(v) for v in raw["max"]),
    )


class HttpWorldTransport:
    """httpx against the mod, imported lazily so the planner core stays dependency-free."""

    def __init__(
        self,
        base_url: str,
        *,
        token: str | None = None,
        timeout: float = 30.0,
        write_timeout: float = 180.0,
    ) -> None:
        self.base_url = base_url.rstrip("/")
        self._token = token
        self.timeout = float(timeout)
        self.write_timeout = float(write_timeout)

    def get(self, path: str, params: dict[str, Any]) -> dict:
        import httpx

        try:
            response = httpx.get(
                f"{self.base_url}{path}",
                params=params,
                headers=self._headers(),
                timeout=self.timeout,
            )
        except httpx.HTTPError as error:
            raise WorldUnreachable(f"world API {path} is not answering: {error}") from error
        return self._payload(path, response)

    def post(self, path: str, body: dict[str, Any]) -> dict:
        import httpx

        try:
            response = httpx.post(
                f"{self.base_url}{path}",
                json=body,
                headers=self._headers(),
                # A placement can touch many chunks and the mod waits on the
                # server thread for it, so the write side gets a longer budget.
                timeout=max(self.timeout, self.write_timeout),
            )
        except httpx.HTTPError as error:
            raise WorldUnreachable(f"world API {path} is not answering: {error}") from error
        return self._payload(path, response)

    def _headers(self) -> dict[str, str]:
        return {"Authorization": f"Bearer {self._token}"} if self._token else {}

    @staticmethod
    def _payload(path: str, response) -> dict:
        if response.status_code == 200:
            return response.json()
        try:
            body = response.json()
        except ValueError:
            body = {}
        raise world_error(path, response.status_code, body if isinstance(body, dict) else {})

    def __repr__(self) -> str:  # never leak the token
        return f"HttpWorldTransport(base_url={self.base_url!r})"


def world_error(path: str, status: int, body: dict) -> "WorldApiError":
    """What a world API's refusal means, whichever way the answer came (HTTP, or fetched by an agent)."""
    # The mod puts the reason in `detail` for client mistakes; anything
    # else is ours and stays vague on purpose.
    error = str(body.get("error", ""))
    detail = str(body.get("detail", ""))
    message = f"world API {path} failed with HTTP {status}"
    if error:
        message += f" ({error})"
    if detail:
        message += f": {detail}"
    if status == 409 and error == "not_armed":
        return WorldNotArmed(message)
    if status == 403 and error == "placement_disabled":
        return WorldPlacementDisabled(message)
    if status == 409 and error == "not_loaded":
        return WorldNotLoaded(message)
    return WorldApiError(message)


class WorldApiError(RuntimeError):
    """The mod's world API could not answer."""


class WorldNotArmed(WorldApiError):
    """Placement is switched on but no operator has opened a window.

    Its own type because it is the one failure the orchestrator must *not*
    treat as a broken build: nothing is wrong with the request, and the same
    call will succeed once someone runs the command in game.
    """


class WorldPlacementDisabled(WorldApiError):
    """The server exposes the world API read-only. No retry will help."""


class WorldUnreachable(WorldApiError):
    """The mod did not answer at all -- not running, or not listening yet.

    Separated from a refusal because the two want opposite handling. A refusal
    is about this request; an unreachable server is about the world, and
    marking a hundred buildings failed one at a time while Minecraft restarts
    would leave a queue nobody wants to sort out by hand.
    """


class WorldNotLoaded(WorldUnreachable):
    """The world API answered, but no bot has that ground loaded now (ct1).

    The world's kind of "not yet", so the plot waits as it does for a world
    that does not answer: an agent that went for materials comes back, or a
    player walks by. It used to fail the plot for good, for where a bot
    happened to stand at that moment.
    """


__all__ = [
    "ArmingState",
    "BlockRegistry",
    "Capture",
    "HttpWorldTransport",
    "Placed",
    "WorldApiError",
    "WorldClient",
    "WorldNotArmed",
    "WorldNotLoaded",
    "WorldPlacementDisabled",
    "WorldTransport",
    "WorldUnreachable",
]
