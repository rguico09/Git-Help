import { currentBranch, headId, headTree, type Commit, type Files, type RepoState } from "@/engine";
import { diffTrees } from "@/engine/diff";
import { play, playFrom } from "./run";
import type { Level } from "./types";

export interface Check {
  label: string;
  done: boolean;
}

/** A description of a commit and its whole history that ignores hashes. */
function describer(commits: Record<string, Commit>, match: Level["match"]) {
  const memo = new Map<string, string>();
  const describe = (id: string): string => {
    const known = memo.get(id);
    if (known) return known;
    const c = commits[id];
    const parent = c.parents[0] ? commits[c.parents[0]].tree : {};
    const key = JSON.stringify([
      match?.content === "exact" ? Object.entries(c.tree).sort() : [Object.keys(c.tree).sort(), diffTrees(parent, c.tree)],
      match?.messages ? c.message.trim() : null,
      c.parents.map(describe).sort(),
    ]);
    // Hashed so descriptions stay short however long the history is.
    const short = hash(key);
    memo.set(id, short);
    return short;
  };
  return describe;
}

function hash(text: string): string {
  let a = 5381;
  let b = 52711;
  for (let i = 0; i < text.length; i++) {
    a = Math.imul(a, 33) ^ text.charCodeAt(i);
    b = Math.imul(b, 31) ^ text.charCodeAt(i);
  }
  return `${(a >>> 0).toString(36)}-${(b >>> 0).toString(36)}`;
}

/** Everything a goal looks at, as label -> value. */
function facts(s: RepoState, match: Level["match"]) {
  const local = describer(s.commits, match);
  const server = s.remote ? describer(s.remote.commits, match) : () => "";
  const refs = (record: Record<string, string>, of: (id: string) => string) => new Map(Object.entries(record).map(([k, v]) => [k, of(v)]));
  const files = (from: Files, to: Files) => JSON.stringify(match?.content === "exact" ? Object.entries(to).sort() : diffTrees(from, to));
  const head = headId(s);
  return {
    initialized: s.initialized,
    on: currentBranch(s) ?? `commit ${head && local(head)}`,
    branches: refs(s.branches, local),
    tags: refs(s.tags, local),
    tracking: refs(s.remoteRefs, local),
    server: refs(s.remote?.branches ?? {}, server),
    index: files(headTree(s), s.index),
    work: files(s.index, s.work),
    stash: s.stash.length,
    paused: !!s.op || Object.keys(s.conflicts).length > 0,
    upstream: JSON.stringify(Object.entries(s.upstream).sort()),
  };
}

export const levelStart = (level: Level): RepoState => play(...level.setup);
export const levelGoal = (level: Level): RepoState => playFrom(levelStart(level), ...level.solution);

/**
 * Checks a repository against a level's goal. Things the level asks to change are always listed.
 * Things that should have stayed the same are listed only when they were disturbed.
 */
export function checkLevel(level: Level, start: RepoState, goal: RepoState, now: RepoState, commands: string[]): Check[] {
  const [s, g, n] = [start, goal, now].map((x) => facts(x, level.match));
  const checks: Check[] = [];
  const add = (label: string, done: boolean, expected: boolean) => {
    if (expected || !done) checks.push({ label, done });
  };

  add("This folder is a git repository", n.initialized === g.initialized, s.initialized !== g.initialized);

  const refs = (kind: "branches" | "tags" | "tracking" | "server", name: (n: string) => string) => {
    for (const [ref, want] of g[kind]) {
      const changed = s[kind].get(ref) !== want;
      const has = n[kind].get(ref);
      const label = !s[kind].has(ref) ? `${name(ref)} exists, on the right commit` : changed ? `${name(ref)} has the right history` : `${name(ref)} is where it started`;
      add(label, has === want, changed);
    }
    for (const ref of s[kind].keys()) if (!g[kind].has(ref)) add(`${name(ref)} is deleted`, !n[kind].has(ref), true);
  };
  refs("branches", (b) => `Branch \`${b}\``);
  refs("tags", (t) => `Tag \`${t}\``);
  refs("tracking", (r) => `\`${r}\``);
  refs("server", (b) => `\`${b}\` on the remote`);

  add(currentBranch(goal) ? `You are on \`${currentBranch(goal)}\`` : "HEAD is detached at the right commit", n.on === g.on, s.on !== g.on);
  add("No merge or rebase is left unfinished", n.paused === g.paused, s.paused !== g.paused);
  add(g.index === "[]" ? "Nothing is left in staging" : "The right changes are staged", n.index === g.index, s.index !== g.index && g.index !== "[]");
  // Staging a file also changes this, so stay quiet until staging itself is right.
  const askedForWork = s.work !== g.work && (g.work === "[]" || s.index === g.index);
  if (askedForWork || n.index === g.index) add(g.work === "[]" ? "No uncommitted edits are left" : "Your working files are as asked", n.work === g.work, askedForWork);
  add(goal.stash.length ? "Your changes are on the stash" : "The stash is empty", n.stash === g.stash, s.stash !== g.stash);
  add("Your branches track the right remote branches", n.upstream === g.upstream, false);

  for (const { pattern, label } of level.ran ?? []) add(label, commands.some((c) => pattern.test(c)), true);
  return checks;
}

export const isSolved = (checks: Check[]) => checks.length > 0 && checks.every((c) => c.done);
