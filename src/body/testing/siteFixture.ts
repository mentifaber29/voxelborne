// The lava sites of the r1 runs (5m2) as fixtures (fixtures/sites/*.json.gz, made by
// fixtures/dumpSite.ts on a pool server): read them, look at their blocks without a server (the unit
// tests of the site plan), and lay them in a server's world again (the server tests: in place, where
// the world generated them, so the caves round the box are the real ones too).
import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";
import { Vec3 } from "vec3";
import type { Bot } from "mineflayer";
import type { SiteFixture } from "./fixtures/dumpSite";

export const SITES_DIR = path.join(__dirname, "fixtures", "sites");

export function readSite(name: string): SiteFixture {
  return JSON.parse(zlib.gunzipSync(fs.readFileSync(path.join(SITES_DIR, `${name}.json.gz`))).toString()) as SiteFixture;
}

export interface SiteBlockInfo {
  name: string;
  boundingBox: string;
  getProperties: () => Record<string, unknown>;
}

/** The fixture's blocks as a lookup (null outside the box), states and shapes from the game's data. */
export function siteLookup(fixture: SiteFixture, version = "1.21.11"): (p: Vec3) => SiteBlockInfo | null {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const registry = require("prismarine-registry")(version);
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const Block = require("prismarine-block")(registry);
  const K = fixture.kept;
  const W = K.x1 - K.x0 + 1;
  const D = K.z1 - K.z0 + 1;
  const cells = new Int32Array(W * (K.y1 - K.y0 + 1) * D).fill(-1);
  for (const [y, z, runs] of fixture.rows) for (const [dx, length, i] of runs) for (let k = 0; k < length; k++) cells[((y - K.y0) * D + (z - K.z0)) * W + dx + k] = i;
  const blocks = fixture.palette.map((s) => Block.fromString(s, 0) as SiteBlockInfo);
  return (p) => {
    const x = Math.floor(p.x);
    const y = Math.floor(p.y);
    const z = Math.floor(p.z);
    if (x < K.x0 || x > K.x1 || y < K.y0 || y > K.y1 || z < K.z0 || z > K.z1) return null;
    const i = cells[((y - K.y0) * D + (z - K.z0)) * W + (x - K.x0)];
    return i < 0 ? null : blocks[i];
  };
}

type Send = (command: string) => Promise<string>;
const sleep = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));

async function loaded(send: Send, command: string): Promise<string> {
  let out = "";
  for (let attempt = 0; attempt < 150; attempt++) {
    out = await send(command);
    if (!/not loaded|position is not loaded/i.test(out)) return out;
    await sleep(200);
  }
  throw new Error(`${command.split(" ")[0]} answered "${out}"`);
}

/**
 * Lays the fixture's box in the world where it was read, every block with its state: forceloaded,
 * cleared to air in slices, then bottom up in runs along x (what falls has its support first), liquids
 * last. `send` runs a command in the fixture's dimension. Returns the commands sent.
 */
export async function laySite(send: Send, fixture: SiteFixture): Promise<number> {
  const K = fixture.kept;
  await send(`forceload add ${K.x0} ${K.z0} ${K.x1} ${K.z1}`);
  // Every chunk loaded before the first fill: on a server that had never generated the place, a fill
  // right after the forceload waited on the main thread for the generation, and the watchdog stopped
  // the server (5m2, server 1, revcast's box).
  const deadline = Date.now() + 120_000;
  for (let cx = Math.floor(K.x0 / 16); cx <= Math.floor(K.x1 / 16); cx++) {
    for (let cz = Math.floor(K.z0 / 16); cz <= Math.floor(K.z1 / 16); cz++) {
      for (;;) {
        const out = await send(`execute if loaded ${cx * 16} ${K.y0} ${cz * 16}`).catch(() => "");
        if (/passed/i.test(out)) break;
        if (Date.now() > deadline) throw new Error(`the site's chunk at ${cx * 16} ${cz * 16} did not load in 120 s`);
        await sleep(500);
      }
    }
  }
  // The commonest solid state first, everywhere (deepslate deep down): then only the rest is set.
  const count = new Map<number, number>();
  for (const [, , runs] of fixture.rows) for (const [, length, i] of runs) count.set(i, (count.get(i) ?? 0) + length);
  const base = fixture.palette[[...count.entries()].filter(([i]) => !/air|lava|water/.test(fixture.palette[i])).sort((a, b) => b[1] - a[1])[0][0]];
  let commands = 0;
  for (let x = K.x0; x <= K.x1; x += 1) {
    await loaded(send, `fill ${x} ${K.y0} ${K.z0} ${x} ${K.y1} ${K.z1} ${base}`);
    commands++;
  }
  const liquids: string[] = [];
  for (const [y, z, runs] of fixture.rows) {
    for (const [dx, length, i] of runs) {
      const state = fixture.palette[i];
      if (state === base) continue;
      const x = K.x0 + dx;
      const cmd = length === 1 ? `setblock ${x} ${y} ${z} ${state}` : `fill ${x} ${y} ${z} ${x + length - 1} ${y} ${z} ${state}`;
      if (/minecraft:(lava|water)/.test(state)) liquids.push(cmd);
      else {
        await send(cmd);
        commands++;
      }
      if (commands % 500 === 0) await new Promise((r) => setImmediate(r));
    }
  }
  for (const cmd of liquids) {
    await send(cmd);
    commands++;
  }
  return commands;
}

/**
 * 10x: puts back only the cells of the fixture's box the world holds otherwise (`seen`: the block a client sees there,
 * null unloaded), as the fixture has them: blocks bottom up, then the lava the fixture has not taken out (top down); the
 * running lava the fixture has and the world has not is left to run in (a block in its cell taken out). For a box that
 * lava falls run into from over its top: laySite's first fill of the whole box puts a floor under them, they spread over
 * its top, and the sheet they make there keeps itself when the box is opened again (the game's flowing fluid: a flowing cell is fed
 * by the cell beside it), outside the box (10x on server 1: 231 cells of lava over z10n-s1's forest). Rounds until
 * nothing is left to set (at most `rounds`, `settleMs` between them); the cells set in each round.
 */
export async function patchSite(send: Send, fixture: SiteFixture, seen: (p: Vec3) => { name: string } | null, rounds = 3, settleMs = 2500): Promise<number[]> {
  const name = (state: string): string => state.replace(/^minecraft:/, "").replace(/\[.*$/, "");
  const cells = siteCells(fixture).sort((a, b) => a.p.y - b.p.y);
  const set: number[] = [];
  for (let round = 0; round < rounds; round++) {
    let n = 0;
    const lavaOut: Array<{ p: Vec3; state: string }> = [];
    for (const { p, state } of cells) {
      const b = seen(p);
      if (!b || b.name === name(state)) continue;
      if (name(state) === "lava") {
        // A block put into the lava's way (an escape's wall in a fall's column) goes: the lava runs in again.
        if (b.name !== "air" && b.name !== "cave_air") {
          await send(`setblock ${p.x} ${p.y} ${p.z} minecraft:air`);
          n++;
        }
        continue;
      }
      if (b.name === "lava" && name(state) === "air") {
        lavaOut.push({ p, state });
        continue;
      }
      await send(`setblock ${p.x} ${p.y} ${p.z} ${state}`);
      n++;
    }
    for (const { p, state } of lavaOut.reverse()) {
      await send(`setblock ${p.x} ${p.y} ${p.z} ${state}`);
      n++;
    }
    set.push(n);
    if (n === 0) break;
    await sleep(settleMs);
  }
  return set;
}

export async function unloadSite(send: Send, fixture: SiteFixture): Promise<void> {
  const K = fixture.kept;
  await send(`forceload remove ${K.x0} ${K.z0} ${K.x1} ${K.z1}`).catch(() => undefined);
}

/** The box's cells by name, for a check after a lay: the cells the world holds that the fixture does not. */
export function siteCells(fixture: SiteFixture): Array<{ p: Vec3; state: string }> {
  const out: Array<{ p: Vec3; state: string }> = [];
  for (const [y, z, runs] of fixture.rows) for (const [dx, length, i] of runs) for (let k = 0; k < length; k++) out.push({ p: new Vec3(fixture.kept.x0 + dx + k, y, z), state: fixture.palette[i] });
  return out;
}

/**
 * The box as the client has it, every block with its state, as a fixture: what a server test lays back after it laid a site
 * over the test server's world (21g's drill; 22d). Throws when a block of the box is not loaded at the client.
 */
export function readClientBox(bot: Bot, K: SiteFixture["kept"], name: string, from = "the test server's world as the client saw it before the lay"): SiteFixture {
  const palette: string[] = [];
  const index = new Map<string, number>();
  const rows: SiteFixture["rows"] = [];
  for (let y = K.y0; y <= K.y1; y++) {
    for (let z = K.z0; z <= K.z1; z++) {
      const runs: Array<[number, number, number]> = [];
      let last = -1;
      for (let x = K.x0; x <= K.x1; x++) {
        const b = bot.blockAt(new Vec3(x, y, z));
        if (!b) throw new Error(`(${x}, ${y}, ${z}) not loaded at the client`);
        const props = Object.entries(b.getProperties() as Record<string, unknown>).map(([k, v]) => `${k}=${String(v)}`).sort();
        const state = `minecraft:${b.name}${props.length ? `[${props.join(",")}]` : ""}`;
        let i = index.get(state);
        if (i === undefined) {
          i = palette.length;
          palette.push(state);
          index.set(state, i);
        }
        if (i === last) runs[runs.length - 1][1]++;
        else runs.push([x - K.x0, 1, i]);
        last = i;
      }
      rows.push([y, z, runs]);
    }
  }
  return { name, dim: "the_end", kept: { ...K }, from, palette, rows };
}
