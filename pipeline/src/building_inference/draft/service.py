"""Draft orchestration: provider -> validation -> one repair retry.

The repair loop lives here (outside the providers) so it is identical for the
real Anthropic provider and the static test provider: a parse or schema error
triggers exactly one follow-up call carrying the failed reply plus the
validator message; a second failure raises ``ValueError("draft_invalid: ...")``
which the job worker persists as a readable failed-job detail.
"""
from __future__ import annotations

import copy
import json
import logging
from dataclasses import dataclass, field
from typing import Any, Sequence

import copy
import re

from building_inference.draft.dsl import DraftDsl, DraftValidationError, validate_draft

#: The validator prefixes every message with a path; op problems start here.
_OP_PATH = re.compile(r"^ops\[(\d+)\]")


LOGGER = logging.getLogger("pipeline.draft")


def salvage_draft(
    raw: Any,
    target_size: tuple[int, int, int],
    grade_y: int | None = None,
    materials: str | None = None,
) -> tuple[dict, DraftDsl, tuple[int, ...]] | None:
    """Drop the ops the validator rejects and keep the rest, or give up.

    Last resort, after the repair retry has already failed. The trade it makes:
    a draft of sixty ops with one illegal decoration is a building, and
    throwing it away buys nothing -- the tokens are spent either way, and the
    alternative is no building at all. So the offending op goes and the other
    fifty-nine are placed.

    Only op-scoped failures are salvageable. A bad ``size`` or ``palette_roles``
    is structural: no amount of dropping ops fixes it, and pretending otherwise
    would loop. Bounded to a quarter of the ops, because a draft that is mostly
    illegal is not a draft with a few bad ops in it -- it is a bad draft, and
    silently placing its remains would be worse than reporting the failure.
    """
    if not isinstance(raw, dict) or not isinstance(raw.get("ops"), list):
        return None
    total = len(raw["ops"])
    if total == 0:
        return None
    budget = max(4, total // 4)
    working = copy.deepcopy(raw)
    dropped: list[int] = []
    # Indices into the ORIGINAL list, so the report names what the drafter
    # wrote rather than a position in a list that keeps shrinking.
    surviving = list(range(total))

    for _ in range(budget):
        try:
            return (
                working,
                validate_draft(working, target_size, grade_y, materials, mend_states=True),
                tuple(sorted(dropped)),
            )
        except DraftValidationError as exception:
            match = _OP_PATH.match(str(exception))
            if match is None:
                return None
            index = int(match.group(1))
            if index >= len(working["ops"]):
                return None
            dropped.append(surviving.pop(index))
            del working["ops"][index]
            if not working["ops"]:
                return None
    return None
from building_inference.draft.prompt_builder import (
    SystemPrompt,
    build_user_prompt,
    normalize_candidate_variant,
    normalize_revision_feedback,
)
import logging

from building_inference.draft.provider import (
    DraftParseError,
    DraftProvider,
    DraftResponse,
    DraftUsage,
)


@dataclass(frozen=True, slots=True)
class DraftGenerationTrace:
    """Safe, serializable provenance for one successful draft request.

    ``parsed_response`` is the provider's parsed JSON object, never its HTTP
    response, headers, or credentials. A repaired
    request also retains the first parsed schema-invalid object when one
    existed. Parse-invalid free-form text is deliberately not retained here.
    """

    effective_system_prompt: str = field(repr=False)
    effective_user_prompt: str = field(repr=False)
    candidate_variant: str | None
    revision_feedback: str | None = field(repr=False)
    provider_attempts: int
    repair_used: bool
    validation_failure_kind: str | None
    validation_failure: str | None
    initial_parsed_response: dict[str, Any] | None = field(repr=False)
    parsed_response: dict[str, Any] = field(repr=False)
    #: Summed over every provider call this draft made (the repair retry
    #: included). None for a provider that does not report usage.
    usage: DraftUsage | None = None
    #: Indices of ops dropped to make an otherwise-good draft valid, after the
    #: repair retry had already failed. Empty on the normal path. Recorded
    #: rather than silent: a building missing its lighting should be visible
    #: as a decision, not discovered later in the world.
    dropped_ops: tuple[int, ...] = ()


@dataclass(frozen=True, slots=True)
class DraftGenerationResult:
    """Validated DSL plus offline-tooling provenance."""

    dsl: DraftDsl
    trace: DraftGenerationTrace


def generate_draft(
    provider: DraftProvider,
    *,
    prompt: str,
    labels: Sequence[str],
    target_size: tuple[int, int, int],
    grade_y: int | None = None,
    seed: int | None,
    system_prompt: str | SystemPrompt,
    candidate_variant: str | None = None,
    revision_feedback: str | None = None,
    materials: str | None = None,
    entrance: tuple[str, int] | None = None,
) -> DraftGenerationResult:
    """Return a validated draft and trace, repairing once on a bad reply.

    ``entrance`` is the main entrance the planner fixed, when it fixed one:
    the first reply is then walked from it (:func:`dsl.validate_draft`).

    ``materials`` is the request's level (:mod:`block_policy`): what the
    validator holds the draft to. The system prompt has to say the same.

    ``candidate_variant`` is a diversity nonce: the HTTP path passes the
    request's resolved seed so two builds of the same prompt and size do not
    come out identical. ``revision_feedback`` is optional trusted,
    inference-safe reviewer guidance for a regeneration. Both enter the exact
    user prompt; omitting them preserves the historical prompt and provider
    call shape byte for byte.
    """
    normalized_variant = normalize_candidate_variant(candidate_variant)
    normalized_feedback = normalize_revision_feedback(revision_feedback)
    effective_user_prompt = build_user_prompt(
        prompt,
        labels,
        candidate_variant=normalized_variant,
        revision_feedback=normalized_feedback,
    )
    usage: list[DraftUsage] = []
    failed_reply: str | None = None
    failure: str | None = None
    failure_kind: str | None = None
    initial_parsed_response: dict[str, Any] | None = None
    try:
        raw = _provider_draft(
            provider,
            prompt=prompt,
            labels=labels,
            target_size=target_size,
            seed=seed,
            system_prompt=system_prompt,
            candidate_variant=normalized_variant,
            revision_feedback=normalized_feedback,
            usage=usage,
        )
    except DraftParseError as exception:
        failed_reply, failure = exception.raw_text, str(exception)
        failure_kind = "parse"
        LOGGER.warning("draft reply was not JSON, repairing once: %s", exception)
    else:
        try:
            dsl = validate_draft(raw, target_size, grade_y, materials, entrance=entrance)
        except DraftValidationError as exception:
            failed_reply, failure = json.dumps(raw, ensure_ascii=False)[:20_000], str(exception)
            failure_kind = "validation"
            # Path-precise and therefore actionable: `ops[60].surface: ...` is
            # the whole reason the validator reports a path at all.
            LOGGER.warning("draft failed validation, repairing once: %s", exception)
            if isinstance(raw, dict):
                initial_parsed_response = copy.deepcopy(raw)
        else:
            return _result(
                dsl=dsl,
                raw=raw,
                system_prompt=system_prompt,
                user_prompt=effective_user_prompt,
                candidate_variant=normalized_variant,
                revision_feedback=normalized_feedback,
                provider_attempts=1,
                repair_used=False,
                usage=_total(usage),
                validation_failure_kind=None,
                validation_failure=None,
                initial_parsed_response=None,
            )

    dropped_ops: tuple[int, ...] = ()
    try:
        repaired = _provider_draft(
            provider,
            prompt=prompt,
            labels=labels,
            target_size=target_size,
            seed=seed,
            system_prompt=system_prompt,
            candidate_variant=normalized_variant,
            revision_feedback=normalized_feedback,
            previous_response=failed_reply,
            previous_error=failure,
            usage=usage,
        )
    except DraftParseError as exception:
        # Nothing to salvage: the reply was not a draft at all.
        LOGGER.error("draft repair reply was not JSON either, giving up: %s", exception)
        raise ValueError(f"draft_invalid: {exception}") from exception

    try:
        # The repair's reply: a state value its block does not take is taken
        # off now rather than asked about a second time (dsl.validate_draft).
        dsl = validate_draft(repaired, target_size, grade_y, materials, mend_states=True)
    except DraftValidationError as exception:
        # The repair is tried first on purpose: the model can fix a bad op
        # properly (move the lanterns to a floor), where salvage can only
        # delete it. Only once that has failed is a smaller building better
        # than none.
        salvaged = salvage_draft(repaired, target_size, grade_y, materials)
        if salvaged is None:
            LOGGER.error(
                "draft still invalid after the repair retry and nothing was salvageable, "
                "the job will fail: %s",
                exception,
            )
            raise ValueError(f"draft_invalid: {exception}") from exception
        repaired, dsl, dropped_ops = salvaged
        # A building missing its lighting should be visible as a decision, not
        # something noticed later in the world.
        LOGGER.warning(
            "kept the draft by dropping %s invalid op(s) %s after the repair retry failed: %s",
            len(dropped_ops),
            list(dropped_ops),
            exception,
        )
    # ct49: the repair's reply is not walked by the validator. A storey one cell high in it is
    # raised by a cell where the box has the room; one that is left is not built: the draft is
    # invalid, and the planner has the building drafted again (its plot's next try).
    from building_inference.draft.raise_storey import raise_low_storeys

    dsl, _, low = raise_low_storeys(dsl, entrance)
    if low:
        LOGGER.error("draft still has %d storey(s) one cell high after the repair and no room to raise them; the job will fail", low)
        raise ValueError(
            f"draft_invalid: {low} storey(s) one cell high after the repair, and no cell free at the top of the box to raise them"
        )
    return _result(
        dsl=dsl,
        raw=repaired,
        system_prompt=system_prompt,
        user_prompt=effective_user_prompt,
        candidate_variant=normalized_variant,
        revision_feedback=normalized_feedback,
        provider_attempts=2,
        repair_used=True,
        usage=_total(usage),
        validation_failure_kind=failure_kind,
        validation_failure=failure,
        initial_parsed_response=initial_parsed_response,
        dropped_ops=dropped_ops,
    )


def generate_draft_dsl(
    provider: DraftProvider,
    *,
    prompt: str,
    labels: Sequence[str],
    target_size: tuple[int, int, int],
    grade_y: int | None = None,
    seed: int | None,
    system_prompt: str | SystemPrompt,
    candidate_variant: str | None = None,
    revision_feedback: str | None = None,
) -> DraftDsl:
    """Backward-compatible convenience API returning only the validated DSL."""
    return generate_draft(
        provider,
        prompt=prompt,
        labels=labels,
        target_size=target_size,
        grade_y=grade_y,
        seed=seed,
        system_prompt=system_prompt,
        candidate_variant=candidate_variant,
        revision_feedback=revision_feedback,
    ).dsl


def _provider_draft(
    provider: DraftProvider,
    *,
    prompt: str,
    labels: Sequence[str],
    target_size: tuple[int, int, int],
    seed: int | None,
    system_prompt: str | SystemPrompt,
    candidate_variant: str | None,
    revision_feedback: str | None,
    previous_response: str | None = None,
    previous_error: str | None = None,
    usage: list[DraftUsage] | None = None,
) -> dict:
    kwargs: dict[str, Any] = {"system_prompt": system_prompt}
    if previous_response is not None or previous_error is not None:
        kwargs["previous_response"] = previous_response
        kwargs["previous_error"] = previous_error
    # Do not pass the new keyword at all for legacy/default requests. This
    # keeps injected providers implementing the pre-candidate protocol working
    # and leaves the production engine's call shape unchanged.
    if candidate_variant is not None:
        kwargs["candidate_variant"] = candidate_variant
    if revision_feedback is not None:
        kwargs["revision_feedback"] = revision_feedback
    returned = provider.draft(prompt, labels, target_size, seed, **kwargs)
    # A provider written before usage reporting returns a bare dict; it then
    # contributes no usage rather than breaking the call.
    if isinstance(returned, DraftResponse):
        if usage is not None and returned.usage is not None:
            usage.append(returned.usage)
        return returned.data
    return returned


def _result(
    *,
    dsl: DraftDsl,
    raw: dict,
    system_prompt: str | SystemPrompt,
    user_prompt: str,
    candidate_variant: str | None,
    revision_feedback: str | None,
    provider_attempts: int,
    repair_used: bool,
    validation_failure_kind: str | None,
    validation_failure: str | None,
    initial_parsed_response: dict[str, Any] | None,
    usage: DraftUsage | None = None,
    dropped_ops: tuple[int, ...] = (),
) -> DraftGenerationResult:
    if dsl.state_notes:
        # What the validator mended about the reply's states: said, not silent.
        LOGGER.info(
            "draft states, mended by the validator: %s",
            "; ".join(dsl.state_notes[:12])
            + (f"; and {len(dsl.state_notes) - 12} more" if len(dsl.state_notes) > 12 else ""),
        )
    return DraftGenerationResult(
        dsl=dsl,
        trace=DraftGenerationTrace(
            effective_system_prompt=str(system_prompt),
            effective_user_prompt=user_prompt,
            candidate_variant=candidate_variant,
            revision_feedback=revision_feedback,
            provider_attempts=provider_attempts,
            repair_used=repair_used,
            validation_failure_kind=validation_failure_kind,
            validation_failure=validation_failure,
            initial_parsed_response=copy.deepcopy(initial_parsed_response),
            parsed_response=copy.deepcopy(raw),
            usage=usage,
            dropped_ops=dropped_ops,
        ),
    )


def _total(usage: Sequence[DraftUsage]) -> DraftUsage | None:
    """Sum the calls this draft made; None when nothing was reported."""
    if not usage:
        return None
    total = usage[0]
    for entry in usage[1:]:
        total = total + entry
    return total
