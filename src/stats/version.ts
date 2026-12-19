// stats1: the code a run came from. The coordinator's runs start from snapshots made by `git archive`
// (tools/coordinator/README.md), folders without .git named "snap-<commit>"; a run in a checkout has git.
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import type { CodeVersion } from "./types";

/** Names the code version of every run of this process (a line's name, a commit), over git and the folder. */
export const CODE_VERSION_ENV = "MC_CODE_VERSION";

/**
 * Written by `git archive` (.gitattributes export-subst): "$Format:...$" becomes the commit, its date and
 * subject in a snapshot; in a checkout it stays as written and says nothing.
 */
export const ARCHIVED_VERSION_FILE = path.join(__dirname, "archived-version.txt");

/** A "snap-<commit>" folder in a path (the coordinator's snapshots), the last one. */
export function commitInPath(p: string): string | null {
  const all = [...p.matchAll(/(?:^|[\\/])snap-([0-9a-f]{7,40})(?=[\\/]|$)/g)];
  return all.length > 0 ? all[all.length - 1][1] : null;
}

/** The archived file's text read: "<commit>|<ISO date>|<subject>", or null while it is unexpanded. */
export function parseArchived(text: string): CodeVersion | null {
  const line = text.trim();
  if (!line || line.includes("$Format")) return null;
  const [commit, committedAt, ...subject] = line.split("|");
  if (!/^[0-9a-f]{7,40}$/.test(commit ?? "")) return null;
  return { commit, source: "archive", ...(committedAt ? { committedAt } : {}), ...(subject.length > 0 && subject.join("|") ? { subject: subject.join("|") } : {}) };
}

function git(args: string[], cwd: string): string | null {
  try {
    return execFileSync("git", args, { cwd, encoding: "utf8", timeout: 5000, stdio: ["ignore", "pipe", "ignore"], windowsHide: true }).trim() || null;
  } catch {
    return null;
  }
}

/** A commit's date and subject from a checkout's git, when it has the commit. */
export function describeCommit(commit: string, cwd: string): Pick<CodeVersion, "committedAt" | "subject"> {
  const out = git(["show", "-s", "--format=%cI|%s", commit], cwd);
  if (!out) return {};
  const [committedAt, ...subject] = out.split("|");
  return { ...(committedAt ? { committedAt } : {}), ...(subject.length > 0 ? { subject: subject.join("|") } : {}) };
}

/**
 * The code this process runs: MC_CODE_VERSION, else the snapshot's archived file, else git in `cwd`,
 * else a "snap-<commit>" folder in `cwd`; else unknown.
 */
export function currentCodeVersion(options: { env?: NodeJS.ProcessEnv; cwd?: string; archivedFile?: string } = {}): CodeVersion {
  const env = options.env ?? process.env;
  const cwd = options.cwd ?? process.cwd();
  const named = (env[CODE_VERSION_ENV] ?? "").trim();
  if (named) return { commit: named, source: "env" };
  try {
    const archived = parseArchived(fs.readFileSync(options.archivedFile ?? ARCHIVED_VERSION_FILE, "utf8"));
    if (archived) return archived;
  } catch {
    // No file: an older snapshot, or a checkout without it.
  }
  const head = git(["rev-parse", "--short=7", "HEAD"], cwd);
  if (head) return { commit: head, source: "git", ...describeCommit(head, cwd) };
  const inPath = commitInPath(cwd);
  if (inPath) return { commit: inPath.slice(0, 7), source: "path" };
  return { commit: null, source: null };
}

/** A trace's version for the backfill: a "snap-<commit>" folder in its path, described by `repo`'s git when it can. */
export function versionOfTracePath(tracePath: string, repo: string | null): CodeVersion {
  const commit = commitInPath(tracePath);
  if (!commit) return { commit: null, source: null };
  return { commit: commit.slice(0, 7), source: "path", ...(repo ? describeCommit(commit, repo) : {}) };
}
