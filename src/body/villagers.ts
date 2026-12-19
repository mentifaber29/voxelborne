// Villagers as a player sees them (6h): the profession and level its robe and badge show, whether it is
// a child, and which workstation makes which profession. The client reads them from the entity's
// metadata (villager_data, index 18 in 1.21: { villagerType, villagerProfession, level }, the profession
// as the id of the villager_profession registry; the baby flag, index 16).
import type { Bot } from "mineflayer";
import type { Entity } from "prismarine-entity";

/** The villager_profession registry in 1.21, by network id (registration order; checked on the server, docs/phases/6h.md). */
export const PROFESSIONS = ["none", "armorer", "butcher", "cartographer", "cleric", "farmer", "fisherman", "fletcher", "leatherworker", "librarian", "mason", "nitwit", "shepherd", "toolsmith", "weaponsmith"] as const;
export type Profession = (typeof PROFESSIONS)[number];

/** The block a villager takes to get each profession (the game's job sites). A nitwit takes none. */
export const WORKSTATION: Record<Exclude<Profession, "none" | "nitwit">, string> = {
  armorer: "blast_furnace",
  butcher: "smoker",
  cartographer: "cartography_table",
  cleric: "brewing_stand",
  farmer: "composter",
  fisherman: "barrel",
  fletcher: "fletching_table",
  leatherworker: "cauldron",
  librarian: "lectern",
  mason: "stonecutter",
  shepherd: "loom",
  toolsmith: "smithing_table",
  weaponsmith: "grindstone"
};

/** What a player goes to a profession for (the offers it may have at novice and apprentice); only what this body trades for. */
export const SOLD_BY: Record<string, Profession> = { arrow: "fletcher", flint: "fletcher", bow: "fletcher" };

/** The level names a player reads on the trade screen. */
export const LEVELS = ["", "novice", "apprentice", "journeyman", "expert", "master"];

const VILLAGER_DATA = 18;
const BABY = 16;

export interface VillagerLook {
  profession: Profession | string;
  /** 1 novice to 5 master. */
  level: number;
  baby: boolean;
}

/** What the villager's metadata says (null when it is no villager or the metadata has not come yet). */
export function villagerLook(entity: Pick<Entity, "name" | "metadata">): VillagerLook | null {
  if (entity.name !== "villager") return null;
  const meta = entity.metadata as unknown[] | undefined;
  const data = meta?.[VILLAGER_DATA] as { villagerProfession?: unknown; level?: unknown } | undefined;
  const baby = meta?.[BABY] === true;
  if (!data || typeof data.villagerProfession !== "number") return { profession: "none", level: 1, baby };
  const id = data.villagerProfession;
  const profession = PROFESSIONS[id] ?? `profession #${id}`;
  return { profession, level: typeof data.level === "number" ? data.level : 1, baby };
}

/** A grown villager without a profession: one that takes a free workstation near it. A nitwit never does. */
export function unemployed(look: VillagerLook | null): boolean {
  return !!look && !look.baby && look.profession === "none";
}

/** The villagers the client knows of, alive, nearest first, with their look. */
export function villagersNear(bot: Bot, maxDistance: number): Array<{ entity: Entity; look: VillagerLook; distance: number }> {
  const here = bot.entity.position;
  const out: Array<{ entity: Entity; look: VillagerLook; distance: number }> = [];
  for (const entity of Object.values(bot.entities)) {
    if (entity.name !== "villager" || !entity.position || !entity.isValid) continue;
    const look = villagerLook(entity);
    if (!look) continue;
    const distance = here.distanceTo(entity.position);
    if (distance <= maxDistance) out.push({ entity, look, distance });
  }
  return out.sort((a, b) => a.distance - b.distance);
}

/** "fletcher (novice)", "unemployed", "nitwit", "a child". */
export function lookText(look: VillagerLook): string {
  if (look.baby) return "a child";
  if (look.profession === "none") return "unemployed";
  if (look.profession === "nitwit") return "nitwit";
  return `${look.profession} (${LEVELS[look.level] ?? `level ${look.level}`})`;
}
