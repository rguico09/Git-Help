import { diffTrees, type Change } from "../diff";
import { commitsBetween, mergeBase } from "../merge";
import { parseFlags } from "../parser";
import { get, headId, headTree, plural, printDiff, printStat, requireHead, selectPaths, subject, type Ctx } from "../repo";
import { resolve } from "../revisions";
import { GitError, type Commit, type Files, type RepoState } from "../types";

function decoration(s: RepoState, id: string): string {
  const names: string[] = [];
  if (headId(s) === id) names.push(s.head.type === "branch" ? `HEAD -> ${s.head.name}` : "HEAD");
  for (const [n, t] of Object.entries(s.tags)) if (t === id) names.push(`tag: ${n}`);
  for (const [n, t] of Object.entries(s.remoteRefs)) if (t === id) names.push(n);
  for (const [n, t] of Object.entries(s.branches)) if (t === id && !(s.head.type === "branch" && s.head.name === n)) names.push(n);
  return names.length ? ` (${names.join(", ")})` : "";
}

/** A fixed, simulated clock: one commit every ten minutes, so output never depends on today. */
const date = (c: Commit) => {
  const d = new Date(Date.UTC(2026, 0, 5, 9, c.seq * 10));
  const [day, , , time] = [d.toUTCString().slice(0, 3), 0, 0, d.toUTCString().slice(17, 25)];
  return `${day} ${d.toUTCString().slice(8, 11)} ${d.getUTCDate()} ${time} ${d.getUTCFullYear()} +0000`;
};

const parentTree = (s: RepoState, c: Commit): Files => (c.parents[0] ? s.commits[c.parents[0]].tree : {});

/** Text graph like git log --graph: returns the prefix for each commit and the joining rows after it. */
export function textGraph(commits: Commit[]): { prefix: string; pad: string; after: string[] }[] {
  const shown = new Set(commits.map((c) => c.id));
  const cols: string[] = [];
  return commits.map((c) => {
    let at = cols.indexOf(c.id);
    if (at < 0) at = cols.push(c.id) - 1;
    const prefix = cols.map((_, i) => (i === at ? "* " : "| ")).join("");
    const after: string[] = [];
    const parents = c.parents.filter((p) => shown.has(p));
    if (!parents.length) {
      cols.splice(at, 1);
      if (at < cols.length) after.push(cols.map((_, i) => (i < at ? "| " : " /")).join(""));
    } else {
      cols[at] = parents[0];
      if (parents[1] && !cols.includes(parents[1])) {
        cols.splice(at + 1, 0, parents[1]);
        after.push(cols.map((_, i) => (i <= at ? "| " : i === at + 1 ? "" : " \\")).join("").replace(/\| $/, "|\\").replace(/\| {2}\\/, "|\\ \\"));
      }
      const twin = cols.findIndex((id, i) => id === parents[0] && i !== at);
      if (twin >= 0) {
        const [lo, hi] = [Math.min(at, twin), Math.max(at, twin)];
        after.push(cols.map((_, i) => (i === hi - 1 ? "|/" : i === hi ? "" : i > hi ? " /" : i >= lo ? "|_" : "| ")).join(""));
        cols.splice(hi, 1);
      }
    }
    return { prefix, pad: cols.map(() => "| ").join(""), after };
  });
}

export function log(ctx: Ctx, words: string[]) {
  const { s } = ctx;
  const flat = words.map((w) => (/^-\d+$/.test(w) ? `-n${w.slice(1)}` : w));
  const p = parseFlags("git log", flat, {
    bool: { "--oneline": "oneline", "--graph": "graph", "--all": "all", "--decorate": "decorate", "--stat": "stat", "-p": "patch", "--patch": "patch" },
    value: { "-n": "max", "--max-count": "max" },
  });
  const include: string[] = [];
  const exclude: string[] = [];
  for (const rev of p.args) {
    const range = /^(.*?)\.\.(.*)$/.exec(rev);
    if (range) {
      exclude.push(resolve(s, range[1] || "HEAD"));
      include.push(resolve(s, range[2] || "HEAD"));
    } else include.push(resolve(s, rev));
  }
  if (p.on.has("all")) include.push(...Object.values(s.branches), ...Object.values(s.tags), ...Object.values(s.remoteRefs));
  if (!include.length || p.on.has("all")) include.push(requireHead(s));
  let commits = commitsBetween(s.commits, exclude, include);
  if (p.paths) {
    const paths = p.paths;
    commits = commits.filter((c) => diffTrees(parentTree(s, c), c.tree).some((d) => paths.includes(d.path)));
  }
  if (p.values.max) {
    const n = Number(p.values.max[0]);
    if (!Number.isInteger(n) || n < 0) throw new GitError(`fatal: '${p.values.max[0]}': not an integer`);
    commits = commits.slice(0, n);
  }
  const graph = p.on.has("graph") ? textGraph(commits) : null;
  commits.forEach((c, i) => {
    const g = graph?.[i];
    const first = g?.prefix ?? "";
    const pad = g?.pad ?? "";
    if (p.on.has("oneline")) ctx.print(`${first}${c.id}${decoration(s, c.id)} ${subject(c)}`);
    else {
      ctx.print(`${first}commit ${c.id}${decoration(s, c.id)}`, "accent");
      if (c.parents.length > 1) ctx.print(`${pad}Merge: ${c.parents.join(" ")}`);
      ctx.print(`${pad}Author: ${c.author}\n${pad}Date:   ${date(c)}\n${pad}`);
      ctx.print(c.message.split("\n").map((l) => `${pad}    ${l}`).join("\n"));
      if (i < commits.length - 1 || p.on.has("stat") || p.on.has("patch")) ctx.print(pad);
    }
    if (c.parents.length < 2) {
      if (p.on.has("stat")) printStat(ctx, parentTree(s, c), c.tree);
      if (p.on.has("patch")) printDiff(ctx, parentTree(s, c), c.tree);
    }
    g?.after.forEach((row) => ctx.print(row, "muted"));
  });
  ctx.emit({ type: "read", areas: ["graph"], ids: commits.map((c) => c.id) });
  ctx.explain(commits.length ? `Listed ${plural(commits.length, "commit")}, newest first. They are highlighted in the graph.` : "No commits match that.");
}

export function show(ctx: Ctx, words: string[]) {
  const { s } = ctx;
  const p = parseFlags("git show", words, { bool: { "--stat": "stat" } });
  const c = s.commits[resolve(s, p.args[0] ?? "HEAD")];
  ctx.print(`commit ${c.id}${decoration(s, c.id)}`, "accent");
  ctx.print(`Author: ${c.author}\nDate:   ${date(c)}\n\n${c.message.split("\n").map((l) => `    ${l}`).join("\n")}\n`);
  (p.on.has("stat") ? printStat : printDiff)(ctx, parentTree(s, c), c.tree);
  ctx.emit({ type: "read", areas: ["graph"], ids: [c.id] });
  ctx.explain(`Showing commit ${c.id} and what it changed.`);
}

export function diff(ctx: Ctx, words: string[]) {
  const { s } = ctx;
  const p = parseFlags("git diff", words, {
    bool: { "--staged": "staged", "--cached": "staged", "--stat": "stat", "--name-only": "names" },
  });
  const revs: string[] = [];
  const specs = [...(p.paths ?? [])];
  for (const a of p.args) {
    const range = /^(.*?)(\.{2,3})(.*)$/.exec(a);
    if (range) {
      const from = resolve(s, range[1] || "HEAD");
      const to = resolve(s, range[3] || "HEAD");
      revs.push(range[2] === "..." ? (mergeBase(s.commits, from, to) ?? from) : from, to);
    } else if (!p.paths && (get(s.work, a) !== undefined || get(s.index, a) !== undefined || a === ".")) specs.push(a);
    else revs.push(resolve(s, a));
  }
  if (revs.length > 2) throw new GitError("git diff compares at most two commits here.");
  const tracked: Files = {};
  for (const f of Object.keys(s.index)) if (get(s.work, f) !== undefined) tracked[f] = s.work[f];
  let before: Files;
  let after: Files;
  let what: string;
  if (revs.length === 2) {
    [before, after] = [s.commits[revs[0]].tree, s.commits[revs[1]].tree];
    what = `${revs[0]} and ${revs[1]}`;
    ctx.emit({ type: "read", areas: ["graph"], ids: revs });
  } else if (p.on.has("staged")) {
    [before, after] = [revs[0] ? s.commits[revs[0]].tree : headTree(s), s.index];
    what = "the last commit and staging";
    ctx.emit({ type: "read", areas: ["index", "graph"], ids: headId(s) ? [headId(s)!] : [] });
  } else {
    [before, after] = [revs[0] ? s.commits[revs[0]].tree : s.index, tracked];
    what = `${revs[0] ? p.args[0] : "staging"} and your working directory`;
    ctx.emit({ type: "read", areas: revs[0] ? ["work", "graph"] : ["work", "index"], ids: revs });
  }
  let changes: Change[] = diffTrees(before, after);
  if (specs.length) {
    const wanted = selectPaths(specs, new Set([...Object.keys(before), ...Object.keys(after), ...Object.keys(s.work)]));
    changes = changes.filter((c) => wanted.includes(c.path));
  }
  const pick = (t: Files) => Object.fromEntries(changes.flatMap(({ path }) => (get(t, path) === undefined ? [] : [[path, t[path]]])));
  if (p.on.has("names")) changes.forEach((c) => ctx.print(c.path));
  else if (p.on.has("stat")) printStat(ctx, pick(before), pick(after));
  else printDiff(ctx, before, after, changes);
  if (!changes.length) ctx.print("(no differences)", "muted");
  ctx.explain(changes.length ? `Compared ${what}: ${plural(changes.length, "file")} differ${changes.length === 1 ? "s" : ""}.` : `There is no difference between ${what}.`);
}

export function reflog(ctx: Ctx, words: string[]) {
  const { s } = ctx;
  const p = parseFlags("git reflog", words.filter((w) => w !== "show"), { value: { "-n": "max" } });
  const entries = s.reflog.slice(0, p.values.max ? Number(p.values.max[0]) : undefined);
  entries.forEach((r, i) => ctx.print(`${r.id}${decoration(s, r.id)} HEAD@{${i}}: ${r.message}`));
  if (!entries.length) ctx.print("(HEAD hasn't moved yet)", "muted");
  ctx.emit({ type: "read", areas: ["graph"], ids: [...new Set(entries.map((r) => r.id))] });
  ctx.explain("This is every place HEAD has been, newest first. Even commits no branch points to can be found here.");
}

