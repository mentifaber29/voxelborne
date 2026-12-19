"""Persistence details that the HTTP tests cannot reach."""
from __future__ import annotations

from pathlib import Path

import aiosqlite
import pytest

from building_inference.domain import JobRecord, JobStatus, utc_now
from building_inference.sqlite_repository import SqliteJobRepository

# The jobs table as it shipped before the draft artifact columns existed.
_LEGACY_SCHEMA = """
CREATE TABLE jobs (
    id TEXT PRIMARY KEY,
    request_id TEXT NOT NULL,
    owner_key TEXT NOT NULL,
    idempotency_key TEXT NOT NULL,
    request_hash TEXT NOT NULL,
    manifest_json TEXT NOT NULL,
    context_key TEXT NOT NULL,
    status TEXT NOT NULL,
    phase TEXT,
    progress REAL,
    result_key TEXT,
    result_sha256 TEXT,
    result_bytes INTEGER,
    error_code TEXT,
    error_detail TEXT,
    error_retryable INTEGER NOT NULL DEFAULT 0,
    cancellation_requested INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    expires_at TEXT,
    UNIQUE(owner_key, idempotency_key)
);
"""


def job(job_id: str) -> JobRecord:
    now = utc_now()
    return JobRecord(
        id=job_id,
        request_id="req-1",
        owner_key="owner",
        idempotency_key=job_id,
        request_hash="hash",
        manifest_json="{}",
        context_key=f"jobs/{job_id}/context.schem",
        status=JobStatus.QUEUED,
        phase="accepted",
        progress=0.0,
        result_key=None,
        result_sha256=None,
        result_bytes=None,
        draft_key=None,
        draft_sha256=None,
        draft_bytes=None,
        error_code=None,
        error_detail=None,
        error_retryable=False,
        cancellation_requested=False,
        created_at=now,
        updated_at=now,
        expires_at=None,
    )


@pytest.mark.asyncio
async def test_existing_database_gains_the_draft_columns(tmp_path: Path) -> None:
    """A database written before the draft artifact must keep working.

    `CREATE TABLE IF NOT EXISTS` leaves an existing table at its old shape, so
    startup adds the new nullable columns explicitly. Without that every query
    would fail on the unknown column names.
    """
    path = tmp_path / "jobs.sqlite3"
    legacy = await aiosqlite.connect(path)
    await legacy.executescript(_LEGACY_SCHEMA)
    await legacy.execute(
        "INSERT INTO jobs (id, request_id, owner_key, idempotency_key, request_hash, manifest_json,"
        " context_key, status, phase, progress, error_retryable, cancellation_requested,"
        " created_at, updated_at)"
        " VALUES ('old-job', 'req-0', 'owner', 'key-0', 'hash', '{}', 'ctx', 'succeeded', NULL, 1.0,"
        " 0, 0, '2026-01-01T00:00:00+00:00', '2026-01-01T00:00:00+00:00')"
    )
    await legacy.commit()
    await legacy.close()

    repository = SqliteJobRepository(path)
    await repository.initialize()
    try:
        recovered = await repository.get("old-job")
        assert recovered is not None
        assert recovered.draft_key is None
        assert recovered.draft_sha256 is None
        assert recovered.draft_bytes is None

        await repository.create(job("new-job"))
        updated = await repository.update(
            "new-job",
            draft_key="jobs/new-job/draft.schem",
            draft_sha256="abc",
            draft_bytes=42,
        )
        assert updated.draft_key == "jobs/new-job/draft.schem"
        assert updated.draft_bytes == 42
    finally:
        await repository.close()


@pytest.mark.asyncio
async def test_initialize_is_idempotent_on_a_current_database(tmp_path: Path) -> None:
    path = tmp_path / "jobs.sqlite3"
    for _ in range(2):
        repository = SqliteJobRepository(path)
        await repository.initialize()
        await repository.close()

    connection = await aiosqlite.connect(path)
    connection.row_factory = aiosqlite.Row
    cursor = await connection.execute("PRAGMA table_info(jobs)")
    columns = [row["name"] for row in await cursor.fetchall()]
    await connection.close()

    assert columns.count("draft_key") == 1
    assert {"draft_key", "draft_sha256", "draft_bytes"} <= set(columns)
