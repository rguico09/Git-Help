import { diffTrees } from "../diff";
import { mergeTrees } from "../merge";
import { parseFlags, type FlagSpec } from "../parser";
import {
  currentBranch, get, hardReset, headId, headName, headTree, list, moveHead, plural, printDiff, printStat, requireHead,
  requireNoConflicts, selectPaths, subject, type Ctx,
} from "../repo";
import { resolve, tryResolve } from "../revisions";
import { GitError, type Files } from "../types";

export function restore(ctx: Ctx, words: string[]) {
  const p = parseFlags("git restore", words, {
    bool: { "--staged": "staged", "-S": "staged", "--worktree": "work", "-W": "work", "--ours": "ours", "--theirs": "theirs" },
    value: { "--source": "source", "-s": "source" },
  });
  const specs = [...p.args, ...(p.paths ?? [])];
  if (!specs.length) throw new GitError("fatal: you must specify path(s) to restore", "Name a file, or use . for everything.");
  if (p.on.has("ours") || p.on.has("theirs")) return takeSide(ctx, specs, p.on.has("ours") ? "ours" : "theirs");
  const staged = p.on.has("staged");
  restorePaths(ctx, specs, { source: p.values.source?.[0], staged, work: p.on.has("work") || !staged });
}

export function takeSide(ctx: Ctx, specs: string[], side: "ours" | "theirs") {
  const { s } = ctx;
  if (!specs.length) throw new GitError(`usage: git restore --${side} <file>`);
  const paths = selectPaths(specs, Object.keys(s.conflicts));
  for (const path of paths) {
    const text = s.conflicts[path][side];
    if (text === undefined) delete s.work[path];
    else s.work[path] = text;
  }
  ctx.emit({ type: "workChanged", paths });
  ctx.explain(`${list(paths)} now holds ${side === "ours" ? "the version from your current branch" : "the incoming version"}. Run git add to mark it resolved.`);
}

export function restorePaths(ctx: Ctx, specs: string[], opts: { source?: string; staged: boolean; work: boolean }) {
  const { s } = ctx;
  const source: Files = opts.source ? s.commits[resolve(s, opts.source)].tree : opts.staged ? headTree(s) : s.index;
  const paths = selectPaths(specs, new Set([...Object.keys(source), ...Object.keys(s.index)]));
  if (opts.work && !opts.staged) {
    const stuck = paths.find((f) => get(s.conflicts, f));
    if (stuck) throw new GitError(`error: path '${stuck}' is unmerged`, `Pick a side with "git restore --ours ${stuck}" or "--theirs", or edit the file.`);
  }
  const changed = new Set<string>();
  for (const path of paths) {
    const text = get(source, path);
    for (const area of [opts.staged && s.index, opts.work && s.work]) {
      if (!area || get(area, path) === text) continue;
      changed.add(path);
      if (text === undefined) delete area[path];
      else area[path] = text;
    }
    if (opts.staged) delete s.conflicts[path];
  }
  const names = [...changed];
  if (opts.staged) ctx.emit({ type: "unstaged", paths: names });
  if (opts.work) ctx.emit({ type: "workChanged", paths: names });
  const from = opts.source ?? (opts.staged ? "the last commit" : "staging");
  ctx.explain(
    !names.length
      ? "Those files already matched, so nothing changed."
      : opts.work
        ? `${list(names)} went back to the version in ${from}. The edits that were there are gone.`
        : `${list(names)} left staging. Your edits are still in the working directory.`,
  );
}

export function reset(ctx: Ctx, words: string[]) {
  const { s } = ctx;
  const p = parseFlags("git reset", words, { bool: { "--soft": "soft", "--mixed": "mixed", "--hard": "hard" } });
  const mode = p.on.has("hard") ? "hard" : p.on.has("soft") ? "soft" : "mixed";
  let args = [...p.args];
  let rev = "HEAD";
  if (args.length && (tryResolve(s, args[0]) || (!p.paths && args.length === 1 && get(s.index, args[0]) === undefined && get(s.work, args[0]) === undefined && args[0] !== "."))) {
    rev = args.shift()!;
  }
  args = [...args, ...(p.paths ?? [])];
  if (args.length) {
    if (p.on.size) throw new GitError(`fatal: Cannot do ${mode} reset with paths.`);
    restorePaths(ctx, args, { source: headId(s) ? rev : undefined, staged: true, work: false });
    return;
  }
  if (rev === "HEAD" && !headId(s)) {
    s.index = {};
    ctx.explain("Staging was emptied. Your files are untouched.");
    ctx.emit({ type: "unstaged", paths: [] });
    return;
  }
  const from = requireHead(s);
  const id = resolve(s, rev);
  if (mode === "soft" && (Object.keys(s.conflicts).length || s.op?.type === "merge")) throw new GitError("fatal: Cannot do a soft reset in the middle of a merge.");
  if (mode === "hard") {
    hardReset(s, s.commits[id].tree);
    ctx.emit({ type: "workChanged", paths: [] });
  } else if (mode === "mixed") {
    s.index = { ...s.commits[id].tree };
    s.conflicts = {};
    ctx.emit({ type: "unstaged", paths: [] });
  }
  if (s.op && s.op.type !== "rebase" && mode !== "soft") s.op = null;
  moveHead(ctx, id, `reset: moving to ${rev}`);
  const where = from === id ? `${headName(s)} stayed where it was` : `${currentBranch(s) ?? "HEAD"} moved to ${id}`;
  if (mode === "hard") {
    ctx.print(`HEAD is now at ${id} ${subject(s.commits[id])}`);
    ctx.explain(`${where}, and staging and your files were overwritten to match it.`);
  } else if (mode === "mixed") {
    const left = diffTrees(s.index, s.work).filter((c) => c.kind !== "A");
    if (left.length) ctx.print(`Unstaged changes after reset:\n${left.map((c) => `${c.kind}\t${c.path}`).join("\n")}`);
    ctx.explain(`${where} and staging was cleared. Your files kept their contents.`);
  } else ctx.explain(`${where}. The changes from the undone commits are still staged.`);
}

export function stash(ctx: Ctx, words: string[]) {
  const { s } = ctx;
  const sub = words[0] && !words[0].startsWith("-") ? words[0] : "push";
  const rest = sub === words[0] ? words.slice(1) : words;
  const spec: FlagSpec = sub === "push" ? { bool: { "-u": "untracked", "--include-untracked": "untracked" }, value: { "-m": "message", "--message": "message" } } : sub === "show" ? { bool: { "-p": "patch" } } : {};
  if (!["push", "list", "pop", "apply", "drop", "show", "clear"].includes(sub)) throw new GitError(`error: unknown stash command: ${sub}`, "Try: git stash, git stash list, git stash pop");
  const p = parseFlags(`git stash ${sub}`, rest, spec);
  const base = requireHead(s);

  if (sub === "push") {
    requireNoConflicts(s);
    if (p.args.length || p.paths) throw new GitError("git stash: stashing single files isn't available here.");
    const tracked: Files = {};
    for (const f of new Set([...Object.keys(s.index), ...Object.keys(headTree(s))])) if (get(s.work, f) !== undefined) tracked[f] = s.work[f];
    const untracked: Files = {};
    if (p.on.has("untracked")) for (const f of Object.keys(s.work)) if (get(tracked, f) === undefined) untracked[f] = s.work[f];
    if (!diffTrees(headTree(s), tracked).length && !diffTrees(headTree(s), s.index).length && !Object.keys(untracked).length) {
      ctx.print("No local changes to save");
      ctx.explain("There was nothing to set aside. Untracked files need git stash -u.");
      return;
    }
    const c = s.commits[base];
    const message = p.values.message ? `On ${headName(s)}: ${p.values.message[0]}` : `WIP on ${headName(s)}: ${c.id} ${subject(c)}`;
    s.stash.unshift({ base, message, work: tracked, untracked });
    hardReset(s, c.tree);
    for (const f of Object.keys(untracked)) delete s.work[f];
    ctx.print(`Saved working directory and index state ${message}`);
    ctx.emit({ type: "stashed" });
    ctx.explain("Your unfinished changes were set aside on the stash, and your files match the last commit again.");
    return;
  }
  if (sub === "list") {
    s.stash.forEach((e, i) => ctx.print(`stash@{${i}}: ${e.message}`));
    ctx.emit({ type: "read", areas: ["stash"] });
    ctx.explain(s.stash.length ? `${plural(s.stash.length, "set")} of changes on the stash.` : "The stash is empty.");
    return;
  }
  if (sub === "clear") {
    s.stash = [];
    ctx.explain("The stash was emptied.");
    return;
  }
  const m = /^(?:stash@\{(\d+)\}|(\d+))$/.exec(p.args[0] ?? "0");
  const n = m ? Number(m[1] ?? m[2]) : -1;
  const entry = s.stash[n];
  if (!entry) throw new GitError(s.stash.length ? `error: ${p.args[0]} is not a valid stash reference` : "No stash entries found.", "Run git stash list to see what is saved.");
  const baseTree = s.commits[entry.base].tree;
  const drop = () => {
    s.stash.splice(n, 1);
    ctx.print(`Dropped stash@{${n}}`);
  };
  if (sub === "drop") {
    drop();
    ctx.explain("That set of stashed changes was thrown away.");
    return;
  }
  if (sub === "show") {
    if (p.on.has("patch")) printDiff(ctx, baseTree, entry.work);
    else printStat(ctx, baseTree, entry.work);
    ctx.emit({ type: "read", areas: ["stash"] });
    ctx.explain("These are the changes saved in that stash entry.");
    return;
  }

  requireNoConflicts(s);
  const head = headTree(s);
  const merged = mergeTrees(baseTree, s.index, entry.work, { ours: "Updated upstream", theirs: "Stashed changes" });
  const changes = diffTrees(s.index, merged.files);
  const blocked = [
    ...changes.map((c) => c.path).filter((f) => get(s.work, f) !== get(s.index, f)),
    ...Object.keys(entry.untracked).filter((f) => get(s.work, f) !== undefined),
  ];
  if (blocked.length)
    throw new GitError(`error: Your local changes to the following files would be overwritten by merge:\n${blocked.map((f) => `\t${f}`).join("\n")}\nThe stash entry is kept in case you need it again.`, "Commit or stash your current changes first.");
  for (const { path, kind } of changes) {
    if (kind === "D") delete s.work[path];
    else s.work[path] = merged.files[path];
    if (kind === "A" && get(head, path) === undefined) s.index[path] = merged.files[path];
  }
  Object.assign(s.work, entry.untracked);
  const conflicts = Object.entries(merged.conflicts);
  if (conflicts.length) {
    for (const [path, c] of conflicts) {
      ctx.print(c.reason, "error");
      s.conflicts[path] = { ours: c.ours, theirs: c.theirs };
    }
    ctx.status = "attention";
    ctx.print("The stash entry is kept in case you need it again.");
    ctx.emit({ type: "conflict", paths: conflicts.map(([f]) => f) });
    ctx.explain("The stashed changes clash with what is here now. Resolve the file, then git add it.");
    return;
  }
  ctx.emit({ type: "unstashed" });
  if (sub === "pop") drop();
  ctx.explain(`Your stashed changes are back in the working directory${sub === "apply" ? ", and a copy is still on the stash" : ""}.`);
}
