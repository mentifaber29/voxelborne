/**
 * sw1: a console line the reader must not miss, in red: a switch that is off and what it keeps
 * from happening, a start that is refused. Plain where colours are not wanted (NO_COLOR, as
 * https://no-color.org says). The stream is not asked whether it is a terminal: `npm run up` and
 * the box pass their children's lines on to one, and the line is for the person who reads there.
 */
export function red(text: string, env: NodeJS.ProcessEnv = process.env): string {
  if ((env.NO_COLOR ?? "") !== "") return text;
  return text
    .split("\n")
    .map((line) => (line ? `\x1b[1;31m${line}\x1b[0m` : line))
    .join("\n");
}
