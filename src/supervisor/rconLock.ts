// RCON under the server's lock, for more than the difficulty (stage 6: ServerReplay's recording). The
// rule is difficulty.ts's, and this is its code made general, not a second way:
//
// - only while the supervisor itself holds the server's lock, taken with the lock's own code
//   (src/server/lock.ts tryAcquire, for lockTargetOf's file, which every other look reads); another job's
//   lock means nothing is connected and nothing sent (RCON shares one buffer per server);
// - the commands are made by the caller from closed sets (replay.ts), never from a request's text, and
//   checked once more here: one line each, of the characters a command of the supervisor's has;
// - the password read from the checkout's .env by the caller at that moment, given to the RCON client
//   and to nothing else; the port the pool's, on 127.0.0.1;
// - one connection, the commands in order, closed, and the lock given back for sure (releaseFully).
import { ServerBusyError, describeHolder, lockDir, tryAcquire, type AcquireOptions, type LockTarget } from "../server/lock";
import { POOL_NUMBER_PATTERN, poolServer } from "../server/pool";
import { RconClient } from "../server/rcon";
import { lockTargetOf, releaseFully, type HeldLock, type RconLike } from "./difficulty";
import { Refusal } from "./supervisor";

export interface LockedRconOptions {
  /** RCON_PASSWORD of the checkout's .env, read at this moment; empty: nothing is tried. */
  password: string;
  env?: NodeJS.ProcessEnv;
  acquire?: (target: LockTarget, job: string) => HeldLock | ServerBusyError;
  lockOptions?: AcquireOptions;
  connect?: (o: { host: string; port: number; password: string; timeoutMs: number }) => Promise<RconLike>;
  clean?: (text: string) => string;
  releaseMs?: number;
  /** Called right before command i is written (ctl4's review, point 3a: a recording is tracked from the moment its start is sent). */
  beforeSend?: (i: number, command: string) => void;
  /** Called with command i's answer before the next is sent; a throw sends nothing further (the difficulty confirmed before the start). */
  afterAnswer?: (i: number, answer: string) => void;
}

/**
 * Every job text the supervisor writes into a lock file (ctl4's review, point 8): Running may clear such a
 * lock when its holder is this supervisor's process and nothing of the supervisor uses the server now.
 */
export const SUPERVISOR_JOB = new RegExp(
  `^supervisor: (?:difficulty (?:peaceful|easy|normal|hard) before run [0-9a-f]{12}|(?:difficulty (?:peaceful|easy|normal|hard) and )?recording before run [0-9a-f]{12}|recording on server ${POOL_NUMBER_PATTERN}|recording end after run [0-9a-f]{12}|replay status of server ${POOL_NUMBER_PATTERN}|reset world of server ${POOL_NUMBER_PATTERN}|world API on server ${POOL_NUMBER_PATTERN}|admin mode on server ${POOL_NUMBER_PATTERN})$`
);

/** An RCON client that gave up waiting for an answer: the server may still answer into the shared buffer later. */
export const isRconTimeout = (error: unknown): boolean => /timed out|no reply within/i.test(error instanceof Error ? error.message : String(error));

/** A command of the supervisor's: one line of letters, digits, spaces and `_:.,'-`, at most 200 characters. */
const COMMAND = /^[a-z][a-z0-9 _:.,'-]{0,199}$/i;
/** A job's text: what the lock file says the supervisor does. */
const JOB = /^supervisor: [a-z0-9 _:.,-]{1,120}$/i;

export interface LockedAnswers {
  /** Each command's answer, its white space made single, at most 2,000 characters. */
  answers: string[];
}

/**
 * Sends `commands` to pool server n's RCON under its lock (job `job`), in order, on one connection.
 * `what` names it in a refusal ("its recording was not started"). Throws a Refusal (409) when another job
 * holds the lock, when the lock could not be given back, and when no password is set.
 */
export async function sendUnderLock(n: number, job: string, commands: readonly string[], what: string, o: LockedRconOptions): Promise<LockedAnswers> {
  if (commands.length === 0 || commands.length > 4 || commands.some((c) => !COMMAND.test(c))) throw new Error("the supervisor sends one to four commands of its own");
  if (!JOB.test(job)) throw new Error("a lock's job names what the supervisor does");
  if (!o.password) throw new Refusal(409, `RCON_PASSWORD is not set in the checkout's .env: ${what}`);
  const env = o.env ?? process.env;
  const target = lockTargetOf(n, env);
  const options: AcquireOptions = { dir: lockDir(env), ...o.lockOptions };
  const taken = o.acquire ? o.acquire(target, job) : tryAcquire(target, job, options);
  const clean = o.clean ?? ((t: string) => t);
  if (taken instanceof ServerBusyError) throw new Refusal(409, `server ${n} is in use by ${clean(describeHolder(taken.holder)).slice(0, 400)}: ${what}`);
  const answers: string[] = [];
  let failure: unknown = null;
  try {
    const connect = o.connect ?? ((c) => RconClient.connect(c));
    const rcon = await connect({ host: "127.0.0.1", port: poolServer(n).rconPort, password: o.password, timeoutMs: 4000 });
    try {
      for (const [i, command] of commands.entries()) {
        o.beforeSend?.(i, command);
        const answer = clean((await rcon.send(command)).replace(/[ \t]+/g, " ").trim().slice(0, 2000));
        answers.push(answer);
        o.afterAnswer?.(i, answer);
      }
    } finally {
      rcon.close();
    }
  } catch (error) {
    failure = error;
  }
  const given = await releaseFully(taken, o.releaseMs);
  if (failure) throw failure;
  if (!given) throw new Refusal(409, `server ${n}'s lock could not be given back (${target.host}:${target.port}'s lock file is held open by another program): it is tried again in the background`);
  return { answers };
}
