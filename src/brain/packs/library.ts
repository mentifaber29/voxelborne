import fs from "node:fs";
import path from "node:path";
import { checkHelper } from "../../body/program";
import { isBuildingGoal, isSettlementGoal } from "../../build/goals";
import { TASK_MODES, taskMode } from "../../core/taskModes";

/**
 * Knowledge packs (phase 5b): facts that serve some tasks only, kept out of the system prompt
 * that every turn of every task pays for. A pack is a Markdown file in `packs/` at the root of the
 * repository, versioned with the code:
 *
 *   ---
 *   id: nether                         one word, how the model asks for it: recall("nether")
 *   title: The Nether: ...             what it is
 *   for: building a Nether portal, ... the line the memory digest shows: when it is for
 *   names: nether, blaze, fortress ... words that name it in a recall
 *   goals: nether, blaze_rod ...       words that, in what a task asks, mean it needs the pack
 *                                      (default: the names); see `taskPart`
 *   when: building                     optional, instead of goals: a test in code decides (GOAL_TESTS;
 *                                      the merge of the Windows rounds: a building or a settlement,
 *                                      not "Build a Nether portal", src/build/goals.ts)
 *                                      or a task mode's id (mode1, src/core/taskModes.ts): the pack
 *                                      is that mode's, there only for a task the router gave it
 *   dimension: the_nether              optional: it is offered while the bot is there
 *   before: nether                     optional: a goal that fits one of these packs fits this one
 *                                      too while the bot is not in that pack's dimension (5k: the
 *                                      obsidian for the portal, needed on the way in, not there)
 *   scenarios: n2-blaze-rod, ...       the scenarios that measure it
 *   ---
 *   - measured facts, as the system prompt had them
 *
 *   ## Helper <name>
 *   One line on what it does and how it is called.
 *   ```js
 *   (a, b) => { ... }
 *   ```
 *
 * A helper is checked as a saved helper is (it must load), and programs call it as
 * helpers.<name>(...) like the agent's own; a saved helper of the same name comes first. The
 * agent's own notes are the library's second source: reading a pack brings the notes on its names.
 */

export interface PackHelper {
  name: string;
  description: string;
  code: string;
}

export interface Pack {
  id: string;
  title: string;
  /** When it is for, in one line. */
  for: string;
  /** Words that name it in a recall (lower case; "_" joins words: "blaze_rod"). The id is one of them. */
  names: string[];
  /** Words that, in the part of a goal that asks for something, mark the pack as fitting the task. */
  goals: string[];
  /** A test in code (GOAL_TESTS) that decides instead of the goal words. */
  when?: string;
  /** A dimension it belongs to (the_nether, the_end): offered while the bot is there. */
  dimension?: string;
  /** Packs whose part of a task needs this one first: their goals mark it too, until the bot is in their dimension. */
  before: string[];
  scenarios: string[];
  /** The facts, as Markdown, without the helpers. */
  text: string;
  helpers: PackHelper[];
  file: string;
}

/** A pack file that does not fit the format; the message says where. */
export class PackFormatError extends Error {}

const ID = /^[a-z][a-z0-9_]{1,30}$/;

/** The tests a pack's `when:` names: what the asking part of a goal is about, decided in code. */
export const GOAL_TESTS: Record<string, { test: (goal: string) => boolean; why: string }> = {
  building: { test: isBuildingGoal, why: "a building to build" },
  settlement: { test: isSettlementGoal, why: "a settlement to build" },
  // mode1 (src/core/taskModes.ts): a pack with `when: <a task mode's id>` is that mode's alone. A mode is the router's to
  // give (the id among a route's groups); with no route no task has it, so the words never mark such a pack.
  ...Object.fromEntries(TASK_MODES.map((m) => [m.id, { test: () => false, why: m.title }]))
};

/**
 * mode1: a task mode's pack in a task that has not the mode: not listed, not offered to the step router (both read `when:`
 * against the task's groups already) and not given by recall either, so no line of it reaches another task's context.
 */
export function packClosed(pack: Pick<Pack, "when">, groups: readonly string[] | null | undefined): boolean {
  return pack.when !== undefined && taskMode(pack.when) !== null && !(groups ?? []).includes(pack.when);
}

/** Lower-case words of a text and their pairs and triples joined with "_": "blaze rods" gives blaze, rods, blaze_rods. */
export function wordsOf(text: string): Set<string> {
  const words = text.toLowerCase().split(/[^a-z0-9_]+/).filter(Boolean);
  const out = new Set<string>(words);
  for (let i = 0; i < words.length; i++) {
    if (i + 1 < words.length) out.add(`${words[i]}_${words[i + 1]}`);
    if (i + 2 < words.length) out.add(`${words[i]}_${words[i + 1]}_${words[i + 2]}`);
  }
  return out;
}

/**
 * The part of a goal that asks for something: its sentences up to the first that tells the
 * situation ("You start with a diamond pickaxe", "There is a lava pool nearby", "The crystals stand
 * on obsidian pillars"). A pack fits a task the ask names, not one the situation mentions: before
 * 5e, g1's and g2's long goals marked diamonds, endermen and obsidian ("a diamond pickaxe", "the
 * obsidian platform", "the endermen do not mind") and n1's marked diamonds.
 */
export function taskPart(goal: string): string {
  const sentences = goal.trim().split(/(?<=[.!?])\s+/).filter(Boolean);
  const asks: string[] = [];
  for (const [i, sentence] of sentences.entries()) {
    if (i > 0 && /^(you|your|there|it|its|the|a|an|this|these|they|we)\b/i.test(sentence)) break;
    asks.push(sentence);
  }
  return asks.join(" ");
}

export function parsePack(source: string, file: string): Pack {
  const m = /^---\n([\s\S]*?)\n---\n([\s\S]*)$/.exec(source.replace(/\r\n/g, "\n"));
  if (!m) throw new PackFormatError(`${file}: a pack starts with a block between two "---" lines`);
  const fields: Record<string, string> = {};
  for (const line of m[1].split("\n")) {
    const kv = /^([a-z]+):\s*(.*)$/.exec(line.trim());
    if (!kv) {
      if (line.trim()) throw new PackFormatError(`${file}: "${line}" is not "key: value"`);
      continue;
    }
    fields[kv[1]] = kv[2].trim();
  }
  for (const key of ["id", "title", "for"]) if (!fields[key]) throw new PackFormatError(`${file}: ${key} is missing`);
  if (!ID.test(fields.id)) throw new PackFormatError(`${file}: id "${fields.id}" must be one lower-case word`);
  const list = (value: string | undefined): string[] => (value ?? "").split(",").map((s) => s.trim()).filter(Boolean);
  // The text up to the first helper; each helper is a heading, a line, and a js block.
  const [text, ...helperParts] = m[2].split(/^## Helper /m);
  const helpers: PackHelper[] = helperParts.map((part) => {
    const h = /^(\w+)\n([\s\S]*?)```js\n([\s\S]*?)\n```/.exec(part);
    if (!h) throw new PackFormatError(`${file}: a helper is "## Helper <name>", a line on what it does, then a \`\`\`js block`);
    const helper = { name: h[1], description: h[2].trim().replace(/\s+/g, " "), code: h[3].trim() };
    const problem = checkHelper({ name: helper.name, code: helper.code });
    if (problem) throw new PackFormatError(`${file}: helper ${helper.name} does not load: ${problem}`);
    return helper;
  });
  const names = [...new Set([fields.id, ...list(fields.names).map((n) => n.toLowerCase())])];
  if (fields.when !== undefined && !GOAL_TESTS[fields.when]) throw new PackFormatError(`${file}: when "${fields.when}" is none of ${Object.keys(GOAL_TESTS).join(", ")}`);
  if (fields.when !== undefined && fields.goals !== undefined) throw new PackFormatError(`${file}: when and goals together; when decides alone`);
  const goals = fields.when !== undefined ? [] : fields.goals !== undefined ? [...new Set([fields.id, ...list(fields.goals).map((n) => n.toLowerCase())])] : names;
  return {
    id: fields.id,
    title: fields.title,
    for: fields.for,
    names,
    goals,
    ...(fields.when !== undefined ? { when: fields.when } : {}),
    ...(fields.dimension ? { dimension: fields.dimension } : {}),
    before: list(fields.before).map((n) => n.toLowerCase()),
    scenarios: list(fields.scenarios),
    text: text.trim(),
    helpers,
    file
  };
}

export class PackLibrary {
  /** What `load` skipped and why (a file that does not fit, a second pack of an id, a missing directory). */
  readonly problems: string[] = [];

  constructor(readonly packs: readonly Pack[]) {
    const ids = new Set<string>();
    const helperNames = new Set<string>();
    for (const pack of packs) {
      if (ids.has(pack.id)) throw new PackFormatError(`two packs have the id "${pack.id}"`);
      ids.add(pack.id);
      for (const h of pack.helpers) {
        if (helperNames.has(h.name)) throw new PackFormatError(`two packs have a helper "${h.name}"`);
        helperNames.add(h.name);
      }
    }
  }

  /**
   * Every `*.md` file of a directory; none when it does not exist. A file that does not fit the
   * format, or repeats an id or a helper name of an earlier one, is skipped and said in `problems`:
   * one bad pack must not stop every agent start and eval run.
   */
  static load(dir: string): PackLibrary {
    let files: string[] = [];
    const problems: string[] = [];
    try {
      files = fs.readdirSync(dir).filter((f) => f.endsWith(".md")).sort();
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
      problems.push(`no pack directory at ${dir}: no knowledge packs`);
    }
    const packs: Pack[] = [];
    const ids = new Set<string>();
    const helperNames = new Set<string>();
    for (const f of files) {
      const file = path.join(dir, f);
      let pack: Pack;
      try {
        pack = parsePack(fs.readFileSync(file, "utf8"), file);
      } catch (error) {
        problems.push(`skipped ${file}: ${error instanceof Error ? error.message : String(error)}`);
        continue;
      }
      const taken = ids.has(pack.id) ? `the id "${pack.id}"` : pack.helpers.find((h) => helperNames.has(h.name)) ? `a helper name of an earlier pack` : null;
      if (taken) {
        problems.push(`skipped ${file}: ${taken} is taken`);
        continue;
      }
      ids.add(pack.id);
      for (const h of pack.helpers) helperNames.add(h.name);
      packs.push(pack);
    }
    const library = new PackLibrary(packs);
    library.problems.push(...problems);
    return library;
  }

  static empty(): PackLibrary {
    return new PackLibrary([]);
  }

  get(id: string): Pack | null {
    return this.packs.find((p) => p.id === id.toLowerCase()) ?? null;
  }

  /** The packs a query names: by id first, then by one of their names. */
  named(query: string): Pack[] {
    const words = wordsOf(query);
    const byId = this.packs.filter((p) => words.has(p.id));
    const byName = this.packs.filter((p) => !byId.includes(p) && p.names.some((n) => words.has(n)));
    return [...byId, ...byName];
  }

  /**
   * Which packs fit a goal (by the words of what it asks, `taskPart`, against each pack's goal
   * words) and where the bot is (a pack's dimension), with why.
   *
   * rt2: with `step` the goal's words decide nothing: the packs are the ones the step router named for
   * the plan step in progress (src/brain/stepRouter.ts; null: no step yet, none), a `when:` pack is its
   * group's as before, and where the bot is stays code's mark. The words (and `before:`) are the net:
   * no `step` given, which is a process without a router.
   */
  fitting(goal: string, dimension: string | null, groups?: readonly string[], step?: { title: string; packs: readonly string[] } | null): Array<{ pack: Pack; why: string[] }> {
    const asks = taskPart(goal);
    const words = wordsOf(asks);
    const out: Array<{ pack: Pack; why: string[] }> = [];
    for (const pack of this.packs) {
      const when = pack.when !== undefined ? GOAL_TESTS[pack.when] : undefined;
      // w10: a pack with `when:` stands for a tool group of that name. With a route its group decides (the
      // router read the task); without one, the test in code, as before.
      const fits = when ? (groups ? groups.includes(pack.when ?? "") : when.test(asks)) : false;
      const byWords = (): string[] => pack.goals.filter((n) => words.has(n)).map((n) => n.replace(/_/g, " "));
      const byStep = (): string[] => (step?.packs.includes(pack.id) ? [`your plan's step "${step.title}"`] : []);
      const why = when ? (fits ? [when.why] : []) : step !== undefined ? byStep() : byWords();
      if (dimension && pack.dimension === dimension) why.push(`you are in ${dimension}`);
      if (why.length > 0) out.push({ pack, why });
    }
    if (step !== undefined) return out;
    // A pack needed before another's part (obsidian before the Nether): marked with it while the bot
    // is not yet where that part is; with the dimension unknown, not (the goal's own words still mark it).
    for (const pack of this.packs) {
      if (out.some((f) => f.pack === pack) || !dimension) continue;
      const after = out.filter((f) => pack.before.includes(f.pack.id) && f.pack.goals.some((n) => words.has(n)) && f.pack.dimension !== dimension);
      if (after.length > 0) out.push({ pack, why: after.map((f) => `before ${f.pack.id}`) });
    }
    return out;
  }

  /** Every pack's helpers, for programs. */
  helpers(): PackHelper[] {
    return this.packs.flatMap((p) => p.helpers);
  }
}

/** src/brain/packs -> the repository root, the same from tsx and from dist/. */
const SHIPPED_DIR = path.resolve(__dirname, "..", "..", "..", "packs");
let shipped: PackLibrary | null = null;

/** Problems already said, so each is said once per process. */
const said = new Set<string>();

/**
 * The packs shipped in the repository (`packs/`, or BRAIN_PACKS_DIR), read once. What `load`
 * skipped (a bad file, a missing directory) is said once on stderr through `warn`.
 */
export function shippedPacks(env: NodeJS.ProcessEnv = process.env, warn: (line: string) => void = (line) => console.warn(line)): PackLibrary {
  const dir = (env.BRAIN_PACKS_DIR ?? "").trim() || SHIPPED_DIR;
  if (dir === SHIPPED_DIR && shipped) return shipped;
  const library = PackLibrary.load(dir);
  for (const problem of library.problems) {
    if (said.has(problem)) continue;
    said.add(problem);
    warn(`knowledge packs: ${problem}`);
  }
  if (dir === SHIPPED_DIR) shipped = library;
  return library;
}

/** The pack as the model reads it: its title, when it is for, the facts, its helpers, and the agent's own notes on it. */
export function packText(pack: Pack, notes: ReadonlyArray<{ topic: string; text: string }> = []): string {
  const lines = [`Pack "${pack.id}": ${pack.title}. For ${pack.for}.`, pack.text];
  if (pack.helpers.length > 0) {
    lines.push("Helpers it brings (programs call them as helpers.<name>(...)):");
    for (const h of pack.helpers) lines.push(`- helpers.${h.name}: ${h.description}`);
  }
  if (notes.length > 0) {
    lines.push("Your own notes on it:");
    for (const n of notes) lines.push(`- ${n.topic}: ${n.text}`);
  }
  return lines.join("\n");
}
