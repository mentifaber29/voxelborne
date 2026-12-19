/**
 * chk2 (docs/phases/chk2.md): 13q's block on a wall's top in a jump (reflexes.ts jumpBlockOnWall: the walls' roof needs a face
 * to be placed against), clicked in the jump as a player clicks it. The look is turned to the wall's top before the jump, as
 * the eyes will see it near the jump's top. Then the jump, and the click through the player's hook (vanilla.ts _genericPlace:
 * reach and sight from the eyes, the look the server has meeting the face, else turned there first with no hold) in the
 * physics tick after the feet are the caller's height up, the way pillar.ts placeInTheJump and blazeCage.ts jumpPlace click.
 *
 * The case: lookAudit8b's walls (bunker's walls on the open floor), red on 7f651a3b and on main alike, so older than the batch
 * of rounds chk2 looked at. 13q called mc.place once the feet were up: its look turned 90 degrees in yaw with an ordinary
 * place's hold (aim.ts SETTLE_TICKS) and was turned again from the falling eyes up to twice, each with that hold. The click
 * then went out after the landing in 6 of 10 reps on either line (chk2's lab, test servers 6 and 7). The look had been taken
 * in the air, looking down at the top face; from the eyes on the floor it meets the wall's side, so the server had a click on
 * a face the eyes did not see. The block was set all the same; the audit (a player's look) is what failed.
 *
 * Knob: wallJumpKnobs.lookFirst (WALL_JUMP=off: 13q's mc.place after the rise, the line).
 */
import type { Block } from "prismarine-block";
import { Vec3 } from "vec3";
import { aimAt } from "./aim";
import { REPLACEABLE } from "./blocks";
import { type ActionContext, throwIfAborted, waitFor } from "./context";
import { stopNavigation } from "./nav";

export const wallJumpKnobs = { lookFirst: (process.env.WALL_JUMP ?? "on").trim().toLowerCase() !== "off" };

const EYE_HEIGHT = 1.62;
/**
 * The feet's rise the look before the jump is aimed from (the jump's third tick). The look at the top face's middle from there
 * meets that face from eyes the feet put 0.69 to 1.31 up: the jump's 2nd to 8th tick from the middle of the cell (unit test).
 */
export const LOOK_FROM_RISE = 1.0;
/** At most so many physics ticks for the feet to rise to the click (the jump's top is its 5th or 6th). */
const RISE_TICKS = 20;
/** The words of a jump that did not rise (13q's). */
export const NO_RISE = "the jump did not rise";

/**
 * Where the look before the jump goes (pure): the top face's middle of `support`, seen from the eyes over `stand` (the feet's
 * position) once the feet are LOOK_FROM_RISE up.
 */
export function wallTopLook(stand: { x: number; y: number; z: number }, support: { x: number; y: number; z: number }): { point: Vec3; eyes: Vec3 } {
  return {
    point: new Vec3(support.x + 0.5, support.y + 1, support.z + 0.5),
    eyes: new Vec3(stand.x, stand.y + LOOK_FROM_RISE + EYE_HEIGHT, stand.z)
  };
}

/**
 * Where the look turned before the jump (`look`) meets the top face of `support` from `eyes` (pure), relative to the block,
 * for the click's cursor: null when it does not meet that face (the hook then takes its own point).
 */
export function cursorOnTop(look: { point: Vec3; eyes: Vec3 }, eyes: Vec3, support: { x: number; y: number; z: number }): Vec3 | null {
  const dir = look.point.minus(look.eyes);
  const top = support.y + 1;
  if (dir.y >= 0 || eyes.y <= top) return null;
  const t = (top - eyes.y) / dir.y;
  const x = eyes.x + dir.x * t - support.x;
  const z = eyes.z + dir.z * t - support.z;
  if (x < 0 || x > 1 || z < 0 || z > 1) return null;
  return new Vec3(x, 1, z);
}

/**
 * The block `block` (in hand) set on the top of the full block under `cell` in a jump: the look first, the jump, the click in
 * the tick after the feet are `clickRise` up, the block waited for. Null when it went in, else why not (13q's words: NO_RISE,
 * or "the block at (x, y, z): ..."). The jump's key and the landing are the caller's (jumpBlockOnWall's finally).
 */
export async function jumpClickOnWallTop(ctx: ActionContext, cell: Vec3, block: string, clickRise: number): Promise<string | null> {
  const { bot } = ctx;
  const at = `the block at (${cell.x}, ${cell.y}, ${cell.z})`;
  const support = cell.offset(0, -1, 0);
  const reference = bot.blockAt(support);
  if (!reference || reference.boundingBox !== "block") return `${at}: nothing under it to place against`;
  if (bot.heldItem?.name !== block) return `${at}: no ${block} in hand`;
  stopNavigation(bot);
  await waitFor(ctx, () => bot.entity.onGround, 1000, 25);
  const outcome = await ctx.hand.run(async () => {
    const stand = bot.entity.position.clone();
    const look = wallTopLook(stand, support);
    // As a player looks at where the block goes before the jump: turned and held (aim.ts), from where the eyes will be.
    await aimAt(bot, look.point, { eyes: look.eyes, signal: ctx.signal });
    if (ctx.signal.aborted) return "aborted";
    return new Promise<string>((resolve) => {
      let ticks = 0;
      let above = false;
      let done = false;
      const finish = (why: string): void => {
        if (done) return;
        done = true;
        bot.removeListener("physicsTick", onTick);
        clearTimeout(timer);
        resolve(why);
      };
      const genericPlace = (bot as unknown as { _genericPlace(reference: Block, face: Vec3, options: Record<string, unknown>): Promise<unknown> })._genericPlace;
      // Where the server has the bot: the position the last tick sent (mineflayer writes it after the tick's handlers).
      let sent = bot.entity.position.clone();
      const onTick = (): void => {
        ticks++;
        if (ctx.signal.aborted) return finish("aborted");
        if (above) {
          // The tick after the rise: the server has the risen position (mineflayer writes it after the tick's handlers).
          bot.removeListener("physicsTick", onTick);
          bot.setControlState("jump", false);
          // The cursor where the look meets the top face from the eyes the server has, as a player's crosshair.
          const cursor = cursorOnTop(look, sent.offset(0, EYE_HEIGHT, 0), support);
          genericPlace.call(bot, reference, new Vec3(0, 1, 0), { forceLook: "ignore", swingArm: "right", ...(cursor ? { delta: cursor } : {}) }).then(
            () => finish("sent"),
            (error: unknown) => finish(`${at}: ${(error instanceof Error ? error.message : String(error)).slice(0, 100)}`)
          );
          return;
        }
        sent = bot.entity.position.clone();
        if (bot.entity.position.y >= stand.y + clickRise) above = true;
        else if (ticks > RISE_TICKS) finish(NO_RISE);
      };
      // Should the physics stop (no ticks at all).
      const timer = setTimeout(() => finish(NO_RISE), 3000);
      bot.on("physicsTick", onTick);
      bot.setControlState("jump", true);
    });
  });
  throwIfAborted(ctx);
  if (outcome !== "sent") return outcome;
  const there = await waitFor(ctx, () => !REPLACEABLE.has(bot.blockAt(cell)?.name ?? "air"), 1500, 50);
  return there ? null : `${at}: placing ${block} at (${cell.x}, ${cell.y}, ${cell.z}) had no effect; the position still holds ${bot.blockAt(cell)?.name ?? "nothing"}`;
}
