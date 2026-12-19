# Round eyes2: the planner's build slots are shared among the agents whose settlements it builds

Seen in eyes1's trial (2026-12-15, `docs/phases/eyes1.md`, section 6) and looked at on the owner's
word ("yes, look into it"): two agents had asked one planner for a settlement each. The planner ran with
two build slots (`PIPELINE_PLANNER_MAX_PARALLEL_BUILDS=2`). The first agent's two buildings took
both, their foundation packages waited for a builder, and the second agent's buildings were not
begun for three minutes, until the planner was started again with six.

## 1. The cause

In agents mode a plot keeps its slot from its claim until it is applied or failed, so also while
its work packages wait for a builder (`_world_clear` in `service/orchestrator.py` waits for the
open packages over its box). That is meant: the slots bound the designs paid for ahead of the
building.

Which plot gets a free slot is `_claim`'s. It took the oldest released plan's first queued plot.
For a town's districts ct1 and ct3 had changed that (the district with the fewest plots at work
is next, and none holds more than the slots divided by the site managers at work), because the
first district had held every slot. An agent's own settlement was no district: before eyes1 one
planner had one world and so one agent's settlements; since eyes1 it has as many as agents ask
it. Two things followed:

- **The first agent's buildings held every slot.** The trial's case. With six slots and two
  agents of five buildings each, the second agent's first building was begun when the first
  agent's last one was claimed and then waited for the first agent's builders.
- **A settlement whose agent had left was tried for ever, first.** Its ground is read through
  that agent's channel. With nobody fetching the questions a claim ended as "world unreachable",
  the plot was queued again, and the next claim took the same plot: each try held a worker until
  the relay's timeout (60 s), and with several such plots every worker.

## 2. The change

`pipeline/src/settlement_planner/service/orchestrator.py`:

- `agents_channel(settlement)`: the channel of a settlement an agent asked for by itself
  (`agent:<name>@<world>`, eyes1), or None for a district, a settlement of the planner's page and
  one of before eyes1.
- `Orchestrator.channel_listening`: whether an agent fetches a channel's questions now. The app
  sets it to the relay's `listening` (a fetch within the last 45 s; an agent's long poll is 20 s).
  None, where there is no relay, counts every channel as read.
- `_agents_at_work(settlements)`: the agents whose settlements have a released plan with a plot
  queued or at work and whose channel is read, each with the number of its plots at work.
- `_claim`: a settlement of an agent that is not among them is passed over. Of the others each
  agent offers one plot, of its oldest plan that has one, unless it already holds
  `max(1, max_parallel_builds // agents)` slots; the agent with the fewest plots at work gets the
  slot, the older settlement where they are even. Districts and settlements with no channel are
  claimed as before; a district's turn and an agent's go into the same choice.

One agent with one settlement is as before: every slot, oldest plan first. The slots a plot
holds and for how long are not changed, and the number of designs paid ahead stays
`max_parallel_builds`.

`service/app.py` sets the hook beside `managers_at_work`.

## 3. Tests and what they showed

- `pipeline/tests/test_planner_settlement_eyes.py`, five new tests on the real app with the
  orchestrator driven by hand (`_claim`), as the town's two tests of ct3 are: four slots and two
  agents, the first alone takes two, the second then gets two and no third is given; six slots
  taken in turns, three each; an older settlement whose agent is away gets nothing and the other
  agent all four, and when it is back its two; one agent's two settlements go the older first
  with all slots; the relay's `listening` is what the orchestrator asks. 11 of 11 in the file.
- The planner's whole Python suite (`pipeline/.venv/bin/python -m pytest tests -q`): 912 tests,
  one red, `test_a_portal_three_above_the_old_survey_descends_in_legal_steps` in
  `tests/test_planner_roads.py`, which is red without this round too.
- Not run: anything in a game. The trial's planner was not started again with two slots.

## 4. Open

- The share is by agents that are there, counted at each claim. An agent that joins takes no slot
  away: it gets its share as the first one's buildings are done.
- An agent that is away for more than 45 s keeps the slots of its buildings at work: only a new
  claim is refused. It counts for no share then, so the agents that are there share all the
  slots among them and get the ones that are free.
- A planner that was started again knows of no agent until its first fetch (seconds): until then
  no agent's plot is claimed.
- Agents are told apart by their channel: one agent in two worlds counts as two.
- A settlement of the planner's page that is older than the agents' takes a free slot before
  them; a younger one only when no agent and no district has a turn, as it was beside districts.
- With more agents than slots each still holds one, as districts do.
