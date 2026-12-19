import assert from "node:assert/strict";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { test } from "node:test";
import { PlannerClient, PlannerError } from "./planner";

/**
 * own3 (docs/phases/own3.md): the planner composed the owner's fishing village in 39, 34 and 30.5 s and this client
 * had given up at 30 s each time. A call whose answer is a model's work has no limit of this side's.
 */
test("own3: a long call waits past the client's limit, an ordinary one does not; an error and a lost planner are still said", async () => {
  const seen: string[] = [];
  const server = createServer((request, response) => {
    let sent = "";
    request.on("data", (part: Buffer) => (sent += part.toString()));
    request.on("end", () => {
      seen.push(`${request.method} ${request.url} ${sent}`);
      if (request.url === "/api/plans/p1/broken") {
        response.writeHead(409, { "Content-Type": "application/json" }).end(JSON.stringify({ detail: "no ground" }));
        return;
      }
      if (request.url === "/api/plans/p1/gone") {
        request.socket.destroy();
        return;
      }
      setTimeout(() => response.writeHead(200, { "Content-Type": "application/json" }).end(JSON.stringify({ plan: { id: "p1" } })), 300);
    });
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const client = new PlannerClient({ baseUrl: `http://127.0.0.1:${(server.address() as AddressInfo).port}`, timeoutMs: 60 });
  try {
    await assert.rejects(client.call("POST", "/plans/p1/compose", "planning the settlement", { prompt: "a hut" }), /did not answer/);
    assert.deepEqual(await client.callLong<{ plan: { id: string } }>("/plans/p1/compose", "planning the settlement", { prompt: "a fishing village" }), { plan: { id: "p1" } });
    assert.equal(seen.at(-1), 'POST /api/plans/p1/compose {"prompt":"a fishing village"}');
    await assert.rejects(client.callLong("/plans/p1/broken", "planning the settlement"), (error: unknown) => error instanceof PlannerError && error.status === 409 && /HTTP 409: no ground/.test(error.message));
    await assert.rejects(client.callLong("/plans/p1/gone", "planning the settlement"), (error: unknown) => error instanceof PlannerError && error.status === 0);
  } finally {
    server.closeAllConnections();
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});
