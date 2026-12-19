"""Towns: a description planned in districts, and the site managers' meeting point (ct1).

A town's districts are ordinary settlements; these routes are what stands above
them. They are also everything two site managers have in common: each is an
agent process of its own, and which district is whose, what the town looks like
now, what the managers say to each other and the questions about a district's
ground all pass through here, over HTTP and nothing else. Where a manager's
process runs therefore does not matter.

The work is `service/towns.py`; a route here checks, calls and answers.
"""
from __future__ import annotations

from fastapi import APIRouter, HTTPException, Query, Request

from settlement_planner.service.deps import store_of
from settlement_planner.service.models import utcnow
from settlement_planner.service.responses import (
    DistrictClaimResponse,
    RelayAnswerResponse,
    RelayNextResponse,
    TownMessageSentResponse,
    TownMessagesResponse,
    TownResponse,
    TownsResponse,
)
from settlement_planner.service.schemas import ClaimDistrict, CreateTown, DistrictStore, GiveWall, PlanDistrict, RelayAnswer, TownMessage
from settlement_planner.service.towns import Town, TownError, Towns
from settlement_planner.service.world_relay import WorldRelay

router = APIRouter(prefix="/api")


def towns_of(request: Request) -> Towns:
    return request.app.state.towns


def relay_of(request: Request) -> WorldRelay:
    return request.app.state.world_relay


def _refused(error: TownError) -> HTTPException:
    return HTTPException(error.status, error.message)


def _blocks(raw: list[str] | None) -> list[str] | None:
    if raw is None:
        return None
    seen: list[str] = []
    for name in raw:
        block = str(name).strip().removeprefix("minecraft:")
        if block and block not in seen:
            seen.append(block)
    return seen


@router.post("/towns", status_code=201, response_model=TownResponse, response_model_exclude_unset=True)
async def create_town(request: Request, body: CreateTown) -> dict:
    """Plan a town's districts from one description and lay them out.

    Answers at once with the town still ``planning`` (the model call takes its
    time); read it again until it is ``planned`` or ``failed``. ``wait`` answers
    only then.
    """
    towns = towns_of(request)
    try:
        town = await towns.create(
            name=body.name,
            prompt=body.prompt,
            origin=(body.origin[0], body.origin[1]),
            buildings=body.buildings,
            dimension=body.dimension,
            source=body.source,
            flat_height=body.flat_height,
            owner=body.manager.strip(),
            blocks=_blocks(body.blocks) or [],
            district_plots=body.district_plots,
            wait=body.wait,
            ground_channel=body.ground_channel.strip(),
            managers=body.managers,
            builders=body.builders,
        )
    except TownError as error:
        raise _refused(error) from error
    return {"town": await towns.view(town)}


@router.get("/towns", response_model=TownsResponse, response_model_exclude_unset=True)
async def list_towns(request: Request) -> dict:
    towns = towns_of(request)
    return {"towns": [await towns.view(Town.from_doc(doc)) for doc in await store_of(request).town_docs()]}


@router.get("/towns/{town_id}", response_model=TownResponse, response_model_exclude_unset=True)
async def read_town(request: Request, town_id: str, manager: str = Query(default="", max_length=64)) -> dict:
    """The town as it stands. ``manager``: the site manager that asks, which is its sign of life."""
    towns = towns_of(request)
    try:
        await towns.seen(town_id, manager.strip())
        return {"town": await towns.view(await towns.load(town_id))}
    except TownError as error:
        raise _refused(error) from error


@router.delete("/towns/{town_id}", status_code=204)
async def delete_town(request: Request, town_id: str) -> None:
    """Forget a town. Its districts that were released stay, as the settlements they are."""
    towns = towns_of(request)
    try:
        async with towns.lock:
            town = await towns.load(town_id)
            if any(d.planning == "running" for d in town.districts):
                raise HTTPException(409, "a district of this town is being planned now")
            for district in town.districts:
                await towns._drop_draft(district)
            await store_of(request).delete_town(town_id)
    except TownError as error:
        raise _refused(error) from error


@router.post("/towns/{town_id}/districts/claim", response_model=DistrictClaimResponse, response_model_exclude_unset=True)
async def claim_district(request: Request, town_id: str, body: ClaimDistrict) -> dict:
    """The district a site manager works on: the one it holds, else the next nobody does."""
    towns = towns_of(request)
    try:
        district = await towns.claim(town_id, body.manager.strip())
        view = await towns.view(await towns.load(town_id))
    except TownError as error:
        raise _refused(error) from error
    return {
        "town": view,
        "district": next((d for d in view["districts"] if district is not None and d["key"] == district.key), None),
    }


@router.post("/towns/{town_id}/districts/{key}/plan", response_model=TownResponse, response_model_exclude_unset=True)
async def plan_district(request: Request, town_id: str, key: str, body: PlanDistrict) -> dict:
    """Plan a district where its manager stands: survey, one composition, roads, gates, release.

    Answers at once with the district ``planning: running``; read the town
    again until that is over. A district that is planned already is answered
    as it stands (a manager back after a restart).
    """
    towns = towns_of(request)
    try:
        town = await towns.start_district(town_id, key, body.manager.strip(), blocks=_blocks(body.blocks), wait=body.wait)
    except TownError as error:
        raise _refused(error) from error
    return {"town": await towns.view(town)}


@router.post("/towns/{town_id}/districts/{key}/store", response_model=TownResponse, response_model_exclude_unset=True)
async def set_store(request: Request, town_id: str, key: str, body: DistrictStore) -> dict:
    """Say where a district's store stands: the chests with tools and food for its team (ct32).

    Whoever sets a store up says so here (a run's helper that fills chests by
    command; a site manager that built one), and the district's manager and
    its builders are told their own. The castle town of 2026-12-01: each
    district had a store, known to nobody but the helper's log, and every
    manager sent its builders to the castle's.
    """
    towns = towns_of(request)
    if any(len(chest) != 3 for chest in body.chests):
        raise HTTPException(400, "a chest's place is x, y, z")
    try:
        town = await towns.set_store(town_id, key, [[int(v) for v in chest] for chest in body.chests])
    except TownError as error:
        raise _refused(error) from error
    return {"town": await towns.view(town)}


@router.post("/towns/{town_id}/wall", response_model=TownResponse, response_model_exclude_unset=True)
async def give_wall(request: Request, town_id: str, body: GiveWall) -> dict:
    """Lay the town's wall, or give a town that has none a wall of ``material`` and ``height`` (ct19).

    A wall the town call decided is laid by itself when the last district is
    planned: its line round all districts, and each district's towers and
    stretches as plots of that district's plan. This asks for it by hand: for
    a wall that could not be laid then, or for a town planned without one.
    While a district is not planned the wall waits (``wall.waitsFor``).
    """
    towns = towns_of(request)
    if (body.material is None) != (body.height is None):
        raise HTTPException(400, "a wall needs both its material and its height")
    try:
        town = await towns.give_wall(
            town_id, {"material": body.material, "height": body.height} if body.material is not None else None
        )
    except TownError as error:
        raise _refused(error) from error
    return {"town": await towns.view(town)}


@router.post("/towns/{town_id}/messages", status_code=201, response_model=TownMessageSentResponse, response_model_exclude_unset=True)
async def send_message(request: Request, town_id: str, body: TownMessage) -> dict:
    """A site manager's message to another by name, or to all. Kept until it is read."""
    towns = towns_of(request)
    try:
        town = await towns.load(town_id)
    except TownError as error:
        raise _refused(error) from error
    to = body.to.strip()
    managers = {d.manager.lower() for d in town.districts if d.manager} | {town.owner.lower()}
    if to and to.lower() not in managers:
        names = sorted({d.manager for d in town.districts if d.manager})
        raise HTTPException(404, f"{to} is no site manager of this town (they are: {', '.join(names) or 'none yet'})")
    seq = await store_of(request).add_town_message(town_id, body.sender.strip(), to, body.text.strip(), utcnow())
    await towns.seen(town_id, body.sender.strip())
    request.app.state.bus.publish("town.message", {"townId": town_id, "seq": seq, "from": body.sender.strip(), "to": to})
    return {"seq": seq}


@router.get("/towns/{town_id}/messages", response_model=TownMessagesResponse, response_model_exclude_unset=True)
async def read_messages(
    request: Request,
    town_id: str,
    to: str = Query(default="", max_length=64),
    after: int | None = Query(default=None, ge=0),
) -> dict:
    """The messages after number ``after``; with ``to``, those for that manager (and for all), not its own.

    Without ``after`` a manager gets what it has not said it read: a process
    started again knows no number, the town does. Passing ``after`` says "I
    have read up to here".
    """
    towns = towns_of(request)
    try:
        await towns.load(town_id)
        await towns.seen(town_id, to.strip())
        after = await towns.read_from(town_id, to.strip(), after)
    except TownError as error:
        raise _refused(error) from error
    rows = await store_of(request).town_messages(town_id, after=after)
    last = max([after, *(row["seq"] for row in rows)])
    name = to.strip().lower()
    if name:
        rows = [row for row in rows if row["from"].lower() != name and row["to"].lower() in ("", name)]
    return {"messages": rows, "last": last}


@router.get("/world-relay/{channel}/next", response_model=RelayNextResponse, response_model_exclude_unset=True)
async def next_question(
    request: Request,
    channel: str,
    agent: str = Query(default="", max_length=64),
    wait: float = Query(default=20.0, ge=0, le=50),
) -> dict:
    """The planner's next question about this channel's ground, for an agent that stands there.

    Waits up to ``wait`` seconds for one. The question is a request to the
    agent's own world API (method, path, payload); its answer goes to
    ``POST /world-relay/answers/{id}``.
    """

    async def alive() -> bool:
        return not await request.is_disconnected()

    question = await relay_of(request).next(channel, agent=agent.strip(), wait_seconds=wait, alive=alive)
    return {"question": question.as_json() if question else None}


@router.post("/world-relay/answers/{question_id}", response_model=RelayAnswerResponse, response_model_exclude_unset=True)
async def answer_question(request: Request, question_id: str, body: RelayAnswer) -> dict:
    return {"taken": relay_of(request).answer(question_id, body.status, body.body)}
