// ct44: which machine a lock file or a registry entry is from, when the hostname does not say.
//
// The case: the owner's Mac gets its hostname from the router, and a new one with every change of
// network (`MacBook-Air.local`, then `4f3e2d1c-....router.lan`, then `5e6f7a8b-....router.lan`
// within two days). A server lock is only looked into when it is this machine's (a pid means nothing
// on another one), and "this machine" was the hostname: so the lock of a dead agent counted as
// another machine's and held its server until the file was moved away by hand (town3-s7,
// 2026-12-02), and the dashboard's registry kept the entries of processes long gone.
//
// A machine's own id does not change with the network. It is read where the hostname is known to
// move (macOS: the hardware UUID, `sysctl -n kern.uuid`); elsewhere there is none and the hostname
// decides as before. A container keeps the hostname rule on purpose: the box's containers share
// one hostname and are told from the PC by it (docs/docker.md).
import { execFileSync } from "node:child_process";

export type ReadCommand = (command: string, args: string[]) => string;

const readCommand: ReadCommand = (command, args) => execFileSync(command, args, { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"], timeout: 2000 });

const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

/** This machine's id, or undefined where the hostname is all there is. Exported with its parts for the tests. */
export function readMachineId(platform: NodeJS.Platform = process.platform, read: ReadCommand = readCommand): string | undefined {
  if (platform !== "darwin") return undefined;
  try {
    const id = read("sysctl", ["-n", "kern.uuid"]).trim();
    return UUID.test(id) ? id.toLowerCase() : undefined;
  } catch {
    return undefined;
  }
}

let cached: { id: string | undefined } | null = null;

/** `readMachineId`, asked once a process. */
export function machineId(): string | undefined {
  cached ??= { id: readMachineId() };
  return cached.id;
}

/**
 * Whether something written by `writer` is from the machine `here`. Two ids decide; with one
 * missing on either side (an older file, a container, another system) the hostnames do, as before.
 */
export function sameMachine(writer: { hostname: string; machine?: string | undefined }, here: { hostname: string; machine?: string | undefined }): boolean {
  if (writer.machine !== undefined && here.machine !== undefined) return writer.machine === here.machine;
  return writer.hostname === here.hostname;
}
