# Round site3: an agent's own build closes its box

Directly on `main`, in the owner's session of 2026-12-10, after site2. Another session changed docs and usage texts in the same
checkout at the same time; this round's commit holds only its own hunks.

## 1. The case

site2's record left one point open: an agent's own build (`build_structure`) kept only its ground in `keepClear.ts` (site1:
nothing gathered near it in building work, `stands` once complete) and closed no box. Outside building work `mc.collect` could
take its blocks, as Dieter took the beach village's logs. The owner, asked whether own builds are to be closed like a settlement's
buildings (then "tear the house down" by hand is refused as it is for those): "yes, lock own builds too".

## 2. The change

- `src/build/agentTools.ts` `keepSite(name, origin, size, state)`: `state` is `design`, `building` or `stands`. A build (from its
  start, as a settlement's building from its package's, w17 and w21) names a second site beside its ground: its box from
  `origin.y` to the top, `guard` set and `own: true`. A design that is not built names its ground only, as before. Restored sites
  are read in with a key that tells a box from its ground (both have the same columns).
- `src/body/keepClear.ts`: `KeptSite.own`.
- `src/body/api.ts`: the refusal of `mc.mine` and `mc.place` in such a box says it is a building an agent built, changed by
  `build_structure` only and entered by its door (a settlement's building is said as before). New model-facing text for a new
  case, not measured with a model.
- `src/brain/memory/sitesFile.ts`: `own` read back.

What the guard does there is w17's: `mc.collect` leaves the cells out, `mc.mine` and `mc.place` refuse them, and no walk digs or
sets a block in the box (`holdWalksOffBuildings`, the build's own walks too; the build hands' clicks do not ask). A build that is
started again goes on as before; one that is given up keeps its box closed.

## 3. Tests

- `src/build/site3.test.ts` (3): a build's box closed from its start, marked own, its ground beside it, nothing closed beside or
  above it; a design closes nothing; a build of before, restored with ground and box, kept beside a new one.
- `src/brain/memory/sites2.test.ts`, `agentTools.test.ts`, `siteRules.test.ts`, `workers.test.ts`, `packageTools.test.ts`: green.
- Server: `src/build/agentTools.itest.ts` on a test server of its own, the hut's box closed from its start: 3/1, the hut 3 planks
  short by 19g4's kept table wood (red since merge-build, `docs/phases/merge-build.md`); with `TABLE_KIT_SPEND=off` 4/0, the hut
  built whole in 35 s, every helper down.
- `npm run typecheck` green. No run with a model.

## 4. The world of the case

The beach house's box (`design-2`, (122..136, 64..73, 20..34)) was added to `memory/world-b5b04c3088a82c4b/sites.json` by hand
beside its ground (`build:Dieter`).

## 5. Open

- Houses a player built himself are known to no code: nothing tells them from a village's or a tree. A proposal is with the owner
  (logs of a tree told by its leaves that the world grew, built blocks taken only when nothing natural is in reach).
- Tearing an agent's own house down by hand is refused now; `build_structure` of another structure at the same place, or an edit
  of `sites.json`, is the way.
