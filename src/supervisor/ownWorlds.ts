// fw3 (the owner, 2026-12-04: "adapt the control page too"): the servers of the evals that the
// Control page starts in a world of their own (runDescription.ts ownWorld).
//
// An eval of the page is one container of the box, and the box has no Docker. So the supervisor, which
// has, is the half that makes the server, as the eval's own command on the PC is for `npm run box --`
// (fw2, src/eval/boxRuns.ts): it claims a test server (src/server/testServers.ts) before the container
// starts, tells the eval which one (EVAL_GIVEN_SERVER, and EVAL_GIVEN_SEED for a whole run's world of a
// random seed; src/eval/ownServers.ts givenServer), and removes it when the container has ended, a whole
// run's world kept beside its trace.
//
// A run outlives its supervisor, so nothing here ends with it:
// - the run's container carries the slot's label (TEST_SLOT_LABEL): while it runs, nobody claims or clears
//   that slot, whoever holds its lock (testServers.ts claimTestServer, leftovers);
// - a supervisor that starts again takes the slots of its running runs over, and those of whole runs that
//   ended while it was away (the server still has the run's seed), and removes them in order;
// - a server nobody comes back for is cleared by the next claim of its slot, which keeps a whole run's
//   world where the claim wrote down (`ifGone`): under runs/ in a directory named after the seed, since the
//   supervisor does not choose where the eval writes its trace.
import path from "node:path";
import { BOX_CONTAINER } from "../container/box";
import { BOX_READY_FILE, forwardsTestServers } from "../eval/boxRuns";
import { noteWorld, pruneWorlds, traceOfSeed } from "../eval/ownServers";
import { mainCheckout, type DockerRun } from "../server/dockerPool";
import { adoptTestServer, claimTestServer, testContainer, testServer, type ClaimedServer, type IfGone } from "../server/testServers";

export const SUPERVISOR_RUN_JOB = (id: string): string => `supervisor: run ${id} in a world of its own`;

/** What the page is told when the box that is up was started before it passed on the test servers' ports. */
export const OLD_BOX_FOR_PAGE =
  "the box that is up was started before it passed on the test servers' ports, so a run in it cannot reach a server made for it: " +
  "stop the box and start it again (the Box card, or npm run box:down and npm run box:up), or choose World: a pool server's world";

export interface OwnServers {
  /** Why a run of the box cannot reach a test server now, or null. */
  boxProblem(): Promise<string | null>;
  /** Makes a test server; this process holds its slot's lock. Throws NoTestServerError in words (no slot, no room). */
  claim(o: { job: string; seed: string; difficulty: string; ifGone?: IfGone }): Promise<ClaimedServer>;
  /**
   * Takes over the slot of a run that was started before this process (the supervisor started again), or
   * null when it is another job's. `onlyWithSeed`: only when the slot's server was made with the seed (a
   * run that has ended: the slot may be anyone's by now).
   */
  adopt(o: { t: number; job: string; seed: string; onlyWithSeed: boolean }): Promise<ClaimedServer | null>;
}

/** The real thing, over Docker. One claim after the other: each counts Docker's memory before it makes its server. */
export function systemOwnServers(docker: DockerRun, env: NodeJS.ProcessEnv = process.env): OwnServers {
  let turn: Promise<unknown> = Promise.resolve();
  return {
    boxProblem: async () => {
      let ready: string;
      try {
        ready = (await docker(["exec", BOX_CONTAINER, "cat", BOX_READY_FILE], { timeoutMs: 20000 })).stdout;
      } catch {
        return "the box is not up";
      }
      return forwardsTestServers(ready) ? null : OLD_BOX_FOR_PAGE;
    },
    claim: (o) => {
      const mine = turn.then(async () => claimTestServer(docker, await mainCheckout(), env, { job: o.job, seed: o.seed, difficulty: o.difficulty, ...(o.ifGone ? { ifGone: o.ifGone } : {}) }));
      turn = mine.catch(() => undefined);
      return mine;
    },
    adopt: async (o) => {
      if (o.onlyWithSeed && (await testContainer(docker, testServer(o.t)))?.seed !== o.seed) return null;
      return adoptTestServer(docker, await mainCheckout(), env, { t: o.t, job: o.job, seed: o.seed });
    }
  };
}

/** Where a whole run's world goes when nobody can say where its trace is: under the traces, in a directory named after its seed. */
export function worldWithoutTrace(runsRoot: string, seed: string): string {
  return path.join(runsRoot, `world-of-seed-${seed}`, "run-01.world");
}

/** Where a whole run's world is kept: beside the trace that names its seed, else worldWithoutTrace. `since`: the run's start. */
export function worldPlace(runsRoot: string, seed: string, since: number): string {
  const trace = traceOfSeed(runsRoot, seed, since - 60_000);
  return trace ? trace.replace(/\.jsonl$/, ".world") : worldWithoutTrace(runsRoot, seed);
}

/** A kept world's note, and the older worlds under the same output directory pruned (EVAL_KEEP_WORLDS). Returns what went. */
export function keepNoted(world: string, what: Record<string, unknown>, env: NodeJS.ProcessEnv = process.env): string[] {
  noteWorld(world, what);
  return pruneWorlds(path.dirname(path.dirname(world)), env);
}
