// Imported first by the supervisor (cli.ts): the working directory becomes this checkout's own root
// before any other module is loaded. src/brain/config.ts loads `.env` from the working directory when
// it is imported, and the supervisor imports it (the run's description): started from another
// directory, that directory's `.env` would fill the supervisor's environment (ctl2's review). So the
// supervisor reads its own checkout's `.env` and no other, wherever it was started.
import path from "node:path";

export const OWN_CHECKOUT = path.resolve(__dirname, "..", "..");
process.chdir(OWN_CHECKOUT);
