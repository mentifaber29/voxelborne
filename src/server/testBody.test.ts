// fw1: the server tests' runner (testBody.ts): what a test file's process is told, and its arguments.
import assert from "node:assert/strict";
import net from "node:net";
import { test } from "node:test";
import { decodePackets, encodePacket } from "./rcon";
import { TEST_DIFFICULTY, itestFiles, startDifficulty, testArguments, testFileEnv } from "./testBody";
import { offTestServer, testServer, testServerForGamePort } from "./testServers";
import { selectServer } from "./pool";

test("fw1: a test file's process is pointed at the test server by its ports, whatever MC_SERVER the shell or .env has", () => {
  const env = testFileEnv(testServer(3), { MC_SERVER: "2", MC_PORT: "25566", RCON_PORT: "25576", RCON_PASSWORD: "p" });
  assert.equal(env.MC_SERVER, "", "empty, not unset: .env's MC_SERVER is not read in its place");
  assert.equal(env.RCON_PASSWORD, "p");
  const chosen = selectServer(env, { MC_SERVER: "5", MC_PORT: "25565" });
  assert.deepEqual([chosen.mcPort, chosen.rconPort, chosen.server], [25803, 25903, null]);
  assert.equal(testServerForGamePort(chosen.mcPort), 3);
});

test("fw1: test:file's arguments: the files named, --keep, and the rest for node's test runner", () => {
  assert.deepEqual(testArguments([]), { keep: false, files: [], rest: [] });
  assert.deepEqual(testArguments(["--keep", "src/body/water6m.itest.ts", "--test-name-pattern=boat", "src/body/body.itest.ts"]), {
    keep: true,
    files: ["src/body/water6m.itest.ts", "src/body/body.itest.ts"],
    rest: ["--test-name-pattern=boat"]
  });
});

test("fw1: off a test server a server test is refused with the commands that make one", () => {
  const text = offTestServer(25565);
  assert.match(text, /not on port 25565/);
  assert.match(text, /npm run test:body, npm run test:shards or npm run test:file/);
});

/** A fake server's RCON: one password, the difficulty it holds, the commands it was sent. */
function fakeRcon(password: string, difficulty: string): Promise<{ port: number; sent: string[]; close: () => void }> {
  const sent: string[] = [];
  let now = difficulty;
  return new Promise((resolve) => {
    const server = net.createServer((socket) => {
      let buffer: Buffer = Buffer.alloc(0);
      socket.on("data", (chunk) => {
        const decoded = decodePackets(Buffer.concat([buffer, chunk]));
        buffer = decoded.rest;
        for (const packet of decoded.packets) {
          if (packet.type === 3) {
            socket.write(encodePacket(packet.body === password ? packet.id : -1, 2, ""));
            continue;
          }
          sent.push(packet.body);
          const set = /^difficulty (\w+)$/.exec(packet.body);
          if (set) now = set[1];
          const reply = set ? `The difficulty has been set to ${now[0].toUpperCase()}${now.slice(1)}` : `The difficulty is ${now[0].toUpperCase()}${now.slice(1)}`;
          socket.write(encodePacket(packet.id, 0, reply));
        }
      });
    });
    server.listen(0, "127.0.0.1", () => resolve({ port: (server.address() as net.AddressInfo).port, sent, close: () => server.close() }));
  });
}

test("old1: every file starts on the test servers' difficulty: one a file left is set back, easy is left alone", async () => {
  assert.equal(TEST_DIFFICULTY, "easy");
  const left = await fakeRcon("p", "normal");
  try {
    assert.equal(await startDifficulty(left.port, "p", "127.0.0.1"), "normal, set to easy");
    assert.deepEqual(left.sent, ["difficulty", "difficulty easy"]);
  } finally {
    left.close();
  }
  const easy = await fakeRcon("p", "easy");
  try {
    assert.equal(await startDifficulty(easy.port, "p", "127.0.0.1"), null);
    assert.deepEqual(easy.sent, ["difficulty"], "nothing set");
  } finally {
    easy.close();
  }
  const gone = await fakeRcon("p", "easy");
  gone.close();
  assert.match((await startDifficulty(gone.port, "p", "127.0.0.1")) ?? "", /^not read \(/);
});

test("old1: test:body's files: every server test of the checkout, sorted, with forward slashes", () => {
  const files = itestFiles();
  assert.ok(files.length > 100);
  assert.deepEqual(files, [...files].sort());
  assert.ok(files.every((f) => /^src\/[\w/]+\.itest\.ts$/.test(f)), files.find((f) => !/^src\/[\w/]+\.itest\.ts$/.test(f)));
  assert.ok(files.includes("src/build/buildMoves.itest.ts"));
});
