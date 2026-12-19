import { fileURLToPath } from "node:url";
import { defineConfig, searchForWorkspaceRoot } from "vite";
import { svelte } from "@sveltejs/vite-plugin-svelte";

// The planner API comes from the running Python service, so the dev server
// proxies it. Everything else -- markup, styles, three.js -- is bundled.
// ui2: both targets can be set from the environment, so the page can be tried
// against a planner or a control service of one's own (another port, a
// temporary memory) instead of the ones a run is using:
//   DASHBOARD_PLANNER=http://127.0.0.1:8798 DASHBOARD_CONTROL=http://127.0.0.1:8790 npm run dev
const PLANNER = process.env.DASHBOARD_PLANNER || "http://127.0.0.1:8768";
// The agent process's control service (src/control/ in the agent's repository).
const CONTROL = process.env.DASHBOARD_CONTROL || "http://127.0.0.1:8770";

export default defineConfig({
  plugins: [svelte()],
  // FastAPI mounts the build under /static, so the asset URLs Vite writes into
  // index.html have to carry that prefix. Without it the page is served from /
  // and then asks for /assets/..., which is a 404 -- the one thing that breaks
  // in production and not in the dev server.
  base: "/static/",
  server: {
    port: 5173,
    // The overlay's reducer is the agent's own (src/overlay/state.ts at the
    // repository root, ov1), bundled as it is: the dev server may read it.
    // stats1: the Runs tab's figures likewise (src/stats/aggregate.ts and types.ts).
    // ui1: and the reading of the page's addresses (src/control/route.ts).
    fs: {
      allow: [
        searchForWorkspaceRoot(process.cwd()),
        fileURLToPath(new URL("../../src/overlay", import.meta.url)),
        fileURLToPath(new URL("../../src/stats", import.meta.url)),
        fileURLToPath(new URL("../../src/control", import.meta.url)),
      ],
    },
    proxy: {
      // SSE must not be buffered by the proxy or the whole point of the stream
      // is lost, so this one is spelled out rather than folded in.
      "/api/events": { target: PLANNER, changeOrigin: true, ws: false },
      "/api": { target: PLANNER, changeOrigin: true },
      "/control": { target: CONTROL, changeOrigin: true },
    },
  },
  build: {
    // Straight into the directory app.py already mounts. Keeping the output
    // there means the FastAPI mount, the `/` route and the hatchling wheel
    // (which packages src/settlement_planner) all keep working untouched -- the
    // build step is the only new thing, not a second place to serve from.
    outDir: "../src/settlement_planner/service/static",
    emptyOutDir: true,
    // three.js is a 700kB chunk on purpose and is never in the initial load:
    // lib/viewer.ts imports it dynamically, so it arrives only when someone opens
    // the 3D tab. Warning about it every build would train us to ignore the
    // warning that matters.
    chunkSizeWarningLimit: 800,
    // Two pages: the dashboard, and the overlay alone (ov1) that the control
    // service serves at /overlay for a recorder or a headless browser.
    rollupOptions: {
      input: {
        main: fileURLToPath(new URL("./index.html", import.meta.url)),
        overlay: fileURLToPath(new URL("./overlay.html", import.meta.url)),
      },
    },
  },
});
