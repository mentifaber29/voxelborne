# Round znote1: a zone's note is offered to the planner's model no more, and one written all the same costs no repair

Seen while door1 and swall1 were looked into (2026-12-15): of the 13 compositions the planner made
for the owner's fishing village that day, 10 were asked of the model twice. The owner, asked
whether to mend it, answered in a side chat of this session: remove the zones' note field
altogether ("yes, fix it like that").

## The case and the cause

A composition's zones had a free field `note`, offered as "free text for your own reasoning",
optional, and shown in the system prompt's example (`{"id": "harbour", "feature": "water_edge",
"note": "working waterfront"}`). The validator (`program.py`) held it to 200 characters, a limit the
model was never told. A longer note threw `ProgramError`, the whole answer was refused, and the
composer's one repair call asked again with the reason.

The running planner's log of 2026-12-15 (gpt-6.2-sol) has 13 compositions. The three of the
village's first task were valid at the first answer: 6,125 to 6,365 tokens, 31 to 39 s. All ten of
the second task were repaired, each for a note (`zones[0].note is 270 characters, at most 200
allowed`, and 378, 228, 266, 264, 296, 291, 318, 234, 346): 13,332 to 14,810 tokens, 47 to 61 s.
The repaired answers then kept every note under 200 (the longest 187). The planner's blob store
(14 programs from 2026-12-04 on) has those ten and four of before, which were valid at the first
answer. So a composition with a long note cost twice the tokens and some 20 s more, and a task that
needed several compositions (w14's refit, door1's three refused plans) paid it each time.

The note steered nothing. `ZoneWish.note` was read in one place, the compose route's answer, and
the dashboard's Program tab showed the stored program's notes. The agent never reads them. The
notes the planner writes itself about where a zone went (`zoning.py`, `ResolvedZone.note`: "no water
edge in the surveyed region; ...") are another field; they go into the resolution's notes and from
there into `plan_settlement`'s answer, and stay.

## The change

- `composer.py`: the schema's zone lines and the example's harbour have no `note`. The system
  prompt is a few tokens shorter (3,733 tokens in, against 3,831 for the same request with
  swall1's one sentence more).
- `program.py`: `ZoneWish` has no `note`. A zone that carries one all the same, of any length or
  type, is let through and the note dropped; every other unknown field of a zone is refused as
  before. So the programs stored with notes read as they did: all 14 programs of the planner's
  blob store are valid with the round's code, and so are the district programs of ct24's castle
  town (`tests/fixtures/castle_town_ct24.json`, zones with notes of 60 to 80 characters, read by
  `tests/test_planner_castle_town.py`).
- The compose route's answer has no `note` in its zones, and the Program tab shows none
  (`ProgramStage.svelte`; `ProgramZone` in `ui/src/lib/types.ts`, written by hand). The program
  travels as an opaque object, so `ui/openapi.json` and the generated types did not change.
- The stored blob keeps the model's answer as it came (`raw`), a note it wrote included.

The one free text of the program left beside the buildings' prompts is the style (at most 600
characters, "for you, not for the build stage"). In the three answers measured below the model put
into it a sentence about the wall the description asked for (measured without swall1's sentence,
which tells it that the wall is code's). Nothing here checks what it writes there.

## Measured

`pipeline/tools/settlement_wall_series.py --arms unsaid --samples 3` (openai:gpt-6.2-sol), the
fishing village's description, on the survey of the owner's second attempt (102 by 102, 16 % water),
each answer then replayed through the service (`replay_plan.py`) to its release:

| Answer | First answer valid | Zones | Buildings placed | Tokens in / out | Released |
| --- | --- | --- | --- | --- | --- |
| 1 | yes | 4 | 10 of 10 | 3,733 / 2,623 | 10 buildings, 10 roads (door1 moved one entrance) |
| 2 | yes | 3 | 10 of 10 (dense) | 3,733 / 3,080 | 10 buildings, 10 roads (door1 moved two) |
| 3 | yes | 5 | 10 of 10 | 3,733 / 2,609 | 10 buildings, 11 roads, a bridge (door1 moved one) |

The ten stored answers of 2026-12-15, for the same village: 3 to 5 zones, ten buildings each, all
after a repair. The buildings asked for are the same kinds at the same sizes (a town hall of about
25 to 30 by 20, a church of 21 to 27 by 34 to 39). Three answers say little about quality; they say
that the plans are of the same kind and that none needed a second call.

## Tests

- `pipeline/tests/test_planner_program.py`: a note of 275 characters, one that is no string and an
  empty one are let through and dropped; another unknown zone field is still refused; the schema's
  zone lines and the example offer no note; a reply with a long note is valid at the first answer
  (one call, not repaired) and its raw answer keeps it.
- `pipeline/tests/test_planner_service.py`: the Program panel's test reads the harbour's feature,
  not its note.
- The planner's tests: 931, 930 pass, 1 fails: `test_planner_roads.py::test_a_portal_three_above_the_old_survey_descends_in_legal_steps`,
  red before the round too (`docs/phases/swall1.md`).
- `pipeline/ui`: `npm run check` 0 errors.

## Open

- Not seen in a running planner: the owner's planner of 2026-12-15 was started before the round.
- The compositions of a planner of before the round still ask twice where a note runs long.
- A model that wants to reason in its answer has the style string left; nothing measures what it
  writes there.
