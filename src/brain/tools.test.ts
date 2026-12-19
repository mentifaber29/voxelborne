import assert from "node:assert/strict";
import { test } from "node:test";
import { parseCondition } from "./plan";
import { DIRECTOR_TOOLS } from "./director";
import { TOOLS, UPDATE_PLAN } from "./tools";

type Schema = Record<string, unknown>;

/** Walks a schema and checks the rules of strict function calling on every object in it. */
function checkStrict(schema: Schema, where: string, defs: Schema): void {
  if (typeof schema.$ref === "string") {
    const name = /^#\/\$defs\/(\w+)$/.exec(schema.$ref)?.[1];
    assert.ok(name && defs[name], `${where}: $ref ${schema.$ref} points nowhere`);
    return;
  }
  for (const key of ["allOf", "not", "if", "then", "else", "oneOf"]) {
    assert.equal(schema[key], undefined, `${where}: ${key} is not supported in strict mode`);
  }
  if (Array.isArray(schema.anyOf)) {
    schema.anyOf.forEach((sub, i) => checkStrict(sub as Schema, `${where}.anyOf[${i}]`, defs));
    return;
  }
  const types = Array.isArray(schema.type) ? schema.type : [schema.type];
  assert.ok(types.every((t) => typeof t === "string"), `${where}: needs a type`);
  if (types.includes("object")) {
    const properties = (schema.properties ?? {}) as Record<string, Schema>;
    assert.equal(schema.additionalProperties, false, `${where}: additionalProperties must be false`);
    assert.deepEqual([...((schema.required as string[]) ?? [])].sort(), Object.keys(properties).sort(), `${where}: every property must be required`);
    for (const [name, sub] of Object.entries(properties)) checkStrict(sub, `${where}.${name}`, defs);
  }
  if (types.includes("array")) {
    checkStrict(schema.items as Schema, `${where}.items`, defs);
  }
}

test("tool schemas follow the strict mode rules", () => {
  for (const tool of [...TOOLS, ...DIRECTOR_TOOLS]) {
    const defs = (tool.parameters.$defs ?? {}) as Schema;
    assert.equal(tool.parameters.type, "object", `${tool.name}: the root must be an object`);
    assert.equal(tool.parameters.anyOf, undefined, `${tool.name}: the root cannot be anyOf`);
    checkStrict(tool.parameters, tool.name, defs);
    for (const [name, def] of Object.entries(defs)) checkStrict(def as Schema, `${tool.name}.$defs.${name}`, defs);
    assert.ok(tool.description.length > 20, tool.name);
  }
  assert.deepEqual(TOOLS.map((t) => t.name), ["run_program", "update_plan", "observe", "finish", "save_place", "save_note", "save_helper", "recall"]);
});

test("the condition schema covers every condition type the parser accepts", () => {
  const defs = UPDATE_PLAN.parameters.$defs as { condition: { anyOf: Array<{ properties: { type: { enum: string[] } } }> } };
  const types = defs.condition.anyOf.flatMap((variant) => variant.properties.type.enum).sort();
  assert.deepEqual(types, ["all", "any", "blockAt", "blockNear", "chest", "dimension", "inventory", "near"]);
  // An example of each, shaped as the schema demands, passes the parser.
  const pos = { x: 1, y: 64, z: 2 };
  for (const example of [
    { type: "inventory", item: "*_log", min: 3 },
    { type: "blockAt", pos, block: "cobblestone" },
    { type: "near", pos, range: 2 },
    { type: "blockNear", block: "end_portal_frame", range: 16 },
    { type: "dimension", name: "the_nether" },
    { type: "chest", pos, item: "iron_ingot", min: 16 },
    { type: "all", of: [{ type: "inventory", item: "stick", min: 2 }] },
    { type: "any", of: [{ type: "dimension", name: "overworld" }] }
  ]) {
    assert.doesNotThrow(() => parseCondition(example), JSON.stringify(example));
  }
});
