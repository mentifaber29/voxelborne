import type { ToolDefinition } from "../brain/llm/types";
import { Waker, type ToolHandler } from "../brain/toolHandler";
import type { BuildBody } from "./agentTools";
import type { BlockData } from "./blockData";
import { keepClear } from "../body/keepClear";
import { SITE_RULES_SAID } from "../body/siteRules";
import { densitySaid, sitesOf, type PackageTools } from "./packageTools";
import { PlannerClient, type DistrictView, type PlanView, type TownMessage, type TownView } from "./planner";
import { botWorldReader, teamWorldReader, worldApiAnswerer, type WorldReader } from "./worldApi";
import { lentEyes, startWorldEyes, type WorldEyes } from "./worldEyes";

/**
 * A town in districts, as the agent's tools (round ct2; the design is docs/plans/town-districts.md).
 *
 * A settlement is one model answer of the planner and one bot's sight. A town is planned in
 * districts instead: the planner names them in one small answer and lays them out (the pipeline's
 * town.py and town_layout.py, ct1), and each district is a settlement of its own that its **site
 * manager** plans where it stands and builds with its own sub-agents. Every site manager is a whole
 * agent process (the owner, 2026-11-30: "every site manager basically a whole agent node process
 * of its own ... each with entirely its own sub-agents"), and the managers share one thing, the
 * planner: which district is whose, what the town looks like now, what they say to each other, and
 * the questions about a district's ground. So nothing here reads a file another manager wrote or
 * opens a port for it, and a manager's process may run on another machine.
 *
 * Three tools beside the package tools: `plan_town` (the agent that got the task: the districts),
 * `plan_district` (every site manager: its district, planned where it stands), `message_manager`
 * (managers among themselves; a builder's line stays its own manager's, message_agent). What the
 * town looks like is told by code (pending, context): no message is needed for status.
 *
 * A handler beside PackageTools, not inside it: packageTools.ts is the settlement's (w5 to w14),
 * and a task without a town gets none of this (the router's group `town`).
 */

export interface TownToolsOptions {
  planner: PlannerClient;
  body: BuildBody;
  data: BlockData;
  /** The agent's name at the planner (the bot's): a site manager's name. */
  agent: string;
  /** This agent's package tools: a district's plan is built as a settlement's is. */
  packages: PackageTools;
  log?: (event: Record<string, unknown>) => void;
  /**
   * ct3: once a town this agent asked for is planned (or found again after a restart): start the
   * other site managers. `managers` is how many the owner named in all (null: the default). Returns
   * a sentence for the tool's answer, or null.
   */
  onTown?: (town: TownView, managers: number | null) => Promise<string | null>;
  /** How many site managers build at the same time where the owner named no number (BRAIN_TOWN_MANAGERS); absent: not said. */
  managers?: number;
  /** The readers a district's ground is read through; default this agent's own bot. */
  readers?: () => readonly WorldReader[];
  /** How often the town and the mailbox are looked at. Default 15 s. */
  pollMs?: number;
  /** How often a town or district being planned is looked at. Default 3 s. */
  planPollMs?: number;
  /** How long a town's districts may take to be named. Default 5 min. */
  townTimeoutMs?: number;
  /** How long a district may take to be planned. Default 20 min. */
  districtTimeoutMs?: number;
  /** How near the district's middle its manager has to stand. Default 24 blocks. */
  near?: number;
}

/** How near its district's middle a site manager stands for its ground to be read (the design's section 6). */
export const DISTRICT_NEAR = 24;

const PLAN_TOWN: ToolDefinition = {
  name: "plan_town",
  description:
    "Asks the build planner for a town: more buildings than one settlement holds (dozens to hundreds), planned in districts. Describe the town as you would to an architect: what it is, its parts (a market, a harbour, a craft quarter), the style and the materials (name blocks that can be had), and how many buildings in all. When the town is to have a wall round it, say so in the description with the wall's block and height (\"a wall of stone bricks round the whole town, five blocks high\"): the planner plans it as one closed wall with towers and gates, and the districts' teams build it as work packages; name no wall, wall tower or gatehouse as a building of a district. Give its place: x and z are the middle of the first district, the town's heart; the other districts lie round it, and the town takes the ground its buildings need. The planner names the districts and lays them out, not yet their buildings. Each district is then planned and built by a site manager: you are the first one's, and other site managers (agents of their own, each with its own builders) take the others. Afterwards go to your district's middle and call plan_district. For one village of a few buildings use plan_settlement.",
  parameters: {
    type: "object",
    properties: {
      description: { type: "string", description: "The town in your words: \"a harbour town: a market with the town hall, the harbour with warehouses, a craft quarter, houses up the hill; weathered spruce and cobblestone\"." },
      buildings: { type: "integer", description: "How many buildings the town is to have in all." },
      x: { type: "integer", description: "The middle of the town's heart." },
      z: { type: "integer", description: "The middle of the town's heart." },
      managers: { type: ["integer", "null"], description: "How many site managers build at the same time, you included, when the owner named a number; null: the planner's side decides. More districts than managers are built one after the other." },
      builders: { type: ["integer", "null"], description: "How many builders each site manager is to have beside itself, when the owner named a number (\"each site manager builds its district with 3 builders\": 3); null: each manager's planning step decides." },
      blocks: {
        type: ["array", "null"],
        items: { type: "string" },
        description: "The blocks the buildings may be made of: those you can take (a chest's). Every building's design is told to use only these. null: the designer is free."
      }
    },
    required: ["description", "buildings", "x", "z", "managers", "builders", "blocks"],
    additionalProperties: false
  }
};

const PLAN_DISTRICT: ToolDefinition = {
  name: "plan_district",
  description:
    "Makes you the site manager of a district of the town and plans it where you stand: the planner gives you the next district that has no manager (or the one you hold), reads its ground through your eyes, plans its buildings and lanes, and joins its main streets to the neighbouring districts' at the edges. Stand in the district's middle; the answer names it when you are too far. Planning takes a few minutes. Then its work packages come as a settlement's do: split the building among your sub-agents with plan_split, and build with work_packages, take_package and wait_build until the planner has none left. Stay within about 100 blocks of the district while the planner is at work on it, because it reads the ground of each building through you: send builders for materials. When your district is built, call it again for the next one; it says when the town has none left.",
  parameters: {
    type: "object",
    properties: {
      town: { type: ["string", "null"], description: "The town's id (town_...) when your task names one; null: the town you asked for or work in." },
      wait_seconds: { type: ["integer", "null"], description: "When every district has its manager and the town is not built yet: wait up to this many seconds (10 to 600) for a district to come free or the town to be built. null: answer at once." }
    },
    required: ["town", "wait_seconds"],
    additionalProperties: false
  }
};

const MESSAGE_MANAGER: ToolDefinition = {
  name: "message_manager",
  description:
    "Sends a message to another site manager of your town (each builds a district with builders of its own), or to all of them: materials you can spare or need, a builder to lend, something at the edge your districts share. They read it at their next turn; it does not stop what they do. What the town looks like (which district is planned or built, by whom) you are told without asking. Your own builders are reached with message_agent, players with say.",
  parameters: {
    type: "object",
    properties: {
      to: { type: ["string", "null"], description: "The site manager's name; null: all site managers of the town." },
      text: { type: "string", description: "The message, plain words." }
    },
    required: ["to", "text"],
    additionalProperties: false
  }
};

export const TOWN_TOOLS: readonly ToolDefinition[] = [PLAN_TOWN, PLAN_DISTRICT, MESSAGE_MANAGER];

/** The sentence that is a site manager's whole task (ct3 starts a manager with it; a person may too). */
export function managerGoal(town: { id: string; name: string }): string {
  return `Work as a site manager of the town ${town.name} (${town.id} at the build planner): plan a district of it with plan_district and build it with your sub-agents, district after district, until the town has none left.`;
}

/** How much of the owner's task goes into the message to the other site managers (the planner takes 2,000 characters). */
const OWNERS_WORDS_MAX = 1500;

/**
 * ct12: what the agent that asked for a town tells the town's other site managers once: its own
 * task, word for word. Their task is one sentence (managerGoal) that says nothing of what the owner
 * asked of every manager. The town's run of 2026-12-01: "each site manager builds its district with
 * 3 builders ... all materials stand ready in chests" was the first manager's task alone; one of the
 * others took no builder at first and one sent a builder to stock a chest with wood, until the
 * owner's note was sent to all of them by hand, through the planner's messages. This is that note.
 * Null for a task that is itself a site manager's sentence (nothing of an owner's to pass on).
 */
export function ownersWordsFor(task: string, town: { id: string }): string | null {
  const words = task.trim().replace(/\s+/g, " ");
  if (!words || /^Work as a site manager of the town /.test(words)) return null;
  const cut = words.length > OWNERS_WORDS_MAX ? `${words.slice(0, OWNERS_WORDS_MAX)} ...` : words;
  return `The owner's task for this town, word for word as I got it: "${cut}" What it says of how the town is built (builders for each site manager, materials, style) holds for every site manager. The town itself is planned (${town.id}): ask for no other.`;
}

/**
 * ct32: a district's own ground and its own store, in a sentence for its manager and for the
 * planning step that writes its builders' goals. The castle town of 2026-12-01: every manager's
 * planning step read the castle district's chests in the world's shared places (the only chests
 * anybody had looked into by then) and wrote them into its builders' goals as "the district's
 * supply chests"; a builder of the church walked a hundred blocks to them. "" for a district with
 * no ground yet.
 */
export function groundSaid(district: DistrictView): string {
  const rect = district.rect;
  if (!rect) return "";
  const ground = `${district.title}'s ground is x ${rect[0]} to ${rect[0]! + rect[2]! - 1}, z ${rect[1]} to ${rect[1]! + rect[3]! - 1}`;
  const chests = (district.store ?? []).filter((c) => c.length >= 3);
  const store = chests.length > 0
    ? `its own store (tools and food for its team) is the chest${chests.length === 1 ? "" : "s"} at ${chests.slice(0, 4).map((c) => `(${c[0]}, ${c[1]}, ${c[2]})`).join(" ")}`
    : "it has no store of its own that the planner knows of";
  return `${ground}; ${store}. A chest outside that ground is another district's: name none as this district's in a builder's task.`;
}

export class TownTools implements ToolHandler {
  readonly tools: readonly ToolDefinition[] = TOWN_TOOLS;
  private town: TownView | null = null;
  /** chat5: plan_district's waits (for a district to come free, for its planning) can be woken; the planner goes on. */
  private readonly waker = new Waker();

  wake(reason: string): boolean {
    return this.waker.wake(reason);
  }

  /** The district this agent holds now (its key), once the planner gave it one. */
  private mine: string | null = null;
  private eyes: WorldEyes | null = null;
  private timer: NodeJS.Timeout | null = null;
  private news: string[] = [];
  /** The number of the last message read; null until the first fetch (the planner then knows where this manager left off). */
  private lastSeq: number | null = null;
  private looked = false;
  private holds = 0;
  private nextHeld = false;
  private closed = false;
  private looks = 0;
  /** The other districts' plans whose ground this process keeps clear, by plan id. */
  private readonly kept = new Set<string>();
  /** The task these tools serve now, in its owner's words (ct12). */
  private task = "";

  constructor(private readonly options: TownToolsOptions) {}

  /** The task the tools are handed out for: what its owner asked, word for word. */
  setTask(goal: string): void {
    this.task = goal.trim();
  }

  /** The town this agent works in, as last read. */
  get current(): TownView | null {
    return this.town;
  }

  async execute(name: string, args: unknown): Promise<string> {
    const a = (args ?? {}) as Record<string, unknown>;
    try {
      switch (name) {
        case "plan_town":
          return await this.planTown(a);
        case "plan_district":
          return await this.planDistrict(typeof a.town === "string" ? a.town.trim() : "", typeof a.wait_seconds === "number" ? a.wait_seconds : 0);
        case "message_manager":
          return await this.message(typeof a.to === "string" ? a.to.trim() : "", typeof a.text === "string" ? a.text.trim() : "");
        default:
          return `Error: no tool ${name}.`;
      }
    } catch (error) {
      return `Error: ${error instanceof Error ? error.message : String(error)}`;
    }
  }

  pending(): string | null {
    const news = this.news;
    this.news = [];
    return news.length > 0 ? news.join("\n") : null;
  }

  context(): string {
    const town = this.town;
    if (!town) return "";
    const mine = this.myDistrict();
    const others = town.districts.filter((d) => d.manager && !same(d.manager, this.options.agent)).map((d) => `${d.manager} (${d.title})`);
    return [
      `You are a site manager of the town ${town.name} (${town.id}): ${town.planned} buildings in ${town.districts.length} districts.`,
      mine ? `Your district: ${describe(mine)}.` : "You hold no district now: plan_district gives you the next one without a manager.",
      mine && mine.state === "fixed" ? groundSaid(mine) : "",
      `The districts: ${town.districts.map((d) => `${d.title} ${stateOf(d)}`).join("; ")}.`,
      others.length > 0 ? `The other site managers (message_manager): ${others.join(", ")}.` : ""
    ]
      .filter(Boolean)
      .join(" ");
  }

  /**
   * ct4: what a town means for a split. Run ct4-1 (2026-11-30): the first manager split its task
   * before it had asked for the town, and the planning step, which knew a settlement's packages and
   * nothing of a town, made one sub-agent the "manager of the craft quarter" and told the parent to
   * use plan_settlement. A town's other site managers are processes that plan_town starts.
   */
  splitHint(): string | null {
    const town = this.town;
    const rule = "A town's site managers are never sub-agents: plan_town starts the other site managers itself, each a player of its own with its own builders, and each plans and builds its own district. No sub-agent plans or manages a district, and none works in a district of another site manager.";
    if (!town) {
      return `This task is a town in districts (plan_town, plan_district). ${rule} The parent has not asked for the town yet, so there is nothing to hand out: decide against a split now. The parent first calls plan_town, then plan_district for its own district, and splits the building of that district among builders afterwards.`;
    }
    const mine = this.myDistrict();
    const planned = mine?.state === "fixed";
    const builders = typeof town.builders === "number" ? town.builders : null;
    return [
      `The parent is a site manager of the town ${town.name}${mine ? `, of its district ${mine.title}` : ""}. ${rule}`,
      planned
        ? `Sub-agents here are builders of ${mine!.title} only: its work packages are the ones work_packages lists for them.`
        : "The parent's district is not planned yet (plan_district): until then there are no packages to hand out, so decide against a split now.",
      planned && builders !== null && builders > 0 ? `The owner asked for ${builders} builder${builders === 1 ? "" : "s"} for every site manager of this town: the district's packages are work for all of them at once.` : "",
      planned ? groundSaid(mine!) : ""
    ]
      .filter(Boolean)
      .join(" ");
  }

  /**
   * ct32: the owner's "each site manager builds its district with N builders" is the town's
   * (plan_town's `builders`), and a manager's task is one sentence that says nothing of it: the
   * castle town of 2026-12-01 had 3, 3, 2 and 1 builders for "3 builders" each. So the hive is told
   * here: N and the manager. Only once its district is planned: before, there is nothing to split.
   */
  askedAgents(): number | null {
    const builders = this.town?.builders;
    if (typeof builders !== "number" || builders < 1) return null;
    return this.myDistrict()?.state === "fixed" ? builders + 1 : null;
  }

  holdFinish(success: boolean): string | null {
    const town = this.town;
    if (!success || !town || town.built) return null;
    const free = town.districts.filter((d) => !d.progress.built && !d.held);
    const mine = this.myDistrict();
    if (free.length > 0 && (!mine || mine.progress.built) && !this.nextHeld) {
      this.nextHeld = true;
      return `The town still has ${free.length} district${free.length === 1 ? "" : "s"} without a site manager (${free.map((d) => d.title).join(", ")}): plan_district gives you the next one.`;
    }
    // The agent that asked for the town: its task is the town, not its own district.
    if (same(town.owner, this.options.agent) && this.holds < 2) {
      this.holds++;
      const open = town.districts.filter((d) => !d.progress.built).map((d) => `${d.title} (${d.manager || "no manager"}, ${stateOf(d)})`);
      return `The town is not built yet: ${open.join("; ")}. plan_district with wait_seconds waits for the town; call finish again to end anyway.`;
    }
    return null;
  }

  /** Stops looking and fetching (the task ended, or the agent leaves). */
  async close(): Promise<void> {
    this.closed = true;
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
    this.eyes?.stop();
    this.eyes = null;
    for (const planId of this.kept) keepClear(`town:${planId}`, []);
    this.kept.clear();
  }

  /**
   * A task taken up again (PackageTools' first work_packages asks): the district this agent holds
   * and whose plan stands is followed again, its ground's questions fetched again. News for the model.
   */
  async resume(): Promise<string | null> {
    if (this.looked || this.town) return null;
    this.looked = true;
    const town = await this.findTown("");
    if (!town) return null;
    await this.follow(town);
    // ct12: the agent that asked for the town starts its other site managers here too. Its process
    // was started again, the managers it had started ended with it, and plan_town, which starts
    // them, is not called by a task that goes on (the town's run of 2026-12-01: they were started
    // again by hand). Those at work are left alone (TownManagers.start).
    const others = same(town.owner, this.options.agent) && !town.built ? await this.startOthers(town, null) : null;
    const withOthers = (text: string): string => (others ? `${text} ${others}` : text);
    const mine = town.districts.find((d) => same(d.manager, this.options.agent) && !d.progress.built);
    if (!mine) return others ? `The town ${town.name} you asked for is not built yet. ${others}` : null;
    this.mine = mine.key;
    this.look(town, mine);
    if (mine.state !== "fixed" || !mine.planId) return withOthers(`You are the site manager of ${mine.title} of the town ${town.name}, which is not planned yet: plan_district plans it.`);
    await this.options.packages.followPlan(mine.planId, `${mine.title} of ${town.name}`, town.id);
    return withOthers(`You are the site manager of ${mine.title} of the town ${town.name} (asked for before this task was taken up again). It goes on: its work packages are yours and your builders'.`);
  }

  /** The town's other site managers, started by this agent's process (TownToolsOptions.onTown); the sentence for the model, or null. */
  private async startOthers(town: TownView, managers: number | null): Promise<string | null> {
    try {
      return (await this.options.onTown?.(town, managers)) ?? null;
    } catch (error) {
      return `The other site managers could not be started: ${error instanceof Error ? error.message : String(error)}.`;
    }
  }

  // ---- plan_town ---------------------------------------------------------------------------------

  private async planTown(a: Record<string, unknown>): Promise<string> {
    const { planner, agent } = this.options;
    const description = typeof a.description === "string" ? a.description.trim() : "";
    if (!description) return "Error: describe the town.";
    if (!Number.isInteger(a.x) || !Number.isInteger(a.z)) return "Error: x and z are whole numbers.";
    if (!Number.isInteger(a.buildings) || (a.buildings as number) < 2) return "Error: buildings is how many buildings the town is to have in all, a whole number.";
    const managers = Number.isInteger(a.managers) && (a.managers as number) >= 1 ? (a.managers as number) : null;
    const builders = Number.isInteger(a.builders) && (a.builders as number) >= 0 ? (a.builders as number) : null;
    const blocks = Array.isArray(a.blocks) ? [...new Set(a.blocks.filter((b): b is string => typeof b === "string").map((b) => b.trim().replace(/^minecraft:/, "")).filter(Boolean))] : [];

    // A town this agent asked for that is not built: no second one over it (w11's rule for a settlement).
    const before = (await this.towns()).find((t) => same(t.owner, agent) && !t.built && t.status !== "failed");
    let town: TownView;
    let again = false;
    if (before) {
      town = before;
      again = true;
    } else {
      // The ground round the town's place is read through this agent's eyes before the districts
      // are named (ct3: a craft quarter planned into the sea, because the town call knew no ground).
      const ground = `ground:${agent}`;
      this.lookOn(ground);
      const created = await planner.callLong<{ town: TownView }>("/towns", "asking for the town", {
        name: `${agent}'s town`,
        prompt: description,
        origin: [a.x, a.z],
        buildings: a.buildings,
        source: "agents",
        manager: agent,
        blocks,
        ground_channel: ground,
        // How many site managers are to build at once: the planner shares its build slots among them from the start.
        ...((managers ?? this.options.managers) ? { managers: managers ?? this.options.managers } : {}),
        // ct32: the owner's number of builders for every site manager is the town's: each manager's process reads it there.
        ...(builders !== null ? { builders } : {})
      });
      town = created.town;
    }
    const deadline = Date.now() + (this.options.townTimeoutMs ?? 300_000);
    while (town.status === "planning" && Date.now() < deadline) {
      await sleep(this.options.planPollMs ?? 3_000);
      town = (await planner.call<{ town: TownView }>("GET", `/towns/${town.id}?manager=${encodeURIComponent(agent)}`, "the town")).town;
    }
    if (town.status === "planning") return `Error: the planner is still naming the town's districts after ${Math.round((this.options.townTimeoutMs ?? 300_000) / 60_000)} minutes; call plan_town again to look.`;
    if (town.status === "failed") return `Error: the planner could not plan the town: ${town.detail}`;
    await this.follow(town);
    this.options.log?.({ type: "build_request", id: town.id, name: `town: ${description}`.slice(0, 200), source: `planner ${town.id}`, summary: town.districts.map((d) => `${d.title} (${d.buildings})`).join(", ") });
    // ct12: the owner's words for every site manager, before any of them is started: a manager
    // that joins reads the town's messages from the first one on. Once: not for a town found again.
    const words = again ? null : ownersWordsFor(this.task, town);
    if (words) {
      try {
        await planner.call("POST", `/towns/${town.id}/messages`, "passing the owner's task on", { from: agent, to: "", text: words });
        this.options.log?.({ type: "town_owners_words", town: town.id, chars: words.length });
      } catch (error) {
        this.options.log?.({ type: "town_owners_words_failed", town: town.id, why: error instanceof Error ? error.message : String(error) });
      }
    }
    const started = await this.startOthers(town, managers);
    const mine = town.districts.find((d) => same(d.manager, agent)) ?? town.districts[0]!;
    const area = town.bounds ? ` on ground of ${town.bounds[2]} by ${town.bounds[3]} blocks from (${town.bounds[0]}, ${town.bounds[1]})` : "";
    return [
      again
        ? `The planner already holds a town you asked for that is not built (${town.id}). It goes on with that one, and no second one is planned over it:`
        : `The planner planned the town (${town.id}): ${town.planned} buildings in ${town.districts.length} districts${area}${densitySaid(town.density)}. Its style: ${town.style}`,
      ...town.districts.map((d) => `- ${describe(d)}`),
      town.notes.length > 0 ? `Notes: ${town.notes.join("; ")}.` : "",
      town.wall ? wallSaid(town) : "",
      `You are the site manager of ${mine.title}.${started ? ` ${started}` : ""} Every other district is planned and built by a site manager of its own, with its own builders; you are told when one is planned or built.`,
      mine.state === "fixed" ? "Your district is planned already: call plan_district to go on with it." : `Go to the middle of ${mine.title}${mine.middle ? ` at (${mine.middle[0]}, ${mine.middle[1]})` : ""} and call plan_district: the planner plans its buildings there, through your eyes.`
    ]
      .filter(Boolean)
      .join("\n");
  }

  // ---- plan_district -----------------------------------------------------------------------------

  private async planDistrict(townId: string, waitSeconds: number): Promise<string> {
    const { planner, agent, body } = this.options;
    const found = townId ? (await planner.call<{ town: TownView }>("GET", `/towns/${encodeURIComponent(townId)}`, "the town")).town : (this.town ?? (await this.findTown("")));
    if (!found) return "Error: the build planner has no town to work in. plan_town plans one.";
    await this.follow(found);
    const deadline = Date.now() + Math.max(0, Math.min(600, waitSeconds)) * 1000;
    let claim: { town: TownView; district: DistrictView | null };
    for (;;) {
      claim = await planner.call<{ town: TownView; district: DistrictView | null }>("POST", `/towns/${found.id}/districts/claim`, "asking for a district", { manager: agent });
      this.take(claim.town);
      if (claim.district || claim.town.built || Date.now() >= deadline) break;
      if (await this.waker.wait(Math.min(10_000, Math.max(1_000, deadline - Date.now())))) break;
    }
    let district = claim.district;
    if (!district) {
      this.mine = null;
      if (claim.town.built) return `The town ${claim.town.name} is built: every district is finished. Nothing is left to plan.`;
      const open = claim.town.districts.filter((d) => !d.progress.built).map((d) => `${d.title} (${d.manager}, ${stateOf(d)})`);
      return `Every district of the town has its site manager: ${open.join("; ")}. There is none for you to plan now; wait_seconds waits for one to come free or for the town to be built.`;
    }
    this.mine = district.key;
    this.nextHeld = false;
    const title = district.title;

    if (district.state !== "fixed" && district.planning !== "running") {
      const here = body.bot.entity.position;
      const middle = district.middle ?? [0, 0];
      const off = Math.round(Math.hypot(Math.floor(here.x) - middle[0]!, Math.floor(here.z) - middle[1]!));
      if (off > (this.options.near ?? DISTRICT_NEAR)) {
        return `Error: you are the site manager of ${title} now, and ${off} blocks from its middle at (${middle[0]}, ${middle[1]}): go there first, then call plan_district again. Its ground is read through your eyes, so it can only be planned where you stand.`;
      }
    }
    this.look(claim.town, district);
    if (district.state !== "fixed") {
      const started = await planner.call<{ town: TownView }>("POST", `/towns/${found.id}/districts/${encodeURIComponent(district.key)}/plan`, `planning ${title}`, { manager: agent });
      this.take(started.town);
      const until = Date.now() + (this.options.districtTimeoutMs ?? 1_200_000);
      for (;;) {
        district = this.town!.districts.find((d) => d.key === this.mine) ?? district;
        if (district.planning !== "running" || Date.now() >= until) break;
        if (await this.waker.wait(this.options.planPollMs ?? 3_000)) break;
        this.take((await planner.call<{ town: TownView }>("GET", `/towns/${found.id}?manager=${encodeURIComponent(agent)}`, "the town")).town);
      }
      if (district.planning === "running") return `The planner is still planning ${title} (${district.detail}); call plan_district again to look.`;
      if (district.planning === "failed" || district.state !== "fixed") return `Error: ${title} could not be planned: ${district.detail || "the planner gave no reason"}. You are still its site manager: call plan_district again once that is mended.`;
    }
    if (!district.planId) return `Error: ${title} is planned and the planner names no plan for it.`;
    const view = await this.options.packages.followPlan(district.planId, `${title} of ${this.town!.name}`, found.id);
    this.options.log?.({ type: "build_request", id: district.planId, name: `district: ${title}`.slice(0, 200), source: `planner ${district.planId}`, summary: view.plots.map((p) => `${p.key} (${p.kind})`).join(", ") });
    const buildings = view.plots.filter((p) => p.kind === "building");
    const walls = view.plots.filter((p) => p.kind === "wall").length;
    const built = view.plots.filter((p) => p.status === "applied").length;
    const gates = district.gates.map((g) => `${this.town!.districts.find((d) => d.key === g.to)?.title ?? g.to} (${g.side}, at (${g.cell[0]}, ${g.cell[1]}))`);
    return [
      `${title} is planned (plan ${district.planId}) on the ground from (${district.rect?.[0]}, ${district.rect?.[1]}), ${district.rect?.[2]} blocks east and ${district.rect?.[3]} south${densitySaid(view.density)}: ${buildings.length} buildings and ${view.plots.length - buildings.length - walls} roads${walls > 0 ? `, and ${walls} pieces of the town wall` : ""}${built > 0 ? `, ${built} of them built` : ""}. You are its site manager.`,
      ...buildings.slice(0, 40).map((p) => `- ${p.key}: ${p.size.join("x")}${p.origin ? ` at (${p.origin[0]}, ${p.origin[2]})` : ""}${p.status === "applied" ? ", built" : ""}`),
      buildings.length > 40 ? `... and ${buildings.length - 40} more.` : "",
      gates.length > 0 ? `Its main streets meet the neighbouring districts' at the gates to ${gates.join(", ")}.` : "",
      groundSaid(district),
      district.notes.length > 0 ? `Notes: ${district.notes.join("; ")}.` : "",
      this.town!.wall && walls === 0 ? wallSaid(this.town!) : "",
      "The planner designs its buildings now. Their work packages come as they are ready: split the building among your sub-agents (plan_split), and build with work_packages, take_package and wait_build until the planner has none left. Stay within about 100 blocks of the district meanwhile: the ground of each building is read through you.",
      // site1 (src/body/siteRules.ts): where the gathering and the store go.
      SITE_RULES_SAID
    ]
      .filter(Boolean)
      .join("\n");
  }

  // ---- message_manager ---------------------------------------------------------------------------

  private async message(to: string, text: string): Promise<string> {
    const { planner, agent } = this.options;
    if (!text) return "Error: say what the message is.";
    const town = this.town ?? (await this.findTown(""));
    if (!town) return "Error: you work in no town: there is no site manager to write to.";
    await this.follow(town);
    if (to && same(to, agent)) return "Error: that is you.";
    // Who the managers are now: one may have joined since this agent last looked.
    this.take((await planner.call<{ town: TownView }>("GET", `/towns/${town.id}?manager=${encodeURIComponent(agent)}`, "the town")).town);
    await planner.call("POST", `/towns/${town.id}/messages`, "sending the message", { from: agent, to, text });
    const readers = this.town!.districts.filter((d) => d.manager && !same(d.manager, agent) && (!to || same(d.manager, to)));
    return to ? `Sent to ${readers[0]?.manager ?? to}${readers[0] ? ` (site manager of ${readers[0].title})` : ""}: it reads it at its next turn.` : `Sent to the town's other site managers (${[...new Set(readers.map((d) => d.manager))].join(", ") || "none yet: they read it once they have joined"}).`;
  }

  // ---- the town, kept in sight -------------------------------------------------------------------

  private async towns(): Promise<TownView[]> {
    return (await this.options.planner.call<{ towns: TownView[] }>("GET", "/towns", "the planner's towns")).towns ?? [];
  }

  /** The town this agent belongs to: one it holds a district of, else one it asked for, else the only one not built. */
  private async findTown(_hint: string): Promise<TownView | null> {
    const agent = this.options.agent;
    const open = (await this.towns()).filter((t) => t.status === "planned" && !t.built);
    return open.find((t) => t.districts.some((d) => same(d.manager, agent) && !d.progress.built)) ?? open.find((t) => same(t.owner, agent)) ?? (open.length === 1 ? open[0]! : null);
  }

  /** From now on this is the agent's town: looked at regularly, its news told, its messages fetched. */
  private async follow(town: TownView): Promise<void> {
    if (this.town?.id !== town.id) {
      this.town = null;
      this.lastSeq = null;
    }
    this.take(town, true);
    if (!this.timer && !this.closed) {
      this.timer = setInterval(() => void this.refresh().catch(() => undefined), this.options.pollMs ?? 15_000);
      this.timer.unref?.();
    }
  }

  /** The town read again: what changed since is news (unless `quiet`: the tool's own answer says it). */
  private take(town: TownView, quiet = false): void {
    const before = this.town;
    this.town = town;
    if (quiet || !before || before.id !== town.id) return;
    const me = this.options.agent;
    for (const d of town.districts) {
      const was = before.districts.find((b) => b.key === d.key);
      if (!was || same(d.manager, me)) continue;
      if (d.manager && !same(d.manager, was.manager)) this.news.push(`${d.manager} is the site manager of ${d.title} now${was.manager ? ` (it was ${was.manager}'s)` : ""}.`);
      if (d.state === "fixed" && was.state !== "fixed") this.news.push(`${d.title} is planned by ${d.manager} (${d.buildings} buildings, middle at (${d.middle?.[0]}, ${d.middle?.[1]})).`);
      if (d.progress.built && !was.progress.built) this.news.push(`${d.title} is built (${d.manager}).`);
    }
    const mine = this.myDistrict();
    const mineWas = mine ? before.districts.find((b) => b.key === mine.key) : null;
    if (mine && mineWas && mine.progress.built && !mineWas.progress.built) {
      const free = town.districts.filter((d) => !d.progress.built && !d.held);
      this.news.push(town.built ? `Your district ${mine.title} is built${givenUpSaid(mine)}, and with it the town.` : `Your district ${mine.title} is built${givenUpSaid(mine)}.${free.length > 0 ? ` The town has ${free.length} without a site manager (${free.map((d) => d.title).join(", ")}): plan_district gives you the next one.` : " Every other district has its site manager."}`);
    }
    if (mine && mineWas && !same(mine.manager, me)) {
      this.news.push(`${mine.title} is ${mine.manager}'s now: the planner had no sign of you for too long. plan_district gives you a district again.`);
      this.mine = null;
    }
    if (town.built && !before.built && !mine) this.news.push(`The town ${town.name} is built: every district is finished.`);
    // ct19: the wall has its line once the last district is planned; from then its pieces are packages.
    if (town.wall?.laid && before.wall && !before.wall.laid) this.news.push(wallSaid(town));
  }

  private async refresh(): Promise<void> {
    const { planner, agent } = this.options;
    const town = this.town;
    if (!town || this.closed) return;
    this.take((await planner.call<{ town: TownView }>("GET", `/towns/${town.id}?manager=${encodeURIComponent(agent)}`, "the town")).town);
    // The first fetch names no number: the planner gives what this manager has not said it read
    // (a process started again reads on where it left off). Each later one says how far it has read.
    const got = await planner.call<{ messages: TownMessage[]; last: number }>("GET", `/towns/${town.id}/messages?to=${encodeURIComponent(agent)}${this.lastSeq === null ? "" : `&after=${this.lastSeq}`}`, "the town's messages");
    this.lastSeq = Math.max(this.lastSeq ?? 0, got.last ?? 0);
    for (const m of got.messages ?? []) {
      const theirs = this.town?.districts.find((d) => same(d.manager, m.from));
      this.news.push(`${m.from}${theirs ? ` (site manager of ${theirs.title})` : ""} writes${m.to ? "" : " to all site managers"}: ${m.text}`);
    }
    if (this.looks++ % KEEP_CLEAR_EVERY === 0) await this.keepOthersClear();
  }

  /**
   * The planned ground of the town's other districts is kept clear in this process too
   * (src/body/keepClear.ts: where no agent of it puts its chest). Each manager's process knows its own
   * district's ground from its package tools; a neighbour's is another process's, so it is read from
   * the planner, now and then: a builder's chest at the edge never lands on the neighbour's plot.
   */
  private async keepOthersClear(): Promise<void> {
    const town = this.town;
    if (!town) return;
    const wanted = new Set<string>();
    for (const d of town.districts) {
      if (d.key === this.mine || d.state !== "fixed" || !d.planId || d.progress.built) continue;
      wanted.add(d.planId);
      try {
        const view = (await this.options.planner.call<{ plan: PlanView }>("GET", `/plans/${d.planId}`, "a neighbouring district's plan")).plan;
        keepClear(`town:${d.planId}`, sitesOf(view));
        this.kept.add(d.planId);
      } catch {
        // kept as it was; the next look tries again
      }
    }
    for (const planId of [...this.kept]) {
      if (wanted.has(planId)) continue;
      keepClear(`town:${planId}`, []);
      this.kept.delete(planId);
    }
  }

  private myDistrict(): DistrictView | null {
    return this.town?.districts.find((d) => d.key === this.mine) ?? null;
  }

  /** The planner's questions about this district's ground are fetched and answered from here on. */
  private look(town: TownView, district: DistrictView): void {
    this.lookOn(`${town.id}:${district.key}`);
  }

  /** The eyes on one channel of the planner: one at a time, the last asked for. */
  private lookOn(channel: string): void {
    if (this.eyes?.channel === channel || this.closed) return;
    this.eyes?.stop();
    const { body, data, planner, agent } = this.options;
    let own: WorldReader | null = null;
    // Its own bot first, then the builders of its process that lend theirs (ct3).
    const readers = this.options.readers ?? ((): readonly WorldReader[] => [(own ??= botWorldReader(body.bot, data)), ...lentEyes(data)]);
    this.eyes = startWorldEyes({ planner, channel, agent, answerer: worldApiAnswerer({ reader: teamWorldReader(readers), data, ...(this.options.log ? { log: this.options.log } : {}) }), ...(this.options.log ? { log: this.options.log } : {}) });
  }
}

/** Every how many looks at the town the neighbours' planned ground is read again (a look is 15 s). */
const KEEP_CLEAR_EVERY = 4;

const same = (a: string, b: string): boolean => a.toLowerCase() === b.toLowerCase();

/** ct19: what a site manager is told of the town's wall: before it is laid, and when it is. */
function wallSaid(town: TownView): string {
  const wall = town.wall;
  if (!wall) return "";
  const what = `${wall.material.replace(/^minecraft:/, "").replace(/_/g, " ")}, the wall walk ${wall.height} blocks above the ground`;
  if (!wall.laid) {
    return `The town gets a wall round it (${what}), and the planner plans it, not you: plan and build no wall, tower or gatehouse of your own. Its line is laid when the last district is planned; each district's towers and stretches then come as work packages of that district ("wall of ..."), built like its buildings and roads.`;
  }
  const gates = wall.gates.map((g) => `${g.side} (${town.districts.find((d) => d.key === g.district)?.title ?? g.district}, at (${g.cell[0]}, ${g.cell[1]}))`);
  return [
    `The town wall is laid by the planner (${what}): one closed line of ${wall.cells} blocks round all districts. Each district's towers and stretches are work packages of that district now ("wall of ..."), built with work_packages and take_package like its buildings and roads, by that district's team. A district that was built before is finished again when its part of the wall stands: plan_district gives it back to its site manager.`,
    gates.length > 0 ? `Its gates: ${gates.join(", ")}. Nobody digs a way through the wall; walk through a gate.` : "",
    wall.notes.length > 0 ? `Notes: ${wall.notes.join("; ")}.` : ""
  ]
    .filter(Boolean)
    .join(" ");
}

/**
 * ct37: the plots of a district the planner gave up after its tries, said where the district is
 * called built: it is finished all the same, and its site manager goes on.
 */
function givenUpSaid(d: DistrictView): string {
  const keys = d.progress.givenUp ?? [];
  if (keys.length === 0) return "";
  return ` (the planner gave up ${keys.length} of its ${d.progress.plots} plots after trying each again: ${keys.slice(0, 6).join(", ")}${keys.length > 6 ? ", ..." : ""}; they are left out)`;
}

function stateOf(d: DistrictView): string {
  if (d.progress.built) return `built${givenUpSaid(d)}`;
  if (d.state === "fixed") return `planned, ${d.progress.applied} of ${d.progress.plots} plots built`;
  if (d.planning === "running") return "being planned";
  return d.manager ? "not planned yet" : "no site manager yet";
}

function describe(d: DistrictView): string {
  const where = d.near && d.side ? `, ${d.side} of ${d.near}` : ", the town's heart";
  const ground = d.middle && d.rect ? `, middle at (${d.middle[0]}, ${d.middle[1]}), ${d.rect[2]} by ${d.rect[3]} blocks` : "";
  return `${d.title} (${d.key}): ${d.buildings} buildings${where}${ground}${d.density && d.density !== "normal" ? `, ${d.density}` : ""}; ${d.manager ? `site manager ${d.manager}, ` : ""}${stateOf(d)}`;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
