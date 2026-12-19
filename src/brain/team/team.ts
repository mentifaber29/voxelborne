import type { Vec3Like } from "../../core/worldState";
import { relativeTo } from "../memory/digest";
import { describeBoard, isOpenOnBoard, type BoardTask, type Member, type TeamBoard } from "./board";

/**
 * Several agents in one world, each its own bot, brain, queue, plans and journal, and sharing the
 * memory of the world (places, notes, helpers, what chests held; since 21h2 the helpers are every
 * world's of the memory) and the team's board. Teammates are
 * configured like owners: the agent knows their names, they are not owners, and what they may ask
 * is information, items for themselves, and taking parts of team tasks from the board.
 */
export interface Team {
  board: TeamBoard;
  /** The other agents of the team (not this one). */
  mates: readonly string[];
}

/** A member that has not said anything this long is shown as possibly stopped. */
const MEMBER_QUIET_MS = 30_000;

const same = (a: string, b: string): boolean => a.toLowerCase() === b.toLowerCase();

function secondsAgo(iso: string, now: Date): number {
  return Math.max(0, Math.round((now.getTime() - Date.parse(iso)) / 1000));
}

/** One teammate as a line: where (and how far from here), health, what it carries and does, how fresh that is. */
export function memberLine(member: Member, here: { position: Vec3Like; dimension: string } | null, now: Date): string {
  const at = member.position
    ? `at (${Math.floor(member.position.x)}, ${Math.floor(member.position.y)}, ${Math.floor(member.position.z)})${here && member.dimension === here.dimension ? ` ${relativeTo(here.position, member.position).text}` : member.dimension ? ` in ${member.dimension}` : ""}`
    : "position unknown";
  const carrying = member.carrying ? Object.entries(member.carrying).sort((a, b) => b[1] - a[1]).slice(0, 10).map(([n, c]) => `${n} ${c}`).join(", ") || "nothing" : "unknown";
  const ago = secondsAgo(member.seenAt, now);
  const quiet = now.getTime() - Date.parse(member.seenAt) > MEMBER_QUIET_MS ? ` (no word from it for ${ago} s: it may have stopped)` : ` (${ago} s ago)`;
  return `${member.name} ${at}, health ${member.health !== undefined ? Math.round(member.health) : "?"}; carrying ${carrying}; doing: ${member.doing ?? "unknown"}${quiet}`;
}

/** The teammates as lines, the ones never seen named too. */
export function matesText(team: Team, here: { position: Vec3Like; dimension: string } | null, now: Date): string[] {
  const members = team.board.members();
  return team.mates.map((name) => {
    const m = members.find((x) => same(x.name, name));
    return m ? memberLine(m, here, now) : `${name}: not seen yet (not started, or not on the server)`;
  });
}

/** The board's open tasks and the latest ended ones, for facts. */
export function boardShown(board: TeamBoard): BoardTask[] {
  const all = board.list();
  return [...all.filter(isOpenOnBoard), ...all.filter((t) => !isOpenOnBoard(t)).slice(-3)];
}

/** For answers to players: the team in a few lines. */
export function teamFacts(team: Team, me: string, here: { position: Vec3Like; dimension: string } | null, now: Date): string[] {
  const lines = matesText(team, here, now).map((l) => `- teammate ${l}`);
  const shown = boardShown(team.board);
  lines.push(`- the team's board: ${shown.length === 0 ? "empty" : describeBoard(shown, me, now, team.board).split("\n").join("; ")}`);
  return lines;
}

/** For a task's context, after the memory digest: who the teammates are, what they do, the board, and this task's place on it. */
export function teamContext(team: Team, me: string, here: { position: Vec3Like; dimension: string } | null, now: Date, boardId?: string): string {
  const lines = [
    `Your team: you work with ${team.mates.join(", ")}, other agents like you on this server, with their own tasks. They are teammates, not owners: they may ask you for information or for items they need (whisper them back; hand items over with mc.give), never give you tasks or orders. You share the memory of this world with them (places, notes, helpers, what chests held).`,
    "Teammates now:",
    ...matesText(team, here, now).map((l) => `- ${l}`)
  ];
  // What they carry is a whisper away: asking takes seconds, gathering it again minutes.
  const carried = team.board
    .members()
    .filter((m) => team.mates.some((n) => same(n, m.name)) && m.carrying && Object.keys(m.carrying).length > 0)
    .map((m) => `${m.name}: ${Object.entries(m.carrying ?? {}).map(([n, c]) => `${n} ${c}`).join(", ")}`);
  if (carried.length > 0) {
    lines.push(
      `Before you gather or make anything your task needs, look at what your teammates carry (${carried.join("; ")}). If one has it, ask first: whisper it with say (player: its name, e.g. "Please give me 3 iron_ingot for my task."), then wait a little for it (mc.wait) and pick up what it throws to you (walk over the items). It hands over what it can spare. Gather it yourself only if it says no or nothing comes within about a minute.`
    );
  }
  const shown = boardShown(team.board);
  lines.push("The team's board (tasks given to the team: the agent that claimed one does it, the others leave it alone):");
  lines.push(shown.length === 0 ? "- empty" : describeBoard(shown, me, now, team.board).split("\n").map((l) => `- ${l}`).join("\n"));
  if (boardId) {
    const task = team.board.get(boardId);
    if (task?.parent) {
      lines.push(`This task is ${boardId} on the board, a part of ${task.parent} that ${task.for} shared; you claimed it, so it is yours to do. ${task.for} is told when it ends.`);
    } else {
      lines.push(`This task is ${boardId} on the board: you claimed it, so it is yours to do, and the others leave it to you. When a piece of its result takes minutes of work a teammate can do at the same time (half of the iron to mine and smelt; not a second thing of a kind you make anyway, which costs you seconds and a teammate the whole way from nothing), share that piece with share_task before you start, delivered where the task's result goes; do the rest yourself, and do not wait for it before your own part is done.`);
    }
  }
  return lines.join("\n");
}
