// Round 16d (docs/phases/16d.md): any server test file run as it is with the push stand's arm set first (fightEdge.ts
// pushStandKnobs), and each stand chosen by 10z's step out of the push (edge.ts stepOutOfThePush, its `push_stand` event)
// printed with both readings of it on the place as it is then:
//   PUSH16D=line PUSH16D_FILE=hoglinRim11d.itest npx tsx tools/coordinator/lockrun.ts 2 "16d hoglin" -- npx tsx --test
//   --test-concurrency=1 --test-force-exit src/body/pushStandArms16d.itest.ts
// PUSH16D "line": 11d's stand with a shield carried (by the blocked push alone); "fix": the round's (the open push's too first,
// 11d's where none is). PUSH16D_FILE: the file in src/body, its own env as it reads it. PUSH16D_LOG: a file the stand lines go
// to as well.
// One line a choice: `PUSHSTAND16D <arm> {...}` with the feet, the mobs, the reach, whether a shield was carried, the stand taken
// and its reading ("open": clear of the open push too; "blocked": 11d's, none clear of the open push within the reach), and the
// stands of both arms on the same place (`line`, `fix`), so a choice of either arm says whether the other arm's would differ.
// One line a test after it: `RIM16D <arm> {...}`: the seconds the bot stood at a deadly rim by 10z's reading of the nearest mob
// that strikes within 4.5 (fightEdge.ts blowsCarryOver, its OPEN blow by its kind from where it is, the feet on the ground: 14q's
// drill's `rimSeconds`, but up to 11d's COMING_DY above or below: a hoglin on the plateau over the slope), the blows that hurt
// from such a mob (a blocked one hurts nothing) and those at such a rim; the stands chosen in it and their readings.
import { EventEmitter } from "node:events";
import fs from "node:fs";
import { afterEach, beforeEach, test } from "node:test";
import { Vec3 } from "vec3";
import { COMING_DY } from "./edge";
import { blowsCarryOver, PUSH_MOBS_WITHIN, pushClearStandRead, pushStandKnobs } from "./fightEdge";

const arm = (process.env.PUSH16D ?? "fix").trim();
if (arm !== "line" && arm !== "fix") throw new Error(`PUSH16D=${arm}: line or fix`);
pushStandKnobs.open = arm === "fix";
console.log(`PUSH16D ${arm}: ${JSON.stringify(pushStandKnobs)}`);
const LOG = (process.env.PUSH16D_LOG ?? "").trim();

type P = { x: number; y: number; z: number; name?: string };
interface Choice {
  feet: P;
  mobs: P[];
  health: number;
  reach: number;
  blocked: boolean;
  cell: P | null;
  push: string | null;
}

const r2 = (n: number): number => Math.round(n * 100) / 100;

/** The kinds that strike at hand looked at for the rim's reading (mobsAtHand's of the drills). */
const STRIKERS = new Set(["hoglin", "zoglin", "wither_skeleton", "zombie", "husk", "drowned", "zombified_piglin", "piglin", "piglin_brute", "ravager", "vindicator"]);
type RimBot = {
  entity?: { id: number; position: Vec3; onGround: boolean };
  entities: Record<number, { name?: string; position?: Vec3; isValid?: boolean }>;
  blockAt(p: Vec3): { name: string; boundingBox: string } | null;
  usingHeldItem?: boolean;
  _client?: EventEmitter;
};
const rim = { ticks: 0, blows: 0, blowsAtRim: 0, blowsAtRimDown: 0, stands: 0, open: 0, fallback: 0, none: 0, differ: 0 };
let tracked: RimBot | null = null;
function atRim(bot: RimBot): boolean {
  const me = bot.entity?.position;
  if (!me) return false;
  const near = Object.values(bot.entities)
    .filter((e) => e !== (bot.entity as unknown) && STRIKERS.has(e.name ?? "") && e.position && e.isValid !== false && e.position.distanceTo(me) <= PUSH_MOBS_WITHIN && Math.abs(e.position.y - me.y) <= COMING_DY)
    .sort((a, b) => a.position!.distanceTo(me) - b.position!.distanceTo(me))[0];
  return !!near && blowsCarryOver((p) => bot.blockAt(p), me, [{ x: near.position!.x, y: near.position!.y, z: near.position!.z, name: near.name }], (bot as unknown as { health: number }).health, COMING_DY).length > 0;
}
function onDamage(p: { entityId: number; sourceCauseId?: number }): void {
  const bot = tracked;
  if (!bot?.entity || p.entityId !== bot.entity.id) return;
  const cause = bot.entities[(p.sourceCauseId ?? 0) - 1];
  if (!STRIKERS.has(cause?.name ?? "")) return;
  rim.blows += 1;
  if (atRim(bot)) {
    rim.blowsAtRim += 1;
    if (!bot.usingHeldItem) rim.blowsAtRimDown += 1;
  }
}
beforeEach(() => {
  Object.assign(rim, { ticks: 0, blows: 0, blowsAtRim: 0, blowsAtRimDown: 0, stands: 0, open: 0, fallback: 0, none: 0, differ: 0 });
});
afterEach((t) => {
  const text = `RIM16D ${arm} ${JSON.stringify({ test: t.name.slice(0, 60), rimSeconds: Math.round(rim.ticks * 5) / 100, ...rim })}`;
  console.log(text);
  if (LOG) fs.appendFileSync(LOG, `${text}\n`);
});
const cellOf = (c: Vec3 | null | undefined): string => (c ? `(${c.x},${c.y},${c.z})` : "none");
const emit = EventEmitter.prototype.emit;
EventEmitter.prototype.emit = function (this: EventEmitter, event: string | symbol, ...args: unknown[]): boolean {
  if (event === "physicsTick") {
    const bot = this as unknown as RimBot;
    if (bot.entity && typeof bot.blockAt === "function" && bot._client) {
      if (tracked !== bot) {
        tracked?._client?.removeListener("damage_event", onDamage as never);
        tracked = bot;
        bot._client.on("damage_event", onDamage as never);
      }
      try {
        if (bot.entity.onGround && atRim(bot)) rim.ticks += 1;
      } catch {
        // a reading's trouble: not counted
      }
    }
  }
  if (event === "push_stand") {
    try {
      const c = args[0] as Choice;
      const bot = this as unknown as { blockAt(p: Vec3): { name: string; boundingBox: string } | null };
      const lookup = (p: Vec3) => bot.blockAt(p);
      const line = pushClearStandRead(lookup, c.feet, c.mobs, c.health, c.reach, c.blocked, false);
      const fix = pushClearStandRead(lookup, c.feet, c.mobs, c.health, c.reach, c.blocked, true);
      const out = {
        t: Date.now(),
        feet: `(${r2(c.feet.x)},${r2(c.feet.y)},${r2(c.feet.z)})`,
        mobs: c.mobs.map((m) => `${m.name ?? "?"}@(${r2(m.x)},${r2(m.y)},${r2(m.z)})`).join(" "),
        health: r2(c.health),
        reach: c.reach,
        shield: c.blocked,
        took: c.cell ? `(${c.cell.x},${c.cell.y},${c.cell.z})` : "none",
        push: c.push,
        line: cellOf(line?.cell),
        fix: `${cellOf(fix?.cell)} ${fix?.push ?? ""}`.trim(),
        differ: cellOf(line?.cell) !== cellOf(fix?.cell)
      };
      rim.stands += 1;
      if (c.push === "open") rim.open += 1;
      else if (c.push === "blocked") rim.fallback += 1;
      else rim.none += 1;
      if (out.differ) rim.differ += 1;
      const text = `PUSHSTAND16D ${arm} ${JSON.stringify(out)}`;
      console.log(text);
      if (LOG) fs.appendFileSync(LOG, `${text}\n`);
    } catch (error) {
      console.log(`PUSHSTAND16D ${arm} unread: ${String(error).slice(0, 200)}`);
    }
  }
  return emit.call(this, event, ...args);
};

const file = (process.env.PUSH16D_FILE ?? "").trim().replace(/\.ts$/, "");
// old1 (docs/phases/old1.md): with no file named (a whole pass of the server tests, npm run test:shards or test:body) there is
// nothing to measure: a skipped test says so. The drills it wraps run as their own files in that pass, and its default arm is
// the knobs' own. A name that is no file of src/body is still an error. 19d2's wrapper comes here only with a file named.
if (file === "") test("16d's arms wrapper", { skip: "no PUSH16D_FILE named: an A/B wrapper, e.g. PUSH16D=line PUSH16D_FILE=hoglinRim11d.itest npm run test:file -- src/body/pushStandArms16d.itest.ts" }, () => undefined);
else {
  if (!/^[A-Za-z0-9]+\.itest$/.test(file)) throw new Error(`PUSH16D_FILE=${file}: a server test file of src/body (name.itest)`);
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  require(`./${file}`);
}
