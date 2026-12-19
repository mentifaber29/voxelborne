// Round 21h (docs/phases/21h.md), the owner's word of 2026-12-06: new worlds always get a random seed, on the pool servers too;
// the fixed world (TEST_SEED, mcagent-eval) is the tests' alone. A short scenario runs on a test server of that seed (fw1),
// unless a server is named (MC_SERVER=n, --resume, ...): then it runs in the world that server has, which is random now.
// Most short scenarios start where the server's own locate finds their biome or structure, in any world. A few start on a
// place of the tests' seed by its coordinates, and in another world that place is not there: those are refused there, in
// words, before anything is set up, instead of running silently in the wrong world. The world is told by its client, as a
// player's is (src/core/worldSeen.ts): the login's hashed seed against the tests' seed's.
import { TEST_SEED } from "../server/pool";
import { hashedSeedOf, type WorldSeen } from "../core/worldSeen";
import { groundOf } from "./arena/knobs";
import type { Scenario } from "./scenario";

/** What of a scenario needs the tests' world: its places by coordinates of that seed. Null: it runs in any world. */
export function testWorldNeed(scenario: Pick<Scenario, "setup">, env: NodeJS.ProcessEnv = process.env): string | null {
  const setup = scenario.setup;
  const at = setup?.nether?.at;
  if (at) return `its start on a spot of that seed's Nether (${at.x}, ${at.y}, ${at.z})`;
  const pinned = (env.NETHER_START_AT ?? "").trim();
  if (setup?.nether && /^-?\d+,-?\d+,-?\d+$/.test(pinned)) return `NETHER_START_AT=${pinned}, a spot of that seed's Nether`;
  if (setup?.arena && groundOf(setup.arena, env) === "natural") return "the fortress arena on its natural ground, that seed's fortress at (10720, 14528) in the Nether";
  return null;
}

/** Null when the scenario may run in this world; else why not, in words, with the way to run it. */
export function testWorldRefusal(scenario: Pick<Scenario, "id" | "setup">, seen: WorldSeen, env: NodeJS.ProcessEnv = process.env): string | null {
  const need = testWorldNeed(scenario, env);
  if (need === null) return null;
  if (seen.hashedSeed !== null && seen.hashedSeed === hashedSeedOf(TEST_SEED)) return null;
  const world = seen.hashedSeed === null ? "a world whose seed its client was not sent" : `another world (hashed seed ${seen.hashedSeed})`;
  return (
    `${scenario.id} needs the tests' world (seed ${TEST_SEED}) for ${need}; this server has ${world}, where that place is not. ` +
    "Run it without naming a server (no MC_SERVER): the eval makes a test server of the tests' seed for it."
  );
}
