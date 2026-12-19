// The test servers' slots, names and ports (fw1, src/server/testServers.ts), on their own: nothing here
// reaches Docker, a lock or a file, so the box's port forwarder can read them (fw2, src/container/portForward.ts).
/** The most test servers at once on one machine (what fits is Docker's memory: three beside nothing else in 16 GiB, eleven in 45 GiB; chk1: twelve slots, the owner's word of 2026-12-09). */
export const MAX_TEST_SERVERS = 12;
export const TEST_GAME_BASE = 25800;
export const TEST_RCON_BASE = 25900;
export const TEST_PROJECT = "voxelborne-test";

/**
 * fw3: the label (value: the slot) of a container that plays on a test server and is not the server: a run
 * in the box (src/eval/boxRuns.ts). Whoever clears a server away after its job was killed stops these first.
 */
export const TEST_SLOT_LABEL = "voxelborne.test.slot";

export interface TestServer {
  /** The slot, 1 to MAX_TEST_SERVERS. */
  t: number;
  project: string;
  container: string;
  /** Directory name of its data, next to compose.yaml in the main checkout. */
  dataDir: string;
  gamePort: number;
  rconPort: number;
}

export function isTestSlot(t: unknown): t is number {
  return typeof t === "number" && Number.isInteger(t) && t >= 1 && t <= MAX_TEST_SERVERS;
}

export function testSlots(): number[] {
  return Array.from({ length: MAX_TEST_SERVERS }, (_, i) => i + 1);
}

export function testServer(t: number): TestServer {
  if (!isTestSlot(t)) throw new Error(`a test server is numbered 1 to ${MAX_TEST_SERVERS}, not ${t}`);
  const project = `${TEST_PROJECT}-${t}`;
  return { t, project, container: `${project}-mc-1`, dataDir: `server-data-test-${t}`, gamePort: TEST_GAME_BASE + t, rconPort: TEST_RCON_BASE + t };
}

/** The test server whose game port this is, or null. */
export function testServerForGamePort(port: number): number | null {
  const t = port - TEST_GAME_BASE;
  return Number.isInteger(port) && isTestSlot(t) ? t : null;
}
