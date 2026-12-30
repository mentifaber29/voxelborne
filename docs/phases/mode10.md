# mode10: five runs for the city's chests

A round on the branch `mode1-deep-dark` (a test phase: nothing of it is in `main`). Runs only, no code changed: the owner's yes to
measure the weakest of the deep dark's tasks first, `ac4-city-chest` (three echo shards out of three chests of an ancient city, no
warden called: fewer than four warnings). Nine of its ten runs so far were older than the starts at the city's depth
([`mode7`](mode7.md)), the heights in the pack ([`mode8`](mode8.md)) and the ways down.

## 1. The runs

claude-haiku-5-5, `--check`, one run a city, two at a time, code of `05f917bd`; every start at the city's depth, 96 to 100 blocks
from its middle. 4.3 M input tokens (4.1 M of them cached), 69 k output.

| City | Outcome | Seconds | Calls | Shards | Warnings (s) | What happened |
| --- | --- | --- | --- | --- | --- | --- |
| A | passed | 180 | 8 | 3 | none | `mc.sneakTo` to each chest, `mc.withdraw` from the crouch, three times. |
| B | timeout | 900 | 19 | 1 | 3 (92, 134, 180) | The first chest's lid warned (a shrieker 3 off), its shard taken by the next call. Then the body hung on the ladder down from it: section 2. Two `mc.goTo` from there warned again and were cut; the rest waited on the ladder. |
| C | timeout | 900 | 22 | 2 | 1 (256) | Two chests with no warning, one sensor wrapped in wool first. To the third no quiet way (a wall over the street). `mc.goTo` drew the one warning; then 9 minutes waited for it to fade. |
| D | gave up | 185 | 12 | 0 | 1 (94) | No quiet way to two of the chests. At the third, two sensors in sight and not wrapped, the lid warned, and `leave_shriekers` cut the program between `mc.chestContents` and `mc.withdraw`: the shard stayed in the chest. Given up on that one warning. |
| E | gave up | 882 | 26 | 0 | 1 (176) | No quiet way to the first chest; the model hopped nearer with a helper of its own, `mc.goTo` warned; then 10 and a half minutes waited. The other two chests were never tried. |

One of five, no death, no warden, no health lost. With the ten runs before: 3 of 15, and A passed all three times it was run.

## 2. What stands in the way

1. **A warning is taken for the end.** The task allows three. C and E waited 9 and 10 and a half minutes for one to fade, B more
   than 11 minutes on its ladder after the third, D gave up at the first. The pack says that the fourth brings the warden and that one fades in
   10 minutes; it does not say that work may go on at one or two.
2. **No quiet way** to a chest in three of five runs (C's third, D's first and second, E's first): `mc.sneakTo` digs nothing and sets
   nothing. The loud way (`mc.goTo`) stands the body up, warned in both runs that tried it, and is then refused in the shriekers'
   reach unless told `{ city: true }`.
3. **`mc.sneakTo` does not get down a ladder** (B; "no progress for 12 s" twice, "no path" twice, each with the walk stuck three
   times: `path_search`). The walk holds the sneak key on every tick, and on a ladder that key holds the body where it is: the game's
   rule, and the bot's own physics have it so. Nothing in `src/body/sneakWalk.ts` lets the key go in a ladder. Read from the
   trace and the code, not measured by itself on a server.
4. **The look before the take.** The lid sounds when the chest is opened, by `mc.chestContents` as by `mc.withdraw`, and the
   body leaves at the warning. A program that looks first can lose the shard it stands before (D); one that withdraws at once
   (A) opens the chest once.

goTo's late boat ([`path1`](path1.md)) played no part: no call was cut by the standstill watch.

## 3. The searches in the trace

`path_search` ([`path1`](path1.md)) in its first runs with a model: 0, 5, 3, 3 and 3 records, 0.9 kB at most, in traces of 134 to 294 kB. Its
`stuck` count is what showed the ladder.

## 4. Open

All four of section 2. None is mended here; the first and the fourth are words of the mode's pack, the third is the mode's
own skill, the second is a larger change. Nothing of them is read by a task without the mode.
