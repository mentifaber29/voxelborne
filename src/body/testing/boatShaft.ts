// The boat descent's test site (5t): a shaft in the Nether walled with barriers, a ledge on its
// west side with the way off east, the landing floor at the bottom. Shared by the server tests
// (boatDrop.itest.ts) and the counted series (boatFall.series.ts).
import type { Vec3Like } from "../../core/worldState";
import type { EdgeCandidate } from "../boatDrop";
import type { Arena } from "./arena";
import { eventually, sleep } from "./helpers";

/** The shaft: barrier walls, the landing floor's block at y 20 (its top 21), the ledge's last block at x 3998, the bot's line z 4000. */
export const SHAFT = { x0: 3988, x1: 4014, z0: 3992, z1: 4008, floorY: 20, top: 112, ledgeX: 3998, z: 4000 };

const nether = (a: Arena) => (c: string): Promise<string> => a.cmd(`execute in minecraft:the_nether run ${c}`);

export async function fillNether(a: Arena, lo: Vec3Like, hi: Vec3Like, block: string): Promise<void> {
  let reply = "";
  for (let i = 0; i < 100; i++) {
    reply = await nether(a)(`fill ${lo.x} ${lo.y} ${lo.z} ${hi.x} ${hi.y} ${hi.z} ${block}`);
    if (/^Successfully filled|^No blocks were filled/.test(reply)) return;
    await sleep(100);
  }
  throw new Error(`fill answered "${reply}"`);
}

const shells = new WeakSet<Arena>();

/**
 * The shaft rebuilt for one ride: the floor of `floor` (lava: a lava layer over netherrack, the boat
 * comes down in it), the ledge `h` above the floor's top, the bot on it a block from the edge.
 * Returns the ledge's top (the bot's feet).
 */
export async function buildShaft(a: Arena, h: number, floor: string): Promise<number> {
  const S = SHAFT;
  const run = nether(a);
  if (!shells.has(a)) {
    await run(`forceload add ${S.x0} ${S.z0} ${S.x1} ${S.z1}`);
    await sleep(2000);
    for (let y = 15; y <= S.top; y += 50) await fillNether(a, { x: S.x0, y, z: S.z0 }, { x: S.x1, y: Math.min(y + 49, S.top), z: S.z1 }, "minecraft:barrier");
    shells.add(a);
  }
  for (let y = 16; y < S.top; y += 30) await fillNether(a, { x: S.x0 + 1, y, z: S.z0 + 1 }, { x: S.x1 - 1, y: Math.min(y + 29, S.top - 1), z: S.z1 - 1 }, "minecraft:air");
  await fillNether(a, { x: S.x0 + 1, y: S.floorY - 1, z: S.z0 + 1 }, { x: S.x1 - 1, y: S.floorY - 1, z: S.z1 - 1 }, "minecraft:netherrack");
  await fillNether(a, { x: S.x0 + 1, y: S.floorY, z: S.z0 + 1 }, { x: S.x1 - 1, y: S.floorY, z: S.z1 - 1 }, `minecraft:${floor}`);
  const ledgeTop = S.floorY + 1 + h;
  await fillNether(a, { x: S.x0 + 1, y: ledgeTop - 1, z: S.z0 + 1 }, { x: S.ledgeX, y: ledgeTop - 1, z: S.z1 - 1 }, "minecraft:netherrack");
  await run(`kill @e[type=!minecraft:player,x=${S.x0},y=10,z=${S.z0},dx=${S.x1 - S.x0},dy=${S.top - 10},dz=${S.z1 - S.z0}]`);
  await run(`tp ${a.bot.username} ${S.ledgeX - 1 + 0.5} ${ledgeTop} ${S.z + 0.5} -90 30`);
  await eventually(
    () => String(a.bot.game.dimension).includes("nether") && Math.abs(a.bot.entity.position.y - ledgeTop) < 0.1 && Math.abs(a.bot.entity.position.x - (S.ledgeX - 0.5)) < 0.2 && a.bot.entity.onGround,
    "on the ledge",
    20000
  );
  return ledgeTop;
}

export async function releaseShaft(a: Arena): Promise<void> {
  await nether(a)(`forceload remove ${SHAFT.x0} ${SHAFT.z0} ${SHAFT.x1} ${SHAFT.z1}`).catch(() => undefined);
}

/** The edge of the shaft's ledge, east off it, the bot standing a block behind. */
export function shaftEdge(ledgeTop: number): EdgeCandidate {
  const S = SHAFT;
  return { floor: { x: S.ledgeX, y: ledgeTop - 1, z: S.z }, dir: { x: 1, z: 0 }, stand: { x: S.ledgeX - 1, y: ledgeTop, z: S.z }, aim: { x: S.ledgeX + 0.85, y: ledgeTop, z: S.z + 0.5 }, yaw: -90, driveYaw: -90, walk: 0, openBelow: 0 };
}
