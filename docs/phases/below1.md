# Round below1: a ghast's fireball coming up from below the stand's edge is swung at

On `main` after cube1. From the cloud batch tobyclara2 (2026-12-12, 24 runs of `z1-dragon-from-nothing`, gpt-6-luna, bot Toby,
commit `2af98e09`, span1 in): run 04 died in the Nether after a ghast's third fireball, which came up from below the edge of its
stand, was never swung at.

## 1. The death (tobyclara2 run 04, 96.2 to 96.5 min)

Read from the trace (`runs/cloud/tobyclara2/vb-tobyclara2-04-toby/run-01.jsonl`) and the run's ServerReplay recording (its last
piece: trace time - 5400.7 s is the piece's time).

- Golden helmet, iron chest, legs and boots, a shield in the off hand, an iron sword. `mc.findFortress` had bridged west over a
  drop and the bot stood at the north edge of its bridge's end, (-715.5, 65, -45.14), cobblestone, sneaking. The ground was 15 to
  16 below (netherrack at y 48 to 49): a fall there is outlived, so the end is no span of span1's (`spanStand` reads a drop of 20
  or lava within 6) and span1's answers did not come.
- A ghast #19281 about 31 east and 30 below fired three balls. The first two came at the bot at the eyes' level from far off:
  `ghast_away` ("no cell aside clear of fire, lava and drops: out of its sight", "nowhere out of its sight") ended each with 10h's
  hit back ("no shield for a ghast's fireball", `ghastDodge.ts`), one swing, the ball sent back 3.8 to 3.9 from the eyes.
- The third ball (#19485, made at rec 377.5 s at (-687.82, 36.97, -60.84)) came up from below the edge at about 42 degrees. The
  third `ghast_away` ended "no swing: it never came within reach, nearest 1.8 from the eyes". It burst at the bot's head (health
  20 to 17.6), the push threw it off the bridge's end: 15 down, 17.9 to 1.9. The ghast's next ball (2.2 to 0.1) and the one
  after killed it at 96.5 min.

## 2. Why no swing

10h's hit back (`ghastHitBack.ts` `hitBackFireball`, no options here) aims the swing at the ball's middle raised by `MIN_PITCH`
toward its ghast (`aimPoint`) and does not swing where that look is further down than `MAX_DOWN` (20 degrees: a ball sent down
bursts on the floor by the feet). The ball was read every tick (the recording's ball, simulated against the fixture of the place):

- tick 6: in reach, 2.59 from the eyes, the look 37.5 degrees down: refused by `MAX_DOWN`;
- tick 7: 0.99 from the eyes, under `MIN_SWING` (1), and still 30 degrees down: refused;
- tick 8: the burst.

span1's option `downClear` swings further down than `MAX_DOWN` where the ball's way along the look meets no block within 6
(`sentOffClear`): the look straight toward its ghast first, else the raised one. Only the span's two answers pass it. Here the
straight look at tick 6 is 40.4 degrees down and its way out is clear past the bridge's edge at every tick of the ball.

## 3. The change (`ghastHitBack.ts` `swingLook`, `belowKnobs.rising`, `BELOW1_RISING=off` the line)

`swingLook` (pure) is the hit back's choice of look, taken out of `hitBackFireball` unchanged for its callers. Its one new branch:
a look further down than `MAX_DOWN` at a ball whose way rises (its track's direction or its velocity up) is taken where span1's
`downClear` would take it: the look straight toward its ghast, else the raised one, whichever has its sent-off way clear within
6. A ball coming down or level, and every look not further down than `MAX_DOWN`, are as before. `downClear` (span1's callers)
is as before.

So a ball that comes up from below the stand's edge is swung at where the hit back is already used. When the hit back is used
does not change: the same callers (`ghast_away`'s "no shield for a ghast's fireball", `blastFloor`'s two calls, span1's), the same
reach, `MIN_SWING`, the same wait for the ball's tick.

## 4. Tests

Unit (`src/body/ghastHitBack.below1.test.ts`, 4): run 04's ball (a position and motion of it from the recording, stepped by
`fireballStep`) at tick 6
from the stand's eyes: the line gives no look, a ball not rising none, the fix a look 30 to 50 degrees down about the way to the
ghast; the knob off is the line; ground in the sent-off way within 6 gives no look; a ball level with the eyes gets 10h's raised
look, rising or not, and span1's `downClear` its straight look as before.

Server (`src/body/below1.itest.ts`): run 04's place as the fixture `below1-tc04-bridge` (the recording at 377 s, x -725..-676,
y 28..72, z -72..-35, the ball's whole way and the ghast in it), laid in the test server's Nether under a lid of netherrack and in
a shell of barrier, a room of glass on the lid to wait in. The bot at the run's stand, sneaking, its look on the ghast, the run's
kit (cobblestone in the hand), health 20, the vanilla profile, easy, `mob_griefing` off; a program standing (`mc.wait`). The
ghast still (no AI) where it shot, its cries and warn by playsound, then its ball made where the run's was, with the run's first
motion and acceleration. 7 s watched.

Run 2026-12-12 on a test server of its own, 6 reps each (`BELOW1_ARM=line|fix BELOW1_REPS=6 npm run test:file --
src/body/below1.itest.ts`):

| | Line | Fix |
| --- | --- | --- |
| `ghast_away`'s end | 6 of 6 "no swing: it never came within reach, nearest 1.8 to 2.9 from the eyes" | 6 of 6 "hit back with iron_sword (1 swing)", the ball 1.5 to 2.8 from the eyes at the swing |
| The ball | burst 0.9 from the bot's middle at 1.9 s | sent off: burst at its ghast 3.2 s after the shot, 43 to 44 from the bot; the ghast hurt in 6 of 6 |
| The bot | 6 of 6 thrown off the bridge's end, 15 down onto the ground (run 04's fall), 16.1 of 20 lost (the ball 3.1, the fall 13); `break_off` walled in on the ground at 6.9 | 6 of 6 standing at the stand, nothing lost |

Every rep of an arm went the same way: the ghast and its ball are fixed by command, and the only thing that differs between the
arms is the swing's look. The line repeats run 04's third ball: the same words, the same fall, onto the same ground.

The topic's server tests with the fix on, one test server (`npm run test:file --` with the ten files named): `span1` 24 of 24,
`ghastSand10h` 4 of 4, `ghastPin12b` 1 of 1, `rim16q` 1 of 1, `ghastFloor9y` 4 of 4, `ghastPerch12w` 2 of 2, `ghastPier13z`
2 of 2, `ballFight24e` 4 of 4, `ghastRim26d` 6 of 6, `ghastDeadEnd9t` 4 of 4 (the cases each file runs unless asked for others).
`npm test`: the 4 known failures only (three supervisor tests' Windows paths, 10z's 150 ms bound under load); the typecheck is
clean.

## 5. Open

- No run with a model has it yet.
- Only run 04's ball was drilled: one ghast, its ball from 30 below at 42 degrees, a stand with its sent-off way clear. A ball
  from below whose way out meets the stand's own floor within 6 is not swung at (as before).
- A ball sent off down toward its ghast may miss it (it flies on along the look); the drill reads whether it went back off and
  whether the ghast was hurt.
