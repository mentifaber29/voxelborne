import fs from "node:fs";
import path from "node:path";
import { AGENT_VERSION } from "./blockData";

/**
 * The drafter's table of block states (ct9): which properties each block of the agent's version
 * has and which values each takes, written as a Python module for the pipeline's draft validator
 * (`draft/block_state_table.py`, read by `draft/block_table.py`). The town's run of 2026-12-01: a
 * draft named `oak_planks[half=lower]`, the schematic carried it, and one cell of a building could
 * not be placed. The drafter had no way to know: it holds no block data of its own.
 *
 * The table is made here, from the same minecraft-data the builder's diff reads
 * (`blockData.ts`), so the two sides cannot disagree about a state: `blockStatesExport.test.ts`
 * fails when the checked-in module is not what this function writes. After a change of
 * `AGENT_VERSION` or of minecraft-data:
 *
 *   npx tsx src/build/blockStatesExport.ts
 *
 * It is a table of states, not of blocks the drafter may use: a block it does not list (another
 * namespace, a later version) passes untouched, and nothing is ever substituted.
 */

export const TABLE_PATH = path.resolve(__dirname, "..", "..", "pipeline", "src", "building_inference", "draft", "block_state_table.py");

interface McState {
  name: string;
  type: string;
  values?: string[];
}
interface McData {
  version: { minecraftVersion: string; dataVersion: number };
  blocksArray: Array<{ name: string; states?: McState[]; boundingBox?: string }>;
}

const quoted = (s: string): string => JSON.stringify(s);

/** The Python module's text: the distinct sets of properties once, and every block's index into them. */
export function blockStateTableSource(version: string = AGENT_VERSION): string {
  const mc = (require("minecraft-data") as (v: string) => McData | undefined)(version);
  if (!mc) throw new Error(`minecraft-data has no data for Minecraft ${version}`);
  const shapes: string[] = [];
  const index = new Map<string, number>();
  const blocks: Array<[string, number]> = [];
  for (const block of [...mc.blocksArray].sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0))) {
    const properties = [...(block.states ?? [])]
      .sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0))
      .map((s) => {
        const values = s.values ?? (s.type === "bool" ? ["true", "false"] : []);
        if (values.length === 0) throw new Error(`${block.name}.${s.name} lists no values`);
        return `${quoted(s.name)}: (${values.map(quoted).join(", ")},)`;
      });
    const shape = `{${properties.join(", ")}}`;
    let at = index.get(shape);
    if (at === undefined) {
      at = shapes.length;
      shapes.push(shape);
      index.set(shape, at);
    }
    blocks.push([block.name, at]);
  }
  const lines = [
    `"""The properties and values of every block of Minecraft ${mc.version.minecraftVersion}.`,
    "",
    "GENERATED, do not edit: the agent repository's `src/build/blockStatesExport.ts` writes this file",
    "from minecraft-data (`npx tsx src/build/blockStatesExport.ts`), and its test fails when the two",
    "differ. Read through `block_table.py`, which says what the table is for and what it is not.",
    '"""',
    "",
    `VERSION = ${quoted(mc.version.minecraftVersion)}`,
    `DATA_VERSION = ${mc.version.dataVersion}`,
    "",
    "#: The distinct sets of properties: property -> the values it takes.",
    "SHAPES: tuple[dict[str, tuple[str, ...]], ...] = (",
    ...shapes.map((shape) => `    ${shape},`),
    ")",
    "",
    "#: Block name without its namespace (all are `minecraft:`) -> its index into SHAPES.",
    "BLOCKS: dict[str, int] = {",
    ...blocks.map(([name, at]) => `    ${quoted(name)}: ${at},`),
    "}",
    "",
    "#: Blocks a player walks through: no collision box at all (air, a torch, a flower, a sign).",
    "#: Doors, ladders, carpets and the like have one and are not here (ct27, `walkability.py`).",
    "NO_COLLISION: frozenset[str] = frozenset({",
    ...mc.blocksArray
      .filter((block) => block.boundingBox !== "block")
      .map((block) => block.name)
      .sort()
      .map((name) => `    ${quoted(name)},`),
    "})",
    ""
  ];
  return lines.join("\n");
}

if (require.main === module) {
  fs.writeFileSync(TABLE_PATH, blockStateTableSource());
  console.log(`wrote ${TABLE_PATH}`);
}
