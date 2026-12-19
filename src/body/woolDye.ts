// 7v, the owner's word (2026-11-22): a bed should not need 3 wool of the same colour (z1y-s7 on server 7
// carried 2 white_wool and 1 black_wool and 37 birch planks, and made no bed when night came at 9.6 min). In vanilla a
// bed does want 3 wool of one colour (minecraft-data: white_bed of white_wool only), but since 1.20 a wool is dyed
// again: a dye and one wool of another colour make one wool of the dye's colour (crafting.ts dyeWool). White dye comes
// of bone meal (a bone makes 3) or a lily of the valley. So the odd wool is dyed to the colour the bed takes, when the
// dye is carried or made of what is carried; when it cannot be, the words say what would do it (bedWoolLine). Pure.

export interface WoolDye {
  /** The wool the bed is made of, after the dyeing. */
  wool: string;
  /** The dye that does it (`<colour>_dye`). */
  dye: string;
  /** Wool of other colours dyed to `wool`, one dye each (the fewest of a colour first). */
  from: string[];
  /** Dye to make first (white: of bone meal or a lily of the valley). */
  dyeToMake: number;
  /** Bone meal to make first, of bones (3 a bone). */
  boneMealToMake: number;
}

export interface WoolChoice {
  /** The wool for the bed (3 of one colour, or made so by `dye`), or null. */
  wool: string | null;
  dye?: WoolDye;
}

/** Wool a bed takes. */
export const BED_WOOL = 3;
const colourOf = (wool: string): string => wool.replace(/_wool$/, "");

/** Dyes for the colour carried or made of what is carried: its own dye; white also of bone meal, bones (3 each) and lilies of the valley. */
export function dyesFor(colour: string, inventory: Readonly<Record<string, number>>): number {
  const own = inventory[`${colour}_dye`] ?? 0;
  if (colour !== "white") return own;
  return own + (inventory.bone_meal ?? 0) + (inventory.lily_of_the_valley ?? 0) + 3 * (inventory.bone ?? 0);
}

/** The wool carried by colour, the most first (white first among equals: its dye comes of a bone). */
function woolByColour(inventory: Readonly<Record<string, number>>): Array<{ wool: string; n: number }> {
  return Object.entries(inventory)
    .filter(([name, n]) => /_wool$/.test(name) && n > 0)
    .map(([wool, n]) => ({ wool, n }))
    .sort((a, b) => b.n - a.n || (a.wool === "white_wool" ? -1 : b.wool === "white_wool" ? 1 : a.wool.localeCompare(b.wool)));
}

/**
 * The wool for a bed (pure): 3 of one colour carried (as before 7v), else 3 or more in all and the dye to make the odd
 * ones one colour: the colour that wants the fewest dyed (the most wool), whose dye is carried or made of what is
 * carried (any colour's own dye; white's of bone meal, a bone or a lily of the valley). Null when neither.
 */
export function woolFor(inventory: Readonly<Record<string, number>>): WoolChoice {
  const three = Object.keys(inventory).find((name) => /_wool$/.test(name) && (inventory[name] ?? 0) >= BED_WOOL);
  if (three) return { wool: three };
  const wools = woolByColour(inventory);
  const total = wools.reduce((s, w) => s + w.n, 0);
  if (total < BED_WOOL) return { wool: null };
  // Colours with wool carried, then colours of a dye carried with none of their wool (3 dyed).
  const dyed = Object.keys(inventory).filter((name) => /_dye$/.test(name) && (inventory[name] ?? 0) > 0).map((d) => `${d.replace(/_dye$/, "")}_wool`);
  const options = [...wools, ...[...new Set([...dyed, ...(dyesFor("white", inventory) > 0 ? ["white_wool"] : [])])].filter((w) => !wools.some((c) => c.wool === w)).map((wool) => ({ wool, n: 0 }))];
  for (const target of options) {
    const colour = colourOf(target.wool);
    const need = BED_WOOL - target.n;
    if (dyesFor(colour, inventory) < need) continue;
    // The odd wool: of the other colours, the fewest first.
    const others = wools.filter((w) => w.wool !== target.wool).sort((a, b) => a.n - b.n || a.wool.localeCompare(b.wool));
    const from: string[] = [];
    for (const o of others) for (let i = 0; i < o.n && from.length < need; i++) from.push(o.wool);
    const dye = `${colour}_dye`;
    const dyeToMake = Math.max(0, need - (inventory[dye] ?? 0));
    const boneMealToMake = colour === "white" ? Math.max(0, dyeToMake - (inventory.bone_meal ?? 0) - (inventory.lily_of_the_valley ?? 0)) : 0;
    return { wool: target.wool, dye: { wool: target.wool, dye, from, dyeToMake, boneMealToMake } };
  }
  return { wool: null };
}

const listed = (parts: string[]): string => (parts.length <= 1 ? parts.join("") : `${parts.slice(0, -1).join(", ")} and ${parts[parts.length - 1]}`);

/**
 * The words when the wool carried makes no bed (pure), or null (none carried, or a bed's worth): what is carried and
 * what would do it, the colour of the most wool: more of its sheep, or (3 or more in all) a dye for the odd ones.
 */
export function woolWords(inventory: Readonly<Record<string, number>>): string | null {
  const wools = woolByColour(inventory);
  if (wools.length === 0 || woolFor(inventory).wool !== null) return null;
  const best = wools[0];
  const colour = colourOf(best.wool);
  const need = BED_WOOL - best.n;
  const total = wools.reduce((s, w) => s + w.n, 0);
  const have = listed(wools.map((w) => `${w.n} ${w.wool}`));
  const sheep = `${need === 1 ? "one more" : `${need} more`} ${colour} sheep`;
  if (total < BED_WOOL) return `${have}: a bed wants ${BED_WOOL} wool of one colour: ${sheep}`;
  const odd = listed([...new Set(wools.slice(1).map((w) => w.wool))]);
  const dye = colour === "white" ? (need === 1 ? "a bone (bone meal, white dye)" : `${need} white dye (a bone makes 3 bone meal, a white dye each)`) : `${need === 1 ? "a" : need} ${colour}_dye`;
  return `${have}: a bed wants ${BED_WOOL} wool of one colour: ${sheep}, or ${dye} to dye the ${odd} ${colour}`;
}

/** The night a bed works in (bed.ts NIGHT_FROM and NIGHT_TO). */
export const BED_NIGHT_FROM = 12542;
export const BED_NIGHT_TO = 23459;

/** 7v: the observation's line at night in the overworld when the wool carried makes no bed and no bed is carried, or null. */
export function bedWoolLine(inventory: Readonly<Record<string, number>>, dimension: string, timeOfDay: number): string | null {
  if (dimension !== "overworld") return null;
  const t = ((timeOfDay % 24000) + 24000) % 24000;
  if (t < BED_NIGHT_FROM || t >= BED_NIGHT_TO) return null;
  if (Object.keys(inventory).some((name) => /_bed$/.test(name) && (inventory[name] ?? 0) > 0)) return null;
  const words = woolWords(inventory);
  return words ? `Bed: ${words}; the body then makes the bed and sleeps itself.` : null;
}
