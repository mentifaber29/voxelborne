# Third-party notices

Voxelborne is under the MIT licence (`LICENSE`). The packages it installs keep their own licences, in their own
directories under `node_modules/`. Beyond those, a few files of this repository write parts of two packages again in
TypeScript, so that the code and its tests reckon exactly as the packages do. The notices of those packages follow,
and at the end the source of one generated table.

## prismarine-physics

The water current and the push of the keys, as the bot's client reckons them (version 1.11.1, `index.js`:
`getRenderedDepth`, `getFlow`, `isInWaterApplyCurrent`, the water box of `getPlayerBB`, `applyHeading`), written
again in:

- `src/body/lavaFlow.ts`: `waterDepth`, `waterFlow`, `boxWater`, `boxPush`;
- `src/body/swimFast.ts`: `headingPush`.

```text
MIT License

Copyright (c) 2020 PrismarineJS

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

## mineflayer-pathfinder

The plugin's walk, as the tests replay it (version 2.4.5, `index.js`: `getPositionOnTopOf`, the first loop of
`postProcessPath`, the keys of its movement, `fullStop`, `moveToEdge`), written again in:

- `src/body/testing/planWalk.ts`: `topOf`, `pluginTargets`, `walkPlan`, `walkAsPlugin`;
- `src/body/testing/jumpLab.ts`, `src/body/testing/physicsRig.ts`;
- the tests `src/body/airstop1.test.ts`, `src/body/airstop1.itest.ts`, `src/body/ledgeFall10o.test.ts`,
  `src/body/lavaLedge8q.test.ts`, `src/body/lavaShore9v.test.ts`.

```text
MIT License

Copyright (c) 2020 Karang

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

## minecraft-data

The drafter's table of block states, `pipeline/src/building_inference/draft/block_state_table.py`, is generated from
minecraft-data (PrismarineJS): `src/build/blockStatesExport.ts` writes it, and a test holds the two the same. Its
package and its README state the MIT licence; it ships no licence file and names no copyright holder, so there is no
licence text to repeat here. Its README adds that some of its data was taken from wiki.vg and the Minecraft wiki.
