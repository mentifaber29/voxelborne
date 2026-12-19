// Round room1 (docs/phases/room1.md), the owner's word of 2026-12-12 after cmp1-haiku's death in the Nether (translated): "see to
// it that a bow is in the base kit for the End run too, that is, that he makes one simply when he has none yet as soon as he has
// the material, the 3 strings for it. He often throws strings away and so almost never has a bow, and cannot make one before the
// step into the End." The local batches of 2026-12-08 to 12-11 (tobyclara1, clara1, benny1: 193 traces, 121 runs) bear it out:
// 35 runs threw string for room, 210 in all, every throw the model's answer (55 throws), 23 of them with no bow carried; the room
// threw a bow three times (tobyclara1-10 at 152.1, benny1-13-r3 at 88.9, benny1-24-r4 at 103.5); of the 8 runs that reached the
// End 3 carried a bow, and tobyclara1-02, the dragon's winner, threw its 8 string in the End. 13o's bow (earlyGear.ts bowPlan) was
// made within minutes of the third string in every run where that came before the Nether, and never after it: tobyclara1-04
// carried 3 or more string and no bow from 217.1 to 257.0 min, tobyclara1-09 from 251.0 to 280.7 (then threw 7), clara1-02 from
// 270.2 to 284.4.
//
// So, each behind its knob, the older rules kept (no hunt for a bow or string before the Nether, the owner's word of 2026-11-20;
// the bow lock under 64 arrows outside the End, bowLock.ts): the bow is made of the string already carried, never searched for.
// - anywhere (BOW_ANYWHERE=off: 13o's, the overworld before the Nether only): in the End run the gear moment makes the bow in every
//   world as soon as 3 string are carried and no bow is (earlyGear.ts bowPlan; sticks of planks, a crafting table as for every
//   craft there);
// - string (ROOM_END_STRING=off: the model's word as for any item): in the End run the room's throw never takes string, whatever the
//   model names (makeRoom.ts roomKeeps), and the room request's kit says so (roomChoice.ts kitLines);
// - bow (ROOM_END_BOW=off: none kept): in the End run the room keeps one bow as a reserve (roomReserves.ts: the best kept, a second
//   one beyond it may go), said in the request's reserve lines.
//
// Round endbow2 (docs/phases/endbow2.md), the owner's word of 2026-12-14 (translated): "and yes, 1 bow belongs to the
// basic kit and must not be deposited into the chest when the one minimum bow would be gone by that." z23a's model put a
// skeleton's bow into a chest 100 s after picking it up, with gravel and bones (mc.deposit({..., bow: "all", ...}), 75.4 min),
// and came to the End with 6 arrows and no bow.
// - deposit (DEPOSIT_END_BOW=off: a bow deposited as any item): where the room keeps a bow (the End run, bowKitKnobs.bow), mc.deposit
//   refuses an amount of bows that would leave none carried, before anything is moved (storage.ts deposit, as 25f2's food); a
//   second bow may go.

const knob = (name: string): boolean => (process.env[name] ?? "on").trim().toLowerCase() !== "off";

export const bowKitKnobs = {
  anywhere: knob("BOW_ANYWHERE"),
  string: knob("ROOM_END_STRING"),
  bow: knob("ROOM_END_BOW"),
  deposit: knob("DEPOSIT_END_BOW")
};

/**
 * endbow2 (pure): why a deposit of `amount` bows ("all": every one) is refused, or null: where the room keeps a bow (room1's
 * condition: the End run and bowKitKnobs.bow) the last bow carried stays. `may`: how many may go. The words are model-facing.
 */
export function depositBowRefused(amount: number | "all", carried: number, endRun: boolean, knobs: { bow: boolean; deposit: boolean } = bowKitKnobs): { why: string; may: number } | null {
  if (!knobs.deposit || !knobs.bow || !endRun || carried <= 0) return null;
  const asked = amount === "all" ? carried : amount;
  if (asked <= 0 || carried - asked >= 1) return null;
  const may = carried - 1;
  return { why: `one bow is the End run's basic kit and stays carried${may > 0 ? ` (${may} of the ${carried} carried may go: { bow: ${may} })` : ""}`, may };
}

/** room1: the room's words for the string it keeps in the End run (throwOrder's kept). */
export const STRING_KEPT_WHY = "the bow's string: never thrown in the End run";
