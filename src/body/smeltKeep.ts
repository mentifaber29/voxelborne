// fuel1 (docs/phases/fuel1.md), the owner's word of 2026-12-13: the body's cooking beside a program's mc.smelt never takes what
// that smelt uses, its fuel (named by the program or chosen by the body) and its input; and a smelt whose fuel is gone all the
// same is refused in words that say so, not with the library's internal error.
// stone1b's run 3 (runs/stone1b/fix, 14.6 min): mc.smelt("raw_iron", 3, { fuel: "coal" }) with 1 coal carried. The cook reflex
// (cook.ts cookBeside, 6l) made a smoker for 8 porkchops beside the smelt's furnace and put that coal into it; the smelt then
// failed with "internal error: Error: Can't find coal in slots [3 - 39]" and took its furnace back empty.
// The rule: while cookBeside runs for a smelt, the cook reflex reads the inventory with the smelt's fuel and input taken out
// (withoutKept), so its fuel is the wood beyond the reserve, or it cooks nothing. Before the furnace's slots are filled, the
// smelt counts its fuel and its input again (smeltShort): what is short is refused as missing_item. Knob smeltKeepKnobs.on
// (FUEL1=off: the line, the cook reflex sees all that is carried and the furnace's put fails as before).

/** fuel1: the cook reflex keeps off what a running smelt uses; a smelt short of it is refused in words. */
export const smeltKeepKnobs = {
  on: (process.env.FUEL1 ?? "on").trim().toLowerCase() !== "off"
};

/** fuel1: what a smelt uses, by item: its input and its fuel (one count where the input is its own fuel, 19i). Pure. */
export function smeltUses(input: { name: string; count: number }, fuel: { name: string; count: number } | null): Record<string, number> {
  const uses: Record<string, number> = { [input.name]: input.count };
  if (fuel && fuel.count > 0) uses[fuel.name] = (uses[fuel.name] ?? 0) + fuel.count;
  return uses;
}

/** fuel1: the inventory with what a running smelt uses taken out (none below 0). Pure. */
export function withoutKept(inventory: Record<string, number>, kept: Readonly<Record<string, number>> | null): Record<string, number> {
  if (!kept) return inventory;
  const out: Record<string, number> = { ...inventory };
  for (const [name, n] of Object.entries(kept)) {
    if (out[name] === undefined) continue;
    out[name] = Math.max(0, out[name] - n);
    if (out[name] === 0) delete out[name];
  }
  return out;
}

/**
 * fuel1: the words of a smelt whose input or fuel is short as the furnace is filled (null: all there). Pure. `named`: the
 * program named the fuel. The fuel's count is what the furnace is to get; one carried short of it is gone since it was chosen.
 */
export function smeltShort(
  inventory: Readonly<Record<string, number>>,
  input: { name: string; count: number },
  fuel: { name: string; count: number },
  named: boolean
): { item: string; words: string } | null {
  const uses = smeltUses(input, fuel);
  const inputHave = inventory[input.name] ?? 0;
  if (inputHave < input.count) {
    return { item: input.name, words: `${input.name} gone as the furnace was filled: need ${input.count} to smelt, have ${inputHave}` };
  }
  const fuelHave = inventory[fuel.name] ?? 0;
  if (fuel.count > 0 && fuelHave < (uses[fuel.name] ?? 0)) {
    const how = named ? "named" : "chosen";
    return {
      item: fuel.name,
      words: `the fuel ${how} for it is gone as the furnace was filled: need ${fuel.count} ${fuel.name}, have ${fuel.name === input.name ? fuelHave - input.count : fuelHave}; nothing put in (the events say what took it)`
    };
  }
  return null;
}
