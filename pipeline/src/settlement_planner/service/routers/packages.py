"""Work packages: what agents build when they are the world.

With ``PIPELINE_PLANNER_PLACEMENT=agents`` the last step of every build -- a
foundation, a building, a road -- is not placed by the world API but handed to
agents as a package: a box and the target state of each of its cells. An agent
lists the open ones, claims one, downloads its schematic, builds it block by
block in survival and reports how far it is. Its report is the planner's
progress: the package's own fields, its build row's detail and its plot's
status detail, and on ``built`` the plot is applied.

Nothing here decides anything about blocks; the orchestrator made the target,
and the agent only replaces the write.
"""
from __future__ import annotations

from fastapi import APIRouter, HTTPException, Query, Request
from fastapi.responses import Response

from settlement_planner.service.deps import orchestrator_of, store_of
from settlement_planner.service.models import PackageStatus, WorkPackage
from settlement_planner.service.orchestrator import PackageConflict
from settlement_planner.service.responses import PackageResponse, PackagesResponse
from settlement_planner.service.schemas import ClaimPackage, ReportPackage

router = APIRouter(prefix="/api")


def _package_json(package: WorkPackage) -> dict:
    return {
        "id": package.id,
        "planId": package.plan_id,
        "plotId": package.plot_id,
        "buildId": package.build_id,
        "plotKey": package.plot_key,
        "kind": str(package.kind),
        "status": str(package.status),
        "box": [list(package.box[0]), list(package.box[1])],
        "size": list(package.size),
        "schematicSha256": package.schematic_sha256,
        "toDo": package.to_do,
        "agent": package.agent,
        "placed": package.placed,
        "left": package.left,
        "missing": dict(package.missing),
        "problems": list(package.problems),
        "detail": package.detail,
        "summary": package.describe(),
        "createdAt": package.created_at.isoformat() if package.created_at else None,
        "updatedAt": package.updated_at.isoformat() if package.updated_at else None,
        "claimedAt": package.claimed_at.isoformat() if package.claimed_at else None,
        "finishedAt": package.finished_at.isoformat() if package.finished_at else None,
    }


async def _require(request: Request, package_id: str) -> WorkPackage:
    package = await store_of(request).package(package_id)
    if package is None:
        raise HTTPException(404, f"no work package {package_id}")
    return package


@router.get("/packages", response_model=PackagesResponse, response_model_exclude_unset=True)
async def list_packages(
    request: Request,
    status: str | None = Query(
        default=None,
        description="Comma-separated statuses (open, claimed, built, failed, cancelled); all when absent.",
    ),
    plan_id: str | None = Query(default=None, alias="planId"),
) -> dict:
    """Packages oldest first, which is the order the planner made them in."""
    statuses = None
    if status:
        try:
            statuses = [PackageStatus(part.strip()) for part in status.split(",") if part.strip()]
        except ValueError as error:
            raise HTTPException(400, f"unknown package status: {error}") from error
    # Asking is how agents wait for work: the moment to hand back what a vanished one still holds.
    await orchestrator_of(request).reopen_silent_packages()
    packages = await store_of(request).packages(statuses=statuses, plan_id=plan_id)
    return {"packages": [_package_json(package) for package in packages]}


@router.get("/packages/{package_id}", response_model=PackageResponse, response_model_exclude_unset=True)
async def get_package(request: Request, package_id: str) -> dict:
    return {"package": _package_json(await _require(request, package_id))}


@router.get(
    "/packages/{package_id}/schematic",
    response_class=Response,
    responses={
        200: {
            "description": "The target schematic (Sponge v2, gzipped NBT).",
            "content": {"application/octet-stream": {"schema": {"type": "string", "format": "binary"}}},
        }
    },
)
async def package_schematic(request: Request, package_id: str) -> Response:
    """The target state of every cell of the package's box, as a Sponge schematic."""
    package = await _require(request, package_id)
    try:
        payload = store_of(request).blobs.get(package.schematic_key)
    except KeyError as error:
        raise HTTPException(410, f"the schematic of {package_id} is gone") from error
    return Response(
        content=payload,
        media_type="application/octet-stream",
        headers={
            "X-Content-SHA256": package.schematic_sha256,
            "Content-Disposition": f'attachment; filename="{package_id}.schem"',
        },
    )


@router.post("/packages/{package_id}/claim", response_model=PackageResponse, response_model_exclude_unset=True)
async def claim_package(request: Request, package_id: str, body: ClaimPackage) -> dict:
    """Take an open package. The same agent's own claim again is no conflict."""
    try:
        package = await orchestrator_of(request).claim_package(package_id, body.agent.strip())
    except KeyError as error:
        raise HTTPException(404, f"no work package {package_id}") from error
    except PackageConflict as error:
        raise HTTPException(409, str(error)) from error
    return {"package": _package_json(package)}


@router.post("/packages/{package_id}/report", response_model=PackageResponse, response_model_exclude_unset=True)
async def report_package(request: Request, package_id: str, body: ReportPackage) -> dict:
    """Progress, or the end: built, stopped (handed back) or failed.

    A package cancelled meanwhile answers 409 with the reason, which is how the
    agent building it learns to stop.
    """
    try:
        package = await orchestrator_of(request).report_package(
            package_id,
            body.agent.strip(),
            state=body.state,
            placed=body.placed,
            left=body.left,
            missing=body.missing,
            problems=body.problems,
            detail=body.detail,
        )
    except KeyError as error:
        raise HTTPException(404, f"no work package {package_id}") from error
    except PackageConflict as error:
        raise HTTPException(409, str(error)) from error
    return {"package": _package_json(package)}
