// `npm run arena -- <level or drill> [eval options]` (5u): one arena run with the brain agent, as
// `npm run eval -- -s f1-arena-<level> -a brain` (or f1-drill-<drill>), and the per-life summary
// (lives.ts) printed after it. The eval's own options pass through (--runs, --agent, --perception,
// --out); MC_SERVER picks the server as for any eval.
import { spawn } from "node:child_process";
import path from "node:path";
import { DRILLS, LEVELS } from "./knobs";
import { WATER_DRILLS } from "./water";
import { renderRun, summarizeRun, traceFiles } from "./lives";

const USAGE = `Usage: npm run arena -- <level|drill> [eval options]
  levels: ${Object.keys(LEVELS).join(", ")}
  drills: ${Object.keys(DRILLS).join(", ")}
  water drills: ${Object.keys(WATER_DRILLS).join(", ")}
  e.g. MC_SERVER=4 npm run arena -- hard            (f1-arena-hard with the brain agent)
       npm run arena -- withers-open --runs 2       (f1-drill-withers-open twice)`;

function main(): void {
  const [what, ...rest] = process.argv.slice(2);
  const id = what && what in LEVELS ? `f1-arena-${what}` : what && what in DRILLS ? `f1-drill-${what}` : what && what in WATER_DRILLS ? `f2-drill-${what}` : null;
  if (!id) {
    console.log(USAGE);
    process.exit(what ? 2 : 0);
  }
  const args = [path.join(__dirname, "..", "cli.ts"), "--scenario", id, ...(rest.some((a) => a === "--agent" || a === "-a") ? [] : ["--agent", "brain"]), ...rest];
  const child = spawn(process.execPath, [...process.execArgv, ...args], { stdio: ["inherit", "pipe", "inherit"], env: process.env });
  let outDir: string | null = null;
  child.stdout.on("data", (chunk: Buffer) => {
    const text = chunk.toString();
    process.stdout.write(text);
    const m = /traces in (\S+)/.exec(text);
    if (m) outDir = m[1];
  });
  child.on("close", (code) => {
    if (outDir) {
      console.log(`\nThe lives (npm run arena:lives -- ${outDir}):`);
      try {
        for (const file of traceFiles(outDir)) console.log(renderRun(summarizeRun(file)));
      } catch (error) {
        console.log(`no summary: ${String(error)}`);
      }
    }
    process.exit(code ?? 1);
  });
}

main();
