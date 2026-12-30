---
id: wither
title: The wither: summoned deep below ground and killed by an iron golem you keep alive
for: a task that asks to summon, fight or kill the wither, or to get a nether star. What the fight takes, where it is fought, the one call that does it, and what to do when it fails
names: wither, nether_star, wither_skeleton_skull, beacon
when: wither
scenarios: wi1-wither, wi2-nether-star
---
- The wither comes only when somebody summons it. The way here: deep below ground the bot sets it up in a room of rock, builds an iron golem beside it, and mends the golem with iron ingots while it kills the wither. The bot itself strikes nothing. It is one call: `await mc.fightWither({ golems }) -> { killed, star, golems, ingots, healthLost, lowest, fightSeconds, seconds, said }`.
- What it takes, all of it carried before the call:
  - 4 soul_sand (or 4 soul_soil), 3 wither_skeleton_skull. The skulls drop from wither skeletons in a Nether fortress, about one in forty.
  - For the golem 4 iron_block (36 iron_ingot) and 1 carved_pumpkin (or a pumpkin and shears). One golem, mended, does it: call `mc.fightWither()` with no option. The same parts once more are a reserve worth carrying: the call builds it by itself when the first is dead or cannot reach the wither. `{ golems: 2 }` builds both at the start.
  - 16 iron_ingot at least to mend them with, 32 is safe: a fight took 6 to 15, one that stood still for a while up to 23. So about 68 iron_ingot in all, or 4 iron_block and 32 iron_ingot; 36 more, or 4 blocks, with the reserve.
  - On hard 2 milk_bucket (the call refuses without them), on normal 1 is worth carrying: a skull that gets through withers the bot, on hard for 40 s, which kills it. The call drinks them by itself. On easy none is needed.
  - A pickaxe of iron or diamond, full iron armour, a shield, food, a stack of cobblestone or cobbled_deepslate, 16 health or more.
- Where: the feet between y -56 and y 0; above it the call refuses, because a wither that gets out under the sky is gone. y -30 is a good depth: `await mc.digDown(-30)`. It wants solid rock with no cave, water or lava in it and looks 16 blocks round for it; "no solid rock": dig on, `mc.digDown` 8 lower or 20 blocks across, and call again. Never near your base or anything built: the wither digs a tunnel 3 wide through everything for some 25 blocks.
- The call takes about two to four minutes: ask for the time, `run_program` with a limit of 600 s and nothing else in it, the way down least of all. While it runs do nothing else and stop it by nothing: a wither left alive hunts what lives.
- After it: `killed` true and `star` 1. With `star` 0 the star lies where `said` tells and stays for five minutes: call `mc.fightWither()` again, it goes for the star alone, or walk there and pick it up. The golem that is left stays; do not strike it.
- Cut before the wither was out (a mob in the dig): call it again when the mob is dead, the room is dug on. Were soul sand, skulls or iron blocks set already, take them back first with `mc.mine` (each drops itself), since the call wants the whole set carried.
- Cut after the wither was dead (lava ran at the bot, a dripstone's tip): call `mc.fightWither` again within five minutes, it goes for the star alone. Cut while the wither is still out (look with `mc.nearbyEntities`): away from it, as below; no call takes that fight up.
- When it fails with a wither out (`failed`, with `why`): `golem_dead`, `health`, `time`, `wither_gone`. The call builds the reserve by itself when no golem is alive and its parts are carried. After a failure the bot has dug itself some blocks into the rock with the tunnel shut behind it: dig on away from the wither at once, 40 blocks and more with rock between, and eat until the health is full. Do not open the tunnel behind you. The wither that is out cannot be fought again by this call, which summons its own: say so, or begin anew far away once all the materials for a new one are carried.
- Eat before the call; the wither's skulls hit for 8 before armour (12 on hard). The call has lost the bot 0 to 10 health in most fights.
