// Round web1 on the server (docs/phases/web1.md): a cobweb is cut again (aim.ts webDigKnobs). Since dig1 every dig of one was given up on
// its first tick, its look said not to meet the web. In the sky arena, peaceful places of stone, an iron sword carried:
//   mine: a web 2 off at the eyes' height; the model's mc.mine of it.
//   walk: a tunnel one wide, a web at the feet and one at the head across it; mc.goTo through.
//   hang: the box in two webs, the reflexes on: cut_web.
// Arms (WEB1_ARMS, line,fix): line webDigKnobs.on off, dig1's. Asserted for the fix: every web cut, by the sword, on the server too.
// WEB1_CASES (mine,walk,hang), WEB1_REPS (1). Run with: npm run test:file -- src/body/web1.itest.ts
import assert from "node:assert/strict";
import { after, before, describe, test } from "node:test";
import { Vec3 } from "vec3";
import { webDigKnobs } from "./aim";
import { openArena, type Arena } from "./testing/arena";
import { arenaHelpers, eventually, sleep } from "./testing/helpers";

const ARMS = (process.env.WEB1_ARMS ?? "line,fix").split(",");
const CASES = (process.env.WEB1_CASES ?? "mine,walk,hang").split(",") as Array<"mine" | "walk" | "hang">;
const REPS = Number(process.env.WEB1_REPS ?? 1);

let arena: Arena;
const h = arenaHelpers(() => arena);
const at = (dx: number, dy: number, dz: number): Vec3 => {
  const p = arena.at(dx, dy, dz);
  return new Vec3(p.x, p.y, p.z);
};

before(async () => {
  arena = await openArena("Web1Bot");
});

after(async () => {
  webDigKnobs.on = true;
  arena?.body.reflexes.stop();
  await arena?.reset().catch(() => undefined);
  await arena?.close();
});

const WEBS: Record<(typeof CASES)[number], Array<[number, number, number]>> = {
  mine: [[2, 1, 0]],
  walk: [[3, 0, 0], [3, 1, 0]],
  hang: [[0, 0, 0], [0, 1, 0]]
};

async function run(name: (typeof CASES)[number], arm: string): Promise<{ cut: number; laid: number; held: string[]; seconds: number; what: string }> {
  const bot = arena.bot;
  webDigKnobs.on = arm !== "line";
  arena.body.reflexes.stop();
  await arena.body.reflexes.settled();
  await arena.reset();
  await h.give("iron_sword");
  await h.give("bread", 8);
  const webs = WEBS[name].map(([x, y, z]) => at(x, y, z));
  if (name === "walk") {
    // Stone round a tunnel along x, 0..6, open at its floor and 2 high.
    await h.fill(at(-1, 0, -1), at(7, 2, 1), "stone");
    await h.fill(at(0, 0, 0), at(6, 1, 0), "air");
  }
  for (const w of webs) await h.setBlock(w, "cobweb");
  await eventually(() => webs.every((w) => bot.blockAt(w)?.name === "cobweb"), "the webs", 8000);
  await sleep(500);
  const held: string[] = [];
  const onUpdate = (old: { name?: string } | null, now: { name?: string } | null): void => {
    if (old?.name === "cobweb" && now?.name !== "cobweb") held.push(bot.heldItem?.name ?? "the hand");
  };
  bot.on("blockUpdate", onUpdate as never);
  const cursor = arena.body.events.cursor();
  const t0 = Date.now();
  let what = "";
  try {
    if (name === "hang") {
      arena.body.reflexes.start();
      const gone = (): boolean => webs.every((w) => bot.blockAt(w)?.name !== "cobweb");
      while (!gone() && Date.now() - t0 < 12_000) await sleep(50);
    } else {
      const to = at(6, 0, 0);
      const code = name === "mine" ? `return await mc.mine({ x: ${webs[0].x}, y: ${webs[0].y}, z: ${webs[0].z} });` : `return await mc.goTo({ x: ${to.x + 0.5}, y: ${to.y}, z: ${to.z + 0.5} }, { range: 1, timeoutMs: 12000 });`;
      const r = await arena.body.runProgram(code, { timeoutMs: 25_000 });
      what = `${r.status}${r.error ? ` ${r.error.message.slice(0, 220)}` : ""}`;
    }
  } finally {
    bot.removeListener("blockUpdate", onUpdate as never);
  }
  const seconds = Math.round((Date.now() - t0) / 100) / 10;
  arena.body.reflexes.stop();
  await arena.body.reflexes.settled();
  await sleep(300);
  // The server's own word: a block the client alone made air would be a web still.
  let cut = 0;
  for (const w of webs) if (!/passed/i.test(await h.run(`execute if block ${w.x} ${w.y} ${w.z} minecraft:cobweb`))) cut++;
  return { cut, laid: webs.length, held, seconds, what: what || arena.body.events.since(cursor).flatMap((e) => (e.type === "reflex" ? [`${e.name}: ${e.detail}`.slice(0, 300)] : [])).join("; ") };
}

describe("web1: a cobweb is cut", { timeout: 15 * 60 * 1000 }, () => {
  for (const name of CASES) {
    for (let rep = 1; rep <= REPS; rep++) {
      for (const arm of ARMS) {
        test(`${name}, ${arm}, rep ${rep}`, { timeout: 90_000 }, async () => {
          const r = await run(name, arm);
          console.log(`WEB1 ${name} ${arm} ${rep}: ${r.cut} of ${r.laid} webs cut in ${r.seconds} s, held ${r.held.join(", ") || "-"}; ${r.what}`);
          if (arm === "line") return;
          assert.equal(r.cut, r.laid, `every web cut: ${r.what}`);
          assert.ok(r.held.every((i) => i === "iron_sword"), `by the sword: ${r.held.join(", ")}`);
        });
      }
    }
  }
});
