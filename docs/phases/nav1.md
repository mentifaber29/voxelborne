# Round nav1: the navigator's images and decisions in the dashboard

Branch `claude/nav-dashboard`, from `8914121` on `rework/phase-4`.

What the owner asked (translated): whether they can see when the bot takes a screenshot. Until now
only by pulling the PNGs out of a trace. In the vanilla perception profile, `mc.findFortress` asks
the model at its decision points (start, leg end, a lead, dead end) where to go, with views from the
bot's eyes (512x288; four round at the start, the way ahead later) and a top-down sketch (512x512,
north up, 160 or 240 blocks across, the options marked). Full runs make 1 to 44 such decisions, all
in the Nether. This round shows them live in the dashboard. Nothing in the agent changes: no
behaviour, no prompt, no record; the dashboard only reads what the trace already has.

## What the owner sees

A **Navigator** tab in each agent's view (beside Model calls, Messages, Trace), with the count of
decisions on it:

- the decision shown: the latest, followed as new ones come, or one picked (◀ ▶, or a row below;
  "latest" follows again). Its why (start, leg end, dead end), time, place, the model's choice in
  large (`B`, `north`) with how (walk, bridge, tunnel) and its one-sentence reason; on a failed call
  the error and that the search's own rule decided; the search's own default, the call's seconds and
  tokens;
- its images as the model got them, numbered as the model was told them: one view and the sketch
  side by side, the four views of a start as two by two beside the sketch; stacked in a narrow
  column; a click opens one at full size;
- the options as the model read them, the chosen one marked; the state text it read and the
  search's own line on the decision (folded). When the search could not carry the answer out (its
  line says `[names nothing]`), the choice says so;
- every decision of the run, newest first: time, why, choice, reason, images, place.

## How

- `src/control/navDecisions.ts` reads three records as the hub taps them: `brain_navigate` (the
  decision), `brain_navigate_images` (its PNGs, right after it with the same `n`) and the search's
  `fortress_search` line `decision (<why>) at x,y,z: ... the model: ...` (paired by why and place;
  the copy the search writes again at a call's end finds it taken). The navigator's `n` starts again
  with each brain loop, so a decision gets the service's own `id`. 100 decisions are kept per agent,
  the images of the latest 30 (about 60 KB a decision); the trace file has them all.
- The hub (`src/control/hub.ts`) streams each decision, new or changed, as a `decision` event and
  puts all in the state (`ControlState.decisions`, optional: a service before nav1 sends none). The
  images are no longer kept among the records nor streamed with them (each was cut to 3,000
  characters of base64 there, useless); `brain_navigate_images` keeps its images' names and sizes.
- The service (`src/control/server.ts`): `GET /control/agents/<name>/decisions` and
  `GET /control/agents/<name>/decisions/<id>/images/<index>` (a PNG, or a 404 that says only the
  latest are held). Through `/control/peers/<id>/...` like every read, so a page shows another
  process's decisions too.
- The page (`pipeline/ui/src/agents/NavigatorTab.svelte`, the store in `control.svelte.ts`) asks
  for the images by URL with the process's start in it, so a restarted process never serves an
  image from the browser's cache of another.

PC and box: the same trace records feed the same hub in whichever process runs the agent; the box's
image builds the page (`docker/agent.Dockerfile`), so it has the tab after the next `npm run box:up`.

## Checked

- Unit tests: `src/control/navDecisions.test.ts` (the records as z9p-s4 and z9t-s7 wrote them: a
  decision, its images, the search's line and its copy, a failed call, `n` starting again, the
  limits), `hub.test.ts` (streamed, in the state, the images held but not in the records),
  `server.test.ts` (the list, an image, a 404, through the peers' path).
- The z9t-s7 trace played into a control service of its own without a server
  (`npx tsx src/overlay/replayLive.ts <trace> --speed 15 --from 7150 --port 8797`): the tab followed
  the decisions as they came (14 in about 3 minutes), a reload rebuilt it from the state, the start's
  four views and sketch and a later decision's view, sketch and marked option showed as described,
  at 1600 and 1150 pixels wide.
- `npx tsc --noEmit -p .`, `npm test`, and in `pipeline/ui` `npm run check` and `npm run build`.

The look tool (`src/brain/look.ts`, `images=on` only) is left as it is: its images are no
`brain_navigate` records.
