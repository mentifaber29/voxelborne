// door2: the stronghold search walks through a wooden door (strongholdDoor.ts). The cases are tobycm14's run 28's: its oak
// door at (1701, 38, -842), opened by the walk and dug by the search five seconds later, and its iron doors.
import assert from "node:assert/strict";
import { test } from "node:test";
import { CaveMap, FREE, SOLID, type CellAt, type LookResult } from "./caves";
import { doorway, seenThrough, wetDoor, woodenDoorAt } from "./strongholdDoor";
import { reachedFrontiers, walkKey, walkReach, type StateAt } from "./strongholdWalk";

const DOOR = { x: 1701, y: 38, z: -842 };
const never = (): boolean => false;
/** The names round one door: its two halves, its frame's bricks, the corridor's air. */
const named = (door: string, at = DOOR) => (x: number, y: number, z: number): string | undefined =>
  x === at.x && z === at.z && (y === at.y || y === at.y + 1) ? door : y === at.y - 1 || y === at.y + 2 ? "stone_bricks" : "cave_air";

test("a stronghold's oak door is a doorway, named by either half, its lower half's cell given", () => {
  const names = named("oak_door");
  assert.deepEqual(doorway(names, never, DOOR), DOOR);
  assert.deepEqual(doorway(names, never, { ...DOOR, y: DOOR.y + 1 }), DOOR);
  assert.equal(doorway(names, never, { ...DOOR, x: DOOR.x + 1 }), null);
});

test("an iron door is none (the owner, 2026-11-27: broken), nor a trapdoor, nor a cell not known", () => {
  assert.equal(doorway(named("iron_door"), never, DOOR), null);
  assert.equal(doorway(named("oak_trapdoor"), never, DOOR), null);
  assert.equal(doorway(() => undefined, never, DOOR), null);
  assert.equal(woodenDoorAt(named("iron_door"), DOOR), null);
});

test("with water seen beside either half or over it the door is for the pickaxe, as before", () => {
  const wet = (wx: number, wy: number, wz: number) => (x: number, y: number, z: number): boolean => x === wx && y === wy && z === wz;
  for (const [dx, dy, dz] of [[1, 0, 0], [0, 1, -1], [-1, 1, 0], [0, 2, 0]] as const) {
    const w = wet(DOOR.x + dx, DOOR.y + dy, DOOR.z + dz);
    assert.equal(wetDoor(w, DOOR), true);
    assert.equal(doorway(named("oak_door"), w, DOOR), null);
  }
  assert.deepEqual(doorway(named("oak_door"), wet(DOOR.x + 2, DOOR.y, DOOR.z), DOOR), DOOR);
});

test("the knob off: no doorway (the line digs every door)", () => {
  assert.equal(doorway(named("oak_door"), never, DOOR, false), null);
});

/** A corridor along z through the door, seen on both sides of it, the door's cells seen solid (shut again behind the bot). */
function corridor(door: string, on: boolean): StateAt {
  const names = named(door);
  return (x, y, z) => {
    if (x !== DOOR.x || z < DOOR.z - 6 || z > DOOR.z + 6) return 0;
    if (y < DOOR.y || y > DOOR.y + 1) return SOLID;
    if (z !== DOOR.z) return FREE;
    return doorway(names, never, { x, y, z }, on) ? FREE : SOLID;
  };
}

test("a door shut again behind the bot cuts nothing off: the way goes on through it, and to the frontier behind it", () => {
  const start = { x: DOOR.x, y: DOOR.y, z: DOOR.z + 5 };
  const behind = walkKey(DOOR.x, DOOR.y, DOOR.z - 6, 0, 0);
  const group = { keys: [walkKey(DOOR.x, DOOR.y, DOOR.z - 7, 0, 0)] };
  const fix = corridor("oak_door", true);
  const nodes = walkReach(fix, start, { x: 0, z: 0 });
  assert.equal(nodes.get(behind)?.cost, 11);
  assert.equal(reachedFrontiers(nodes, [group], { x: 0, z: 0 }, fix).length, 1);
  for (const shut of [corridor("oak_door", false), corridor("iron_door", true)]) {
    const line = walkReach(shut, start, { x: 0, z: 0 });
    assert.equal(line.get(behind), undefined);
    assert.equal(reachedFrontiers(line, [group], { x: 0, z: 0 }, shut).length, 0);
  }
});

/** The corridor 12 long with the door in its middle, as blocks: what the look reads. */
function blocks(open: boolean, on: boolean): CellAt {
  const names = named("oak_door");
  return (x, y, z) => {
    const inIt = x === DOOR.x && z >= DOOR.z - 6 && z <= DOOR.z + 6 && y >= DOOR.y && y <= DOOR.y + 1;
    if (!inIt) return { name: "stone_bricks", full: true, boxes: null };
    if (z !== DOOR.z) return { name: "cave_air", full: false, boxes: null };
    // Shut across the way, open along the frame's west side.
    return seenThrough({ name: names(x, y, z)!, full: false, boxes: [open ? [0, 0, 0, 0.1875, 1, 1] : [0, 0, 0, 1, 1, 0.1875]] }, () => open, on);
  };
}

function seenBehind(cellAt: CellAt, eyeZ: number): number {
  const map = new CaveMap(DOOR);
  map.reopenAir = true;
  const out: LookResult = { added: 0, open16: 0, rays: 0, ores: [], stands: [] };
  map.look({ x: DOOR.x + 0.5, y: DOOR.y + 1.62, z: eyeZ }, cellAt, 6000, 64, out);
  let n = 0;
  for (let z = DOOR.z - 6; z < DOOR.z; z++) if (map.stateAt(DOOR.x, DOOR.y, z) === FREE) n++;
  return n;
}

test("the look goes through an open door, from its doorway and from before it; a shut one hides what is behind it", () => {
  const doorwayZ = DOOR.z + 0.5;
  assert.equal(seenBehind(blocks(true, true), doorwayZ), 6);
  assert.equal(seenBehind(blocks(true, true), DOOR.z + 3.5), 6);
  assert.equal(seenBehind(blocks(false, true), DOOR.z + 3.5), 0);
  // The door's own shape in the eyes' cell ended every ray: from the doorway nothing was seen.
  assert.equal(seenBehind(blocks(true, false), doorwayZ), 0);
});
