# pub3: the notices of the code that two MIT packages' code is written again in

2026-12-19, for the public copy (pub1.md). The licence review found that a few files write the code of two MIT
packages again, so that they reckon exactly as the packages do; an MIT licence asks for its notice with every copy
of a substantial part.

## The change

- `THIRD_PARTY_NOTICES.md` names the places and holds both notices:
  - prismarine-physics 1.11.1: `src/body/lavaFlow.ts` (the water current) and `src/body/swimFast.ts` (`headingPush`);
  - mineflayer-pathfinder 2.4.5: `src/body/testing/planWalk.ts` (`topOf` and the plugin's walk), `jumpLab.ts`,
    `physicsRig.ts` and five tests.
- Those files point to it, and the README names it beside the licence.

No code changed. Every other dependency's licence was read from its package (MIT, ISC, BSD, Apache-2.0 and the like;
none with copyleft terms in what the project ships), and no file of the game is in the repository (section 13).

## pub3b

The drafter's table of block states (`pipeline/src/building_inference/draft/block_state_table.py`) is generated from
minecraft-data's data. minecraft-data states the MIT licence in its package and its README but ships no licence file
and names no copyright holder, so `THIRD_PARTY_NOTICES.md` names it as the table's source, with its README's note on
where some of its data came from.
