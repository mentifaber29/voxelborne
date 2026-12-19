// Round 8b: what the server and a watching player see of the bot's look at each of its actions (lookAudit8b.itest.ts).
//
// LookRecorder hooks the bot's packets where they leave the client: the play serializer's write, under every wrapper
// of `_client.write` (gaze.ts's guard, cosmetics.ts's presenter, which writes its own look packets straight to the one
// under it). For every action packet (a place, a dig's start, stop and finish, a use, a swing, a hit) it keeps the
// rotation and the eyes the server has when it reads the packet (the last movement packet's), and checks at once,
// against the world as the client has it then:
// - a ray from the eyes along that rotation meets the clicked block first, on the clicked face for a place (a hit:
//   the entity's box first, within 3), within the player's reach (block_interaction_range, 4.5 in 1.21);
// - since when the server has had a rotation that meets it (held ticks; 0: put out in the action's own tick, before
//   it; -1: it does not meet it), and when not, how many ticks after the action one that does went out (0: in the same
//   tick after the action, as a real client's click in a tick it turned in; null: none within 40 ticks);
// - how fast the look turned into the action: the largest turn of one tick over the 10 ticks before it.
// LookWatcher is the second player: what the server tells it of the bot's head (entity_look, entity_move_look,
// entity_head_rotation, sync_entity_position), as the owner watching sees it, and when it sees each block appear, a
// dig begin and a block go. auditWatcher then says for each action whether the head it was told of pointed at the
// target when the result reached it, and for how many ticks around that.
import type { Bot } from "mineflayer";
import { Vec3 } from "vec3";

/** A rotation as the packets carry it: degrees, yaw 0 south and unwrapped, pitch positive down. */
export interface Rot {
  yaw: number;
  pitch: number;
}

const DEG = Math.PI / 180;
const EYE = 1.62;
const SNEAK_EYE = 1.27;
const ENTITY_REACH = 3;
/** The watcher's check allows this much (degrees) round the head it is told of (auditWatcher). */
const WATCH_SLACK = 1.5;

export function wrapDeg(d: number): number {
  let r = d % 360;
  if (r > 180) r -= 360;
  if (r <= -180) r += 360;
  return r;
}

/** The game's view vector of a rotation (Vec3.directionFromRotation). */
export function viewVector(r: Rot): Vec3 {
  const yaw = r.yaw * DEG;
  const pitch = r.pitch * DEG;
  return new Vec3(-Math.sin(yaw) * Math.cos(pitch), -Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch));
}

/** The angle between two rotations' view vectors, in degrees. */
export function turnDeg(a: Rot, b: Rot): number {
  const d = viewVector(a).dot(viewVector(b));
  return Math.acos(Math.max(-1, Math.min(1, d))) / DEG;
}

/** Where a ray enters a box (slab test): the distance and the face it enters by (the protocol's numbers), or null. */
export function rayBox(from: Vec3, dir: Vec3, min: Vec3, max: Vec3, range = 8): { t: number; face: number } | null {
  let tIn = -Infinity;
  let tOut = Infinity;
  let face = -1;
  const axes: Array<["x" | "y" | "z", number, number]> = [["x", 4, 5], ["y", 0, 1], ["z", 2, 3]];
  for (const [a, low, high] of axes) {
    const o = from[a];
    const d = dir[a];
    if (Math.abs(d) < 1e-12) {
      if (o < min[a] || o > max[a]) return null;
      continue;
    }
    let t1 = (min[a] - o) / d;
    let t2 = (max[a] - o) / d;
    // Moving up the axis it enters by the low face (west, bottom, north).
    const enter = d > 0 ? low : high;
    if (t1 > t2) [t1, t2] = [t2, t1];
    if (t1 > tIn) {
      tIn = t1;
      face = enter;
    }
    tOut = Math.min(tOut, t2);
  }
  if (tIn > tOut || tOut < 0 || tIn > range) return null;
  return { t: Math.max(0, tIn), face };
}

export type Target = { kind: "block"; pos: Vec3; face: number | null } | { kind: "entity"; id: number } | null;

export interface Entry {
  i: number;
  tick: number;
  t: number;
  rot: Rot;
  eyes: Vec3;
}

export interface AuditRow {
  case: string;
  n: number;
  /** place, dig-start, dig-stop, dig-finish, use, swing, hit, use-entity. */
  kind: string;
  t: number;
  tick: number;
  /** "x,y,z" relative to the arena's origin when given, the face as the packet's number. */
  target: string;
  face: number | null;
  held: string;
  rot: Rot;
  sneak: boolean;
  /** What the ray from the eyes meets first along the server's rotation. */
  hit: string;
  dist: number | null;
  onTarget: boolean | null;
  inReach: boolean | null;
  heldTicks: number | null;
  lateTicks: number | null;
  cursorErr: number | null;
  turnLastTick: number;
  maxTurn10: number;
  turn10: number;
  /** 8l: a place's cell ("x,y,z" relative), and whether a dig is of the block the server has the feet on. */
  dest?: string;
  standsOn?: boolean;
  /** 8l: for a dig, who called bot.dig for that block last (the pathfinder, or the body's file and line). */
  caller?: string;
  /** Filled by auditWatcher. */
  watcher?: { seen: boolean; ticks: number; pitch: number; headYaw: number; lagMs: number; event: string } | null;
  /** Kept for the analysis, not written out. */
  entryIndex?: number;
  targetObj?: Target;
}

const MOVEMENT = new Set(["position", "position_look", "look"]);
const FACES = [new Vec3(0, -1, 0), new Vec3(0, 1, 0), new Vec3(0, 0, -1), new Vec3(0, 0, 1), new Vec3(-1, 0, 0), new Vec3(1, 0, 0)];

export class LookRecorder {
  label = "";
  recording = false;
  tick = 0;
  pos: Vec3 | null = null;
  rot: Rot | null = null;
  sneak = false;
  entries: Entry[] = [];
  rows: AuditRow[] = [];
  errors: string[] = [];
  /** 8l: every bot.dig call, with its block and its caller. */
  digCalls: Array<{ t: number; pos: Vec3; caller: string }> = [];
  private origin: Vec3;
  private onTick = (): void => {
    this.tick += 1;
  };

  constructor(
    private readonly bot: Bot,
    origin: { x: number; y: number; z: number }
  ) {
    this.origin = new Vec3(origin.x, origin.y, origin.z);
    (bot as unknown as { prependListener(e: string, f: () => void): void }).prependListener("physicsTick", this.onTick);
    this.hook();
    (bot._client as unknown as { on(e: string, f: () => void): void }).on("state", () => setImmediate(() => this.hook()));
    // 8l: who digs (over every hook of the body's: the call as its caller made it).
    const raw = bot as unknown as { dig: (block: { position?: Vec3 } | null, ...rest: unknown[]) => Promise<void> };
    const dig = raw.dig.bind(bot);
    raw.dig = (block, ...rest) => {
      if (block?.position) {
        this.digCalls.push({ t: performance.now(), pos: block.position.clone(), caller: callerOf(new Error().stack ?? "") });
        if (this.digCalls.length > 500) this.digCalls.splice(0, 100);
      }
      return dig(block, ...rest);
    };
  }

  private hook(): void {
    const ser = (this.bot._client as unknown as { serializer?: { write: (...a: unknown[]) => boolean; __lookAudit?: boolean } }).serializer;
    if (!ser || ser.__lookAudit) return;
    const write = ser.write.bind(ser);
    ser.write = (...args: unknown[]): boolean => {
      const chunk = args[0] as { name?: string; params?: Record<string, unknown> } | undefined;
      try {
        if (chunk?.name) this.onWrite(chunk.name, chunk.params ?? {});
      } catch (error) {
        if (this.errors.length < 20) this.errors.push(error instanceof Error ? error.stack ?? error.message : String(error));
      }
      return write(...args);
    };
    ser.__lookAudit = true;
  }

  /** Whether the hook still sits on the serializer in use. */
  hooked(): boolean {
    return (this.bot._client as unknown as { serializer?: { __lookAudit?: boolean } }).serializer?.__lookAudit === true;
  }

  start(label: string): void {
    this.label = label;
    this.rows = [];
    this.recording = true;
  }

  stop(): AuditRow[] {
    this.recording = false;
    // The late looks: the first rotation after the action that meets the target's box (the world aside).
    for (const row of this.rows) {
      if (row.onTarget !== false || row.entryIndex === undefined || !row.targetObj || row.targetObj.kind !== "block") continue;
      const pos = row.targetObj.pos;
      row.lateTicks = null;
      for (const e of this.entries) {
        if (e.i <= row.entryIndex) continue;
        if (e.tick - row.tick > 40) break;
        const box = rayBox(e.eyes, viewVector(e.rot), pos, pos.offset(1, 1, 1), 6);
        if (box && (row.targetObj.face === null || box.face === row.targetObj.face)) {
          row.lateTicks = e.tick - row.tick;
          break;
        }
      }
    }
    return this.rows;
  }

  private eyes(): Vec3 {
    const p = this.pos ?? this.bot.entity.position;
    return p.offset(0, this.sneak ? SNEAK_EYE : EYE, 0);
  }

  private reach(): number {
    const attrs = (this.bot.entity as unknown as { attributes?: Record<string, { value?: number }> }).attributes ?? {};
    for (const [k, v] of Object.entries(attrs)) if (k.includes("block_interaction_range") && typeof v?.value === "number") return v.value;
    return 4.5;
  }

  private rel(p: Vec3): string {
    return `${p.x - this.origin.x},${p.y - this.origin.y},${p.z - this.origin.z}`;
  }

  private push(): void {
    if (!this.rot) return;
    this.entries.push({ i: this.entries.length === 0 ? 0 : this.entries[this.entries.length - 1].i + 1, tick: this.tick, t: performance.now(), rot: { ...this.rot }, eyes: this.eyes() });
    if (this.entries.length > 4000) this.entries.splice(0, 1000);
  }

  private onWrite(name: string, params: Record<string, unknown>): void {
    if (MOVEMENT.has(name)) {
      if (name !== "look" && typeof params.x === "number") this.pos = new Vec3(params.x, params.y as number, params.z as number);
      if (name !== "position" && typeof params.yaw === "number") this.rot = { yaw: params.yaw, pitch: params.pitch as number };
      this.push();
      return;
    }
    if (name === "player_input") {
      this.sneak = !!(params.inputs as { shift?: boolean } | undefined)?.shift;
      return;
    }
    if (name === "entity_action") {
      // Before 1.21.6 the sneak went this way.
      if (params.actionId === 0 || params.actionId === "start_sneaking") this.sneak = true;
      if (params.actionId === 1 || params.actionId === "stop_sneaking") this.sneak = false;
      return;
    }
    let kind: string | null = null;
    let target: Target = null;
    let cursor: Vec3 | null = null;
    if (name === "block_place") {
      const l = params.location as { x: number; y: number; z: number };
      kind = "place";
      target = { kind: "block", pos: new Vec3(l.x, l.y, l.z), face: params.direction as number };
      cursor = new Vec3(params.cursorX as number, params.cursorY as number, params.cursorZ as number);
    } else if (name === "block_dig") {
      const status = params.status as number;
      if (status === 0 || status === 1 || status === 2) {
        const l = params.location as { x: number; y: number; z: number };
        kind = status === 0 ? "dig-start" : status === 1 ? "dig-stop" : "dig-finish";
        target = { kind: "block", pos: new Vec3(l.x, l.y, l.z), face: null };
      }
    } else if (name === "use_item") {
      kind = "use";
    } else if (name === "arm_animation") {
      kind = "swing";
    } else if (name === "use_entity") {
      const mouse = params.mouse as number;
      kind = mouse === 1 ? "hit" : "use-entity";
      target = { kind: "entity", id: params.target as number };
    }
    if (kind && this.recording && this.rot) this.row(kind, target, cursor);
    if (name === "use_item" && params.rotation && typeof (params.rotation as { x?: unknown }).x === "number") {
      // The server turns the player to a use's rotation.
      const r = params.rotation as { x: number; y: number };
      this.rot = { yaw: r.x, pitch: r.y };
      this.push();
    }
  }

  /** Whether a ray from `eyes` along `rot` meets the target first (the world as the client has it now). */
  private meets(eyes: Vec3, rot: Rot, target: Target): { ok: boolean; hit: string; dist: number | null; point: Vec3 | null; face: number | null } {
    const dir = viewVector(rot);
    if (!target) return { ok: false, hit: "-", dist: null, point: null, face: null };
    const hit = this.bot.world.raycast(eyes, dir, 8) as unknown as { position: Vec3; face: number; intersect: Vec3; name: string } | null;
    if (target.kind === "entity") {
      const e = this.bot.entities[target.id];
      if (!e?.position) return { ok: false, hit: "entity unknown", dist: null, point: null, face: null };
      const half = (e.width ?? 0.6) / 2;
      const box = rayBox(eyes, dir, e.position.offset(-half, 0, -half), e.position.offset(half, e.height ?? 1.8, half), 8);
      const blockAt = hit ? hit.intersect.distanceTo(eyes) : Infinity;
      if (!box) return { ok: false, hit: hit ? `${hit.name} ${this.rel(hit.position)}` : "nothing", dist: null, point: null, face: null };
      const ok = box.t <= blockAt && box.t <= ENTITY_REACH;
      return { ok, hit: `${e.name} at ${box.t.toFixed(2)}${box.t > blockAt ? ` behind ${hit?.name}` : ""}`, dist: box.t, point: null, face: null };
    }
    if (!hit) return { ok: false, hit: "nothing", dist: null, point: null, face: null };
    const dist = hit.intersect.distanceTo(eyes);
    const on = hit.position.equals(target.pos) && (target.face === null || hit.face === target.face);
    return { ok: on, hit: `${hit.name} ${this.rel(hit.position)} face ${hit.face}`, dist, point: hit.intersect, face: hit.face };
  }

  private row(kind: string, target: Target, cursor: Vec3 | null): void {
    const rot = this.rot as Rot;
    const eyes = this.eyes();
    const now = this.meets(eyes, rot, target);
    const reach = this.reach();
    let heldTicks: number | null = null;
    if (target) {
      if (!now.ok) heldTicks = -1;
      else {
        let first = this.entries[this.entries.length - 1];
        for (let k = this.entries.length - 1; k >= 0 && k >= this.entries.length - 400; k--) {
          const e = this.entries[k];
          if (!this.meets(e.eyes, e.rot, target).ok) break;
          first = e;
        }
        heldTicks = first ? this.tick - first.tick : 0;
      }
    }
    // The look at the end of each of the last ticks.
    const at = (k: number): Rot => {
      for (let j = this.entries.length - 1; j >= 0; j--) if (this.entries[j].tick <= k) return this.entries[j].rot;
      return this.entries[0]?.rot ?? rot;
    };
    let maxTurn10 = 0;
    let prev = at(this.tick - 11);
    for (let k = this.tick - 10; k <= this.tick; k++) {
      const r = k === this.tick ? rot : at(k);
      maxTurn10 = Math.max(maxTurn10, turnDeg(prev, r));
      prev = r;
    }
    const held = this.bot.heldItem?.name ?? "hand";
    let dest: string | undefined;
    let standsOn: boolean | undefined;
    if (target && target.kind === "block") {
      if (kind === "place" && target.face !== null) dest = this.rel(target.pos.plus(FACES[target.face]));
      if (kind.startsWith("dig") && this.pos) {
        const p = this.pos;
        standsOn = target.pos.equals(new Vec3(Math.floor(p.x), Math.floor(p.y + 0.2) - 1, Math.floor(p.z)));
      }
    }
    let caller: string | undefined;
    if (target && target.kind === "block" && kind.startsWith("dig")) {
      for (let j = this.digCalls.length - 1; j >= 0; j--) {
        if (this.digCalls[j].pos.equals(target.pos)) {
          caller = this.digCalls[j].caller;
          break;
        }
      }
    }
    const t: AuditRow = {
      dest,
      standsOn,
      caller,
      case: this.label,
      n: this.rows.length,
      kind,
      t: performance.now(),
      tick: this.tick,
      target: !target ? "-" : target.kind === "block" ? this.rel(target.pos) : `entity ${target.id} ${this.bot.entities[target.id]?.name ?? ""}`,
      face: target && target.kind === "block" ? target.face : null,
      held,
      rot: { yaw: Math.round(wrapDeg(rot.yaw) * 10) / 10, pitch: Math.round(rot.pitch * 10) / 10 },
      sneak: this.sneak,
      hit: now.hit,
      dist: now.dist === null ? null : Math.round(now.dist * 100) / 100,
      onTarget: target ? now.ok : null,
      inReach: target && target.kind === "block" ? now.ok && now.dist !== null && now.dist <= reach + 1e-6 : target ? now.ok : null,
      heldTicks,
      lateTicks: null,
      cursorErr: cursor && now.ok && now.point && target?.kind === "block" ? Math.round(now.point.minus(target.pos).distanceTo(cursor) * 100) / 100 : null,
      turnLastTick: Math.round(turnDeg(at(this.tick - 1), rot) * 10) / 10,
      maxTurn10: Math.round(maxTurn10 * 10) / 10,
      turn10: Math.round(turnDeg(at(this.tick - 10), rot) * 10) / 10,
      entryIndex: this.entries[this.entries.length - 1]?.i,
      targetObj: target
    };
    this.rows.push(t);
  }
}

interface Seen {
  t: number;
  yaw: number;
  headYaw: number | null;
  pitch: number;
  pos: Vec3;
}

export interface WatchEvent {
  t: number;
  kind: "block" | "break" | "swing";
  pos: Vec3 | null;
  solid: boolean;
}

export class LookWatcher {
  seen: Seen[] = [];
  events: WatchEvent[] = [];
  private yaw = 0;
  private headYaw: number | null = null;
  private pitch = 0;

  constructor(
    private readonly watcher: Bot,
    private readonly name: string
  ) {
    const client = watcher._client as unknown as { on(e: string, f: (p: Record<string, unknown>) => void): void };
    const byte = (b: unknown): number => ((b as number) * 360) / 256;
    const mine = (p: Record<string, unknown>): boolean => p.entityId === this.id();
    client.on("entity_look", (p) => mine(p) && this.note(byte(p.yaw), byte(p.pitch)));
    client.on("entity_move_look", (p) => mine(p) && this.note(byte(p.yaw), byte(p.pitch)));
    client.on("rel_entity_move", (p) => mine(p) && this.note(null, null));
    client.on("entity_head_rotation", (p) => {
      if (!mine(p)) return;
      this.headYaw = byte(p.headYaw);
      this.note(null, null);
    });
    client.on("sync_entity_position", (p) => mine(p) && this.note(p.yaw as number, p.pitch as number));
    client.on("entity_teleport", (p) => mine(p) && this.note(p.yaw as number, p.pitch as number));
    client.on("block_break_animation", (p) => {
      if (p.entityId !== this.id()) return;
      const l = p.location as { x: number; y: number; z: number };
      this.events.push({ t: performance.now(), kind: "break", pos: new Vec3(l.x, l.y, l.z), solid: true });
    });
    client.on("animation", (p) => {
      if (mine(p)) this.events.push({ t: performance.now(), kind: "swing", pos: null, solid: false });
    });
    (watcher as unknown as { on(e: string, f: (...a: unknown[]) => void): void }).on("blockUpdate", (...a: unknown[]) => {
      const [, now] = a as [unknown, { position: Vec3; boundingBox: string } | null];
      if (!now) return;
      this.events.push({ t: performance.now(), kind: "block", pos: now.position.clone(), solid: now.boundingBox === "block" });
    });
  }

  id(): number | undefined {
    return this.watcher.players[this.name]?.entity?.id;
  }

  private note(yaw: number | null, pitch: number | null): void {
    if (yaw !== null) this.yaw = yaw;
    if (pitch !== null) this.pitch = pitch;
    const e = this.watcher.players[this.name]?.entity;
    if (!e?.position) return;
    this.seen.push({ t: performance.now(), yaw: this.yaw, headYaw: this.headYaw, pitch: this.pitch, pos: e.position.clone() });
    if (this.seen.length > 20000) this.seen.splice(0, 5000);
  }

  clear(): void {
    this.events = [];
  }
}

/** For each block action, what the watcher was told of the head when the action's result reached it, and for how long it pointed at the target. */
export function auditWatcher(rows: AuditRow[], watch: LookWatcher): void {
  const used = new Set<WatchEvent>();
  for (const row of rows) {
    const target = row.targetObj;
    if (!target || target.kind !== "block") {
      row.watcher = null;
      continue;
    }
    const pos = target.pos;
    let event: WatchEvent | undefined;
    let what = "";
    if (row.kind === "place" && target.face !== null) {
      const dest = pos.plus(FACES[target.face]);
      event = watch.events.find((e) => !used.has(e) && e.kind === "block" && e.solid && e.pos?.equals(dest) && e.t >= row.t - 5 && e.t <= row.t + 3000);
      what = "the block appears";
    } else if (row.kind === "dig-start") {
      event = watch.events.find((e) => !used.has(e) && e.kind === "break" && e.pos?.equals(pos) && e.t >= row.t - 5 && e.t <= row.t + 3000);
      what = "the dig's crack";
    } else if (row.kind === "dig-finish") {
      event = watch.events.find((e) => !used.has(e) && e.kind === "block" && !e.solid && e.pos?.equals(pos) && e.t >= row.t - 5 && e.t <= row.t + 3000);
      what = "the block goes";
    }
    if (event) used.add(event);
    const tEvent = event ? event.t : row.t + 100;
    if (!event) what = `${what || row.kind}: not seen, 100 ms after`;
    // The head as last told by the time of the event (packets of the same server tick come in the same read).
    const upTo = tEvent + 10;
    let k = -1;
    for (let j = watch.seen.length - 1; j >= 0; j--) {
      if (watch.seen[j].t <= upTo) {
        k = j;
        break;
      }
    }
    if (k < 0) {
      row.watcher = { seen: false, ticks: 0, pitch: NaN, headYaw: NaN, lagMs: Math.round(tEvent - row.t), event: `${what}; nothing told of the head yet` };
      continue;
    }
    const eye = row.sneak ? SNEAK_EYE : EYE;
    // On the block, any face: the head as told is quantized (1.4 degrees), at the edge of a face a ray may meet the next.
    // Within WATCH_SLACK of it: what a watcher is told is quantized (1.4 degrees a step) and its picture of the position
    // a tracker step late; a look that grazes a face (the bridges' looks, 84 degrees down at the edge) is that close.
    const points = (s: Seen): boolean => {
      const from = s.pos.offset(0, eye, 0);
      for (const dy of [0, -WATCH_SLACK, WATCH_SLACK]) {
        for (const dp of [0, -WATCH_SLACK, WATCH_SLACK]) {
          const r = { yaw: (s.headYaw ?? s.yaw) + dy, pitch: s.pitch + dp };
          if (rayBox(from, viewVector(r), pos, pos.offset(1, 1, 1), 6)) return true;
        }
      }
      return false;
    };
    const s = watch.seen[k];
    const seen = points(s);
    let from = k;
    let to = k;
    if (seen) {
      while (from > 0 && points(watch.seen[from - 1])) from--;
      while (to < watch.seen.length - 1 && points(watch.seen[to + 1])) to++;
    }
    const end = to < watch.seen.length - 1 ? watch.seen[to + 1].t : performance.now();
    row.watcher = {
      seen,
      ticks: seen ? Math.round((end - watch.seen[from].t) / 50) : 0,
      pitch: Math.round(s.pitch * 10) / 10,
      headYaw: Math.round(wrapDeg(s.headYaw ?? s.yaw) * 10) / 10,
      lagMs: Math.round(tEvent - row.t),
      event: what
    };
  }
}

/** The first frame of a stack outside this file and mineflayer's own plugins: the pathfinder, or src's file and line. */
function callerOf(stack: string): string {
  for (const line of stack.split("\n").slice(2)) {
    if (line.includes("testing/lookAudit") || line.includes("testing\\lookAudit")) continue;
    if (line.includes("mineflayer-pathfinder")) return "pathfinder";
    const m = /[\\/]src[\\/]([\w./\\-]+\.ts):(\d+)/.exec(line);
    if (m) return `${m[1].replace(/\\/g, "/")}:${m[2]}`;
  }
  return "unknown";
}

/** One line per action, for the diagnostics and the record. */
export function rowLine(r: AuditRow): string {
  const w = r.watcher;
  const seen = w === undefined || w === null ? "" : ` | watcher: ${w.seen ? `on it ${w.ticks} ticks` : "NOT on it"}, pitch ${w.pitch}, ${w.event} +${w.lagMs} ms`;
  const look = r.onTarget === null ? "" : r.onTarget ? `ON target, held ${r.heldTicks} ticks` : `OFF target (${r.hit}), late ${r.lateTicks === null ? "never" : `${r.lateTicks} ticks`}`;
  return `#${r.n} t${r.tick} ${r.kind} ${r.target}${r.face !== null ? ` face ${r.face}` : ""}${r.standsOn ? " (THE BLOCK STOOD ON)" : ""}${r.caller && r.kind === "dig-start" ? ` by ${r.caller}` : ""} [${r.held}${r.sneak ? ", sneak" : ""}] rot (${r.rot.yaw}, ${r.rot.pitch}) ${look}${r.dist !== null ? ` d ${r.dist}` : ""}${r.inReach === false && r.onTarget ? " OUT OF REACH" : ""}${r.cursorErr !== null ? ` cursor ±${r.cursorErr}` : ""}; turn: last tick ${r.turnLastTick}, max/tick ${r.maxTurn10}, in 10 ticks ${r.turn10}${seen}`;
}

/** The rows as written to the JSON record (without the analysis's own fields). */
export function rowRecord(r: AuditRow): Omit<AuditRow, "entryIndex" | "targetObj"> {
  const { entryIndex: _i, targetObj: _t, ...rest } = r;
  return rest;
}
