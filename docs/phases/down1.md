# down1: the way down from a ledge (a boat crafted for goTo's drop; a boat and a water bucket in the deep dark's kits)

A round on the branch `mode1-deep-dark` (a test phase: nothing of it is in `main`). The owner, asked why the agent did
not get down at city E in mode6 when it should be able to go anywhere: "For such descents he can normally use a water
bucket and just jump down, or place a boat, get in and ride down, which does him no damage either, just as in the Nether,
and if he has none he can craft one. That belongs to the basic gear (the wood above all), so it could be taken as given
for the tests." (2026-12-26, translated.)

## 1. The case

mode6's three runs of `ac5-warden-called` at city E ([`mode6`](mode6.md), section 5) began in a sealed cave at -21, 27
blocks over the city's floor (mode7 has moved that start: [`mode7`](mode7.md)). Twice the model's own digging came out
high over the city's open cave:

- on a perch at -27 with a fall of up to 17 on three sides: `mc.goTo` "no path ... a drop of 24 to dry ground: down, not
  a bridge", `mc.digDown` "on a perch";
- on a sculk ledge at -15 with 27 blocks of air under it: `mc.goTo(-15648, -50, -4032)` "no way on land; no straight
  leg: nothing to go along" (the pathfinder's plan out of time), `mc.digDown` "every direction is blocked here: ... an
  open drop of more than 3 blocks below", `mc.pillar(-8)` "no solid column to dig down within 12 blocks on this level",
  the floor's block "a fall of 28 blocks".

The body has both ways the owner names:

- the boat (5t, `src/body/boatDrop.ts`): `mc.goTo` to a goal 4 or more below that no walk reaches goes down by boat by
  itself (`nav.ts` `boatMayHelp`), in any dimension, but only with a boat carried;
- the water bucket (4g, 4j): the fall reflex catches any fall in the bucket's water, and `mc.goTo` drops on purpose from a
  narrow perch with one carried (`drops.ts` `dropTowards`).

The kit of `ac5` (and of every deep dark scenario but `ac1`, which had a bucket) carried neither. It carried 8 oak logs and
a crafting table, a boat's wood twice over, and nothing crafts a boat but before a long stretch of open water (15e,
`boatCraft.ts` `boatFirst`). goTo's words said nothing of a boat (none was carried, so none was asked for), and the model
crafted none.

## 2. What was built

- **A boat crafted for goTo's way down** (`src/body/dropBoat.ts`, every task). Where goTo's walk found no way and its boat
  would be asked for but none is carried (`boatMayHelp` with its new `boatless`: the goal 4 or more below the feet, no
  reflex steering, no fight, no hostile at hand), one boat is crafted of the wood carried (15e's `boatPlan` and
  `craftBoat`: 5 planks of one overworld kind, logs split first, a table carried, made or near, set down and taken back),
  then goTo's boat as before. Only in the overworld (the Nether's kit carries its boats, and its wood makes none), only
  with an edge that drops 4 or more within 10 (`findEdges`, in sight in the vanilla profile) and no refusal of
  `boatDown` there a moment ago, not unsafe by the chores' rule, not from the water; a try that made no boat waits a
  minute. No tree is walked to. What it did is the `boat_down` event; where it made none, goTo's error ends with why
  (`by boat: no boat carried, ...: too little wood to craft one (5 planks of one overworld kind and a crafting table make
  a boat)`), where before it said nothing of a boat: model-facing words, in that case alone. `DOWN1=off`
  (`dropBoatKnobs.craft`): the line.
- **The deep dark's kits** (`src/eval/scenarios/deepDark.ts`): every kit has a water bucket and an oak boat, as the owner
  allows for the tests, and every goal says so in its list of what is carried.

## 3. Measured

Unit tests: `src/body/dropBoat.test.ts` (the judge at mode6's ledge and each refusal; the kit's wood makes a boat), the
kits and their goals in `src/eval/deepDark.test.ts`.

`src/body/dropBoat.itest.ts` on a test server, the vanilla profile, the knob off and on:

| Case | Off (the line) | On |
| --- | --- | --- |
| A stone ledge 5 by 5 in the sky, a floor 20 under it, 8 oak logs and a table | `unreachable` in 2.1 s: "no way on land; no straight leg: east: a drop of 20 to dry ground ... down, not a bridge" | at the goal in 18.4 s: an oak boat crafted (2 logs split, the table set down and taken back), 20 down, health 20 to 20, the boat back |
| A perch of 3 by 3 in the open air of city E's cave at -20, 25 to 29 over the city's floor, the deep dark's task mode, the sand kit without its blocks | `unreachable` in 1.8 s, the same words (a drop of 25) | at the goal in 21.9 s: a boat crafted, 25 down, health 20 to 20, the boat back |
| The same, a boat carried (down1's kit without its blocks) | | at the goal in 16.1 s: 23 down by the kit's boat, health 20 to 20, the boat back |

Seen on the way, and the reason for the perch's case: a natural ledge over E's cave that the probe found (-21 over the
middle) has a walk down (goTo at the floor in 32 s with the knob off); a perch 2 from the cave's wall too (32 s); and the
perch in open air (5 of air round it every way, 10 or more under every cell of that), with the sand kit's blocks carried,
was left by goTo's own walk too: 51 s with the knob off, 28 s on, 23 s with a boat carried, none of them by boat (the walk
first, as goTo's order is) and with no health lost. The walk sets blocks and digs; how it went from the perch was not
traced, but without the blocks the same perch has no way (the table's cases). mode6's walk from its ledge at -15 found
none in its search's time (the error's `plan: timeout`); the perch without blocks stands for that: no way but the boat.
A warden the descents call is taken away by command, so the bot needs no resistance (the first probes gave resistance V;
the walk got down with and without it).

## 4. With the model

`ac5-warden-called` at city E with `MODE7=off` (the start of mode6, in the sealed cave over the city), the new kit, the
code of the round, claude-haiku-5-5:

| Run | Outcome | Time | Calls | What happened |
| --- | --- | --- | --- | --- |
| 1 | gave up | 223 s | 21 | `mc.sneakTo` only, "no path" to every place it named round the start's cave at -20 to -22; then up toward a shrieker it had seen at -4 to -8 over the start (two warnings, the body's `leave_shriekers` each time); a note saved and the run given up. No `mc.goTo` to the city's floor, no ledge, no boat asked. |
| 2 | success | 449 s | 5 | A shrieker in the start's own cave (-15714, -21, -4016): four warnings there, the warden called and buried by `mc.buryWarden`; no way down needed. |

No death, no health lost. Neither run came to a ledge over the city, so the craft was not asked in them: what the round
changed for the model stands only on the server's measurements of section 3.

## 5. Open

- The boat is crafted only where goTo's walk found no way: a model that never asks goTo for the floor below (it digs
  sideways at its own height, as mode6's did) gets none, and nothing tells it of a boat but the reference's line for
  `mc.boatDown` and, where the craft was asked and made none, goTo's error.
- No tree is walked to for the boat's wood (15e walks to one before a long stretch of water); with no wood carried the
  error says so.
- The water bucket's way is unchanged: goTo drops on purpose only from a narrow perch or the End's pillars (4j), not from a
  ledge beside higher ground.
- In the deep dark the craft (a table set down and taken back), the boat's placing, its landing and its breaking are all
  heard by a sculk sensor in reach; the probe's warnings were not counted.
- The words that end goTo's error where no boat was made were not asked of a model.
- The tests: `npm run typecheck` clean; `npm test` 6394, 10 failing: the 8 known before the round (clean1's four
  digests, 28c4, three of the supervisor) and 10z and 28c3, which ran beside a server test and pass alone;
  `boatWay.itest.ts` (goTo's boat in the Nether) 4 of 4.
