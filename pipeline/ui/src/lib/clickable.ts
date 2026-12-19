/* A row you can click should be a row you can reach with a keyboard.
 *
 * svelte-check flagged this on the plot and settlement lists, and it is a real
 * gap the current app.js has too: the rows are <li> with a click listener, so
 * tab never lands on them and Enter does nothing. Keeping them <li> keeps the
 * existing .item styling, so the fix is the ARIA contract rather than new
 * markup.
 */
export function activate(handler: () => void) {
  return (event: KeyboardEvent) => {
    if (event.key !== "Enter" && event.key !== " ") return;
    event.preventDefault();
    handler();
  };
}
