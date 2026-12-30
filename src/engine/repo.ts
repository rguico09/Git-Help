import { diffLines, diffTrees, hunks, type Change } from "./diff";
import { ancestors, mergeTrees, type MergeLabels } from "./merge";
import {
  GitError,
  type Commit,
  type Files,
  type GitEvent,
  type Line,
  type RepoState,
  type Result,
  type Tone,
  type UiAction,
} from "./types";

export const YOU = "You <you@example.com>";
export const TEAMMATE = "Teammate <teammate@example.com>";

export function emptyRepo(): RepoState {
  return {
    initialized: false,
    commits: {},
    branches: {},
    tags: {},
    head: { type: "branch", name: "main" },
    index: {},
    work: {},
    conflicts: {},
    stash: [],
    reflog: [],
    op: null,
    remote: null,
    remoteName: null,
    remoteRefs: {},
    upstream: {},
    seq: 0,
  };
}

/** What a running command works with. `s` is a private copy, so commands may mutate it. */
export class Ctx {
  output: Line[] = [];
  events: GitEvent[] = [];
  explanation = "";
  status: Result["status"] = "ok";
  ui?: UiAction;

  constructor(
    public s: RepoState,
    readonly input: string,
  ) {}

  print(text: string, tone: Tone = "normal") {
    for (const line of text.split("\n")) this.output.push({ text: line, tone });
  }
  hint(text: string) {
    this.print(text, "hint");
  }
  emit(event: GitEvent) {
    this.events.push(event);
  }
  explain(text: string) {
    this.explanation = text;
  }
}

/** Own-property lookup, so names like "constructor" are never found by accident. */
export const get = <T>(record: Record<string, T>, key: string): T | undefined =>
  Object.hasOwn(record, key) ? record[key] : undefined;

export const plural = (n: number, noun: string) => `${n} ${noun}${n === 1 ? "" : "s"}`;
export const subject = (c: Commit) => c.message.split("\n")[0];
export const list = (names: string[]) =>
  names.length < 2 ? (names[0] ?? "") : `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;

export function headId(s: RepoState): string | null {
  return s.head.type === "detached" ? s.head.id : (get(s.branches, s.head.name) ?? null);
}
export const currentBranch = (s: RepoState) => (s.head.type === "branch" ? s.head.name : null);
export const headTree = (s: RepoState): Files => {
  const id = headId(s);
  return id ? s.commits[id].tree : {};
};
export const headName = (s: RepoState) => currentBranch(s) ?? headId(s)!;

export function requireHead(s: RepoState): string {
  const id = headId(s);
  if (!id)
    throw new GitError(
      `fatal: your current branch '${currentBranch(s)}' does not have any commits yet`,
      'Make a first commit with: git commit -m "message"',
    );
  return id;
}

function makeId(seed: string): string {
  let a = 0x811c9dc5;
  let b = 0x9e3779b9;
  for (let i = 0; i < seed.length; i++) {
    a = Math.imul(a ^ seed.charCodeAt(i), 0x01000193);
    b = Math.imul(b ^ seed.charCodeAt(i), 0x85ebca6b) ^ (b >>> 13);
  }
  return ((a >>> 0).toString(16).padStart(8, "0") + (b >>> 0).toString(16).padStart(8, "0")).slice(2, 9);
}

export function newCommit(
  s: RepoState,
  data: { parents: string[]; message: string; tree: Files; author?: string },
  store: Record<string, Commit> = s.commits,
): Commit {
  const seq = ++s.seq;
  const seed = JSON.stringify([data.parents, data.message, data.tree, seq]);
  let id = makeId(seed);
  for (let n = 0; Object.hasOwn(s.commits, id) || (s.remote && Object.hasOwn(s.remote.commits, id)); n++)
    id = makeId(seed + n);
  const commit = { id, seq, author: data.author ?? YOU, parents: data.parents, message: data.message, tree: { ...data.tree } };
  store[id] = commit;
  return commit;
}

/** Moves HEAD, and the branch it is attached to, to a commit. */
export function moveHead(ctx: Ctx, id: string, reflog: string) {
  const { s } = ctx;
  const from = headId(s);
  if (s.head.type === "branch") {
    s.branches[s.head.name] = id;
    ctx.emit({ type: "refMoved", ref: s.head.name, from, to: id });
  } else {
    s.head = { type: "detached", id };
    ctx.emit({ type: "headMoved", to: id });
  }
  s.reflog.unshift({ id, message: reflog });
}

export function requireNoOperation(s: RepoState) {
  if (s.op) {
    const finish = s.op.type === "merge" ? "git merge --continue" : `git ${s.op.type} --continue`;
    throw new GitError(
      `fatal: a ${s.op.type} is still in progress.`,
      `Finish it with "${finish}", or cancel it with "git ${s.op.type} --abort".`,
    );
  }
  requireNoConflicts(s);
}

export function requireNoConflicts(s: RepoState) {
  const paths = Object.keys(s.conflicts);
  if (paths.length)
    throw new GitError(
      `error: you still have unresolved conflicts in ${list(paths)}.`,
      `Fix the file (try "edit ${paths[0]}"), then run "git add ${paths[0]}".`,
    );
}

/** Replaces tracked files with `tree`, leaving untracked files alone. */
export function hardReset(s: RepoState, tree: Files) {
  for (const path of [...Object.keys(s.index), ...Object.keys(headTree(s)), ...Object.keys(s.conflicts)])
    delete s.work[path];
  Object.assign(s.work, tree);
  s.index = { ...tree };
  s.conflicts = {};
}

/**
 * Updates index and working files from HEAD's tree to `target`, keeping unrelated local edits.
 * Refuses if a file that has to change holds uncommitted work.
 */
export function updateFiles(ctx: Ctx, target: Files, action: string) {
  const { s } = ctx;
  const from = headTree(s);
  const changes = diffTrees(from, target);
  const dirty: string[] = [];
  const untracked: string[] = [];
  for (const { path } of changes) {
    const before = get(from, path);
    const after = get(target, path);
    const idx = get(s.index, path);
    const work = get(s.work, path);
    if (idx === undefined && before === undefined) {
      if (work !== undefined && work !== after) untracked.push(path);
    } else if (!(idx === before && work === before) && !(idx === after && work === after)) dirty.push(path);
  }
  if (dirty.length)
    throw new GitError(
      `error: Your local changes to the following files would be overwritten by ${action}:\n${dirty.map((p) => `\t${p}`).join("\n")}\nPlease commit your changes or stash them before you ${action}.\nAborting`,
      'Save them with "git commit", or set them aside with "git stash".',
    );
  if (untracked.length)
    throw new GitError(
      `error: The following untracked working tree files would be overwritten by ${action}:\n${untracked.map((p) => `\t${p}`).join("\n")}\nPlease move or remove them before you ${action}.\nAborting`,
    );
  for (const { path, kind } of changes) {
    if (kind === "D") {
      delete s.index[path];
      delete s.work[path];
    } else s.index[path] = s.work[path] = target[path];
  }
  if (changes.length) ctx.emit({ type: "workChanged", paths: changes.map((c) => c.path) });
}

/** Three-way merges `theirs` into the current files. Returns true when it was clean. */
export function applyMerge(ctx: Ctx, base: Files, theirs: Files, labels: MergeLabels, action: string): boolean {
  const { s } = ctx;
  const ours = headTree(s);
  const staged = diffTrees(ours, s.index);
  if (staged.length)
    throw new GitError(
      `error: Your local changes to the following files would be overwritten by ${action}:\n${staged.map((c) => `\t${c.path}`).join("\n")}`,
      "You have staged changes. Commit or stash them first.",
    );
  const merged = mergeTrees(base, ours, theirs, labels);
  updateFiles(ctx, merged.files, action);
  const paths = Object.keys(merged.conflicts);
  for (const path of Object.keys(theirs))
    if (get(ours, path) !== undefined && get(ours, path) !== get(theirs, path) && get(ours, path) !== get(base, path) && get(base, path) !== get(theirs, path))
      ctx.print(`Auto-merging ${path}`);
  for (const path of paths) {
    const { ours: a, theirs: b, reason } = merged.conflicts[path];
    ctx.print(reason, "error");
    s.conflicts[path] = { ours: a, theirs: b };
    if (a === undefined) delete s.index[path];
    else s.index[path] = a;
  }
  if (paths.length) {
    ctx.emit({ type: "conflict", paths });
    ctx.status = "attention";
  }
  return paths.length === 0;
}

/** Paths matched by a pathspec: an exact file, a folder, "." or a * pattern. */
export function matchPaths(spec: string, candidates: Iterable<string>): string[] {
  const clean = spec.replace(/^\.\//, "").replace(/\/+$/, "");
  const all = [...new Set(candidates)].sort();
  if (clean === "." || clean === "" || clean === ":/") return all;
  return all.filter((p) => p === clean || p.startsWith(clean + "/") || (clean.includes("*") && glob(clean, p)));
}

function glob(pattern: string, text: string): boolean {
  let p = 0;
  let t = 0;
  let star = -1;
  let mark = 0;
  while (t < text.length) {
    if (pattern[p] === "*") {
      star = p++;
      mark = t;
    } else if (pattern[p] === text[t]) {
      p++;
      t++;
    } else if (star !== -1) {
      p = star + 1;
      t = ++mark;
    } else return false;
  }
  while (pattern[p] === "*") p++;
  return p === pattern.length;
}

export function selectPaths(specs: string[], candidates: Iterable<string>): string[] {
  const all = [...candidates];
  const found = new Set<string>();
  for (const spec of specs) {
    const hits = matchPaths(spec, all);
    if (!hits.length && spec !== ".")
      throw new GitError(`error: pathspec '${spec}' did not match any file(s) known to git`, "Run \"ls\" or \"git status\" to see your files.");
    hits.forEach((h) => found.add(h));
  }
  return [...found];
}

export function printStat(ctx: Ctx, before: Files, after: Files, perFile = true) {
  const changes = diffTrees(before, after);
  let added = 0;
  let removed = 0;
  const width = Math.max(0, ...changes.map((c) => c.path.length));
  for (const { path } of changes) {
    const ops = diffLines(get(before, path) ?? "", get(after, path) ?? "");
    const plus = ops.filter((o) => o.type === "+").length;
    const minus = ops.filter((o) => o.type === "-").length;
    added += plus;
    removed += minus;
    if (perFile)
      ctx.print(` ${path.padEnd(width)} | ${plus + minus} ${"+".repeat(Math.min(plus, 20))}${"-".repeat(Math.min(minus, 20))}`);
  }
  if (!changes.length) return;
  let line = ` ${plural(changes.length, "file")} changed`;
  if (added || !removed) line += `, ${plural(added, "insertion")}(+)`;
  if (removed || !added) line += `, ${plural(removed, "deletion")}(-)`;
  ctx.print(line);
}

export function printDiff(ctx: Ctx, before: Files, after: Files, changes: Change[] = diffTrees(before, after)) {
  for (const { path, kind } of changes) {
    ctx.print(`diff --git a/${path} b/${path}`, "accent");
    if (kind === "A") ctx.print("new file mode 100644", "muted");
    if (kind === "D") ctx.print("deleted file mode 100644", "muted");
    const parts = hunks(diffLines(get(before, path) ?? "", get(after, path) ?? ""));
    if (!parts.length) continue;
    ctx.print(`--- ${kind === "A" ? "/dev/null" : `a/${path}`}`, "muted");
    ctx.print(`+++ ${kind === "D" ? "/dev/null" : `b/${path}`}`, "muted");
    for (const h of parts) {
      ctx.print(h.header, "muted");
      for (const op of h.ops) ctx.print(op.type + op.text, op.type === "+" ? "add" : op.type === "-" ? "del" : "normal");
    }
  }
}

/** Ids of commits that some branch, tag, remote ref or HEAD still leads to. */
export function reachable(s: RepoState): Set<string> {
  const head = headId(s);
  return ancestors(
    s.commits,
    ...Object.values(s.branches),
    ...Object.values(s.tags),
    ...Object.values(s.remoteRefs),
    ...(head ? [head] : []),
    ...(s.op ? [s.op.orig] : []),
  );
}
