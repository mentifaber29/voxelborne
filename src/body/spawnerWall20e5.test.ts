// Round 20e5 (docs/phases/20e5.md), the owner's word on 20e4's questions 2 and 4 (2026-12-05, his 172 and 174): in the
// lighting of a spawner in cobwebs (no sword or shears carried) a torch goes on a wall too, an empty cell by the room with rock
// beside it (spawners.ts wallTorchSpots), where no floor spot (8g's) is left and before a niche is dug (20e4's); and a lighting under way
// goes on with fewer than 4 torches (torchMeans, lightingUnderWay). Found in the measures: a spot is a cell a torch can be put in
// (spawnerKnobs.openSpots: no web, no rail; each such spot cost a round of the pass's 32). The pure halves, and the lighting offline on z20a-s1's place
// webbed on every side (site20e.ts webbedAll): the owner's figures, 3 of 61 dark by the floors and walls, then one niche (9 torches
// with the walls among the floors, 10 with the floors first as lightSpawner picks), against 12 torches and 5 niches by the floors
// and niches.
import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import { Vec3 } from "vec3";
import { REPLACEABLE } from "./blocks";
import { SPAWN_LIGHT_MAX, blockLightOf, lightPasses, lightingUnderWay, meansOf, pickTorchSpot, spawnCells, spawnerKnobs, torchMeans, torchNiches, wallTorchSpots } from "./spawners";
import { SPAWNER, atTheStart, webbedAll } from "./testing/site20e";
import { siteLookup } from "./testing/siteFixture";

afterEach(() => {
  spawnerKnobs.wallTorches = true;
  spawnerKnobs.fewTorches = true;
  spawnerKnobs.openSpots = true;
});

type P = { x: number; y: number; z: number };
const key = (p: P): string => `${p.x},${p.y},${p.z}`;

test("20e5 wallTorchSpots: an air cell in or by the room with a full block beside it across; never a web, a rail, a fence or chain alone, nor a floor alone", () => {
  // The room: (0, 1, 0) and (1, 1, 0); stone at x -1 (a wall west of (0, 1, 0)), a fence east of (1, 1, 0) at (2, 1, 0), stone floor.
  const names: Record<string, string> = {
    "0,1,0": "cave_air", "1,1,0": "air", "2,1,0": "oak_fence", "-1,1,0": "stone",
    "0,1,1": "cobweb", "0,1,-1": "rail", "1,1,1": "air", "1,1,-1": "air", "1,2,0": "air", "0,2,0": "air",
    "1,1,2": "iron_chain", "2,1,1": "air", "2,1,-1": "air", "1,1,-2": "air", "0,1,2": "air"
  };
  const empty = new Set(["air", "cave_air", "cobweb", "rail"]);
  const lookup = (p: P): { name: string; boundingBox: string } => {
    const n = names[key(p)] ?? (p.y <= 0 ? "stone" : p.y >= 3 ? "stone" : "air");
    return { name: n, boundingBox: empty.has(n) ? "empty" : "block" };
  };
  const spots = wallTorchSpots(lookup, [{ x: 0, y: 1, z: 0 }, { x: 1, y: 1, z: 0 }]).map(key).sort();
  // (0, 1, 0): stone west. (1, 1, 0): only the fence east, air north and south: none. (0, 2, 0) and (1, 2, 0): air round them.
  // (0, 1, 1) a web, (0, 1, -1) a rail: none. (1, 1, 1): the chain south of it only (1, 1, 2), the web west: none.
  // (1, 1, -1): air round it, the rail west: none.
  assert.deepEqual(spots, ["0,1,0"]);
  // With a stone south of (1, 1, 1): it is a spot beside the room.
  names["1,1,2"] = "stone";
  assert.deepEqual(wallTorchSpots(lookup, [{ x: 0, y: 1, z: 0 }, { x: 1, y: 1, z: 0 }]).map(key).sort(), ["0,1,0", "1,1,1"]);
});

/**
 * The lighting offline as lightSpawner picks (pure): each round the spot that lights the most dark cells, of the floors' spots
 * (the spawn cells on a solid top; one that is no air, a web or a rail, refused as place refuses it, or with `open` not taken);
 * with none that lights one, with `walls` a wall spot ("among" the floors: picked with them, the first form); with none left, a
 * niche (torchNiches), dug (the light passes it). The light by blockLightOf, as darkCells works it out.
 */
function lightOffline(lookup: (p: P) => { name: string; boundingBox: string } | null, walls: boolean | "among", open = walls !== false): { torches: number; niches: number; dark: number; darkBeforeNiche: number | null; refused: number } {
  const cells = spawnCells(lookup, SPAWNER, "cave_spider");
  const torches: P[] = [];
  const dug = new Set<string>();
  const refused = new Set<string>();
  let darkBeforeNiche: number | null = null;
  const here = { x: 3750.5, y: -6, z: 16288.5 };
  const taken = (c: P): boolean => refused.has(key(c)) || dug.has(key(c)) || torches.some((t) => key(t) === key(c));
  for (let round = 0; round < 80; round++) {
    const lit = blockLightOf((p) => dug.has(key(p)) || lightPasses(lookup(p)), torches.map((t) => ({ ...t, level: 14 })), cells);
    const dark = cells.filter((c) => (lit.get(key(c)) ?? 0) <= SPAWN_LIGHT_MAX);
    if (dark.length === 0) return { torches: torches.length, niches: dug.size, dark: 0, darkBeforeNiche, refused: refused.size };
    const floors = cells.filter((c) => !taken(c) && lookup({ x: c.x, y: c.y - 1, z: c.z })?.boundingBox === "block" && (!open || REPLACEABLE.has(lookup(c)?.name ?? "")));
    const floorKeys = new Set(floors.map(key));
    const wallSpots = walls ? wallTorchSpots(lookup, cells).filter((c) => !taken(c) && !floorKeys.has(key(c))) : [];
    const pick = walls === "among" ? pickTorchSpot([...floors, ...wallSpots], dark, here) : (pickTorchSpot(floors, dark, here) ?? pickTorchSpot(wallSpots, dark, here));
    if (pick && !REPLACEABLE.has(lookup(pick)?.name ?? "")) {
      refused.add(key(pick));
      continue;
    }
    const niche = pick ? null : pickTorchSpot(torchNiches(lookup, cells).filter((c) => !taken(c)), dark, here);
    const spot = pick ?? niche;
    if (!spot) return { torches: torches.length, niches: dug.size, dark: dark.length, darkBeforeNiche, refused: refused.size };
    if (niche) {
      if (darkBeforeNiche === null) darkBeforeNiche = dark.length;
      dug.add(key(niche));
    }
    torches.push(spot);
  }
  return { torches: torches.length, niches: dug.size, dark: -1, darkBeforeNiche, refused: refused.size };
}

test("20e5 the lighting past the webs offline on the place webbed all round: floors, then walls 3 of 61 dark, one niche, 10 torches; floors and niches 12 torches, 5 niches", () => {
  const look = siteLookup(webbedAll());
  const lookup = (p: P) => look(new Vec3(p.x, p.y, p.z));
  assert.equal(spawnCells(lookup, SPAWNER, "cave_spider").length, 61);
  const line = lightOffline(lookup, false);
  assert.deepEqual({ torches: line.torches, niches: line.niches, dark: line.dark, darkBeforeNiche: line.darkBeforeNiche }, { torches: 12, niches: 5, dark: 0, darkBeforeNiche: 12 });
  assert.ok(line.refused >= 10, `the line tries the webs and rails first, each a round: ${line.refused}`);
  const fix = lightOffline(lookup, true);
  assert.deepEqual({ torches: fix.torches, niches: fix.niches, dark: fix.dark, darkBeforeNiche: fix.darkBeforeNiche, refused: fix.refused }, { torches: 10, niches: 1, dark: 0, darkBeforeNiche: 3, refused: 0 });
  // The owner's figures (the walls picked among the floors, the first form): 9 torches, 3 dark before the one niche.
  const among = lightOffline(lookup, "among");
  assert.deepEqual({ torches: among.torches, niches: among.niches, dark: among.dark, darkBeforeNiche: among.darkBeforeNiche }, { torches: 9, niches: 1, dark: 0, darkBeforeNiche: 3 });
  // The walls with the webs and rails still tried: the same torches, the rounds lost as the line's.
  const walls = lightOffline(lookup, true, false);
  assert.deepEqual({ torches: walls.torches, niches: walls.niches, dark: walls.dark }, { torches: 10, niches: 1, dark: 0 });
});

test("20e5 the lighting offline on the place as it was (webs on some sides, the cave open below): the walls leave fewer cells dark", () => {
  const look = siteLookup(atTheStart());
  const lookup = (p: P) => look(new Vec3(p.x, p.y, p.z));
  const line = lightOffline(lookup, false);
  const fix = lightOffline(lookup, true);
  assert.ok(fix.dark >= 0 && line.dark > 0 && fix.dark < line.dark, JSON.stringify({ line, fix }));
});

test("20e5 torchMeans and meansOf: a lighting under way goes on with 1 to 3 torches; to start it 4; the knob off: 4 always", () => {
  assert.equal(torchMeans({ torch: 3 }), false);
  assert.equal(torchMeans({ torch: 3 }, true), true);
  assert.equal(torchMeans({ torch: 1 }, true), true);
  assert.equal(torchMeans({}, true), false);
  assert.equal(torchMeans({ coal: 1 }, true), false, "coal without sticks or planks makes none");
  assert.equal(meansOf({ torch: 2 }), null);
  assert.equal(meansOf({ torch: 2 }, true), "torches");
  assert.equal(meansOf({ stone_pickaxe: 1, torch: 2 }, true), "mine");
  spawnerKnobs.fewTorches = false;
  assert.equal(torchMeans({ torch: 3 }, true), false);
  assert.equal(meansOf({ torch: 2 }, true), null);
  assert.equal(torchMeans({ torch: 4 }, true), true);
});

test("20e5 lightingUnderWay: a torch of the body's set round it and it not lit", () => {
  assert.equal(lightingUnderWay({}), false);
  assert.equal(lightingUnderWay({ torchesSet: 0 }), false);
  assert.equal(lightingUnderWay({ torchesSet: 13 }), true);
  assert.equal(lightingUnderWay({ torchesSet: 13, lit: true }), false);
});
