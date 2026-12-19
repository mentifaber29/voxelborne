// Dumps a box of a pool server's world block by block, states included, as a fixture (5m2): the lava
// lakes where the r1 runs called mc.castPortal, read by a spectator bot, written as a palette and
// runs along x per (y, z), the format of bisect-fortress.json.gz. The seed is the same on every pool
// server, so a box no run has touched on that server is as the world generates it; a box read on the
// run's own server shows what the bot dug there.
// Under the server's lock:
//   tsx lockrun.ts <n> "dump" -- tsx src/body/testing/fixtures/dumpSite.ts <name> <dim> <x0> <y0> <z0> <x1> <y1> <z1> <out.json.gz> [note]
import fs from "node:fs";
import zlib from "node:zlib";
import mineflayer from "mineflayer";
import { Vec3 } from "vec3";
import { loadEvalConfig } from "../../../eval/config";
import { RconClient } from "../../../server/rcon";

export interface SiteFixture {
  name: string;
  dim: string;
  kept: { x0: number; x1: number; y0: number; y1: number; z0: number; z1: number };
  /** Where and when it was read. */
  from: string;
  palette: string[];
  /** [y, z, runs along x: [x from kept.x0, length, palette index]]. */
  rows: Array<[number, number, Array<[number, number, number]>]>;
}

const sleep = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));

async function main(): Promise<void> {
  const [name, dim, ...rest] = process.argv.slice(2);
  const [x0, y0, z0, x1, y1, z1] = rest.slice(0, 6).map(Number);
  const out = rest[6];
  const note = rest[7] ?? "";
  if (!out || [x0, y0, z0, x1, y1, z1].some((n) => !Number.isFinite(n))) throw new Error("usage: dumpSite.ts <name> <dim> <x0> <y0> <z0> <x1> <y1> <z1> <out.json.gz> [note]");
  const config = loadEvalConfig();
  const rcon = await RconClient.connect({ host: config.rconHost, port: config.rconPort, password: config.rconPassword, timeoutMs: 60000 });
  const bot = mineflayer.createBot({ host: config.mcHost, port: config.mcPort, username: "SiteDumpBot", auth: "offline", ...(config.mcVersion !== "auto" ? { version: config.mcVersion } : {}) });
  bot.on("error", () => undefined);
  await new Promise<void>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error("the dump bot did not spawn within 30 s")), 30000);
    bot.once("spawn", () => {
      clearTimeout(timer);
      resolve();
    });
  });
  const cx = Math.floor((x0 + x1) / 2);
  const cz = Math.floor((z0 + z1) / 2);
  try {
    await rcon.send("gamemode spectator SiteDumpBot");
    await rcon.send(`execute in minecraft:${dim} run tp SiteDumpBot ${cx + 0.5} ${Math.floor((y0 + y1) / 2)} ${cz + 0.5}`);
    const corners = [new Vec3(x0, y0, z0), new Vec3(x1, y0, z0), new Vec3(x0, y0, z1), new Vec3(x1, y0, z1)];
    const deadline = Date.now() + 60000;
    while (Date.now() < deadline && (Math.abs(bot.entity.position.x - cx) > 2 || corners.some((c) => !bot.blockAt(c)))) await sleep(500);
    await sleep(3000);
    if (corners.some((c) => !bot.blockAt(c))) throw new Error("the box did not load at the client");
    const palette: string[] = [];
    const index = new Map<string, number>();
    const rows: SiteFixture["rows"] = [];
    let blocks = 0;
    for (let y = y0; y <= y1; y++) {
      for (let z = z0; z <= z1; z++) {
        const runs: Array<[number, number, number]> = [];
        let last = -1;
        for (let x = x0; x <= x1; x++) {
          const b = bot.blockAt(new Vec3(x, y, z));
          if (!b) throw new Error(`unloaded at ${x},${y},${z}`);
          const props = Object.entries((b.getProperties?.() ?? {}) as Record<string, unknown>)
            .map(([k, v]) => `${k}=${String(v)}`)
            .sort();
          const state = `minecraft:${b.name}${props.length ? `[${props.join(",")}]` : ""}`;
          let i = index.get(state);
          if (i === undefined) {
            i = palette.length;
            palette.push(state);
            index.set(state, i);
          }
          if (i === last) runs[runs.length - 1][1]++;
          else runs.push([x - x0, 1, i]);
          last = i;
          blocks++;
        }
        rows.push([y, z, runs]);
      }
      // A box of 100k cells reads in under a second; the event loop gets a turn between layers anyway.
      await new Promise((r) => setImmediate(r));
    }
    const data: SiteFixture = { name, dim, kept: { x0, x1, y0, y1, z0, z1 }, from: `server ${config.server ?? "?"}, ${new Date().toISOString().slice(0, 16)}${note ? `, ${note}` : ""}`, palette, rows };
    fs.writeFileSync(out, zlib.gzipSync(JSON.stringify(data)));
    console.log(`${name}: ${blocks} blocks, ${palette.length} states, ${rows.reduce((n, r) => n + r[2].length, 0)} runs, ${fs.statSync(out).size} bytes`);
  } finally {
    await rcon.send("gamemode survival SiteDumpBot").catch(() => undefined);
    await rcon.send("execute in minecraft:overworld run tp SiteDumpBot 8200.5 200 8200.5").catch(() => undefined);
    await sleep(1000);
    bot.quit();
    rcon.close();
    await sleep(500);
  }
}

main().then(
  () => process.exit(0),
  (e: unknown) => {
    console.error(String(e instanceof Error ? e.stack : e));
    process.exit(1);
  }
);
