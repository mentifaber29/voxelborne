// Round 19h (docs/phases/19h.md): the CRYSTALS line says that the End lets no one home before the dragon's death and
// that a death is no way back (crystalsLineKnobs.noWayBack). z19a-s1 (snap-e8efd24d) was stuck on the island from 345
// min and from 364.6 planned its own death as the way to the overworld; at 426.3 it attacked an enderman "so I can
// respawn in the Overworld" and died. The words are measured with the real model in src/brain/deathSeek19h.series.ts.
import assert from "node:assert/strict";
import { test } from "node:test";
import { NO_WAY_BACK_19H, crystalsLineKnobs, crystalsLineText, freshPillars, noteGone } from "./crystalBook";

function withKnob<T>(on: boolean, f: () => T): T {
  const before = crystalsLineKnobs.noWayBack;
  crystalsLineKnobs.noWayBack = on;
  try {
    return f();
  } finally {
    crystalsLineKnobs.noWayBack = before;
  }
}

const TAIL = "No dragon fight before all 10 are cleared: mc.shoot(id) each crystal seen (a caged one too), a top not seen yet looked at from farther out.";

test("19h: on by default, the line ends with the way home only at the dragon's death and no death as a way back", () => {
  assert.equal(crystalsLineKnobs.noWayBack, true);
  const line = crystalsLineText(freshPillars(), { x: 100, y: 49, z: 0 });
  assert.ok(line.endsWith(`${TAIL} ${NO_WAY_BACK_19H}`), line);
  assert.match(NO_WAY_BACK_19H, /^Home only through the exit portal the dragon's death lights; no other portal leads back, and dying on purpose is never a way/);
  assert.match(NO_WAY_BACK_19H, /it loses all you carry and may end the run\. Stuck, keep alive, out of harm's way, and make do with what is here\.$/);
});

test("19h: the knob off is the line as it was (12j)", () => {
  const line = withKnob(false, () => crystalsLineText(freshPillars(), null));
  assert.ok(line.endsWith(TAIL), line);
  assert.ok(!line.includes("Home only"));
});

test("19h: all ten cleared, the line is the fight's, with no word of it (the dragon's death is the way home then)", () => {
  const all = freshPillars();
  for (const p of all) noteGone(p, "seen empty");
  assert.equal(withKnob(true, () => crystalsLineText(all, null)), "CRYSTALS: all 10 pillars cleared: the dragon fight is open.");
});
