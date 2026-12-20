// pub12 (docs/phases/pub12.md): a test file whose tests wait for something that does not hold the event loop (the
// timer that cuts a slow model call, the looks' thread, a child's exit) imports this module.
//
// Node 22 ends a test file's process as soon as nothing holds the loop, also while a test still waits: that test and
// every test after it in the file are then cancelled ("Promise resolution is still pending but the event loop has
// already resolved"). Node 24 lets the test finish. Seen in the CI's first run on Node 22: 53 tests of nine files
// cancelled that all pass on Node 24. The timers in the code stay as they are (they must not keep an agent's process
// alive); here one timer holds the loop until the file's tests are over, when the runner calls the hook that ends it.
import { after } from "node:test";

const held = setInterval(() => undefined, 1000);
after(() => clearInterval(held));
