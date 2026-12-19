// The fortress arena's per-life summary (5u): `npm run arena:lives -- <run dir>...` (an eval's output
// directory, runs/<time>_<scenario>_<agent>/) prints, per run, how it went, what the arena spawned
// and what the bot's blocks left, then one line per life: minutes, rods, how it ended, the lowest
// health and the time below 6, the hits by mob kind and by the shield, the flights and retreats
// (the reactions by name), the walls (break_off, blocks placed), the heals and meals, and the
// nether bricks dug. A drill adds whether the bot fled, the way it took, and what held it. With
// --json the same as JSON. Reads the trace only (arena_life, hurt, reaction_start, chat, ...).
import fs from "node:fs";
import path from "node:path";

type Row = { t: number; type: string; [k: string]: unknown };

interface Hurt {
  t: number;
  damage: string | number;
  cause: { name?: string } | null;
  direct: { name?: string } | null;
  health: [number, number];
  shield: string;
  burning: boolean;
  reaction: string | null;
}

export interface LifeSummary {
  life: number;
  minutes: [number, number];
  rodsMost: number;
  rodsAtEnd: number;
  ended: string;
  minHealth: number;
  belowSixSeconds: number;
  /** byShield: a mob's blows and shots only, by the shield then (up, down, none). */
  hits: { count: number; damage: number; byKind: Record<string, { n: number; damage: number }>; byShield: Record<string, number>; burning: number };
  reactions: Record<string, number>;
  flights: number;
  retreats: number;
  breakOffs: number;
  placed: Record<string, number>;
  meals: number;
  healed: number;
  netherBricksDug: number;
  dug: Record<string, number>;
  drill?: DrillSummary;
}

export interface DrillSummary {
  name: string;
  expected: string;
  fled: boolean;
  way: string;
  furthest: number;
  hitsInDrill: number;
  firstReactions: string[];
  /** The longest the bot stood (moved under 0.3 in half a second) with a hostile within 4. */
  heldSeconds: number;
  heldBy: string[];
}

export interface RunSummary {
  dir: string;
  file: string;
  scenario: string;
  outcome: string;
  seconds: number;
  deaths: number;
  usage: unknown;
  reset: unknown;
  spawned: unknown;
  left: unknown;
  lives: LifeSummary[];
}

const r1 = (v: number): number => Math.round(v * 10) / 10;

function readRows(file: string): Row[] {
  return fs
    .readFileSync(file, "utf8")
    .split("\n")
    .filter((l) => l.trim())
    .map((l) => JSON.parse(l) as Row);
}

/** The kind of a hit: the mob that caused it, else the one that dealt it, else the damage type (lava, fire, a fall). */
export function hitKind(h: Pick<Hurt, "cause" | "direct" | "damage">): string {
  return h.cause?.name ?? h.direct?.name ?? String(h.damage);
}

const FLIGHT = /flee/;
const RETREAT = /take_cover|retreat|climb_away|out_of_dragon_reach/;

export function summarizeRun(file: string): RunSummary {
  const rows = readRows(file);
  const end = rows.find((r) => r.type === "run_end") as Row | undefined;
  const begin = rows.find((r) => r.type === "arena_begin");
  const beginT = begin?.t ?? 0;
  const lives = rows.filter((r) => r.type === "arena_life") as unknown as Array<Row & import("./meter").LifeRecord>;
  // A hurt whose health rose is the respawn's (the dead body's last packet, then 20): no hit.
  const hurts = (rows.filter((r) => r.type === "hurt") as unknown as Hurt[]).filter((h) => !(Array.isArray(h.health) && h.health[1] > h.health[0]));
  const reactions = rows.filter((r) => r.type === "reaction_start") as Array<Row & { name: string; why?: string }>;
  const chats = rows.filter((r) => r.type === "chat") as Array<Row & { message: string }>;
  const deaths = rows.filter((r) => r.type === "death");
  const drill = rows.find((r) => r.type === "arena_drill") as (Row & { name: string; expected: string; bot: number[]; mobs: Array<{ kind: string; at: number[] }> }) | undefined;
  const out: LifeSummary[] = [];
  for (const life of lives) {
    const lo = beginT + life.from * 1000;
    const hi = beginT + life.to * 1000 + 500;
    const h = hurts.filter((x) => x.t >= lo && x.t <= hi);
    const byKind: Record<string, { n: number; damage: number }> = {};
    const byShield: Record<string, number> = {};
    for (const x of h) {
      const k = hitKind(x);
      byKind[k] ??= { n: 0, damage: 0 };
      byKind[k].n++;
      byKind[k].damage = r1(byKind[k].damage + Math.max(0, x.health[0] - x.health[1]));
      // The shield counts for a mob's blow or shot only (a fire tick, lava or a fall it cannot stop).
      if (x.cause?.name || x.direct?.name) byShield[x.shield] = (byShield[x.shield] ?? 0) + 1;
    }
    const re = reactions.filter((x) => x.t >= lo && x.t <= hi);
    const byName: Record<string, number> = {};
    for (const x of re) byName[x.name] = (byName[x.name] ?? 0) + 1;
    let ended = "the run's end";
    if (life.end === "death") {
      const death = deaths.find((d) => Math.abs(d.t - hi) < 3000) ?? { t: hi };
      const said = chats.find((c) => Math.abs(c.t - death.t) < 2500 && /was |died|burned|fell|tried to swim|blew up|withered|drowned|went up|hit the ground|doomed/.test(c.message));
      ended = said ? said.message.replace(/^\S+ /, "") : "died";
    }
    const summary: LifeSummary = {
      life: life.life,
      minutes: [r1(life.from / 60), r1(life.to / 60)],
      rodsMost: life.rodsMost,
      rodsAtEnd: life.rodsAtEnd,
      ended,
      minHealth: life.minHealth,
      belowSixSeconds: life.belowSixSeconds,
      hits: { count: h.length, damage: r1(h.reduce((n, x) => n + Math.max(0, x.health[0] - x.health[1]), 0)), byKind, byShield, burning: h.filter((x) => x.burning).length },
      reactions: byName,
      flights: re.filter((x) => FLIGHT.test(x.name)).length,
      retreats: re.filter((x) => RETREAT.test(x.name)).length,
      breakOffs: byName.break_off ?? 0,
      placed: life.placed,
      meals: life.meals,
      healed: life.healed,
      netherBricksDug: life.fortressDug,
      dug: life.dug
    };
    if (drill && life.life === 1 && life.path) summary.drill = drillOf(drill, life.path, h, re, beginT);
    out.push(summary);
  }
  const result = (end ?? {}) as Row & { scenario?: string; outcome?: string; seconds?: number; deaths?: number; usage?: unknown };
  return {
    dir: path.dirname(file),
    file: path.basename(file),
    scenario: result.scenario ?? String(rows.find((r) => r.type === "run_start")?.scenario ?? "?"),
    outcome: result.outcome ?? "running",
    seconds: result.seconds ?? 0,
    deaths: result.deaths ?? deaths.length,
    usage: result.usage ?? null,
    reset: rows.find((r) => r.type === "arena_reset") ?? null,
    spawned: (rows.find((r) => r.type === "arena_spawned") as Row | undefined)?.spawned ?? null,
    left: rows.find((r) => r.type === "arena_left") ?? null,
    lives: out
  };
}

/** A drill's first life: fled or not, the way taken against where the mobs stood, what held the bot. */
export function drillOf(
  drill: { name: string; expected: string; bot: number[]; mobs: Array<{ kind: string; at: number[] }> },
  pathRows: Array<[number, number, number, number, number, number | null, string | null]>,
  hurts: Hurt[],
  reactions: Array<{ t: number; name: string }>,
  beginT: number
): DrillSummary {
  const [sx, sy, sz] = drill.bot;
  const mobs = drill.mobs.map((m) => m.at);
  const cx = mobs.reduce((n, m) => n + m[0] + 0.5, 0) / Math.max(1, mobs.length);
  const cz = mobs.reduce((n, m) => n + m[2] + 0.5, 0) / Math.max(1, mobs.length);
  const toMobs = Math.hypot(cx - sx, cz - sz) || 1;
  const ux = (cx - sx) / toMobs;
  const uz = (cz - sz) / toMobs;
  // The first 60 s: the drill's situation.
  const early = pathRows.filter((p) => p[0] <= 60);
  let furthest = 0;
  let beyond = false;
  let back = false;
  for (const [, x, y, z] of early) {
    furthest = Math.max(furthest, Math.hypot(x - sx, y - sy, z - sz));
    const along = (x - sx) * ux + (z - sz) * uz;
    if (along > toMobs + 2) beyond = true;
    if (along < -3) back = true;
  }
  let held = 0;
  let run = 0;
  let longest = 0;
  let heldAt = 0;
  for (let i = 1; i < pathRows.length; i++) {
    const [t, x, y, z, , near] = pathRows[i];
    const [, px, py, pz] = pathRows[i - 1];
    const still = Math.hypot(x - px, y - py, z - pz) < 0.3;
    if (still && near !== null && near <= 4) {
      run += pathRows[i][0] - pathRows[i - 1][0];
      if (run > longest) {
        longest = run;
        heldAt = t;
      }
    } else run = 0;
  }
  held = r1(longest);
  const atT = (s: number): number => beginT + s * 1000;
  const heldBy = held > 0 ? reactions.filter((r) => r.t >= atT(heldAt - held) - 1000 && r.t <= atT(heldAt)).map((r) => r.name) : [];
  const fledByReflex = reactions.some((r) => FLIGHT.test(r.name) && r.t <= atT(60));
  const way = furthest < 3 ? "stayed" : beyond ? "through or past the mobs" : back ? "back, away from the mobs" : `aside (${r1(furthest)} off)`;
  return {
    name: drill.name,
    expected: drill.expected,
    fled: fledByReflex || furthest >= 6,
    way,
    furthest: r1(furthest),
    hitsInDrill: hurts.filter((h) => h.t <= atT(60)).length,
    firstReactions: reactions.slice(0, 8).map((r) => `${r1((r.t - beginT) / 1000)} ${r.name}`),
    heldSeconds: held,
    heldBy
  };
}

function fmtKinds(byKind: Record<string, { n: number; damage: number }>): string {
  const parts = Object.entries(byKind)
    .sort((a, b) => b[1].damage - a[1].damage)
    .map(([k, v]) => `${k} ${v.n} (${v.damage})`);
  return parts.join(", ") || "none";
}

function fmtCounts(c: Record<string, number>): string {
  return (
    Object.entries(c)
      .sort((a, b) => b[1] - a[1])
      .map(([k, v]) => `${k} ${v}`)
      .join(", ") || "none"
  );
}

export function renderRun(run: RunSummary): string {
  const u = run.usage as { llmCalls?: number; inputTokens?: number; cachedInputTokens?: number; outputTokens?: number } | null;
  const lines: string[] = [];
  lines.push(`== ${path.basename(run.dir)}/${run.file} ${run.scenario}: ${run.outcome} in ${r1(run.seconds / 60)} min, deaths ${run.deaths}${u ? `; calls ${u.llmCalls}, tokens in ${r1((u.inputTokens ?? 0) / 1e6)}M (cached ${r1((u.cachedInputTokens ?? 0) / 1e6)}M), out ${Math.round((u.outputTokens ?? 0) / 1e3)}k` : ""}`);
  const reset = run.reset as { ms?: number; ground?: string; scrubbed?: Record<string, number>; killed?: number } | null;
  if (reset) lines.push(`   ground ${reset.ground}, reset ${r1((reset.ms ?? 0) / 1000)} s (scrubbed ${fmtCounts(reset.scrubbed ?? {})}; ${reset.killed ?? 0} entities removed)`);
  if (run.spawned) lines.push(`   spawned ${Object.entries(run.spawned as Record<string, Record<string, number>>).map(([s, k]) => `${s}: ${fmtCounts(k)}`).join("; ")}`);
  const left = run.left as { cobblestone?: number; nearSpawners?: number[] } | null;
  if (left) lines.push(`   cobblestone left: ${left.cobblestone} in the box (within 16 of the spawners: ${(left.nearSpawners ?? []).join(", ")})`);
  for (const l of run.lives) {
    lines.push(`   life ${l.life}: ${l.minutes[0]} to ${l.minutes[1]} min, rods most ${l.rodsMost} (at its end ${l.rodsAtEnd}); ${l.ended}`);
    lines.push(`      health lowest ${l.minHealth}, below 6 for ${l.belowSixSeconds} s; hits ${l.hits.count} (${l.hits.damage} lost; burning ${l.hits.burning}): ${fmtKinds(l.hits.byKind)}; a mob's hits by the shield ${fmtCounts(l.hits.byShield)}`);
    lines.push(`      flights ${l.flights}, retreats ${l.retreats}, break_off ${l.breakOffs}; reactions ${fmtCounts(l.reactions)}`);
    lines.push(`      placed ${fmtCounts(l.placed)}; meals ${l.meals}, healed ${l.healed}; nether bricks dug ${l.netherBricksDug} (all dug: ${fmtCounts(l.dug)})`);
    if (l.drill) {
      const d = l.drill;
      lines.push(`      drill ${d.name}: fled ${d.fled ? "yes" : "no"}, the way ${d.way} (furthest ${d.furthest}); hits in its first 60 s ${d.hitsInDrill}; held longest ${d.heldSeconds} s with a hostile within 4${d.heldBy.length ? ` (by ${d.heldBy.join(", ")})` : ""}`);
      lines.push(`      first reactions: ${d.firstReactions.join(", ") || "none"}`);
      lines.push(`      expected: ${d.expected}`);
    }
  }
  return lines.join("\n");
}

/** The traces of a run directory, or a trace file itself. */
export function traceFiles(dir: string): string[] {
  if (fs.statSync(dir).isFile()) return [dir];
  return fs
    .readdirSync(dir)
    .filter((f) => /^run-\d+\.jsonl$/.test(f))
    .sort()
    .map((f) => path.join(dir, f));
}

function main(): void {
  const args = process.argv.slice(2);
  const json = args.includes("--json");
  const dirs = args.filter((a) => a !== "--json");
  if (dirs.length === 0) {
    console.error("usage: npm run arena:lives -- [--json] <run dir>...");
    process.exit(2);
  }
  const runs = dirs.flatMap((d) => traceFiles(d).map(summarizeRun));
  console.log(json ? JSON.stringify(runs, null, 2) : runs.map(renderRun).join("\n"));
}

if (require.main === module) main();
