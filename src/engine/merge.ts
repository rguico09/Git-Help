import { diffLines, diffTrees, joinLines, matchLines, splitLines } from "./diff";
import type { Commit, ConflictSides, Files } from "./types";

export interface MergeLabels {
  ours: string;
  theirs: string;
}

/** Line-based three-way merge. Conflicting regions get standard conflict markers. */
export function mergeText(base: string, ours: string, theirs: string, labels: MergeLabels) {
  const o = splitLines(base);
  const a = splitLines(ours);
  const b = splitLines(theirs);
  const inA = matchLines(o, a);
  const inB = matchLines(o, b);
  const out: string[] = [];
  let conflict = false;
  let io = 0;
  let ia = 0;
  let ib = 0;
  const same = (x: string[], y: string[]) => x.length === y.length && x.every((l, i) => l === y[i]);

  const emitChunk = (eo: number, ea: number, eb: number) => {
    const co = o.slice(io, eo);
    const ca = a.slice(ia, ea);
    const cb = b.slice(ib, eb);
    if (same(ca, cb) || same(cb, co)) out.push(...ca);
    else if (same(ca, co)) out.push(...cb);
    else {
      conflict = true;
      // Like git, keep lines both sides share at the edges outside the markers.
      let pre = 0;
      while (pre < ca.length && pre < cb.length && ca[pre] === cb[pre]) pre++;
      let post = 0;
      while (
        post < ca.length - pre &&
        post < cb.length - pre &&
        ca[ca.length - 1 - post] === cb[cb.length - 1 - post]
      )
        post++;
      out.push(
        ...ca.slice(0, pre),
        `<<<<<<< ${labels.ours}`,
        ...ca.slice(pre, ca.length - post),
        "=======",
        ...cb.slice(pre, cb.length - post),
        `>>>>>>> ${labels.theirs}`,
        ...ca.slice(ca.length - post),
      );
    }
  };

  for (let i = 0; i < o.length; i++) {
    if (inA[i] === -1 || inB[i] === -1) continue;
    emitChunk(i, inA[i], inB[i]);
    out.push(o[i]);
    io = i + 1;
    ia = inA[i] + 1;
    ib = inB[i] + 1;
  }
  emitChunk(o.length, a.length, b.length);
  return { text: joinLines(out), conflict };
}

export interface TreeMerge {
  files: Files;
  conflicts: Record<string, ConflictSides & { reason: string }>;
}

export function mergeTrees(base: Files, ours: Files, theirs: Files, labels: MergeLabels): TreeMerge {
  const result: TreeMerge = { files: {}, conflicts: {} };
  for (const path of new Set([...Object.keys(base), ...Object.keys(ours), ...Object.keys(theirs)])) {
    const o = Object.hasOwn(base, path) ? base[path] : undefined;
    const a = Object.hasOwn(ours, path) ? ours[path] : undefined;
    const b = Object.hasOwn(theirs, path) ? theirs[path] : undefined;
    if (a === b || b === o) {
      if (a !== undefined) result.files[path] = a;
    } else if (a === o) {
      if (b !== undefined) result.files[path] = b;
    } else if (a === undefined || b === undefined) {
      result.files[path] = (a ?? b)!;
      const [gone, kept] = a === undefined ? [labels.ours, labels.theirs] : [labels.theirs, labels.ours];
      result.conflicts[path] = {
        ours: a,
        theirs: b,
        reason: `CONFLICT (modify/delete): ${path} deleted in ${gone} and modified in ${kept}.`,
      };
    } else {
      const merged = mergeText(o ?? "", a, b, labels);
      result.files[path] = merged.text;
      if (merged.conflict)
        result.conflicts[path] = {
          ours: a,
          theirs: b,
          reason: `CONFLICT (${o === undefined ? "add/add" : "content"}): Merge conflict in ${path}`,
        };
    }
  }
  return result;
}

type Commits = Record<string, Commit>;

export function ancestors(commits: Commits, ...from: string[]): Set<string> {
  const seen = new Set<string>();
  const queue = [...from];
  while (queue.length) {
    const id = queue.pop()!;
    if (seen.has(id) || !Object.hasOwn(commits, id)) continue;
    seen.add(id);
    queue.push(...commits[id].parents);
  }
  return seen;
}

export const isAncestor = (commits: Commits, a: string, b: string) => ancestors(commits, b).has(a);

export function mergeBase(commits: Commits, a: string, b: string): string | null {
  const fromA = ancestors(commits, a);
  // The newest shared commit is never an ancestor of another shared commit.
  const shared = [...ancestors(commits, b)].filter((id) => fromA.has(id));
  return shared.sort((x, y) => commits[y].seq - commits[x].seq)[0] ?? null;
}

/** Commits reachable from `include` but not from `exclude`, newest first. */
export function commitsBetween(commits: Commits, exclude: string[], include: string[]): Commit[] {
  const hidden = ancestors(commits, ...exclude);
  return [...ancestors(commits, ...include)]
    .filter((id) => !hidden.has(id))
    .map((id) => commits[id])
    .sort((x, y) => y.seq - x.seq);
}

/** Identifies the change a commit makes, wherever it sits, like git patch-id. */
export function patchKey(commits: Commits, c: Commit): string {
  const parent = c.parents[0] ? commits[c.parents[0]].tree : {};
  return JSON.stringify(
    diffTrees(parent, c.tree).map(({ path }) => [
      path,
      diffLines(parent[path] ?? "", c.tree[path] ?? "").filter((op) => op.type !== " "),
    ]),
  );
}
