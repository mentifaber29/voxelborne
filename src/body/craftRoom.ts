// 20f (docs/phases/20f.md, z20d-s5): a craft whose result has no place in the inventory is not made. mineflayer's bot.craft
// lays the ingredients into the grid and then puts the result away; with no free slot and no stack of it with room it throws
// the result on the ground (putSelectedItemRange's toss, a click outside the window), and crafting.ts, seeing nothing arrive,
// tried twice more (CRAFT_RETRIES): three crafts' ingredients lost. z20d-s5 ran with 0 free slots from about 301 min on (the
// room's 40 requests used up by 341) and lost about 62 planks' worth of its wood so (12 of them picked up again): 6 at 311.7
// (the body's sticks for a pickaxe), 12 at 334.1, 32 at 340.6 to 342.5 (the program's craft("oak_planks", 4) and the sticks
// after it, "to clear an inventory slot") and 12 at 383.9 to 384.1 (the table for the program's craft("arrow", 4), three
// times); from 110 planks' worth at 288 min to none at 391.7, then a pickaxe broken with no wood for the next.
//
// A player does not craft into a full inventory: the result stays in the grid's output or on the cursor. So, narrowly, before
// each bot.craft (crafting.ts craftAt, every craft: the program's and the body's): the result must find room as mineflayer
// puts it away: an empty slot, or room in stacks of it, after the ingredients went into the grid (a stack used up frees its
// slot). Without it the craft stops before it, nothing used, and says why (inventory_full). It makes no room itself: the
// callers that do (makeRoom.ts) still do. CRAFT_ROOM=off: the line.

// 20f2 (docs/phases/20f2.md), the owner's word of 2026-12-04 on 20f's first question (translated): the room check
// stays; "he should always make a throw-out request" when there is no room, and "for safety, yes" the body makes room itself.
// So a craft with no room for its result first makes room (crafting.ts craftAt: makeRoom.ts, the model asked what can go,
// then, its answer failing or naming nothing, the body's own throw of the least needed stack: makeRoomKnobs.net), then crafts;
// only with no room made after that it stops before it as 20f did, nothing used, the room's words added. CRAFT_ROOM_MAKE=off:
// 20f's refusal at once.

/** 20f: CRAFT_ROOM=off, the line (the craft goes on and its result is thrown when it has no room). 20f2: CRAFT_ROOM_MAKE=off. */
export const craftRoomKnobs = {
  room: (process.env.CRAFT_ROOM ?? "on").trim().toLowerCase() !== "off",
  /** 20f2: room made for the result before the craft is refused. */
  make: (process.env.CRAFT_ROOM_MAKE ?? "on").trim().toLowerCase() !== "off"
};

/** A slot of the main inventory or the hotbar as the check reads it. */
export interface RoomSlot {
  type: number;
  count: number;
  stackSize: number;
}

/**
 * 20f: whether one craft's result finds room (pure): the ingredients (the recipe's negative delta) taken from the first stacks
 * of their kind in slot order, a stack used up leaving its slot empty, then the result's count into the room of its own stacks
 * and the empty slots. `slots`: the main inventory and the hotbar (window slots 9 to 44), null for an empty one.
 */
export function craftResultFits(slots: ReadonlyArray<RoomSlot | null>, delta: ReadonlyArray<{ id: number; count: number }>, result: { id: number; count: number; stackSize: number }): boolean {
  const left = slots.map((s) => (s ? { ...s } : null));
  for (const d of delta) {
    let need = d.count < 0 && d.id !== result.id ? -d.count : 0;
    for (let i = 0; i < left.length && need > 0; i++) {
      const s = left[i];
      if (!s || s.type !== d.id) continue;
      const take = Math.min(need, s.count);
      s.count -= take;
      need -= take;
      if (s.count === 0) left[i] = null;
    }
  }
  let room = 0;
  for (const s of left) {
    room += s === null ? result.stackSize : s.type === result.id ? Math.max(0, s.stackSize - s.count) : 0;
    if (room >= result.count) return true;
  }
  return false;
}

/** 20f: the words of a craft stopped for room (crafting.ts). */
export function noRoomWords(item: string, free: number): string {
  return `no room for the ${item} it makes (${free} free slots, no stack of it with room): crafted now, it would drop on the ground; nothing was used, free a slot first`;
}
