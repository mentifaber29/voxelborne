---
id: archery
title: The bow and arrows: string, feathers, flint, chickens, skeletons
for: making a bow and arrows (the End needs no count of them): string from spiders, feathers from chickens, flint from gravel, a skeleton's arrows
names: archery, bow, bows, arrow, arrows, string, feather, feathers, flint, gravel, spider, spiders, cave_spider, cobweb, cobwebs, chicken, chickens
goals: archery, bow, bows, arrow, arrows, string, feather, feathers
scenarios: a1-bow-and-arrows
---
- The End needs no count of arrows (the owner's word, 11k): the bow and the arrows carried go in, and the crystals they do not reach are broken by hand (mc.smashCrystal, the pack "end_fight"). In a run for the dragon no hunt for arrows: no chasing chickens or skeletons for them, no trading with villagers. They come from what the run brings: a skeleton's drops and the body's own arrows picked up, and the feathers carried, made into arrows once the eyes of ender are thrown, on the way to the stronghold (the pack "stronghold"). None of it before the Nether but the bow of 3 string carried by then: the body makes it, and arrows of the feathers and flint carried, by itself (13o, the owner's word; no looking for more): the Nether is done without them otherwise. The bow is part of the kit of a run for the dragon (the owner's word, room1): with none carried the body makes it of 3 string carried in every world, the Nether and the End too, and string is never thrown out for room. A task that asks for a bow or arrows gets them as below.
- The bow is kept for the End: in a run for the dragon no arrow is shot outside the End while fewer than 64 are carried (mc.shoot refuses, the reflexes and the cage do not shoot; fight with the sword), so every arrow is kept for the crystals. Ghasts excepted (13o, the owner's word): a ghast in range is shot when the hit is all but sure, by the reflexes themselves.
- Both at a crafting table: a bow is 3 sticks and 3 string (mc.craft("bow")); arrows are 1 flint, 1 stick and 1 feather for 4 (mc.craft("arrow", 4 * n) with n of each).
- String: a spider drops 0 to 2 (a cave spider too), a cobweb mined with a sword 1 (measured; the body cuts cobwebs with a sword when one is carried: shears would give the cobweb itself; mineshafts and the stronghold's corridors have cobwebs). By day a spider leaves you alone until hit: mc.attack({ name: "spider", maxDistance: 32 }). In a run for the dragon make the bow once 3 string are carried, from the spiders met on the way and the cobwebs cut: no trip into caves and no wait for the night only for string. For a task that asks for a bow: the spiders at night at the surface, where they spawn in the dark, by day in caves (the dark ones, mineshafts).
- Feathers: a chicken drops 0 to 2 (1 on average) and a raw chicken; 16 feathers are about 16 chickens. In a run for the dragon (a task whose ask names the dragon or the End fight) the body kills every chicken it sees round about by itself the whole run (below): keep the feathers it brings; no hunt for more. In any other task the body leaves chickens alone: for feathers look for chickens by day on grass (plains, forests; they never despawn) and mc.attack them, nearest first.
- Flint: a gravel block mined gives flint 1 time in 10, else the gravel. mc.collect("gravel", n) where gravel lies (river beds, lake shores, beaches), then helpers.flintFromGravel(n) (below) places carried gravel on the ground beside the bot and mines it again until n flint are carried: about 10 rounds a flint (measured 5 in 16 and 5 in 55), 2 s a round, so 10 flint take some 3 to 4 minutes (run_program with timeout_seconds 600; call it again if it stops at its time). Each flint uses up a gravel block: collect a few more than the flint wanted. A shovel digs gravel fastest (mc.craft("stone_shovel"): 1 cobblestone, 2 sticks).
- Skeletons drop 0 to 2 arrows and 0 to 2 bones, now and then their bow (which saves the 3 string). The arrows a skeleton shoots cannot be picked up (measured: they lie with pickup 0 and stay when walked over; only a player's own can); the body picks up the drops of a skeleton it kills on the way, and once nothing is about walks to arrows, a bow, string, feathers, flint, bones and raw chicken lying near, and over its own missed arrows in the ground (they last a minute there).
- Raw chicken the body never eats by itself (it can give the hunger effect): cook it, mc.smelt("chicken", n) at a furnace; cooked it is a meal (6 hunger).
- What the body does about chickens by itself in a run for the dragon (the owner's rule, the whole run in the overworld; in any other task nothing): a grown chicken in sight within 30 blocks with nothing dangerous about (no skeleton or other shooter within 24 or in sight, no other hostile within 10, health 16 or more, not hurt for 10 s, not burning), not in a fight, the blaze cage, water or a boat: it kills it in melee, picks up the feathers and the meat, then every other one in sight within 30 of where it began. Between programs; into a program's walk or wait (goTo, collect, wait) for one within 16, which interrupts the program as any reflex does ("reflex chickens"): run the rest again. A program whose code names chickens is your own hunt and is not cut.

## Helper flintFromGravel
Flint from carried gravel: helpers.flintFromGravel(want = 16) places a gravel block on the ground in a free cell beside the bot's feet (the nearest of the eight round it, sides and diagonals, that the bot's body does not reach, open and on solid ground; chosen again each round, as a pickup can move the bot) and mines it again, over and over, until `want` flint are carried, the gravel is used up or 540 s are over (each round gives flint 1 time in 10, else the gravel back; about 2 s a round). Returns { flint, gravel, rounds, why? }.
```js
async (want = 16) => {
  const inv = () => mc.inventory();
  const open = ["air", "cave_air", "short_grass", "tall_grass", "fern"];
  // The bot's box is 0.6 wide; the observed position is rounded to 0.1, so a cell within 0.4 of its middle counts as its own.
  const reach = 0.4;
  const freeCell = () => {
    const p = mc.observe().position;
    const y = Math.floor(p.y);
    const cells = [];
    for (let dx = -1; dx <= 1; dx++) {
      for (let dz = -1; dz <= 1; dz++) {
        const at = { x: Math.floor(p.x) + dx, y, z: Math.floor(p.z) + dz };
        if (p.x + reach > at.x && p.x - reach < at.x + 1 && p.z + reach > at.z && p.z - reach < at.z + 1) continue;
        const here = mc.blockAt(at);
        const under = mc.blockAt({ x: at.x, y: y - 1, z: at.z });
        if (here && open.includes(here.name) && under && under.solid) cells.push({ at, d: Math.hypot(at.x + 0.5 - p.x, at.z + 0.5 - p.z) });
      }
    }
    cells.sort((a, b) => a.d - b.d);
    return cells.length > 0 ? cells[0].at : null;
  };
  const why = "no free cell with solid ground beside the feet: stand on flat ground";
  let spot = null;
  let rounds = 0;
  let misses = 0;
  const until = Date.now() + 540000;
  while ((inv().flint ?? 0) < want && (inv().gravel ?? 0) > 0 && Date.now() < until && misses < 3) {
    try {
      if (!spot || mc.blockAt(spot)?.name !== "gravel") {
        spot = freeCell();
        if (!spot) return { flint: inv().flint ?? 0, gravel: inv().gravel ?? 0, rounds, why };
        await mc.place("gravel", spot);
      }
      await mc.mine(spot);
      rounds++;
      misses = 0;
    } catch (e) {
      misses++;
      log(`round ${rounds}: ${e.message}`);
    }
  }
  return { flint: inv().flint ?? 0, gravel: inv().gravel ?? 0, rounds };
}
```
