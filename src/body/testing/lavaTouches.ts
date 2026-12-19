// Round 11j: the body's lava touches counted in a server test, each said with what brought the body there: its own
// movement, a push (a velocity the server sent: a hit's knock-back, a blast) or a placing (the server set the position: a
// test's tp). On in openArena when LAVA_TOUCHES=1 (the drills of the lava fixtures, line against fix): one line a touch
// ("LAVA_TOUCH ..."), the sums when the arena closes ("LAVA_TOUCHES ..."). "came": the body still on the ground with no
// key when the touch began (the lava came to it: a test's setblock, a flow), not the body's movement. A touch is the server's own test
// (lavaFlow.boxInLava: what burns), looked at after every physics tick of the client.
import type { Bot } from "mineflayer";
import { boxInLava } from "../lavaFlow";
import { reactingOf } from "../reacting";

/** A push or a placing counts for a touch that starts within this many ticks of it. */
const PUSH_TICKS = 40;
const PLACED_TICKS = 20;

export type TouchKind = "movement" | "push" | "placed" | "came";
export interface LavaTouchCount {
  /** The touches so far by kind (a touch: from the first tick in lava to the first out of it). */
  counts(): Record<TouchKind, number>;
  /** "movement=a push=b placed=c" with the ticks in lava. */
  summary(): string;
  /** A label for the lines from now on (the case, the rep). */
  label(what: string): void;
  stop(): void;
}

export function countLavaTouches(bot: Bot, print = (line: string) => console.log(line)): LavaTouchCount {
  let tick = 0;
  let pushedAt = -1e9;
  let placedAt = -1e9;
  let inLava = false;
  let kind: TouchKind = "movement";
  let ticksIn = 0;
  let tag = "";
  const counts: Record<TouchKind, number> = { movement: 0, push: 0, placed: 0, came: 0 };
  const ticks: Record<TouchKind, number> = { movement: 0, push: 0, placed: 0, came: 0 };
  const client = bot._client as unknown as { on(e: string, f: (p: { entityId?: number }) => void): void; removeListener(e: string, f: unknown): void };
  // A push: the velocity the server sent 0.2 or more across (a blow's knock-back 0.4); under it a hurt's motion sync (fire, magma, /damage).
  const onVelocity = (p: { entityId?: number }): void => {
    const v = bot.entity?.velocity;
    if (p.entityId === bot.entity?.id && v && Math.hypot(v.x, v.z) >= 0.2) pushedAt = tick;
  };
  const onExplosion = (): void => {
    pushedAt = tick;
  };
  const onPosition = (): void => {
    placedAt = tick;
  };
  client.on("entity_velocity", onVelocity);
  client.on("explosion", onExplosion);
  client.on("position", onPosition);
  const onTick = (): void => {
    tick++;
    const p = bot.entity?.position;
    if (!p || bot.health <= 0) return;
    const now = boxInLava((q) => bot.blockAt(q), p);
    if (now && !inLava) {
      const vh = Math.hypot(bot.entity.velocity.x, bot.entity.velocity.z);
      const keyed = ["forward", "back", "left", "right", "jump"].some((k) => bot.controlState[k as "forward"]);
      kind = tick - placedAt <= PLACED_TICKS ? "placed" : tick - pushedAt <= PUSH_TICKS ? "push" : bot.entity.onGround && vh < 0.003 && !keyed ? "came" : "movement";
      counts[kind]++;
      ticksIn = 0;
      const v = bot.entity.velocity;
      const c = bot.controlState;
      const keys = (Object.keys(c) as Array<keyof typeof c>).filter((k) => c[k]).join("+") || "none";
      print(`LAVA_TOUCH${tag ? ` [${tag}]` : ""} ${kind} at ${p.x.toFixed(2)},${p.y.toFixed(2)},${p.z.toFixed(2)} vel ${v.x.toFixed(3)},${v.y.toFixed(3)},${v.z.toFixed(3)} keys ${keys} ${bot.entity.onGround ? "ground" : "air"} reacting ${reactingOf(bot) ?? "-"} health ${bot.health.toFixed(1)}`);
    }
    if (now) {
      ticksIn++;
      ticks[kind]++;
    } else if (inLava) print(`LAVA_TOUCH_END${tag ? ` [${tag}]` : ""} ${kind} after ${ticksIn} ticks at ${p.x.toFixed(2)},${p.y.toFixed(2)},${p.z.toFixed(2)}`);
    inLava = now;
  };
  bot.on("physicsTick", onTick);
  // The guard's stops (lavaGuard.ts, on the fix's tree only), said with the touches.
  let stops = 0;
  const onStop = (what: unknown): void => {
    stops++;
    print(`LAVA_GUARD${tag ? ` [${tag}]` : ""} ${String(what).slice(0, 240)}`);
  };
  bot.on("lava_guard" as never, onStop as never);
  const summary = (): string => `movement=${counts.movement} (${ticks.movement} ticks) push=${counts.push} (${ticks.push} ticks) placed=${counts.placed} (${ticks.placed} ticks) came=${counts.came} (${ticks.came} ticks) guard_stops=${stops}`;
  return {
    counts: () => ({ ...counts }),
    summary,
    label: (what) => {
      tag = what;
    },
    stop: () => {
      bot.removeListener("physicsTick", onTick);
      bot.removeListener("lava_guard" as never, onStop as never);
      client.removeListener("entity_velocity", onVelocity);
      client.removeListener("explosion", onExplosion);
      client.removeListener("position", onPosition);
      print(`LAVA_TOUCHES ${summary()}`);
    }
  };
}
