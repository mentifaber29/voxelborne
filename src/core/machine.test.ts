import assert from "node:assert/strict";
import { test } from "node:test";
import { readMachineId, sameMachine } from "./machine";

test("ct44: a Mac's id is its hardware UUID; other systems have none and keep the hostname", () => {
  const asked: string[] = [];
  const read = (command: string, args: string[]): string => {
    asked.push([command, ...args].join(" "));
    return "0A1B2C3D-4E5F-4A6B-8C7D-9E0F1A2B3C4D\n";
  };
  assert.equal(readMachineId("darwin", read), "0a1b2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d");
  assert.deepEqual(asked, ["sysctl -n kern.uuid"]);
  assert.equal(readMachineId("linux", read), undefined, "a container is told by its hostname (the box)");
  assert.equal(readMachineId("win32", read), undefined);
  assert.equal(asked.length, 1, "nothing is run where no id is read");
  assert.equal(readMachineId("darwin", () => "not an id\n"), undefined);
  assert.equal(
    readMachineId("darwin", () => {
      throw new Error("no sysctl");
    }),
    undefined
  );
});

test("ct44: two ids decide which machine; with one missing the hostnames do", () => {
  const mac = { hostname: "5e6f7a8b.router.lan", machine: "0a1b" };
  // The case: the same Mac under the name its last network gave it.
  assert.equal(sameMachine({ hostname: "MacBook-Air.local", machine: "0a1b" }, mac), true);
  assert.equal(sameMachine({ hostname: "5e6f7a8b.router.lan", machine: "other" }, mac), false, "two machines one router named alike");
  // A file from before the id was written, and one from a container: by the name, as before.
  assert.equal(sameMachine({ hostname: "5e6f7a8b.router.lan" }, mac), true);
  assert.equal(sameMachine({ hostname: "MacBook-Air.local" }, mac), false);
  assert.equal(sameMachine({ hostname: "voxelborne-box" }, mac), false);
  assert.equal(sameMachine({ hostname: "voxelborne-box", machine: "0a1b" }, { hostname: "voxelborne-box" }), true);
});
