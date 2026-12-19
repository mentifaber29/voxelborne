from __future__ import annotations

import json
from datetime import datetime
from pathlib import Path
from typing import Any

import aiosqlite

from building_inference.domain import JobEvent, JobRecord, JobStatus, utc_now


_JOB_COLUMNS = """
id, request_id, owner_key, idempotency_key, request_hash, manifest_json,
context_key, status, phase, progress, result_key, result_sha256, result_bytes,
draft_key, draft_sha256, draft_bytes,
error_code, error_detail, error_retryable, cancellation_requested,
created_at, updated_at, expires_at,
usage_model, usage_input_tokens, usage_output_tokens,
usage_cache_read_tokens, usage_cache_write_tokens
"""
_JOB_COLUMN_COUNT = len([name for name in _JOB_COLUMNS.replace("\n", "").split(",") if name.strip()])

_UPDATABLE_COLUMNS = {
    "status",
    "phase",
    "progress",
    "result_key",
    "result_sha256",
    "result_bytes",
    "draft_key",
    "draft_sha256",
    "draft_bytes",
    "error_code",
    "error_detail",
    "error_retryable",
    "cancellation_requested",
    "expires_at",
    "usage_model",
    "usage_input_tokens",
    "usage_output_tokens",
    "usage_cache_read_tokens",
    "usage_cache_write_tokens",
}

# Columns added after the first release. `CREATE TABLE IF NOT EXISTS` leaves an
# existing database at its old shape, so they are added explicitly on startup.
# Keep every entry nullable and without a NOT NULL default: this is a plain
# additive migration, not a schema version system.
_ADDED_COLUMNS = (
    ("draft_key", "TEXT"),
    ("draft_sha256", "TEXT"),
    ("draft_bytes", "INTEGER"),
    ("usage_model", "TEXT"),
    ("usage_input_tokens", "INTEGER"),
    ("usage_output_tokens", "INTEGER"),
    ("usage_cache_read_tokens", "INTEGER"),
    ("usage_cache_write_tokens", "INTEGER"),
)


class SqliteJobRepository:
    def __init__(self, path: Path) -> None:
        self.path = path
        self._connection: aiosqlite.Connection | None = None

    async def initialize(self) -> None:
        self.path.parent.mkdir(parents=True, exist_ok=True)
        connection = await aiosqlite.connect(self.path)
        connection.row_factory = aiosqlite.Row
        await connection.execute("PRAGMA journal_mode=WAL")
        await connection.execute("PRAGMA foreign_keys=ON")
        await connection.executescript(
            """
            CREATE TABLE IF NOT EXISTS jobs (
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
                draft_key TEXT,
                draft_sha256 TEXT,
                draft_bytes INTEGER,
                error_code TEXT,
                error_detail TEXT,
                error_retryable INTEGER NOT NULL DEFAULT 0,
                cancellation_requested INTEGER NOT NULL DEFAULT 0,
                usage_model TEXT,
                usage_input_tokens INTEGER,
                usage_output_tokens INTEGER,
                usage_cache_read_tokens INTEGER,
                usage_cache_write_tokens INTEGER,
                created_at TEXT NOT NULL,
                updated_at TEXT NOT NULL,
                expires_at TEXT,
                UNIQUE(owner_key, idempotency_key)
            );

            CREATE INDEX IF NOT EXISTS jobs_owner_status_idx
                ON jobs(owner_key, status);
            CREATE INDEX IF NOT EXISTS jobs_expiry_idx
                ON jobs(status, expires_at);

            CREATE TABLE IF NOT EXISTS job_events (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                job_id TEXT NOT NULL REFERENCES jobs(id) ON DELETE CASCADE,
                event_type TEXT NOT NULL,
                data_json TEXT NOT NULL,
                created_at TEXT NOT NULL
            );

            CREATE INDEX IF NOT EXISTS job_events_job_id_idx
                ON job_events(job_id, id);
            """
        )
        await _add_missing_columns(connection)
        await connection.commit()
        self._connection = connection

    async def close(self) -> None:
        if self._connection is not None:
            await self._connection.close()
            self._connection = None

    async def create(self, job: JobRecord) -> None:
        connection = self._require_connection()
        await connection.execute(
            f"INSERT INTO jobs ({_JOB_COLUMNS}) VALUES ({','.join('?' for _ in range(_JOB_COLUMN_COUNT))})",
            _job_values(job),
        )
        await connection.commit()

    async def get(self, job_id: str) -> JobRecord | None:
        connection = self._require_connection()
        cursor = await connection.execute(f"SELECT {_JOB_COLUMNS} FROM jobs WHERE id = ?", (job_id,))
        row = await cursor.fetchone()
        return _row_to_job(row) if row is not None else None

    async def get_by_idempotency(self, owner_key: str, key: str) -> JobRecord | None:
        connection = self._require_connection()
        cursor = await connection.execute(
            f"SELECT {_JOB_COLUMNS} FROM jobs WHERE owner_key = ? AND idempotency_key = ?",
            (owner_key, key),
        )
        row = await cursor.fetchone()
        return _row_to_job(row) if row is not None else None

    async def count_active(self, owner_key: str) -> int:
        connection = self._require_connection()
        cursor = await connection.execute(
            "SELECT COUNT(*) AS count FROM jobs WHERE owner_key = ? AND status IN ('queued', 'running')",
            (owner_key,),
        )
        row = await cursor.fetchone()
        return int(row["count"])

    async def update(self, job_id: str, **changes: Any) -> JobRecord:
        invalid = set(changes) - _UPDATABLE_COLUMNS
        if invalid:
            raise ValueError(f"unsupported job update columns: {sorted(invalid)}")
        if not changes:
            job = await self.get(job_id)
            if job is None:
                raise KeyError(job_id)
            return job

        normalized = {name: _database_value(value) for name, value in changes.items()}
        normalized["updated_at"] = utc_now().isoformat()
        assignments = ", ".join(f"{name} = ?" for name in normalized)
        connection = self._require_connection()
        cursor = await connection.execute(
            f"UPDATE jobs SET {assignments} WHERE id = ?",
            (*normalized.values(), job_id),
        )
        if cursor.rowcount != 1:
            await connection.rollback()
            raise KeyError(job_id)
        await connection.commit()
        job = await self.get(job_id)
        assert job is not None
        return job

    async def append_event(self, job_id: str, event_type: str, data: dict[str, Any]) -> JobEvent:
        connection = self._require_connection()
        created_at = utc_now()
        cursor = await connection.execute(
            "INSERT INTO job_events(job_id, event_type, data_json, created_at) VALUES (?, ?, ?, ?)",
            (job_id, event_type, json.dumps(data, separators=(",", ":")), created_at.isoformat()),
        )
        await connection.commit()
        return JobEvent(int(cursor.lastrowid), job_id, event_type, data, created_at)

    async def list_events(self, job_id: str, after_id: int) -> list[JobEvent]:
        connection = self._require_connection()
        cursor = await connection.execute(
            """
            SELECT id, job_id, event_type, data_json, created_at
            FROM job_events
            WHERE job_id = ? AND id > ?
            ORDER BY id ASC
            """,
            (job_id, after_id),
        )
        rows = await cursor.fetchall()
        return [
            JobEvent(
                id=int(row["id"]),
                job_id=row["job_id"],
                type=row["event_type"],
                data=json.loads(row["data_json"]),
                created_at=datetime.fromisoformat(row["created_at"]),
            )
            for row in rows
        ]

    async def recoverable(self) -> list[JobRecord]:
        return await self._query_jobs("status IN ('queued', 'running')")

    async def expired_results(self) -> list[JobRecord]:
        return await self._query_jobs(
            "status = 'succeeded' AND expires_at IS NOT NULL AND expires_at <= ?",
            (utc_now().isoformat(),),
        )

    async def _query_jobs(self, where: str, parameters: tuple[Any, ...] = ()) -> list[JobRecord]:
        connection = self._require_connection()
        cursor = await connection.execute(f"SELECT {_JOB_COLUMNS} FROM jobs WHERE {where}", parameters)
        rows = await cursor.fetchall()
        return [_row_to_job(row) for row in rows]

    def _require_connection(self) -> aiosqlite.Connection:
        if self._connection is None:
            raise RuntimeError("repository has not been initialized")
        return self._connection


async def _add_missing_columns(connection: aiosqlite.Connection) -> None:
    """Additive migration for databases created before `_ADDED_COLUMNS` existed."""
    cursor = await connection.execute("PRAGMA table_info(jobs)")
    existing = {row["name"] for row in await cursor.fetchall()}
    for name, column_type in _ADDED_COLUMNS:
        if name not in existing:
            await connection.execute(f"ALTER TABLE jobs ADD COLUMN {name} {column_type}")


def _database_value(value: Any) -> Any:
    if isinstance(value, JobStatus):
        return value.value
    if isinstance(value, datetime):
        return value.isoformat()
    if isinstance(value, bool):
        return int(value)
    return value


def _job_values(job: JobRecord) -> tuple[Any, ...]:
    return (
        job.id,
        job.request_id,
        job.owner_key,
        job.idempotency_key,
        job.request_hash,
        job.manifest_json,
        job.context_key,
        job.status.value,
        job.phase,
        job.progress,
        job.result_key,
        job.result_sha256,
        job.result_bytes,
        job.draft_key,
        job.draft_sha256,
        job.draft_bytes,
        job.error_code,
        job.error_detail,
        int(job.error_retryable),
        int(job.cancellation_requested),
        job.created_at.isoformat(),
        job.updated_at.isoformat(),
        job.expires_at.isoformat() if job.expires_at else None,
        job.usage_model,
        job.usage_input_tokens,
        job.usage_output_tokens,
        job.usage_cache_read_tokens,
        job.usage_cache_write_tokens,
    )


def _row_to_job(row: aiosqlite.Row) -> JobRecord:
    return JobRecord(
        id=row["id"],
        request_id=row["request_id"],
        owner_key=row["owner_key"],
        idempotency_key=row["idempotency_key"],
        request_hash=row["request_hash"],
        manifest_json=row["manifest_json"],
        context_key=row["context_key"],
        status=JobStatus(row["status"]),
        phase=row["phase"],
        progress=row["progress"],
        result_key=row["result_key"],
        result_sha256=row["result_sha256"],
        result_bytes=row["result_bytes"],
        draft_key=row["draft_key"],
        draft_sha256=row["draft_sha256"],
        draft_bytes=row["draft_bytes"],
        error_code=row["error_code"],
        error_detail=row["error_detail"],
        error_retryable=bool(row["error_retryable"]),
        cancellation_requested=bool(row["cancellation_requested"]),
        created_at=datetime.fromisoformat(row["created_at"]),
        updated_at=datetime.fromisoformat(row["updated_at"]),
        expires_at=datetime.fromisoformat(row["expires_at"]) if row["expires_at"] else None,
        usage_model=row["usage_model"],
        usage_input_tokens=row["usage_input_tokens"],
        usage_output_tokens=row["usage_output_tokens"],
        usage_cache_read_tokens=row["usage_cache_read_tokens"],
        usage_cache_write_tokens=row["usage_cache_write_tokens"],
    )

