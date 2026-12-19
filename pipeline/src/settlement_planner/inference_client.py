"""Client for the public `/v1` generation API.

The planner drives generation itself instead of asking the mod to. That is the
whole reason it can enforce a budget: every prompt, every job and every token
passes through this file, so there is one place that knows what a settlement
has cost and one place that can decide to stop.

The protocol is the same one the mod implements -- multipart submit, SSE for
progress, a separate binary result download -- so this is a second consumer of
a contract that already exists rather than a private channel.

Deliberately synchronous. It is called from a worker thread through
``asyncio.to_thread``, and a blocking client that a thread owns is far easier
to reason about than an async one whose cancellation has to be threaded through
an SSE reader.
"""
from __future__ import annotations

import json
import time
import uuid
from dataclasses import dataclass, field
from typing import Any, Callable, Iterator


@dataclass(frozen=True)
class TargetGeometry:
    """Where the build goes, in the manifest's own relative terms.

    The box geometry comes from the mod's capture response. The planner
    forwards it; it does not derive it. Model captures carry the mod-owned halo
    and 32/48 snap, while exact deterministic captures carry zero margins.
    ``grade_y`` is the one planner-owned semantic field layered onto that
    geometry.
    """

    offset: tuple[int, int, int]
    size: tuple[int, int, int]
    context_size: tuple[int, int, int]
    margins: dict[str, int]
    draft_offset: tuple[int, int, int] | None = None
    draft_size: tuple[int, int, int] | None = None
    #: Local Y of the solid main floor inside ``draft_size``. Omitted for
    #: older clients that do not use the grade contract.
    grade_y: int | None = None
    entrance: tuple[str, int] | None = None
    #: Already relative to the apply corner, as ``(offset, size)`` -- the
    #: manifest's own frame. Converting absolute world boxes here would mean
    #: this file needed to know where the apply box sits, which is exactly the
    #: knowledge it is meant not to duplicate.
    keep_regions: list[tuple[tuple[int, int, int], tuple[int, int, int]]] = field(
        default_factory=list
    )


@dataclass(frozen=True)
class GenerationOutcome:
    job_id: str
    schematic: bytes
    draft: bytes | None
    model: str
    input_tokens: int
    output_tokens: int
    #: What the provider's prompt cache did with the rest of the prompt.
    #: ``input_tokens`` is the uncached remainder, so a settlement whose builds
    #: share a prompt prefix shows most of its prompt here rather than there.
    cache_read_tokens: int = 0
    cache_write_tokens: int = 0

    @property
    def total_tokens(self) -> int:
        return int(self.input_tokens) + int(self.output_tokens)

    @property
    def prompt_tokens(self) -> int:
        return (
            int(self.input_tokens) + int(self.cache_read_tokens) + int(self.cache_write_tokens)
        )


class InferenceError(RuntimeError):
    """The generation service refused or failed the request."""

    def __init__(self, message: str, *, code: str = "", retryable: bool = False) -> None:
        super().__init__(message)
        self.code = code
        self.retryable = retryable


class InferenceClient:
    """One generation, start to finish."""

    PROTOCOL_VERSION = "1.0"
    PALETTE_ID = "vanilla-300"
    PALETTE_VERSION = "1"
    MINECRAFT_VERSION = "1.20.1"
    MINECRAFT_DATA_VERSION = 3_465

    def __init__(
        self,
        base_url: str,
        *,
        token: str | None = None,
        timeout: float = 60.0,
        poll_interval: float = 1.0,
        max_wait_seconds: float = 1_800.0,
    ) -> None:
        self.base_url = base_url.rstrip("/")
        self._token = token
        self.timeout = float(timeout)
        self.poll_interval = float(poll_interval)
        self.max_wait_seconds = float(max_wait_seconds)

    # ---------------------------------------------------------------- public

    def capabilities(self) -> dict[str, Any]:
        import httpx

        response = httpx.get(f"{self.base_url}/v1/capabilities", timeout=self.timeout)
        if response.status_code != 200:
            raise InferenceError(f"capabilities failed with HTTP {response.status_code}")
        return response.json()

    def generate(
        self,
        *,
        request_id: str,
        prompt: str,
        labels: list[str],
        palette: list[str],
        context_schematic: bytes,
        target: TargetGeometry,
        draft: bool,
        # The planner composes every transition deterministically. The default
        # therefore always selects the direct draft result.
        seam_mode: str = "none",
        temperature: float = 1.0,
        seed: int | None = None,
        materials: str = "any",
        on_progress: Callable[[str, float | None], None] | None = None,
        should_cancel: Callable[[], bool] | None = None,
    ) -> GenerationOutcome:
        """Submit, follow to completion, and download the result."""
        import httpx

        manifest = self.build_manifest(
            request_id=request_id,
            prompt=prompt,
            labels=labels,
            palette=palette,
            context_schematic=context_schematic,
            target=target,
            draft=draft,
            seam_mode=seam_mode,
            temperature=temperature,
            seed=seed,
            materials=materials,
        )
        with httpx.Client(timeout=self.timeout, headers=self._headers()) as client:
            job_id = self._submit(client, request_id, manifest, context_schematic)
            document = self._await_completion(client, job_id, on_progress, should_cancel)
            schematic = self._download(client, f"/v1/generations/{job_id}/result")
            draft_bytes = None
            if document.get("draft"):
                try:
                    draft_bytes = self._download(client, f"/v1/generations/{job_id}/draft")
                except InferenceError:
                    # A debug artifact must never cost a real build. The mod
                    # takes the same position on its own draft download.
                    draft_bytes = None
            usage = document.get("usage") or {}
            return GenerationOutcome(
                job_id=job_id,
                schematic=schematic,
                draft=draft_bytes,
                model=str(usage.get("model", "")),
                input_tokens=int(usage.get("input_tokens", 0) or 0),
                output_tokens=int(usage.get("output_tokens", 0) or 0),
                cache_read_tokens=int(usage.get("cache_read_tokens", 0) or 0),
                cache_write_tokens=int(usage.get("cache_write_tokens", 0) or 0),
            )

    def cancel(self, job_id: str) -> None:
        import httpx

        try:
            with httpx.Client(timeout=self.timeout, headers=self._headers()) as client:
                client.delete(f"{self.base_url}/v1/generations/{job_id}")
        except Exception:  # noqa: BLE001 - a failed cancel must not mask the reason we cancelled
            pass

    # --------------------------------------------------------------- details

    def build_manifest(
        self,
        *,
        request_id: str,
        prompt: str,
        labels: list[str],
        palette: list[str],
        context_schematic: bytes,
        target: TargetGeometry,
        draft: bool,
        seam_mode: str = "none",
        temperature: float = 1.0,
        seed: int | None = None,
        materials: str = "any",
    ) -> dict[str, Any]:
        """The `/v1` manifest, in the exact shape the mod sends.

        Kept as a pure function so the geometry can be asserted in a test
        without a service on the other end: a wrong offset here is a build in
        the wrong place, and it would only show up as one.
        """
        import hashlib

        generation: dict[str, Any] = {
            "prompt": prompt,
            "labels": list(labels),
            "palette": list(palette),
            "temperature": float(temperature),
            "draft": bool(draft),
        }
        normalized_seam_mode = str(seam_mode).strip().lower()
        if normalized_seam_mode != "none":
            raise InferenceError("the planner supports only deterministic seam_mode='none'")
        if not draft:
            raise InferenceError("the planner requires draft=true")
        generation["seam_mode"] = "none"
        if seed is not None:
            generation["seed"] = int(seed)
        # Sent only when it restricts something: "any" is what a service does
        # without the field, and one that predates the field refuses a
        # manifest that carries it.
        if materials != "any":
            generation["materials"] = str(materials)

        target_json: dict[str, Any] = {
            "offset": list(target.offset),
            "size": list(target.size),
            "replacement_mode": "replace_all_in_target",
            "include_air": True,
        }
        if target.keep_regions:
            # Omitted entirely when empty, so a server without the feature
            # still accepts a plain request -- same rule the mod follows.
            target_json["keep_regions"] = [
                {"offset": list(offset), "size": list(size)}
                for offset, size in target.keep_regions
            ]
        if draft:
            if target.draft_offset is None or target.draft_size is None:
                raise InferenceError("draft=true needs a draft region from the capture")
            target_json["draft_region"] = {
                "offset": list(target.draft_offset),
                "size": list(target.draft_size),
            }
            if target.grade_y is not None:
                target_json["draft_region"]["grade_y"] = int(target.grade_y)
            if target.entrance is not None:
                target_json["draft_region"]["entrance"] = {
                    "side": str(target.entrance[0]),
                    "offset": int(target.entrance[1]),
                }

        return {
            "protocol_version": self.PROTOCOL_VERSION,
            "request_id": request_id,
            "client": {"mod_version": "planner", "minecraft_version": self.MINECRAFT_VERSION},
            "minecraft_data_version": self.MINECRAFT_DATA_VERSION,
            "generation": generation,
            "palette": {"id": self.PALETTE_ID, "version": self.PALETTE_VERSION},
            "target": target_json,
            "context": {
                "size": list(target.context_size),
                "margins": dict(target.margins),
                "sha256": hashlib.sha256(context_schematic).hexdigest(),
                "include_entities": False,
                "include_block_entities": False,
            },
        }

    def _submit(self, client, request_id: str, manifest: dict, context: bytes) -> str:
        response = client.post(
            f"{self.base_url}/v1/generations",
            files={
                "request": ("request.json", json.dumps(manifest), "application/json"),
                "context": ("context.schem", context, "application/x-sponge-schematic"),
            },
            # The request id doubles as the idempotency key, so a retried submit
            # returns the same job instead of paying for a second one.
            headers={"Idempotency-Key": request_id},
        )
        if response.status_code != 202:
            raise self._problem(response, "submit")
        return str(response.json()["job_id"])

    def _await_completion(
        self,
        client,
        job_id: str,
        on_progress: Callable[[str, float | None], None] | None,
        should_cancel: Callable[[], bool] | None,
    ) -> dict[str, Any]:
        """Follow the job to a terminal state.

        SSE is the fast channel and the status endpoint is the source of truth,
        the same division the mod uses. If the stream dies, drops or was never
        available, polling still finishes the job -- so a proxy that eats
        event-streams costs latency, not correctness.
        """
        deadline = time.monotonic() + self.max_wait_seconds
        try:
            for document in self._stream(client, job_id):
                if should_cancel is not None and should_cancel():
                    self.cancel(job_id)
                    raise InferenceError("cancelled", code="cancelled")
                if on_progress is not None:
                    on_progress(str(document.get("phase") or ""), document.get("progress"))
                terminal = self._terminal(document)
                if terminal is not None:
                    return terminal
        except InferenceError:
            raise
        except Exception:  # noqa: BLE001 - the stream is an optimisation
            pass

        while time.monotonic() < deadline:
            if should_cancel is not None and should_cancel():
                self.cancel(job_id)
                raise InferenceError("cancelled", code="cancelled")
            response = client.get(f"{self.base_url}/v1/generations/{job_id}")
            if response.status_code != 200:
                raise self._problem(response, "status")
            document = response.json()
            if on_progress is not None:
                on_progress(str(document.get("phase") or ""), document.get("progress"))
            terminal = self._terminal(document)
            if terminal is not None:
                return terminal
            time.sleep(self.poll_interval)
        raise InferenceError(
            f"job {job_id} did not finish within {self.max_wait_seconds:.0f}s", retryable=True
        )

    def _stream(self, client, job_id: str) -> Iterator[dict[str, Any]]:
        with client.stream(
            "GET",
            f"{self.base_url}/v1/generations/{job_id}/events",
            timeout=None,
            headers={"Accept": "text/event-stream"},
        ) as response:
            if response.status_code != 200:
                return
            for line in response.iter_lines():
                if not line or line.startswith(":"):
                    continue
                if line.startswith("data:"):
                    payload = line[len("data:") :].strip()
                    if not payload:
                        continue
                    try:
                        yield json.loads(payload)
                    except json.JSONDecodeError:
                        continue

    @staticmethod
    def _terminal(document: dict[str, Any]) -> dict[str, Any] | None:
        status = str(document.get("status", ""))
        if status == "succeeded":
            return document
        if status in {"failed", "cancelled", "expired"}:
            error = document.get("error") or {}
            raise InferenceError(
                str(error.get("detail") or f"job {status}"),
                code=str(error.get("code") or status),
                retryable=bool(error.get("retryable", False)),
            )
        return None

    def _download(self, client, path: str) -> bytes:
        response = client.get(f"{self.base_url}{path}")
        if response.status_code != 200:
            raise self._problem(response, path)
        return response.content

    def _headers(self) -> dict[str, str]:
        return {"Authorization": f"Bearer {self._token}"} if self._token else {}

    @staticmethod
    def _problem(response, what: str) -> InferenceError:
        code = ""
        detail = ""
        retryable = False
        try:
            body = response.json()
            code = str(body.get("code", ""))
            detail = str(body.get("detail", ""))
            retryable = bool(body.get("retryable", False))
        except ValueError:
            pass
        message = f"{what} failed with HTTP {response.status_code}"
        if code:
            message += f" ({code})"
        if detail:
            message += f": {detail}"
        return InferenceError(message, code=code, retryable=retryable)

    def __repr__(self) -> str:  # never leak the token
        return f"InferenceClient(base_url={self.base_url!r})"


def new_request_id() -> str:
    return str(uuid.uuid4())


__all__ = [
    "GenerationOutcome",
    "InferenceClient",
    "InferenceError",
    "TargetGeometry",
    "new_request_id",
]
