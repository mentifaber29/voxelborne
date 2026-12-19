// 12u: z11p-s3's place (fixture 12u-z11p-s3-cast: server 3's region file r.-7.-39 saved at the death, 2026-11-28):
// the bucket-cast portal's frame at a 3-long edge of a small lava lake deep down (y -55), the lava poured into the bot's own
// cell from the stand (0,3,2). The frame, the cells the cast and the escape set, and the place before the cast for
// castPour12u.itest.ts to lay and castPour12u.test.ts to read.
import { Vec3 } from "vec3";
import type { SiteFixture } from "./fixtures/dumpSite";
import { cellOf, type EdgeFrame } from "../castPortal";
import { mapSite } from "./fall12s";

/** The cast's frame: (0,0,0) at (-3376, -56, -19930), the lake +x, along -z (the edge (1,0..3,1) at x -3375, y -55). */
export const FRAME: EdgeFrame = { origin: new Vec3(-3376, -56, -19930), lake: new Vec3(1, 0, 0), along: new Vec3(0, 0, -1) };
export const W = (x: number, z: number, y: number): Vec3 => cellOf(FRAME, x, z, y);
/** The stand the row's far end (1,3,1) was poured from, the bot's feet cell at the pour: (-3376, -54, -19933). */
export const STAND = W(0, 3, 2);
/** Where the bot stood at the pour (the first hurt's position, 158 ms after it). */
export const AT_POUR = { x: -3375.5, y: -54, z: -19932.6 };
/** Where the bot stood when the call began (the state line 8 s before it, rounded: (-3377, -51, -19934); the cave's floor). */
export const AT_CALL = { x: -3376.5, y: -51, z: -19933.5 };

/**
 * The place before the call: the lava the pour put in the bot's cell and that ran from it (0,3,2) (1,3,2) (1,2,2) air; the
 * escape's pillar block (1,3,1) the 3-long edge's rock again; the helper (1,2,1), the water's cell (1,1,1) and the three
 * cells the water turned, (1,0,1) (2,1,1) (1,1,0), still lava again. The digs of the call (the site's, its fetch's stand by
 * the lake to the north-west) are left dug: the call's search finds the same frame with nothing to dig.
 */
export function beforeTheCast(site: SiteFixture): SiteFixture {
  const air = [W(0, 3, 2), W(1, 3, 2), W(1, 2, 2)];
  const lava = [W(1, 2, 1), W(1, 1, 1), W(1, 0, 1), W(2, 1, 1), W(1, 1, 0)];
  return mapSite(site, `${site.name}-before`, (p, s) => {
    if (air.some((c) => c.equals(p))) return "minecraft:air";
    if (lava.some((c) => c.equals(p))) return "minecraft:lava[level=0]";
    if (p.equals(W(1, 3, 1))) return "minecraft:deepslate[axis=y]";
    return s;
  });
}

/**
 * The place at the pour (8655462 in the trace): before the call, the helper at (1,2,1), the water of step 2 at (1,1,1) and the
 * three cells it turned obsidian, the row's far end (1,3,1) dug: the lava fetched, the bot at its stand (0,3,2).
 */
export function atThePour(site: SiteFixture): SiteFixture {
  const obsidian = [W(1, 0, 1), W(2, 1, 1), W(1, 1, 0)];
  return mapSite(beforeTheCast(site), `${site.name}-pour`, (p, s) => {
    if (p.equals(W(1, 3, 1))) return "minecraft:air";
    if (p.equals(W(1, 2, 1))) return "minecraft:cobblestone";
    if (p.equals(W(1, 1, 1))) return "minecraft:water[level=0]";
    if (obsidian.some((c) => c.equals(p))) return "minecraft:obsidian";
    return s;
  });
}

/**
 * z11v-s6 (fixture 12u-z11v-s6-cast: server 6's world.z11v-s6-death, region r.1.-26): the cast site at a lava lake at y -55,
 * a tunnel two high at y -54 west of its frame; the model's own mc.useOn("lava_bucket") into (966, -54, -13256) from 2.5 off,
 * its run west along the tunnel's floor into the bot's cell (963, -54, -13256) at its end (level 6), the rock round it.
 */
export const Z11V = {
  /** The bot's feet cell, the tunnel's west end. */
  FEET: new Vec3(963, -54, -13256),
  /** Where it stood from its last goTo to the death (the trace's hurts). */
  AT: { x: 963.5, y: -54, z: -13255.5 },
  /** The model's pour: a lava source into the tunnel's air. */
  POUR: new Vec3(966, -54, -13256)
};

/** z11v-s6's place before the model's pour: the lava on the tunnel's floor (y -54, x 963 to 969, z -13257 to -13255) air. */
export function beforeThePour6(site: SiteFixture): SiteFixture {
  return mapSite(site, `${site.name}-before`, (p, s) => (p.y === -54 && p.x >= 963 && p.x <= 969 && p.z >= -13257 && p.z <= -13255 && /^minecraft:lava/.test(s) ? "minecraft:air" : s));
}
