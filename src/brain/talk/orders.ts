import type { Order } from "./tools";

/**
 * The quick orders as programs run by code, without the model. They are short, plain uses of the
 * `mc` API, so the reflexes and the player rules apply to them as to any program.
 */

/**
 * follow1c (docs/phases/follow1.md; the owner's "Yes, add it" of 2026-12-14, translated): a follow from a boat's first seat rows after
 * the player (mount2: mc.goTo steers), and where the player went ashore the row ends against the bank with "unreachable":
 * the program logged it and rowed against the bank again, for as long as the player stayed in view. With `ashore` it gets
 * out of the boat there and follows on foot, as a player would. Off: the line before. A saddled horse whose way ends is
 * left as it was (the bot stays on it): getting off would leave the horse behind.
 */
export const followKnobs = {
  ashore: true,
  /**
   * follow1d (the owner's question the same day, whether the bot can gather the boat again by itself): out of the boat at
   * the bank, it breaks the boat and picks its item up when nobody else sits in it (mount.ts dismount `take`), so the
   * boat goes with it: across the next open water a walk rows a carried boat by itself (7m, nav.ts rowAcross). Off: the
   * boat is left at the bank (follow1c).
   */
  take: true
};

/** How close "here" is: the bot stops within this many blocks of the player. */
export const COME_RANGE = 2;
/** While following, the bot walks again once the player is farther than this. */
export const FOLLOW_GAP = 3;

/**
 * How many times an order's program may run to its time limit: a follow outlasts one program's. follow1: a follow's
 * program that the body cut itself (a reflex's reaction, a death) is run again and is none of these (TaskAgent.runOrder).
 */
export function orderRepeats(order: Order): number {
  return order.kind === "follow" ? 30 : 1;
}

/** What a follow's program returns as `stopped` when its player was out of view for 20 s (the follow's own end). */
export const FOLLOW_LOST = "lost sight of the player for 20 s";

/**
 * follow1b (docs/phases/follow1.md; the owner's word of 2026-12-14: the follow is to end after 20 s out of sight, and the
 * player is to know that the bot lost them, in words a model writes): what the agent's code tells the player then. It is
 * said through the voice (Talker.sayCodeLine: one short model call puts it into the agent's own words and the player's
 * language); these words are that call's content, and what is said when the call fails or no voice is on (an eval run).
 */
export function followLostLine(at: { x: number; y: number; z: number }, died: boolean): string {
  const where = `(${Math.floor(at.x)}, ${Math.floor(at.y)}, ${Math.floor(at.z)})`;
  return died
    ? `I died while following you and came back at ${where}, out of sight of you: I stopped following.`
    : `I lost sight of you and stopped following. I am at ${where}.`;
}

export function orderProgram(order: Order): string {
  const name = JSON.stringify(order.player);
  const find = `const find = () => mc.nearbyEntities({ kind: "player", maxDistance: 128 }).find((e) => e.name.toLowerCase() === ${name}.toLowerCase());`;
  switch (order.kind) {
    case "come":
      return `${find}
const p = find();
if (!p) throw new Error(${JSON.stringify(`${order.player} is not in view (more than 128 blocks away, or not online)`)});
const r = await mc.goTo(p.position, { range: ${COME_RANGE}, timeoutMs: 80000 });
const now = find();
return { arrived: now ? Math.round(now.distance * 10) / 10 : null, at: r.position };`;
    case "follow":
      return `${find}
let lost = 0;
for (let i = 0; i < 3000; i++) {
  const p = find();
  if (!p) {
    lost += 1;
    if (lost > 40) return { stopped: ${JSON.stringify(FOLLOW_LOST)} };
    await mc.wait(500);
    continue;
  }
  lost = 0;
  if (p.distance > ${FOLLOW_GAP}) {
    try {
      await mc.goTo(p.position, { range: ${COME_RANGE}, timeoutMs: 15000 });
    } catch (e) {
      if (e.code === "aborted") throw e;
      log("follow", e.code, e.message);${
        followKnobs.ashore
          ? `
      if (e.code === "unreachable" && mc.observe().riding?.steer === "row") {
        try {
          const off = await mc.dismount(${followKnobs.take ? "{ take: true }" : ""});
          log("follow", "out of the " + off.left + ", on foot from here" + (off.text ? "; " + off.text : ""));
          continue;
        } catch (d) {
          if (d.code === "aborted") throw d;
          log("follow", d.code, d.message);
        }
      }`
          : ""
      }
      await mc.wait(500);
    }
  } else {
    await mc.wait(400);
  }
}
return { stopped: "followed for the whole time limit" };`;
    case "give":
      return `return await mc.give(${name}, ${JSON.stringify(order.item ?? "")}, ${order.count === "all" ? '"all"' : String(order.count ?? 1)});`;
    // mount1 (src/body/mount.ts): into or onto what the owner rides, or what they named; off it again.
    case "mount":
      return `return await mc.mount(${JSON.stringify(order.item ?? order.player)}, { with: ${JSON.stringify(order.player)} });`;
    case "dismount":
      return "return await mc.dismount();";
    case "wait":
      return "return { waiting: true };";
  }
}
