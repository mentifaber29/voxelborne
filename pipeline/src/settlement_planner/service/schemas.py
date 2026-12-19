"""What the planner accepts.

The request bodies, split out of app.py when its routers were. Response shapes
live in `serializers.py`; these are only the inbound half.
"""
from __future__ import annotations

from dataclasses import replace

from settlement_planner.program import (
    MAX_PLOTS,
    ROAD_MAX_WIDTH,
)
from pydantic import (
    BaseModel,
    Field,
    model_validator,
)
from typing import Literal


API = "/api"


class SurveyPayload(BaseModel):
    """A raw ``/world/terrain`` response, replayed instead of re-queried."""

    origin: list[int]
    size: list[int]
    surface: list[list[int]]
    water: list[list[bool]]
    waterSurface: list[list[int]] | None = None
    editable: list[list[bool]] | None = None
    unknownSurface: int | None = None


class WallInput(BaseModel):
    """swall1: a settlement's own wall, as whoever asks for the settlement chooses it.

    The block and the height are a town wall's (``town_wall.validate_wall`` is
    the one rule for both and says what it refuses). ``gates``: the sides with
    a gate; None or empty leaves them to the planner, a gate on every side that
    has dry ground for one.
    """

    material: str = Field(min_length=1, max_length=64)
    height: int = Field(ge=1, le=64)
    gates: list[Literal["north", "east", "south", "west"]] | None = None


class LayWall(BaseModel):
    """Lay a settlement's wall now; with a material and a height, give one that has none its wall (swall1)."""

    material: str | None = Field(default=None, max_length=64)
    height: int | None = Field(default=None, ge=1, le=64)
    gates: list[Literal["north", "east", "south", "west"]] | None = None


class CreateSettlement(BaseModel):
    name: str = Field(min_length=1, max_length=120)
    dimension: str = "minecraft:overworld"
    origin: tuple[int, int]
    size: tuple[int, int]
    #: Three ways to get ground, mirroring the CLI: live from the mod, a
    #: replayed survey, or synthetic flat terrain for working without a game.
    source: Literal["world", "survey", "flat"] = "world"
    survey: SurveyPayload | None = None
    flat_height: int = 64
    #: eyes1: where this settlement's ground is read, for ``source="world"``.
    #: None: the one world API of the process, as before. A name: the survey and
    #: every later look are left under it as questions that the agent that asked
    #: fetches and answers from its own bots (service/world_relay.py), the way a
    #: town's district is read. So each agent reads the ground of its own
    #: settlement, in its own world, and the planner needs no address of it.
    world_channel: str | None = Field(default=None, max_length=160, pattern=r"^[A-Za-z0-9_.:@-]+$")
    #: swall1: a wall round the settlement, laid by the planner along the edge
    #: of this ground (service/settlement_wall.py). None: it has none.
    wall: WallInput | None = None


class EntranceInput(BaseModel):
    side: Literal["auto", "north", "east", "south", "west"] = "auto"
    alignment: Literal["left", "center", "right"] = "center"


class PlotInput(BaseModel):
    key: str = Field(min_length=1, max_length=64)
    prompt: str = Field(min_length=1, max_length=1024)
    size: tuple[int, int, int]
    grade_y: int = Field(default=1, ge=0)
    entrance: EntranceInput = Field(default_factory=EntranceInput)
    connect: bool = True
    labels: list[str] = Field(default_factory=list)
    anchor: tuple[int, int] | None = None
    #: None: the clearance of the plan's density (ct21).
    clearance: int | None = Field(default=None, ge=0, le=64)
    priority: int = 0
    flatness_pull: float = Field(default=2.0, ge=0)
    water_pull: float = Field(default=24.0, ge=0)
    max_relief: int | None = None
    pinned: bool = False

    @model_validator(mode="after")
    def validate_grade_y(self) -> "PlotInput":
        if self.grade_y > int(self.size[1]) - 3:
            raise ValueError("grade_y must leave at least three blocks of build height above grade")
        return self


class CreatePlan(BaseModel):
    note: str = ""
    #: Copy the plots of an existing plan. Without it the new plan is empty.
    from_plan_id: str | None = None
    plots: list[PlotInput] | None = None
    blend_margin: int | None = Field(default=None, ge=0, le=16)
    token_budget: int | None = None
    materials: Literal["any", "survival"] | None = None


class PatchPlot(BaseModel):
    prompt: str | None = Field(default=None, min_length=1, max_length=1024)
    labels: list[str] | None = None
    size: tuple[int, int, int] | None = None
    grade_y: int | None = Field(default=None, ge=0)
    entrance: EntranceInput | None = None
    connect: bool | None = None
    anchor: tuple[int, int] | None = None
    clearance: int | None = Field(default=None, ge=0, le=64)
    priority: int | None = None
    flatness_pull: float | None = Field(default=None, ge=0)
    water_pull: float | None = Field(default=None, ge=0)
    max_relief: int | None = None


class MovePlot(BaseModel):
    #: The middle of the footprint, which is what dragging a rectangle means.
    #: A road has no footprint to centre, so the same drag reaches it as the
    #: middle of its box and the server turns that into the offset.
    centre: tuple[int, int]


class DrawRoad(BaseModel):
    """The world points a person pointed at, in order.

    Two of them leave the line between them to the router, which is what
    drawing a road used to mean. More are the shape of the road, and each leg
    is routed separately -- so a hand-drawn road can go where it was drawn and
    still go around what a routed one goes around.
    """

    points: list[tuple[int, int]] = Field(min_length=2, max_length=64)


class RoadStyleInput(BaseModel):
    surface: str | None = None
    edge: str | None = None
    width: int | None = Field(default=None, ge=1, le=ROAD_MAX_WIDTH)
    lamp: str | None = None
    lamp_spacing: int | None = Field(default=None, ge=0, le=64)
    slope_mode: Literal["auto", "blocks"] | None = None
    slab: str | None = None
    stairs: str | None = None


class PatchPlan(BaseModel):
    note: str | None = None
    blend_margin: int | None = Field(default=None, ge=0, le=16)
    token_budget: int | None = None
    road_style: RoadStyleInput | None = None
    #: Which blocks the plan's buildings may be made of; see `Plan.materials`.
    materials: Literal["any", "survival"] | None = None


class ComposePlan(BaseModel):
    """One settlement prompt for the abstract planning stage."""

    prompt: str = Field(min_length=1, max_length=4000)
    #: Whether proposals already in the plan are thrown away first. Buildings
    #: that exist in the world are never touched either way -- they are
    #: reserved ground and are offered to the model as fixed points.
    replace: bool = True
    max_plots: int | None = Field(default=None, ge=1, le=MAX_PLOTS)
    #: w14: the ground follows the buildings. The caller makes the area larger
    #: for what finds no place (an agent's plan_settlement), so the composer is
    #: told to plan every building asked for at its size, not what the area
    #: surveyed now would hold.
    area_follows: bool = False
    #: ct21: how close the buildings stand, when the caller has decided it (an
    #: area it sized for that level); None: the composition chooses.
    density: Literal["dense", "normal", "loose"] | None = None


class ClaimPackage(BaseModel):
    """An agent taking an open work package."""

    agent: str = Field(min_length=1, max_length=64)


class ReportPackage(BaseModel):
    """How far the agent building a package is, or how it ended.

    ``building`` is progress; ``built`` ends it done; ``stopped`` hands it
    back unfinished (open again, progress kept); ``failed`` says it cannot be
    built as it is, and fails its plot.
    """

    agent: str = Field(min_length=1, max_length=64)
    state: Literal["building", "built", "stopped", "failed"]
    placed: int = Field(default=0, ge=0)
    left: int = Field(default=0, ge=0)
    missing: dict[str, int] = Field(default_factory=dict)
    problems: list[str] = Field(default_factory=list, max_length=50)
    detail: str = Field(default="", max_length=2000)


# ------------------------------------------------------------------- helpers


# ------------------------------------------------------------------- towns (ct1)


class CreateTown(BaseModel):
    """A town asked for: one description, planned in districts."""

    name: str = Field(min_length=1, max_length=80)
    prompt: str = Field(min_length=1, max_length=6000)
    #: The middle of the place: the heart district is centred on it.
    origin: list[int] = Field(min_length=2, max_length=2)
    #: How many buildings the description asks for in all; None leaves it to the planner.
    buildings: int | None = Field(default=None, ge=2, le=MAX_PLOTS)
    dimension: str = "minecraft:overworld"
    #: Where the ground is read: each district through its manager's bots, the one world API, or none.
    source: Literal["agents", "world", "flat"] = "agents"
    flat_height: int = 64
    #: The agent that asks: the first district's site manager.
    manager: str = Field(default="", max_length=64)
    #: The blocks every building may be made of; empty: the designer is free.
    blocks: list[str] = Field(default_factory=list, max_length=200)
    district_plots: int | None = Field(default=None, ge=2, le=400)
    #: Answer only once the districts are laid out (a test, a script); else at once, while it is planned.
    wait: bool = False
    #: The channel the asking agent fetches questions on now: the ground round the town's place is
    #: asked there before the districts are named. Empty: the town is planned without it.
    ground_channel: str = Field(default="", max_length=120)
    #: How many site managers are to build at the same time, the asker included: the build slots
    #: are shared among them from the start. None: not known (those that join are counted).
    managers: int | None = Field(default=None, ge=1, le=64)
    #: ct32: how many builders each site manager is to have beside itself, where the owner named a
    #: number. The town keeps it for every manager's process to read; the planner does nothing with it.
    builders: int | None = Field(default=None, ge=0, le=64)


class ClaimDistrict(BaseModel):
    """A site manager asking for its district."""

    manager: str = Field(min_length=1, max_length=64)


class PlanDistrict(BaseModel):
    """A site manager asking for its district to be planned where it stands."""

    manager: str = Field(min_length=1, max_length=64)
    blocks: list[str] | None = Field(default=None, max_length=200)
    wait: bool = False


class GiveWall(BaseModel):
    """Lay a town's wall now; with a material and a height, give a town that has none its wall (ct19)."""

    material: str | None = Field(default=None, max_length=64)
    height: int | None = Field(default=None, ge=1, le=64)


class DistrictStore(BaseModel):
    """ct32: where a district's store stands: the chests' places (x, y, z). Empty: it has none any more."""

    chests: list[list[int]] = Field(default_factory=list, max_length=16)


class TownMessage(BaseModel):
    """A site manager's message to another, or to all (``to`` empty)."""

    sender: str = Field(min_length=1, max_length=64, alias="from")
    to: str = Field(default="", max_length=64)
    text: str = Field(min_length=1, max_length=2000)

    model_config = {"populate_by_name": True}


class RelayAnswer(BaseModel):
    """An agent's answer to a question about the ground: what its world API would have answered."""

    status: int = Field(ge=100, le=599)
    body: dict = Field(default_factory=dict)
