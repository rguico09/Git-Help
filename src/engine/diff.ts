import type { Files } from "./types";

export const splitLines = (text: string): string[] => {
  if (text === "") return [];
  const lines = text.split("\n");
  if (lines[lines.length - 1] === "") lines.pop();
  return lines;
};

export const joinLines = (lines: string[]): string => (lines.length ? lines.join("\n") + "\n" : "");

export interface DiffOp {
  type: " " | "+" | "-";
  text: string;
}

/** For each line of a, the index of the matching line in b, or -1. */
export function matchLines(a: string[], b: string[]): number[] {
  const len = Array.from({ length: a.length + 1 }, () => new Uint32Array(b.length + 1));
  for (let i = a.length - 1; i >= 0; i--)
    for (let j = b.length - 1; j >= 0; j--)
      len[i][j] = a[i] === b[j] ? len[i + 1][j + 1] + 1 : Math.max(len[i + 1][j], len[i][j + 1]);
  const match = new Array<number>(a.length).fill(-1);
  for (let i = 0, j = 0; i < a.length && j < b.length; ) {
    if (a[i] === b[j]) match[i++] = j++;
    else if (len[i + 1][j] >= len[i][j + 1]) i++;
    else j++;
  }
  return match;
}

export function diffLines(before: string, after: string): DiffOp[] {
  const a = splitLines(before);
  const b = splitLines(after);
  const match = matchLines(a, b);
  const ops: DiffOp[] = [];
  let j = 0;
  for (let i = 0; i < a.length; i++) {
    if (match[i] === -1) {
      ops.push({ type: "-", text: a[i] });
    } else {
      while (j < match[i]) ops.push({ type: "+", text: b[j++] });
      ops.push({ type: " ", text: a[i] });
      j++;
    }
  }
  while (j < b.length) ops.push({ type: "+", text: b[j++] });
  return ops;
}

export type ChangeKind = "A" | "M" | "D";

export interface Change {
  path: string;
  kind: ChangeKind;
}

export function diffTrees(a: Files, b: Files): Change[] {
  const changes: Change[] = [];
  for (const path of [...new Set([...Object.keys(a), ...Object.keys(b)])].sort()) {
    if (!Object.hasOwn(a, path)) changes.push({ path, kind: "A" });
    else if (!Object.hasOwn(b, path)) changes.push({ path, kind: "D" });
    else if (a[path] !== b[path]) changes.push({ path, kind: "M" });
  }
  return changes;
}

export const sameTree = (a: Files, b: Files): boolean => diffTrees(a, b).length === 0;

export interface Hunk {
  header: string;
  ops: DiffOp[];
}

export function hunks(ops: DiffOp[], context = 3): Hunk[] {
  const result: Hunk[] = [];
  const changed = ops.flatMap((op, i) => (op.type === " " ? [] : [i]));
  for (let c = 0; c < changed.length; ) {
    let last = c;
    while (last + 1 < changed.length && changed[last + 1] - changed[last] <= context * 2 + 1) last++;
    const from = Math.max(0, changed[c] - context);
    const to = Math.min(ops.length, changed[last] + context + 1);
    const count = (list: DiffOp[], skip: string) => list.filter((o) => o.type !== skip).length;
    const range = (skip: string) => {
      const n = count(ops.slice(from, to), skip);
      const start = count(ops.slice(0, from), skip) + (n ? 1 : 0);
      return n === 1 ? `${start}` : `${start},${n}`;
    };
    result.push({ header: `@@ -${range("+")} +${range("-")} @@`, ops: ops.slice(from, to) });
    c = last + 1;
  }
  return result;
}
