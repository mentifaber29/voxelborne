// Round 14m (docs/phases/14m.md): the way home through the End's exit portal (src/body/endExit.ts) leads to the bot's spawn,
// where no portal stands: the memory keeps the exit portal only, and the result's line says so.
import assert from "node:assert/strict";
import { test } from "node:test";
import type { BodyEvent, NewBodyEvent } from "../../body/events";
import { renderEvents } from "../render";
import { MemoryRecorder } from "./recorder";
import { MemoryStore } from "./store";

const clock = (): Date => new Date("2026-11-29T20:00:00Z");

function eventSource() {
  const events: BodyEvent[] = [];
  return {
    events,
    add: (event: NewBodyEvent) => events.push({ t: Date.now(), ...event } as BodyEvent),
    eventCursor: () => events.length,
    eventsSince: (cursor: number) => events.slice(cursor)
  };
}

test("14m the way home through the exit portal: the exit portal remembered in the End, no portal at the spawn", () => {
  const memory = MemoryStore.inMemory(clock);
  const source = eventSource();
  const recorder = new MemoryRecorder(memory, source);
  source.add({ type: "dimension", from: "overworld", to: "the_end", fromPosition: { x: 1204.5, y: 31, z: -880.5 }, position: { x: 100.5, y: 49, z: 0.5 } });
  source.add({ type: "dimension", from: "the_end", to: "overworld", fromPosition: { x: 2.5, y: 61, z: 1.5 }, position: { x: 3.5, y: 70, z: -5.5 } });
  const saved = recorder.sync();
  assert.deepEqual(
    saved.map((p) => [p.name, p.dimension]),
    [
      ["portal to the_end at 1204,31,-881", "overworld"],
      ["portal to overworld at 2,61,1", "the_end"]
    ],
    "the way in its end portal only (19h2: the arrival platform is no portal home, memory/recorder.ts endArrivalKnobs), the way home its exit portal only"
  );
  const text = renderEvents(source.events);
  assert.match(text, /went from the_end at \(2.5, 61, 1.5\) through the exit portal to overworld, arrived at \(3.5, 70, -5.5\), the spawn point \(the exit portal remembered\); the inventory is kept/);
  assert.match(text, /went from overworld at \(1204.5, 31, -880.5\) through the end portal to the_end, arrived at \(100.5, 49, 0.5\) \(the end portal remembered; the way in is one way: no portal back stands here\)/, "the way in's line (19h2)");
});
