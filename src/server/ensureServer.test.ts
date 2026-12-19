// up1 (the owner, 2026-12-08): `npm run up` brings the Minecraft server along. A server that answers where the agent
// will join is used as it is; when nothing answers, the pool server of that number is started and waited for. It
// never starts one elsewhere, never accepts the EULA for the owner, and a server out of heap is said, not joined.
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { COMPOSE_FILE } from "./dockerPool";
import { ensureServer, listening, type EnsureDeps } from "./ensureServer";
import { FakeDocker } from "./fakeDocker";
import net from "node:net";

const BASE = { MC_EULA: "TRUE", RCON_PASSWORD: "pw" };

function setup(docker: FakeDocker, env: Record<string, string> = {}, answering: Array<`${string}:${number}`> = []) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "mc-ensure-"));
  const says: string[] = [];
  const open = new Set<string>(answering);
  const asked: string[] = [];
  const deps: EnsureDeps = {
    docker: docker.run,
    env: { ...BASE, ...env },
    file: {},
    root: async () => root,
    listening: async (host, port) => (asked.push(`${host}:${port}`), open.has(`${host}:${port}`)),
    say: (line) => void says.push(line),
    sleep: async () => undefined,
    waitMs: 200
  };
  return { deps, root, says, open, asked };
}

test("a pool server that answers is used as it is: nothing is started", async () => {
  const docker = new FakeDocker([{ n: 1, running: true, health: "healthy", dataDir: "/w/server-data" }]);
  const { deps } = setup(docker, {}, ["127.0.0.1:25565"]);
  const got = await ensureServer(deps);
  assert.deepEqual(got, { kind: "answers", host: "127.0.0.1", port: 25565, server: 1, message: "pool server 1 (127.0.0.1:25565) answers and is used as it is" });
  assert.deepEqual(docker.changes(), []);
});

test("a server of the owner's own on the port (no container of the pool) is used too, and is nobody's pool server", async () => {
  const docker = new FakeDocker();
  const { deps } = setup(docker, { MC_EULA: "" }, ["127.0.0.1:25565"]);
  const got = await ensureServer(deps);
  assert.deepEqual(got, { kind: "answers", host: "127.0.0.1", port: 25565, server: null, message: "a Minecraft server answers at 127.0.0.1:25565 and is used as it is" });
  // Also when Docker does not answer at all: the port's word is enough.
  const down = new FakeDocker();
  down.failures.push({ prefix: ["ps"], message: "Cannot connect to the Docker daemon" });
  assert.equal((await ensureServer(setup(down, {}, ["127.0.0.1:25565"]).deps)).kind, "answers");
  // lan2: a singleplayer world opened to LAN is this case, the guide's usual one. It asks for nothing a server of
  // the project's needs: no EULA accepted, no console password, and Docker is not asked about a server.
  const world = new FakeDocker();
  const inWorld = await ensureServer(setup(world, { MC_EULA: "", RCON_PASSWORD: "", MC_SERVER: "2" }, ["127.0.0.1:25566"]).deps);
  assert.deepEqual(inWorld, { kind: "answers", host: "127.0.0.1", port: 25566, server: null, message: "a Minecraft server answers at 127.0.0.1:25566 and is used as it is" });
  assert.deepEqual(world.changes(), []);
});

test("nothing answers: the pool server of MC_SERVER's number is made by compose with its ports and world, and waited for", async () => {
  const docker = new FakeDocker();
  const { deps, root, says, open } = setup(docker, { MC_SERVER: "3" });
  docker.beforeCall = (args) => {
    // compose's up brings the container and its port.
    if (args[0] === "compose" && args.includes("up")) {
      docker.containers.set(3, { n: 3, running: true, health: "healthy", dataDir: path.join(root, "server-data-3") });
      open.add("127.0.0.1:25567");
    }
  };
  const got = await ensureServer(deps);
  assert.equal(got.kind, "started");
  assert.match(got.message, /^pool server 3 is up at 127\.0\.0\.1:25567; it stays up when this command ends \(npm run servers:down -- 3 stops it\)$/);
  assert.deepEqual(docker.changes(), [{ args: ["compose", "-f", COMPOSE_FILE, "-p", "voxelborne-server-3", "up", "-d", "--wait", "--wait-timeout", "900"], env: { MC_PORT: "25567", RCON_PORT: "25577", MC_DATA_DIR: path.join(root, "server-data-3") } }]);
  assert.match(says[0], /^server 3: starting on ports 25567 and 25577, world in .*server-data-3 \(new, from the seed; the first start downloads the server and takes a few minutes\)$/);
  // lan2: a world opened to LAN at the port would have answered, and whoever meant one reads so.
  assert.equal(says[1], "nothing answered at 127.0.0.1:25567, so the project's own server is started there; a singleplayer world opened to LAN at port 25567 would have been used instead (guide/worlds-and-servers.md)");
});

test("a stopped container of the pool is started as it is and waited for until its port answers", async () => {
  const docker = new FakeDocker([{ n: 1, running: false, dataDir: "/elsewhere/server-data" }]);
  const { deps, open } = setup(docker);
  docker.beforeCall = (args) => {
    if (args[0] !== "start") return;
    docker.containers.set(1, { n: 1, running: true, health: "healthy", dataDir: "/elsewhere/server-data" });
    open.add("127.0.0.1:25565");
  };
  const got = await ensureServer(deps);
  assert.equal(got.kind, "started");
  assert.match(got.message, /npm run server:down stops it/);
  assert.deepEqual(docker.changes().map((c) => c.args), [["start", "voxelborne-server-mc-1"]]);
});

test("the EULA is the owner's own line: without MC_EULA=TRUE nothing is started, and the words say what to set", async () => {
  const docker = new FakeDocker();
  const got = await ensureServer(setup(docker, { MC_EULA: "" }).deps);
  assert.equal(got.kind, "refused");
  // lan2: the guide's usual way sets no MC_EULA, so the words name the singleplayer world first and the server's line second.
  assert.equal(
    got.message,
    "No Minecraft server answers at 127.0.0.1:25565, and none is started. To play in a singleplayer world, open it to LAN at port 25565 first (in the game: Esc, Open to LAN, Port Number 25565, Start LAN World), then run the command again. To have the project's own server started there instead, accept the Minecraft EULA yourself (https://aka.ms/MinecraftEULA): set MC_EULA=TRUE in .env."
  );
  // The port named is the one looked at, another pool server's too.
  assert.match((await ensureServer(setup(new FakeDocker(), { MC_EULA: "", MC_SERVER: "2" }).deps)).message, /answers at 127\.0\.0\.1:25566, .* open it to LAN at port 25566 first \(in the game: Esc, Open to LAN, Port Number 25566, Start LAN World\)/);
  assert.deepEqual(docker.calls, [], "Docker is not even asked");
  const noPassword = await ensureServer(setup(new FakeDocker(), { RCON_PASSWORD: "" }).deps);
  assert.match(noPassword.message, /RCON_PASSWORD is not set in \.env/);
});

test("no server is started where the pool is not: another host, or ports outside the pool", async () => {
  const docker = new FakeDocker();
  const far = await ensureServer(setup(docker, { MC_HOST: "192.168.1.20" }).deps);
  assert.equal(far.kind, "refused");
  assert.match(far.message, /No Minecraft server answers at 192\.168\.1\.20:25565, and that is no pool server of this PC \(default, MC_HOST=192\.168\.1\.20\), so none is started here/);
  const odd = await ensureServer(setup(docker, { MC_PORT: "30000" }).deps);
  assert.match(odd.message, /No Minecraft server answers at 127\.0\.0\.1:30000, and that is no pool server of this PC/);
  assert.deepEqual(docker.changes(), []);
  // The same host answering is used, whatever it is.
  assert.equal((await ensureServer(setup(docker, { MC_HOST: "192.168.1.20" }, ["192.168.1.20:25565"]).deps)).kind, "answers");
});

test("Docker missing or too small: said in words, nothing started", async () => {
  const down = new FakeDocker();
  down.failures.push({ prefix: ["info"], message: "Cannot connect to the Docker daemon at unix:///var/run/docker.sock" }, { prefix: ["ps"], message: "Cannot connect to the Docker daemon" });
  const none = await ensureServer(setup(down).deps);
  assert.equal(none.kind, "refused");
  assert.match(none.message, /none can be started: Docker does not answer/);
  const small = new FakeDocker([{ n: 1, running: true, health: "healthy", dataDir: "/w/a" }, { n: 2, running: true, health: "healthy", dataDir: "/w/b" }]);
  small.memTotal = 8 * 1024 ** 3;
  const full = await ensureServer(setup(small, { MC_SERVER: "3" }).deps);
  assert.match(full.message, /one more does not fit: 3 servers need about 12\.9 GiB in Docker .* Docker has 8\.0 GiB, which fits 1\./);
  assert.deepEqual(small.changes(), []);
});

test("a pool server that answers but ran out of heap is not joined: Docker calls it healthy and no player gets in", async () => {
  const docker = new FakeDocker([{ n: 1, running: true, health: "healthy", dataDir: "/w/server-data", log: "[09:17:00] [Server thread/ERROR]: x\njava.lang.OutOfMemoryError: Java heap space\n" }]);
  const got = await ensureServer(setup(docker, {}, ["127.0.0.1:25565"]).deps);
  assert.equal(got.kind, "refused");
  assert.match(got.message, /ran out of memory at 09:17:00 .* docker restart voxelborne-server-mc-1$/);
});

test("a server that is still starting is waited for; a start that fails, and one whose port never answers, are refusals", async () => {
  const docker = new FakeDocker([{ n: 1, running: true, health: "starting", dataDir: "/w/server-data" }]);
  const { deps, says } = setup(docker, {}, ["127.0.0.1:25565"]);
  let looks = 0;
  docker.beforeCall = (args) => {
    if (args[0] === "inspect" && ++looks >= 3) docker.containers.set(1, { n: 1, running: true, health: "healthy", dataDir: "/w/server-data" });
  };
  assert.equal((await ensureServer(deps)).kind, "answers");
  assert.deepEqual(says, ["pool server 1 (127.0.0.1:25565) is starting: waiting for it"]);

  const failing = new FakeDocker();
  failing.failures.push({ prefix: ["compose"], message: "port is already allocated" });
  const failed = await ensureServer(setup(failing).deps);
  assert.match(failed.message, /^Pool server 1 did not start: /);

  const silent = await ensureServer(setup(new FakeDocker()).deps);
  assert.match(silent.message, /^Pool server 1 was started, but 127\.0\.0\.1:25565 does not answer/);
});

test("listening: a port that takes a connection, and one that does not", async () => {
  const server = net.createServer();
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const port = (server.address() as net.AddressInfo).port;
  assert.equal(await listening("127.0.0.1", port), true);
  await new Promise((resolve) => server.close(resolve));
  assert.equal(await listening("127.0.0.1", port, 500), false);
});
