// Round w8: the planner's admin mode on a vanilla server, without a server: the diff the mod
// writes, the commands it becomes, the placement window, and the world API's apply and undo over
// an in-memory world that runs the commands as the server does. The real server: admin.itest.ts.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { test } from "node:test";
import { ArmWindow, MAX_FILL_CELLS, WRITE_DONE, adminPlacement, commandsFor, fullState, planChanges, type Change } from "./adminWorld";
import { blockDataFor } from "./blockData";
import { blockState, formatBlockState, parseBlockState, type BlockState } from "./blockState";
import { readSchematic, stateAt, structureFrom, writeSchematic, type Structure } from "./schematic";
import { WorldApiRequestError, startWorldApi, type Box, type WorldReader } from "./worldApi";

const data = blockDataFor();
const full = (text: string): BlockState => fullState(parseBlockState(text), data);
const key = (x: number, y: number, z: number): string => `${x},${y},${z}`;

/** A world of stone below y 64, grass at 64 and air above, chunks loaded for x and z 0 to 63; it runs setblock and fill as the server does. */
class FakeWorld {
  readonly cells = new Map<string, BlockState>();
  readonly commands: string[] = [];
  dimension = "minecraft:overworld";

  at(x: number, y: number, z: number): BlockState {
    return this.cells.get(key(x, y, z)) ?? full(y < 64 ? "stone" : y === 64 ? "grass_block" : "air");
  }

  reader(): WorldReader {
    const world = this;
    return {
      dataVersion: data.dataVersion,
      minY: -64,
      maxY: 319,
      get dimension() {
        return world.dimension;
      },
      loaded: (x, z) => x >= 0 && x < 64 && z >= 0 && z < 64,
      blockAt: (x, y, z) => (x >= 0 && x < 64 && z >= 0 && z < 64 ? this.at(x, y, z) : null)
    };
  }

  async send(command: string): Promise<string> {
    this.commands.push(command);
    const m = /^execute in (\S+) run (setblock|fill) (.*) strict$/.exec(command);
    if (!m) return `Unknown or incomplete command: ${command}`;
    const parts = m[3]!.split(" ");
    const n = parts.slice(0, m[2] === "fill" ? 6 : 3).map(Number);
    const state = full(parts[parts.length - 1]!);
    const [x1, y1, z1] = n;
    const [x2, y2, z2] = m[2] === "fill" ? n.slice(3) : n;
    let changed = 0;
    for (let x = Math.min(x1!, x2!); x <= Math.max(x1!, x2!); x++) {
      for (let y = Math.min(y1!, y2!); y <= Math.max(y1!, y2!); y++) {
        for (let z = Math.min(z1!, z2!); z <= Math.max(z1!, z2!); z++) {
          if (x < 0 || x >= 64 || z < 0 || z >= 64) return "That position is not loaded";
          if (formatBlockState(this.at(x, y, z)) !== formatBlockState(state)) changed++;
          this.cells.set(key(x, y, z), state);
        }
      }
    }
    if (m[2] === "setblock") return changed ? `Changed the block at ${x1}, ${y1}, ${z1}` : "Could not set the block";
    return changed ? `Successfully filled ${changed} block(s)` : "No blocks were filled";
  }
}

const box = (a: [number, number, number], b: [number, number, number]): Box => ({ min: { x: a[0], y: a[1], z: a[2] }, max: { x: b[0], y: b[1], z: b[2] } });

/** The box as the world has it now, as a structure. */
function captured(world: FakeWorld, b: Box): Structure {
  return structureFrom({ x: b.max.x - b.min.x + 1, y: b.max.y - b.min.y + 1, z: b.max.z - b.min.z + 1 }, data.dataVersion, (x, y, z) => world.at(b.min.x + x, b.min.y + y, b.min.z + z));
}

test("the diff: whole states compared, a bare name as its default, keeps untouched, an old name renamed, what the server has no block for left as it is", () => {
  const world = new FakeWorld();
  world.cells.set(key(1, 65, 1), full("oak_stairs"));
  const b = box([0, 64, 0], [2, 65, 2]);
  const before = captured(world, b);
  const target = structureFrom({ x: 3, y: 2, z: 3 }, data.dataVersion, (x, y, z) => {
    if (y === 0) return blockState(x === 2 ? "cobblestone" : "grass_block");
    if (x === 1 && z === 1) return blockState("oak_stairs"); // the default state: no change
    if (x === 0 && z === 0) return blockState("grass"); // 1.20.1's name of short_grass
    if (x === 2 && z === 2) return blockState("oak_stairs", { facing: "east" });
    return blockState("air");
  });
  const { changes, unplaceable } = planChanges(before, target, b, [box([2, 64, 0], [2, 64, 0])], data);
  assert.deepEqual(unplaceable, []);
  const text = changes.map((c) => `${c.pos.x},${c.pos.y},${c.pos.z} ${formatBlockState(c.after)}`).sort();
  assert.deepEqual(text, [
    "0,65,0 minecraft:short_grass",
    "2,64,1 minecraft:cobblestone",
    "2,64,2 minecraft:cobblestone",
    "2,65,2 minecraft:oak_stairs[facing=east,half=bottom,shape=straight,waterlogged=false]"
  ]);
  // A draft's invented block (w8's model run: minecraft:oak_bed), a state the block does not have,
  // another namespace: those cells are left as the world has them and named; the rest goes in.
  const odd = structureFrom({ x: 3, y: 2, z: 3 }, data.dataVersion, (x, y, z) => {
    if (x === 0 && z === 0) return blockState(y === 0 ? "oak_bed" : "mcagent:unseen");
    if (x === 1 && z === 0) return blockState("oak_stairs", { facing: "up" });
    if (x === 2 && z === 0) return blockState("stone", { lit: "true" });
    return blockState(y === 0 ? "grass_block" : "air");
  });
  const planned = planChanges(before, odd, b, [], data);
  assert.deepEqual(planned.unplaceable.map((u) => [u.state, u.cells]).sort(), [["mcagent:unseen", 1], ["minecraft:oak_bed", 1], ["minecraft:oak_stairs[facing=up]", 2], ["minecraft:stone[lit=true]", 2]]);
  assert.ok(planned.unplaceable.every((u) => /no block|no facing=up|no property lit/.test(u.why)));
  assert.deepEqual(planned.changes.map((c) => `${c.pos.x},${c.pos.y},${c.pos.z}`), ["1,65,1"], "only the stair that goes (to air) is written");
  assert.equal(formatBlockState(stateAt(planned.target, 0, 0, 0)), formatBlockState(stateAt(before, 0, 0, 0)), "the bed's cell stands as it was");
  assert.throws(() => planChanges(before, structureFrom({ x: 2, y: 2, z: 3 }, data.dataVersion, () => blockState("air")), b, [], data), (e: unknown) => e instanceof WorldApiRequestError && e.status === 400 && /the box 3x2x3/.test(e.message));
  assert.throws(() => fullState(blockState("dirtt"), data), /dirtt/);
});

test("the commands: cells of one state as fill boxes, the rest setblock, strict, in the dimension, bottom up, no box over the game's limit", () => {
  const changes: Change[] = [];
  const add = (x: number, y: number, z: number, s: string): void => void changes.push({ pos: { x, y, z }, before: full("air"), after: full(s) });
  for (let x = 0; x < 3; x++) for (let y = 0; y < 2; y++) for (let z = 0; z < 2; z++) add(x, 70 + y, z, "stone_bricks");
  add(5, 69, 5, "oak_stairs[facing=east]");
  add(7, 69, 5, "stone_bricks");
  const planned = commandsFor(changes, "minecraft:the_nether");
  assert.deepEqual(planned.map((c) => c.command), [
    "execute in minecraft:the_nether run setblock 5 69 5 minecraft:oak_stairs[facing=east,half=bottom,shape=straight,waterlogged=false] strict",
    "execute in minecraft:the_nether run setblock 7 69 5 minecraft:stone_bricks strict",
    "execute in minecraft:the_nether run fill 0 70 0 2 71 1 minecraft:stone_bricks strict"
  ]);
  assert.equal(planned.reduce((n, c) => n + c.changes.length, 0), changes.length, "every cell in one command");
  // An L of one state: no fill over a cell that is not to change.
  const l: Change[] = [];
  for (const [x, z] of [[0, 0], [1, 0], [0, 1]]) l.push({ pos: { x: x!, y: 70, z: z! }, before: full("air"), after: full("stone") });
  const lc = commandsFor(l, "overworld");
  assert.equal(lc.reduce((n, c) => n + c.changes.length, 0), 3);
  assert.ok(lc.every((c) => c.changes.every((ch) => !(ch.pos.x === 1 && ch.pos.z === 1))));
  // A slab of 40 by 40 by 30 (48,000 cells): boxes of at most the limit.
  const big: Change[] = [];
  for (let x = 0; x < 40; x++) for (let y = 0; y < 30; y++) for (let z = 0; z < 40; z++) big.push({ pos: { x, y: 100 + y, z }, before: full("stone"), after: full("air") });
  const bc = commandsFor(big, "overworld");
  assert.ok(bc.every((c) => c.changes.length <= MAX_FILL_CELLS));
  assert.equal(bc.reduce((n, c) => n + c.changes.length, 0), big.length);
  assert.ok(bc.length <= 3, `${bc.length} commands for a slab`);
  assert.ok(WRITE_DONE.test("No blocks were filled") && !WRITE_DONE.test("That position is not loaded"));
});

test("the placement window: opened for at most its longest, read from the clock, shut early", () => {
  let now = 1_000_000;
  const w = new ArmWindow(3600, () => now);
  assert.equal(w.armed, false);
  assert.equal(w.arm(99_999), 3600, "clamped to the longest");
  assert.equal(w.armed, true);
  now += 3_599_500;
  assert.equal(w.secondsRemaining, 1, "half a second left reads as one");
  now += 500;
  assert.equal(w.armed, false, "shut by itself");
  w.arm(0);
  assert.equal(w.secondsRemaining, 1, "at least a second");
  w.disarm();
  assert.equal(w.armed, false);
});

async function server(world: FakeWorld, window: ArmWindow) {
  const events: Array<Record<string, unknown>> = [];
  const reader = world.reader();
  const placement = adminPlacement({ reader, data, send: (c) => world.send(c), window, showTimeoutMs: () => 200, log: (e) => events.push(e) });
  const api = await startWorldApi({ reader, data, placement });
  const post = async (path: string, body: unknown): Promise<{ status: number; json: Record<string, unknown> }> => {
    const r = await fetch(`${api.url}${path}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    return { status: r.status, json: (await r.json()) as Record<string, unknown> };
  };
  return { api, post, events };
}

/** A hut of 5 by 4 by 5 at (10, 65, 10): a floor, walls with a door and stairs on top. */
function hut(): Structure {
  return structureFrom({ x: 5, y: 4, z: 5 }, data.dataVersion, (x, y, z) => {
    const edge = x === 0 || x === 4 || z === 0 || z === 4;
    if (y === 0) return blockState("cobblestone");
    if (y === 3) return blockState("oak_stairs", { facing: z < 2 ? "south" : "north", half: "bottom" });
    if (x === 2 && z === 0) return blockState("oak_door", { facing: "north", half: y === 1 ? "lower" : "upper", hinge: "left", open: "false", powered: "false" });
    return blockState(edge ? "stone_bricks" : "air");
  });
}

test("apply and undo over HTTP: the snapshot is the world before, every cell exactly as the schematic, keeps kept, the undo back cell for cell", async () => {
  const world = new FakeWorld();
  world.cells.set(key(12, 66, 12), full("oak_log[axis=x]")); // something inside the box
  world.cells.set(key(10, 65, 14), full("poppy")); // inside a keep
  const window = new ArmWindow();
  const { api, post } = await server(world, window);
  try {
    const b = box([10, 65, 10], [14, 68, 14]);
    const before = captured(world, b);
    const body = { applyBox: { min: [10, 65, 10], max: [14, 68, 14] }, schematic: writeSchematic(hut()).toString("base64"), keeps: [{ min: [10, 65, 14], max: [10, 65, 20] }], placementId: "5b1d7c4e-1111-4222-8333-944455556666" };

    // Disarmed: refused before anything is read, and the world untouched.
    const refused = await post("/world/apply", body);
    assert.equal(refused.status, 409);
    assert.equal(refused.json.error, "not_armed");
    assert.equal(world.commands.length, 0);
    // Arming over HTTP is refused; disarming is not.
    assert.equal((await post("/world/arm", { enabled: true })).status, 403);
    assert.equal((await (await fetch(`${api.url}/world/arm`)).json() as { armed: boolean }).armed, false);

    window.arm(600);
    const placed = await post("/world/apply", body);
    assert.equal(placed.status, 200, JSON.stringify(placed.json));
    assert.equal(placed.json.placementId, body.placementId);
    assert.deepEqual(placed.json.box, body.applyBox);
    assert.equal(placed.json.keptRegions, 1);
    assert.equal(placed.json.mismatchedBlocks, 0);
    const snapshot = Buffer.from(String(placed.json.snapshot), "base64");
    assert.equal(placed.json.snapshotSha256, createHash("sha256").update(snapshot).digest("hex"));
    const snap = readSchematic(new Uint8Array(snapshot));
    for (let y = 0; y < 4; y++) for (let z = 0; z < 5; z++) for (let x = 0; x < 5; x++) assert.equal(formatBlockState(stateAt(snap, x, y, z)), formatBlockState(stateAt(before, x, y, z)), "the snapshot is the world before");
    // Every cell exactly the schematic's state, but the keep.
    const want = hut();
    let changed = 0;
    for (let y = 0; y < 4; y++) {
      for (let z = 0; z < 5; z++) {
        for (let x = 0; x < 5; x++) {
          const have = world.at(10 + x, 65 + y, 10 + z);
          if (x === 0 && y === 0 && z === 4) {
            assert.equal(have.name, "poppy", "the keep is kept");
            continue;
          }
          assert.equal(formatBlockState(have), formatBlockState(fullState(stateAt(want, x, y, z), data)), `(${x}, ${y}, ${z})`);
          if (formatBlockState(have) !== formatBlockState(stateAt(before, x, y, z))) changed++;
        }
      }
    }
    assert.equal(placed.json.changedBlocks, changed);
    assert.ok(world.commands.some((c) => / fill /.test(c)), "rows of one block as fills");
    assert.ok(world.commands.every((c) => c.startsWith("execute in minecraft:overworld run ") && c.endsWith(" strict")));

    // The mod's undo: the snapshot written back, cell for cell.
    const commandsBefore = world.commands.length;
    const undone = await post("/world/undo", { box: body.applyBox, snapshot: placed.json.snapshot });
    assert.equal(undone.status, 200, JSON.stringify(undone.json));
    assert.equal(undone.json.restoredBlocks, changed);
    assert.ok(world.commands.length > commandsBefore);
    for (let y = 0; y < 4; y++) for (let z = 0; z < 5; z++) for (let x = 0; x < 5; x++) assert.equal(formatBlockState(world.at(10 + x, 65 + y, 10 + z)), formatBlockState(stateAt(before, x, y, z)));

    // A schematic of another size: refused, nothing written. One of no block this server has:
    // nothing written for it, and it is named.
    const n = world.commands.length;
    const wrongSize = await post("/world/apply", { ...body, applyBox: { min: [10, 65, 10], max: [15, 68, 14] } });
    assert.equal(wrongSize.status, 400);
    assert.equal(world.commands.length, n);
    const unknown = await post("/world/apply", { ...body, schematic: writeSchematic(structureFrom({ x: 5, y: 4, z: 5 }, data.dataVersion, () => blockState("not_a_block"))).toString("base64") });
    assert.equal(unknown.status, 200, JSON.stringify(unknown.json));
    assert.equal(unknown.json.changedBlocks, 0);
    assert.deepEqual((unknown.json.unplaceable as Array<{ state: string; cells: number }>).map((u) => [u.state, u.cells]), [["minecraft:not_a_block", 100]]);
    assert.equal(world.commands.length, n);
    // Another dimension than the observer's, without a view to take it there: refused.
    assert.equal((await post("/world/apply", { ...body, dimension: "the_nether" })).status, 400);

    // Disarmed over HTTP (the planner's disarm), placement is refused again.
    const disarmed = await post("/world/arm", { enabled: false });
    assert.equal(disarmed.json.armed, false);
    assert.equal((await post("/world/apply", body)).status, 409);
  } finally {
    await api.close();
  }
});

test("a write that breaks off (RCON gone) is taken back and answered 503; the agents' world API still places nothing", async () => {
  const world = new FakeWorld();
  const window = new ArmWindow();
  window.arm(60);
  const { api, post, events } = await server(world, window);
  try {
    const b = box([10, 65, 10], [14, 68, 14]);
    const before = captured(world, b);
    // The rollback's commands go through: only the fourth of the apply's own breaks.
    let calls = 0;
    const send = world.send.bind(world);
    world.send = async (c: string) => {
      if (++calls === 4) throw new Error("RCON: connection closed");
      return send(c);
    };
    const r = await post("/world/apply", { applyBox: { min: [10, 65, 10], max: [14, 68, 14] }, schematic: writeSchematic(hut()).toString("base64") });
    assert.equal(r.status, 503);
    assert.equal(r.json.error, "world_unreachable");
    assert.match(String(r.json.detail), /taken back/);
    for (let y = 0; y < 4; y++) for (let z = 0; z < 5; z++) for (let x = 0; x < 5; x++) assert.equal(formatBlockState(world.at(10 + x, 65 + y, 10 + z)), formatBlockState(stateAt(before, x, y, z)));
    assert.ok(events.some((e) => e.type === "admin_write_broken"));
  } finally {
    await api.close();
  }
  const agents = await startWorldApi({ reader: world.reader(), data });
  try {
    const r = await fetch(`${agents.url}/world/apply`, { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" });
    assert.equal(r.status, 403);
    assert.equal(((await r.json()) as { error: string }).error, "placement_disabled");
    assert.deepEqual(await (await fetch(`${agents.url}/world/arm`)).json(), { placementEnabled: false, armed: false, secondsRemaining: 0, maxArmSeconds: 0 });
  } finally {
    await agents.close();
  }
});
