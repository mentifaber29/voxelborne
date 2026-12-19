/**
 * Round chat5 (the owner, 2026-12-08): an answer beside the running work.
 *
 * A task has one conversation, and a player's line is read at its next turn. A line of the owner cut a
 * running program, so there the answer came within seconds; a tool that is no program was not cut, and the
 * line waited for it: 27 s behind the planning step, 32 s behind wait_build (which waits up to ten minutes),
 * 41 s behind build_stop (runs/2026-12-08_agent_Dieter.jsonl). And every line cut the program,
 * whatever it said: three lines of small talk cost Sara three programs.
 *
 * Now the same model answers at once in a call of its own beside the work: on a copy of the task's
 * conversation as it stands (so it knows all the task knows, and the cached prefix is the task's), with the
 * tool that runs answered "still running" in the copy, and the lines after it. What it says with the talking
 * tools is said; the work goes on. Only when it calls another tool there (it has to act, or to change its
 * work) the running work is ended early, a program cut and a wait woken, and the lines go to the task's next
 * turn as before. The task's conversation never holds the call beside it: its next turn is told in a note
 * what was said.
 *
 * On for `npm run agent` (TaskAgentOptions.answerBeside); an eval run is as before: a line cuts the program.
 */

/** A talking tool the call beside the work ran. */
export interface BesideCall {
  tool: string;
  arguments: unknown;
  result: string;
}

/** What a call beside the work came to. */
export interface BesideOutcome {
  /** The tool that ran meanwhile. */
  during: string;
  /** The talking tools it called, as they were run, in order. */
  calls: BesideCall[];
  /** The first other tool it called (not run): the model has to act, so the running work is ended early. Null: it only talked. */
  act: string | null;
  /** What it wrote besides its calls (said to nobody). */
  text: string;
  ms: number;
}

/** A call beside the work is given up after this long: the lines then go the way of before (the work is cut). */
export const BESIDE_TIMEOUT_MS = 30_000;

/** The copy's answer for the tool call that still runs. */
export const besideRunning = (seconds: number): string => `Still running (${seconds} s so far). This is not its result: that comes when it ends. See the next message.`;

/** The copy's answer for a call of the same answer that has not started. */
export const BESIDE_NOT_STARTED = "Not started yet: it runs when the call before it has ended. See the next message.";

/** cancel1: the words for cancel_task in the intro of heard lines, beside the work and in a task's next turn (Talker.forTask). */
export const CALL_OFF = " a task an owner calls off, the one you work on or one waiting in your queue (its id is in the facts), is cancel_task: saying you will not do it leaves it in the queue";

/** The first line of the message with the players' lines, for the call beside the work. */
/** `hit` (pvp1, hits.ts): a player's hit is among the lines: said so, and regard_player named with the tools that work here. */
/** `cancel` (cancel1): the agent has owners and cancel_task, named with them (the series measured a say alone without it). */
export const besideIntro = (tool: string, hit = false, cancel = false): string =>
  `${hit ? "A player hit you" : "Players spoke"} while your work runs. This is a call beside it: ${tool} is still running and goes on while you answer. Answer with say when they asked or told you something. take_task${cancel ? ", order and cancel_task" : " and order"}${hit ? " (and regard_player)" : ""} work here as ever (an order sets your task aside, and it goes on after${cancel ? `;${CALL_OFF}` : ""}). When what they said needs you to act or to change your work now (stop it, do it differently, do something else first), call the tool for it in this same answer: no other tool is run in this call, but calling one ends ${tool} early (a program is stopped, a wait ends) and gives you your next turn at once, with these lines, to do it there. Saying you will do something does not do it. When they only asked or remarked something, call no other tool: your work goes on undisturbed.`;

const called = (c: BesideCall): string => `- ${c.tool} ${JSON.stringify(c.arguments)}: ${c.result}`;

/** For the task's next turn: the lines were answered beside the work, and how. */
export function besideNote(tool: string, lines: readonly string[], outcome: BesideOutcome): string {
  if (outcome.calls.length === 0) {
    // A remark that needs no answer gets none; an answer written as plain text was said to nobody.
    return [`While ${tool} ran, players spoke, and in a call beside your work, which went on, you called no tool: nothing was said to them. Say it now if a line needs an answer:`, ...lines].join("\n");
  }
  return [
    `While ${tool} ran, players spoke to you, and you answered in a call beside your work, which went on. Nothing to answer again:`,
    ...lines,
    "What you did there:",
    ...outcome.calls.map(called)
  ].join("\n");
}

/** For the task's next turn, under the lines it now has to act on: what the call beside the work did already. */
export function besideActed(tool: string, outcome: BesideOutcome): string {
  return [
    ...(outcome.calls.length > 0 ? [`In a call beside ${tool} you did this for these lines already (do not say it twice):`, ...outcome.calls.map(called)] : []),
    `${outcome.calls.length > 0 ? "You then called" : `In a call beside ${tool} you called`} ${outcome.act} there, which did not run: ${tool} was ended early for it. Do now what these lines need.`
  ].join("\n");
}
