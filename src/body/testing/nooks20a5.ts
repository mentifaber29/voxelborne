// Round 20a5 (docs/phases/20a5.md): a watch of 19c's dig-in nooks (reflexes.ts digIntoWall) for the server tests that reach its
// callers (caveDigIn19c.itest.ts, flightWay20a.itest.ts, caveShooters20a3.itest.ts). Each nook the bot got into (the dig-in's
// "walls" line "in a nook at (x, y, z)"): which caller's dig-in it was (the head of its words, named by the dig-in's plan line,
// "...; for: <head>", else found before that nook in the reaction's words: 19c's held flight, the group read's flight, the plain
// flee's on the way, 20a's after a flight, 20a's after the cut, the flight from shooters'), how far off the nook cell's middle the bot stood at the step in and when bunker planned its walls (its plan line,
// in which cell), the sneak to the middle (caveFlight.ts nookMiddle's line), the walls' end (walled in or the sides left open and
// the clicks refused), the mouth left open (the nook's cell not shut on its four sides at the feet and the head when the
// reaction ended, the bot alive), and the hurts while the bot was in the nook's cell, before and after its walls' end.
import type { Bot } from "mineflayer";
import { Vec3 } from "vec3";
import { offCellMiddle } from "../caveFlight";

/** The callers of 19c's dig-in by the head of their words (reflexes.ts digIntoWall's `headWords`), the most particular first. */
const CALLERS: ReadonlyArray<[string, RegExp]> = [
  ["shootersEnd", /a dead end, the shooters between the bot and the way out, below ground: at its far end, not back past them/g],
  ["shooters", /hit \d+ times on the flight from shooters, a mob that strikes at hand, below ground(, the flight on got nowhere)?/g],
  ["group", /hit \d+ times on the group's flight, a mob that strikes at hand, below ground/g],
  ["flee", /hit \d+ times on the way with a mob that strikes at hand, below ground/g],
  ["after", /(the flight got [\d.]+ blocks|hurt \d+ times in \d+ s) with a mob that strikes still near, below ground/g],
  ["cut", /the flight after the cut got nowhere, below ground/g],
  ["held", /no way out of the cave but through it and hurt \d+ times in \d+ s/g]
];

export interface NookSeen {
  /** Seconds from the watch's start to the "in a nook" line. */
  at: number;
  stand: { x: number; y: number; z: number };
  /** The reaction it came in, and the caller by its words (null till the reaction ended). */
  reaction: string;
  caller: string | null;
  /** Off the nook cell's middle (the larger across) at the step in, and at bunker's plan line (its cell). */
  inOff: number;
  planOff: number | null;
  planCell: string | null;
  /** caveFlight.ts nookMiddle's line ("... 0.20 off it, then 0.02"), the fix's sneak. */
  sneak: string | null;
  /** bunker's end line ("walled in where it stood (2 blocks placed)" or "walls on 3 of 4 sides ...; refused ..."). */
  walls: string | null;
  /** The walls' end shut the nook's cell (bunker said "walled in" with the plan in the nook's cell). */
  shut: boolean;
  /** At the reaction's end, the bot alive: the nook's cell's four sides solid at the feet and the head. */
  sealedAtEnd: boolean | null;
  /** The mouth left open: alive at the reaction's end, the nook's cell not sealed. */
  open: boolean | null;
  /** The hurts in the nook's cell before the walls' end line and after it (to the reaction's end); died in it. */
  hurtsBefore: number;
  hurtsAfter: number;
  died: boolean;
}

export interface NookWatch {
  nooks: NookSeen[];
  stop(): void;
}

const r2 = (n: number): number => Math.round(n * 100) / 100;

/** The watch from now: `body` the arena's body (its addEvent carries a reaction's whole words). */
export function watchNooks(bot: Bot, body: unknown): NookWatch {
  const t0 = Date.now();
  const nooks: NookSeen[] = [];
  let reaction = "";
  /** The nook the bot is in now (its walls not ended or the reaction not ended). */
  let open: NookSeen | null = null;
  /** The caller the last dig-in's plan line named (reflexes.ts digIntoWall: "...; for: <head>"). */
  let planFor: string | null = null;
  const callerOf = (text: string, before = Infinity): string | null => {
    let best: { at: number; name: string } | null = null;
    for (const [caller, re] of CALLERS) {
      re.lastIndex = 0;
      for (let m = re.exec(text); m; m = re.exec(text)) {
        if (m.index < before && (!best || m.index > best.at)) best = { at: m.index, name: caller };
      }
    }
    return best?.name ?? null;
  };
  const inCell = (n: NookSeen): boolean => {
    if (!bot.entity) return false;
    const p = bot.entity.position;
    return Math.floor(p.x) === n.stand.x && Math.floor(p.z) === n.stand.z && Math.floor(p.y + 0.2) === n.stand.y;
  };
  const sealed = (n: NookSeen): boolean => {
    const solid = (x: number, y: number, z: number): boolean => bot.blockAt(new Vec3(x, y, z))?.boundingBox === "block";
    return [0, 1].every((dy) => [[1, 0], [-1, 0], [0, 1], [0, -1]].every(([dx, dz]) => solid(n.stand.x + dx, n.stand.y + dy, n.stand.z + dz)));
  };
  const onStart = (d: { name: string }): void => {
    reaction = d.name;
  };
  const onWalls = (line: string): void => {
    const l = String(line);
    if (/^dig in at [^:]*: plan: /.test(l)) planFor = callerOf(l.replace(/^.*; for: /, ""));
    const m = /in a nook at \((-?\d+), (-?\d+), (-?\d+)\)/.exec(l);
    if (m && /^dig in at /.test(l) && !/^dig in at [^:]*: plan: /.test(l)) {
      const stand = { x: Number(m[1]), y: Number(m[2]), z: Number(m[3]) };
      // The same nook said twice (digNook's words, then "(in at the second step)"): one.
      if (open && open.stand.x === stand.x && open.stand.y === stand.y && open.stand.z === stand.z) return;
      const n: NookSeen = { at: r2((Date.now() - t0) / 1000), stand, reaction, caller: planFor, inOff: bot.entity ? r2(offCellMiddle(bot.entity.position, stand)) : -1, planOff: null, planCell: null, sneak: null, walls: null, shut: false, sealedAtEnd: null, open: null, hurtsBefore: 0, hurtsAfter: 0, died: false };
      nooks.push(n);
      open = n;
      return;
    }
    if (!open) return;
    if (/to the nook's middle at a sneak before the walls/.test(l)) open.sneak = l.replace(/^dig in at [^:]*: /, "");
    // 22e3 (bunkerMiddle.ts): bunker's own sneak where its walk left the box over the cell's edge, after 20a4's if both.
    if (/^at \([^)]*\): to the middle at a sneak before the walls/.test(l)) open.sneak = `${open.sneak ? `${open.sneak}; ` : ""}bunker's ${l.replace(/^at \([^)]*\): /, "")}`;
    const plan = /^at \((-?\d+), (-?\d+), (-?\d+)\): plan: /.exec(l);
    if (plan && open.planCell === null) {
      open.planCell = `(${plan[1]}, ${plan[2]}, ${plan[3]})`;
      open.planOff = bot.entity ? r2(offCellMiddle(bot.entity.position, open.stand)) : null;
      return;
    }
    if (open.planCell !== null && open.walls === null && /^at \(-?\d+, -?\d+, -?\d+\): (walled in where it stood|walls on \d of 4 sides where it stood|no walls could go up)/.test(l)) {
      open.walls = l.replace(/^at \([^)]*\): /, "").slice(0, 300);
      open.shut = /walled in where it stood/.test(l) && open.planCell === `(${open.stand.x}, ${open.stand.y}, ${open.stand.z})`;
    }
  };
  // The reaction's whole words (the trace's reaction_end keeps 200 characters): the caller of each nook it made.
  const host = body as { addEvent(name: string, detail: string): void };
  const addEvent = host.addEvent;
  host.addEvent = function (name: string, detail: string): void {
    for (const n of nooks.filter((k) => k.caller === null)) {
      const i = detail.indexOf(`in a nook at (${n.stand.x}, ${n.stand.y}, ${n.stand.z})`);
      n.caller = callerOf(detail, i < 0 ? Infinity : i) ?? `?${name}`;
    }
    if (open) {
      if (bot.entity && bot.health > 0) {
        open.sealedAtEnd = sealed(open);
        open.open = !open.sealedAtEnd;
      }
      open = null;
    }
    addEvent.call(this, name, detail);
  };
  let lastHealth = bot.health;
  const onHealth = (): void => {
    if (open && bot.health < lastHealth - 0.01 && inCell(open)) {
      if (open.walls === null) open.hurtsBefore += 1;
      else open.hurtsAfter += 1;
      if (bot.health <= 0) open.died = true;
    }
    lastHealth = bot.health;
  };
  bot.on("reaction_start" as never, onStart as never);
  bot.on("walls" as never, onWalls as never);
  bot.on("health", onHealth);
  return {
    nooks,
    stop: () => {
      host.addEvent = addEvent;
      bot.removeListener("reaction_start" as never, onStart as never);
      bot.removeListener("walls" as never, onWalls as never);
      bot.removeListener("health", onHealth);
    }
  };
}
