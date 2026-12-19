// Round 14m (docs/phases/14m.md), the owner's word: a run for the dragon succeeds only with the dragon killed and the bot
// back in the overworld through the exit portal. The harness's reading of the way home (endExit.ts exitAtSpawn), the
// scenarios' new success (DRAGON_KILLED_AND_HOME) through evaluate, and every dragon scenario on it.
import assert from "node:assert/strict";
import { test } from "node:test";
import { advancementsIn, evaluate } from "../core/conditions";
import type { WorldState } from "../core/worldState";
import { gameFactsNeeded } from "./gameFacts";
import { exitAtSpawn } from "./endExit";
import { SCENARIOS } from "./scenarios";
import { DRAGON_KILLED_AND_HOME } from "./scenarios/index";
import { runHistory } from "./stages";

test("14m the harness's way home: a change of world from the End to the overworld with no death before it", () => {
  const inEnd = { dimension: "the_end", died: false };
  assert.deepEqual(exitAtSpawn(inEnd, "overworld"), { state: { dimension: "overworld", died: false }, exit: true }, "through the exit portal");
  assert.equal(exitAtSpawn({ dimension: "the_end", died: true }, "overworld").exit, false, "a death in the End wakes the bot in the overworld: no way home");
  assert.equal(exitAtSpawn({ dimension: "the_end", died: true }, "overworld").state.died, false, "the death is spent at its respawn");
  assert.equal(exitAtSpawn({ dimension: "overworld", died: false }, "the_end").exit, false, "into the End");
  assert.equal(exitAtSpawn({ dimension: "the_nether", died: false }, "overworld").exit, false, "out of the Nether");
  assert.equal(exitAtSpawn({ dimension: "the_end", died: false }, "the_end").exit, false, "a spawn in the End (the first join there)");
});

/** A state as the runner builds it: the bot's snapshot, the server's facts, the run's record (runHistory). */
function state(p: { dimension: string; killed: boolean; exits: number; deaths?: number; visited?: string[]; health?: number }, resumed?: { visited: string[]; traced: Record<string, number> }): WorldState {
  const counts = new Map<string, number>([["state", 40]]);
  if (p.exits > 0) counts.set("end_exit", p.exits);
  if (p.deaths) counts.set("death", p.deaths);
  return {
    position: { x: 0, y: 64, z: 0 },
    dimension: p.dimension,
    health: p.health ?? 20,
    food: 20,
    inventory: {},
    blockAt: () => "air",
    game: { advancements: { "minecraft:end/kill_dragon": p.killed }, endCrystals: 0, run: runHistory(new Set(p.visited ?? [p.dimension]), counts, resumed) }
  };
}

test("14m the dragon scenarios' success: the kill, a way home from the End with no death before it, the bot in the overworld", () => {
  const ok = (s: WorldState): boolean => evaluate(DRAGON_KILLED_AND_HOME, s).ok;
  assert.equal(ok(state({ dimension: "overworld", killed: true, exits: 1 })), true, "killed and home through the exit portal");
  assert.equal(ok(state({ dimension: "the_end", killed: true, exits: 0 })), false, "killed, still in the End (the old success): not yet");
  assert.equal(ok(state({ dimension: "overworld", killed: true, exits: 0, deaths: 1 })), false, "killed, then a death in the End: in the overworld with no way home");
  assert.equal(ok(state({ dimension: "overworld", killed: false, exits: 0, deaths: 1 })), false, "a death before the kill");
  assert.equal(ok(state({ dimension: "overworld", killed: false, exits: 1 })), false, "home without the kill (a dragon another killed)");
  assert.equal(ok(state({ dimension: "the_nether", killed: true, exits: 1 })), false, "home, then through a portal on: in the overworld now, asked");
  // A death after the way home (the run is a success the moment it is home; the runner checks every poll).
  assert.equal(ok(state({ dimension: "overworld", killed: true, exits: 1, deaths: 1 })), true);
  // A resumed run's earlier part counted, as the stages count it (11u).
  assert.equal(ok(state({ dimension: "overworld", killed: true, exits: 0 }, { visited: ["the_end"], traced: { end_exit: 1 } })), true);
  const detail = evaluate(DRAGON_KILLED_AND_HOME, state({ dimension: "the_end", killed: true, exits: 0 })).detail;
  assert.match(detail, /advancement minecraft:end\/kill_dragon done; traced end_exit 0\/1; dimension the_end, want overworld/);
  // The facts the harness reads for it: the advancement alone (revoked at the start, conditions.ts advancementsIn).
  assert.deepEqual(gameFactsNeeded(DRAGON_KILLED_AND_HOME), { endCrystals: false, advancements: ["minecraft:end/kill_dragon"] });
});

test("14m every scenario whose success is the dragon's death asks for the way home too, z1 and the End fights", () => {
  const dragon = SCENARIOS.filter((s) => typeof s.success !== "function" && advancementsIn(s.success).includes("minecraft:end/kill_dragon"));
  assert.deepEqual(dragon.map((s) => s.id).sort(), ["g2-dragon", "g2-no-pumpkin", "g3-end-fight", "g3-few-arrows", "g3-lean-kit", "g3-no-pumpkin", "z1-complete-minecraft", "z1-dragon-from-nothing", "z1-first-100"]);
  for (const s of dragon) assert.equal(s.success, DRAGON_KILLED_AND_HOME, s.id);
  // No dragon scenario stays on "still in the End".
  for (const s of dragon) assert.ok(!JSON.stringify(s.success).includes('"name":"the_end"'), s.id);
});
