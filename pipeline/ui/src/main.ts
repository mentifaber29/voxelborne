/* The planner's stylesheet, unchanged and now bundled: it moved out of
   service/static/ so that directory can become pure build output. */
import "./app.css";

import { mount } from "svelte";
/* The planner's App and the agents' view side by side, one of them on screen
   (Shell.svelte); served by the planner, the page opens on the planner as
   before. */
import Shell from "./Shell.svelte";
import { planner } from "./lib/planner.svelte";

/* Dev only, and stripped from the production bundle: a console handle on the
   live store. Poking a status here is the cheapest way to see what an SSE
   event does to the page without waiting for a real build to reach that
   stage. */
if (import.meta.env.DEV) {
  (window as unknown as { planner: typeof planner }).planner = planner;
}

export default mount(Shell, { target: document.body });
