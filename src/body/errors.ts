/**
 * Why an action did not do what was asked. Codes are stable so a program can branch
 * on them; the message carries the specifics ("needs stone_pickaxe, have wooden_pickaxe").
 */
export type ActionErrorCode =
  /** The program was stopped (timeout, interrupt, shutdown). Every later action fails the same way. */
  | "aborted"
  | "timeout"
  | "invalid_argument"
  /** Nothing matching was found (block, entity, item in the world). */
  | "not_found"
  /** There is no path, or the target cannot be reached from any standable position. */
  | "unreachable"
  /** Navigation stopped making progress. */
  | "stuck"
  /** A required item is not in the inventory. */
  | "missing_item"
  /** The block needs a better tool to drop anything. */
  | "missing_tool"
  | "no_recipe"
  | "missing_ingredients"
  /** The recipe needs a crafting table and none is within reach. */
  | "needs_crafting_table"
  | "needs_furnace"
  | "cannot_place"
  | "cannot_dig"
  /** A block cannot be used (opened, clicked) from where the bot stands: out of reach, or a block in the way. */
  | "cannot_use"
  /** Lava touches the block; digging it would let the lava in. Pass allowLava to dig anyway. */
  | "lava_nearby"
  /** A bed cannot be used now: it is day, monsters are near, or the bed is blocked or taken. */
  | "cannot_sleep"
  /** No free slot in the inventory, or in the chest for a deposit. */
  | "inventory_full"
  /** 6a: not into the Nether without the full set (iron or better chestplate, leggings and boots worn, a stone or better sword, a pickaxe, a shield, food, a boat; 11s: no golden helmet needed). */
  | "missing_kit"
  /** The action ran but the world did not end up as expected. */
  | "failed";

export class ActionError extends Error {
  constructor(
    readonly code: ActionErrorCode,
    message: string,
    readonly data: Record<string, unknown> = {}
  ) {
    super(message);
    this.name = "ActionError";
  }

  toJSON(): { code: ActionErrorCode; message: string; data: Record<string, unknown> } {
    return { code: this.code, message: this.message, data: this.data };
  }
}

export function isActionError(error: unknown): error is ActionError {
  return error instanceof ActionError;
}
