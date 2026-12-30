# Round breath1: no hole against the dragon's charge into its breath

2026-12-30, on `main`. The owner's words are in `docs/phases/corner1.md`, the other of the two rounds.

## 1. The case

tobycm15 run 13 (claude-haiku-5-5), 21830 to 21835 s of its trace. The dragon sat on the portal with the bot 42 away at (26.5, 59, 31.2),
health 14.4, no shield. Its scan was about to end in a charge, and `charge_hole` (11r) dug two down, at (27, 31). A fireball's cloud lay
there: middle (24.5, 58, 29.3), radius 5.4 and growing, one level under the bot's feet. A cloud reaches feet from 1.85 under its height to
0.55 over it: the bot had stood over it unhurt. The hole took it in. Three hurts of 4 in 3 s, and dead before the dragon had come.
`out_of_breath` does not cut `charge_hole`.

## 2. The change

`chargeSite` (pure) in `src/body/dragonCharge.ts`, asked by `meetCharge` in place of `holeSite`, behind `chargeKnobs.breath`
(`DRAGON_HOLE_BREATH1=off`: the line):

1. The line's place for the hole. No cloud about, or the hole's bottom out of every cloud by the radius it has 14 s on (the longest hold in the
   hole): that place, as before.
2. Else the nearest of the columns round it that is clear of every cloud from the stand to the bottom.
3. None, and a cloud reaches the stand as well: the line's place, as before.
4. None, and the stand is out of the clouds: no hole. The reaction then does what it does on ground where no hole can be dug: blocks round the
   feet and the head, and the hold there.

A cloud on the feet's own level stays the line's: two deep the head is under it, and the hole is the way out of it. With a hole three or four
deep (high ground) and a cloud one level under the feet the bottom is out of it, so that hole is dug through it as before.

## 3. Normal play

Every `charge_hole` of the whole runs of tobycm12 to tobycm15: 92 in 13 runs, 87 of them with a recording to read the clouds from.

| The hole's bottom | Reactions |
| --- | --- |
| no cloud near, or out of every cloud | 84 |
| in a cloud | 3 |

The three: run 13's death; opus run 02 at 9869 s, where there was no ground for a hole and blocks were set anyway; run 04 at 21088 s, where
the bot stood at its own height all through and was struck there, so no hole was dug either. So the rule would have changed what the bot did in
one of the 87, the death. The five without a recording had no hurt of the breath in their hole.

**What the blocks are worth**, from the same runs: 23 reactions had no hole and set what they could. None died; the dragon struck in 4, at most
4.5 health in one; once, with 2 of 6 blocks set beside air, the bot was thrown about 60 blocks and lived. In the 64 with a hole it struck once.
Blocks are the lesser cover, and better than the hole only where the hole is in the breath.

## 4. Tests

`src/body/dragonCharge.test.ts`, 5 new, the 15 of before unchanged, all passed:

- the run's place and clouds: no hole; with the knob off the line's;
- at a cloud's rim the hole goes to the column beside that is clear;
- the line's place with no cloud, with a cloud on the feet's level, far off, far under, or at the stand too;
- 2,880 stands and clouds on rough ground: the answer differs from the line's only where the line's bottom is breathed;
- the whole reaction on a fake bot: over the cloud no dig is begun; with the knob off, no cloud, or a cloud on the feet's level it is.

**On a test server** (`src/body/chargeBreath1.itest.ts`): a real dragon that has seen the bot charges it 32 to 34 out, 14 health, iron armour, no
shield; as its scan begins a cloud is summoned as a fireball leaves it, its middle 2.7 off across.

| The cloud | Knob | Reps | What the reaction did | Hurts of the breath | Health |
| --- | --- | --- | --- | --- | --- |
| one level under the feet (the run's) | off | 3 | dug two down into it | 5, 4, 6 | 14 to 2, dead, dead |
| the same | on | 3 | no hole, blocks round the bot | 0, 0, 0 | 14 all through |
| on the feet's level | off and on | 1 each | stepped out of it and dug two down | 0 | 14 |
| none | off and on | 2 each | dug two down | 0 | 14 |

The hole's older server test (`src/body/dragonCharge11r.itest.ts`, unchanged, no cloud): 5 charges, the hole dug at the 4 stands on the ground, no blow,
no throw, no death.

## 5. Open

- **A blow against the blocks was not measured.** In all 12 reps the dragon charged and passed without touching the bot. That the blocks
  hold is known from the runs above only. If they do not, the wider way is a walk of several blocks out of the cloud before the hole, which needs
  time that a scan's last 3 s may not have.
- A fireball that bursts over a hole the bot is in already is not this round's.
