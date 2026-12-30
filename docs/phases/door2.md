# door2: the stronghold search opens a wooden door and walks through it

Round of 2026-12-18, on `main` at 49761a64. Two other rounds were being built in the same checkout (wood1; the way up out of a
deep cave): none of their files is in this one.

Files: `src/body/strongholdDoor.ts` (new: the decision, `strongholdDoorKnobs`, `DOOR2=off` the line),
`src/body/strongholdSearch.ts` (the map, the door in the way, the tunnel's step, two comments that were out of date),
`src/body/strongholdDoor.test.ts` and `src/body/strongholdDoor.itest.ts` (new), `AGENTS.md`, this record, the roadmap's entry.

## 1. The owner's word

On the recording of tobycm14's run 28 (the dragon kill): the bot always digs out the stronghold's wooden doors; where its way
leads through one it should open it and walk through. First an investigation (its report is not in the repository), then
on its proposal: "Build the fix" (translated).

## 2. The cause

`mc.goTo` opens wooden doors since w16 (2026-11-30, `doorWalk.ts`), a stronghold's own too: 22 of 22 walks through doors the world
had placed in two strongholds of the tests' seed, where no other rule refused the walk. `mc.findStronghold` is three days older
(12e). On its map a door is a cell seen solid, a wall; a door with the unseen behind it was walked up to and dug by `mine`, of
wood or of iron, because then "the pathfinder opens none". w16 named the stronghold's doors in its commit and did not touch this
code. The owner's word of 2026-11-27 ("iron doors are simply broken") was on the iron ones only.

Run 28: 17 doors dug, 6 of wood and 11 of iron, all at that one place in the code. The door at (1701, 38, -842) was opened by the
walk at 8842.2 s of the recording, shut again at 8842.4 and dug by the search at 8847.1. In the stored batches 27 of the 29 runs
that were in a stronghold dug doors there, 514 in all (how many of wood the trace does not say; 12 of 28 in the three runs with a
recording that dug any).

## 3. The change

- **On the search's map a wooden door is a way** (`stateAt`), shut or open, when no water was seen beside it. Needed, not only
  nice: the walk shuts a door behind the bot, the next look sees it solid again, and each door is tried once, so the part behind
  it would be cut off for good.
- **A wooden door with the unseen behind it is gone into**, not up to: the walk's goal is the door's own cell, so `doorWalk.ts`
  opens it, and the next look is from the doorway. No click of its own.
- **The search's look goes through an open wooden door** (`seenThrough`). The map's rays end in any cell that holds a shape, and
  from the doorway the eyes are in the open door's own cell: the first version saw nothing from there (section 4).
- **The tunnel's step** (`tunnelToward`) goes into a wooden door ahead the same way.
- **Left to the pickaxe, as before**: iron doors; a wooden door with water seen beside either half or over it, until it was gone
  through once; a wooden door the walk does not get into (tried once, then dug: a step line says so).
- The step line of a door opened is "a door in the way at (x, y, z) opened"; "broken" stays for a dug one.

Unchanged: `doorWalk.ts`, every walk outside the search, the choice of where to go (a door weighs what it did).

## 4. Tests and measurements

Unit tests (`strongholdDoor.test.ts`, 6): the doorway by either half; iron doors, trapdoors and unseen cells none; water beside or
over it for the pickaxe; the knob off; a door shut again cuts nothing off; the look through an open door from its doorway and from
before it, none through a shut one. Typecheck clean and these green on the commit's own state (HEAD with this round's hunks only).
`npm test` there: 4 red that are as red on 49761a64 (28c4, `boxControl`, `programs`, `supervisor`); 5 more red once under load, 4 of
them green run alone (10z, 13f, 19f5 twice), 28c3 now and then red on 49761a64 too.

Server test (`strongholdDoor.itest.ts`; three real strongholds of the tests' seed, each a copy laid out anew for every run, from
beside the start's staircase to the portal room, 360 s at the most, the reflexes on):

| stronghold | arm | portal room after (s) | wooden doors dug | opened | iron doors dug |
| --- | --- | --- | --- | --- | --- |
| (5648, 768) | line | 296, 305 | 4, 4 | 0, 0 | 5, 5 |
| | fix | 299, 297 | 0, 0 | 4, 4 | 5, 5 |
| (-5472, -816) | line | 96, 151, 161, 159 | 2 each | 1 each | 7 each |
| | fix | 163, 93, 91, 104 | 0 each | 2 each | 7 each |
| (2144, 5184) | line | 195, 214 | 3, 3 | 1, 1 | 3, 3 |
| | fix | 151, 165 | 0, 0 | 3, 3 | 3, 3 |

No death. "Opened" in the line's arm are doors a walk came through by itself.

**The first version failed at two of the three**: no portal room in 360 s at (5648, 768) and (-5472, -816), 11 and 10 walls broken.
From the doorway the search saw nothing: its eyes were in the open door's cell, whose shape ended every ray at once, so the iron
doors behind were never seen. Hence `seenThrough`; the table is the version with it.

Doors with water beside them (the air round the 4 wooden doors within 40 of the start at (-5472, -816) flooded): both arms dug the one
they came to, no death. The portal room within 360 s in 2 of 3 in either arm (line 223 and 214 s, fix 233 and 242); in a first pair
with 180 s the line at 172 s, the fix not.

Neighbours, the knob on, all green: `doorWalk`, `stronghold`, `stronghold12e` (rule, eyes, sight), `stronghold14x` (arrival: 7 wooden
doors opened, the portal room in 126 s), `stronghold15j` (cave: 2 opened), `stronghold16m` (stairs), `stronghold23b` (site, side).
The working tree held rise1's unfinished changes of `strongholdSearch.ts` while the server tests ran (its climb before a throw, not
the part inside a stronghold).

## 5. Open

- `doorWalk.ts` shuts a door it opened as soon as the bot is 1.6 from it, through or not: coming up to a door it opens, shuts and
  opens it now and then. Not changed here; mended in [door3](door3.md).
- `stronghold14x`, green once in this round, found the portal room in none of 4 runs in full length afterwards and in 2 of 3 at the
  commit before this round. The causes are older than this round (cobwebs that are not cut, a creeper near, the sea):
  [door3](door3.md), section 4b. The first two are mended ([web1](web1.md), [creep1](creep1.md)).
- Not seen in a run with a model, nor in a whole run.
- A flooded stronghold is as slow as before: one in three of the flooded drill's runs did not find the room in 360 s, in both arms.
