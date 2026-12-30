/** merge, rebase, cherry-pick and revert: everything that can stop on a conflict and resume. */
import { sameTree } from "../diff";
import { commitsBetween, isAncestor, mergeBase, patchKey } from "../merge";
import { parseFlags } from "../parser";
import {
  applyMerge, Ctx, currentBranch, get, hardReset, headId, headName, headTree, moveHead, newCommit, plural,
  printStat, requireHead, requireNoConflicts, requireNoOperation, subject, updateFiles,
} from "../repo";
import { resolve } from "../revisions";
import { GitError, type Commit, type Operation, type TodoItem } from "../types";

const tell = (ctx: Ctx, type: string) =>
  ctx.hint(`Fix the conflicted files, "git add" them, then run "git ${type} --continue".\nTo cancel instead: "git ${type} --abort"`);

/* ---- merge ---- */

export function merge(ctx: Ctx, words: string[]) {
  const { s } = ctx;
  const p = parseFlags("git merge", words, {
    bool: { "--no-ff": "noFf", "--ff-only": "ffOnly", "--abort": "abort", "--continue": "continue", "--no-edit": "noEdit" },
    value: { "-m": "message" },
  });
  if (p.on.has("abort")) return abort(ctx, "merge");
  if (p.on.has("continue")) {
    if (s.op?.type !== "merge") throw new GitError("fatal: There is no merge in progress.");
    return continueOperation(ctx);
  }
  if (p.args.length !== 1) throw new GitError("usage: git merge <branch>", "Name the branch you want to bring into the current one.");
  requireNoOperation(s);
  const rev = p.args[0];
  mergeInto(ctx, resolve(s, rev), rev, {
    noFf: p.on.has("noFf"),
    ffOnly: p.on.has("ffOnly"),
    message: p.values.message?.join("\n\n"),
  });
}

export function mergeInto(ctx: Ctx, theirs: string, name: string, opts: { noFf?: boolean; ffOnly?: boolean; message?: string }) {
  const { s } = ctx;
  const ours = headId(s);
  const here = currentBranch(s);
  if (ours && isAncestor(s.commits, theirs, ours)) {
    ctx.print("Already up to date.");
    ctx.emit({ type: "read", areas: ["graph"], ids: [theirs] });
    ctx.explain(`${here ?? "HEAD"} already contains everything in ${name}, so there was nothing to merge.`);
    return;
  }
  if (!ours || (isAncestor(s.commits, ours, theirs) && !opts.noFf)) {
    const before = headTree(s);
    updateFiles(ctx, s.commits[theirs].tree, "merge");
    moveHead(ctx, theirs, `merge ${name}: Fast-forward`);
    if (ours) ctx.print(`Updating ${ours}..${theirs}`);
    ctx.print("Fast-forward");
    printStat(ctx, before, s.commits[theirs].tree);
    ctx.explain(`${here ?? "HEAD"} had no new commits of its own, so it simply slid forward to ${name}. No merge commit was needed.`);
    return;
  }
  if (opts.ffOnly)
    throw new GitError("fatal: Not possible to fast-forward, aborting.", "Both sides have new commits. Merge without --ff-only, or rebase.");
  const base = mergeBase(s.commits, ours, theirs);
  if (!base) throw new GitError("fatal: refusing to merge unrelated histories");
  const kind = get(s.branches, name) ? "branch" : get(s.remoteRefs, name) ? "remote-tracking branch" : get(s.tags, name) ? "tag" : "commit";
  const message = opts.message ?? `Merge ${kind} '${name}'${!here || here === "main" ? "" : ` into ${here}`}`;
  const before = headTree(s);
  const clean = applyMerge(ctx, s.commits[base].tree, s.commits[theirs].tree, { ours: "HEAD", theirs: name }, "merge");
  if (!clean) {
    s.op = { type: "merge", theirs, message, orig: ours };
    ctx.print("Automatic merge failed; fix conflicts and then commit the result.", "error");
    tell(ctx, "merge");
    ctx.explain(`Both sides changed the same lines, so git needs you to choose. The merge is paused until you resolve ${plural(Object.keys(s.conflicts).length, "file")}.`);
    return;
  }
  finishMerge(ctx, theirs, message);
  ctx.print("Merge made by the 'ort' strategy.");
  printStat(ctx, before, headTree(s));
}

function finishMerge(ctx: Ctx, theirs: string, message: string) {
  const { s } = ctx;
  const c = newCommit(s, { parents: [requireHead(s), theirs], message, tree: s.index });
  ctx.emit({ type: "commitCreated", id: c.id });
  moveHead(ctx, c.id, `merge: ${subject(c)}`);
  ctx.explain(`Merge commit ${c.id} joins the two lines of work. It has two parents.`);
}

/* ---- cherry-pick and revert ---- */

export function cherryPick(ctx: Ctx, words: string[]) {
  pickCommand(ctx, "cherry-pick", words);
}
export function revert(ctx: Ctx, words: string[]) {
  pickCommand(ctx, "revert", words);
}

function pickCommand(ctx: Ctx, type: "cherry-pick" | "revert", words: string[]) {
  const { s } = ctx;
  const p = parseFlags(`git ${type}`, words, {
    bool: { "--abort": "abort", "--continue": "continue", "--skip": "skip", "--no-edit": "noEdit" },
    value: { "-m": "mainline" },
  });
  if (p.on.has("abort")) return abort(ctx, type);
  if (p.on.has("continue") || p.on.has("skip")) {
    if (s.op?.type !== type) throw new GitError(`error: no ${type} in progress`);
    if (p.on.has("skip")) {
      hardReset(s, headTree(s));
      const op = s.op;
      s.op = null;
      return runPicks(ctx, type, op.todo, op.orig, op.mainline);
    }
    return continueOperation(ctx);
  }
  if (!p.args.length) throw new GitError(`usage: git ${type} <commit>...`, 'Find a commit\'s hash with "git log --oneline --all".');
  requireNoOperation(s);
  const orig = requireHead(s);
  const ids = p.args.flatMap((rev) => {
    const range = /^(.+?)\.\.(.+)$/.exec(rev);
    if (!range) return [resolve(s, rev)];
    const found = commitsBetween(s.commits, [resolve(s, range[1])], [resolve(s, range[2])]).map((c) => c.id);
    return type === "revert" ? found : found.reverse();
  });
  runPicks(ctx, type, ids, orig, p.values.mainline ? Number(p.values.mainline[0]) : undefined);
}

function runPicks(ctx: Ctx, type: "cherry-pick" | "revert", ids: string[], orig: string, mainline?: number) {
  const { s } = ctx;
  const todo = [...ids];
  while (todo.length) {
    const current = todo.shift()!;
    const c = s.commits[current];
    if (c.parents.length > 1 && !mainline)
      throw new GitError(`error: commit ${c.id} is a merge but no -m option was given.`, `Say which parent to treat as the main line: git ${type} -m 1 ${c.id}`);
    const parentId = c.parents[(mainline ?? 1) - 1];
    if (mainline && !parentId) throw new GitError(`error: commit ${c.id} does not have parent ${mainline}`);
    const parent = parentId ? s.commits[parentId].tree : {};
    const label = `${c.id} (${subject(c)})`;
    const clean =
      type === "revert"
        ? applyMerge(ctx, c.tree, parent, { ours: "HEAD", theirs: `parent of ${label}` }, type)
        : applyMerge(ctx, parent, c.tree, { ours: "HEAD", theirs: label }, type);
    s.op = { type, current, todo, orig, mainline };
    if (!clean) {
      ctx.print(`error: could not ${type === "revert" ? "revert" : "apply"} ${c.id}... ${subject(c)}`, "error");
      tell(ctx, type);
      ctx.explain(`The change from ${c.id} touches lines that are different here, so git needs you to choose.`);
      return;
    }
    if (sameTree(s.index, headTree(s))) {
      s.op = null;
      throw new GitError(`The previous ${type} is now empty: ${c.id} changes nothing here.`, "This branch already has the same content, so there is nothing to do.");
    }
    finishPick(ctx);
  }
  s.op = null;
}

function revertMessage(c: Commit, mainline?: number) {
  const again = /^Revert "(.*)"$/.exec(subject(c));
  const title = again && !again[1].startsWith('Revert "') ? `Reapply "${again[1]}"` : `Revert "${subject(c)}"`;
  const merged = mainline ? `, reversing\nchanges made to ${c.parents[mainline - 1]}` : "";
  return `${title}\n\nThis reverts commit ${c.id}${merged}.`;
}

function finishPick(ctx: Ctx, message?: string) {
  const { s } = ctx;
  const op = s.op as Extract<Operation, { type: "cherry-pick" | "revert" }>;
  const c = s.commits[op.current];
  const before = headTree(s);
  const isRevert = op.type === "revert";
  const made = newCommit(s, {
    parents: [requireHead(s)],
    tree: s.index,
    message: message ?? (isRevert ? revertMessage(c, op.mainline) : c.message),
    author: isRevert ? undefined : c.author,
  });
  ctx.emit(isRevert ? { type: "commitCreated", id: made.id } : { type: "commitCopied", from: c.id, to: made.id });
  moveHead(ctx, made.id, `${op.type}: ${subject(made)}`);
  ctx.print(`[${currentBranch(s) ?? "detached HEAD"} ${made.id}] ${subject(made)}`);
  printStat(ctx, before, made.tree, false);
  ctx.explain(
    isRevert
      ? `New commit ${made.id} undoes what ${c.id} did. The original commit stays in the history.`
      : `The change from ${c.id} was copied onto ${headName(s)} as new commit ${made.id}. The original didn't move.`,
  );
}

/* ---- rebase ---- */

/** Commits made with --allow-empty survive a rebase. Ones that only become empty are dropped. */
const startedEmpty = ({ s }: Ctx, c: Commit) => sameTree(c.parents[0] ? s.commits[c.parents[0]].tree : {}, c.tree);

/** Commits a rebase would replay, oldest first. Merges are left out, as git does. */
function rebaseTodo(ctx: Ctx, upstream: string, dropDuplicates: boolean): TodoItem[] {
  const { s } = ctx;
  const head = requireHead(s);
  const mine = commitsBetween(s.commits, [upstream], [head]).reverse().filter((c) => c.parents.length < 2);
  const theirs = dropDuplicates ? new Set(commitsBetween(s.commits, [head], [upstream]).map((c) => patchKey(s.commits, c))) : new Set();
  return mine
    .filter((c) => {
      const dup = !startedEmpty(ctx, c) && theirs.has(patchKey(s.commits, c));
      if (dup) ctx.print(`warning: skipped previously applied commit ${c.id}`, "muted");
      return !dup;
    })
    .map((c) => ({ action: "pick", id: c.id }));
}

function requireCleanForRebase(ctx: Ctx) {
  const { s } = ctx;
  requireNoOperation(s);
  if (!sameTree(headTree(s), s.index)) throw new GitError("error: cannot rebase: Your index contains uncommitted changes.", "Commit them, or set them aside with git stash.");
  if (Object.keys(s.index).some((f) => get(s.work, f) !== s.index[f]))
    throw new GitError("error: cannot rebase: You have unstaged changes.", "Commit them, or set them aside with git stash.");
}

export function rebase(ctx: Ctx, words: string[]) {
  const { s } = ctx;
  const p = parseFlags("git rebase", words, {
    bool: { "-i": "interactive", "--interactive": "interactive", "--continue": "continue", "--abort": "abort", "--skip": "skip" },
    value: { "--onto": "onto" },
  });
  if (p.on.has("abort")) return abort(ctx, "rebase");
  if (p.on.has("continue") || p.on.has("skip")) {
    if (s.op?.type !== "rebase") throw new GitError("fatal: no rebase in progress");
    if (p.on.has("skip")) {
      hardReset(s, headTree(s));
      s.op.current = null;
      return runRebase(ctx);
    }
    return continueOperation(ctx);
  }
  requireHead(s);
  requireCleanForRebase(ctx);
  const here = currentBranch(s);
  const rev = p.args[0] ?? (here ? get(s.upstream, here) : undefined);
  if (!rev) throw new GitError("usage: git rebase <branch>", "Name the branch or commit you want to move your work onto.");
  if (p.args[1]) {
    if (!get(s.branches, p.args[1])) throw new GitError(`fatal: no such branch: '${p.args[1]}'`);
    updateFiles(ctx, s.commits[s.branches[p.args[1]]].tree, "checkout");
    s.reflog.unshift({ id: s.branches[p.args[1]], message: `checkout: moving from ${headName(s)} to ${p.args[1]}` });
    s.head = { type: "branch", name: p.args[1] };
  }
  const upstream = resolve(s, rev);
  const onto = p.values.onto ? resolve(s, p.values.onto[0]) : upstream;
  if (p.on.has("interactive")) {
    const todo = rebaseTodo(ctx, upstream, false);
    if (!todo.length) throw new GitError("There are no commits to rebase in that range.", "To edit your last 3 commits, use: git rebase -i HEAD~3");
    ctx.ui = { type: "rebase", onto, todo };
    ctx.emit({ type: "read", areas: ["graph"], ids: todo.map((t) => t.id) });
    ctx.explain(`Choose what to do with these ${plural(todo.length, "commit")}, then start the rebase.`);
    return;
  }
  startRebase(ctx, upstream, onto, rev);
}

export function startRebase(ctx: Ctx, upstream: string, onto: string, name: string) {
  const { s } = ctx;
  requireCleanForRebase(ctx);
  const head = requireHead(s);
  const here = currentBranch(s);
  if (onto === upstream && isAncestor(s.commits, onto, head) && !commitsBetween(s.commits, [onto], [head]).some((c) => c.parents.length > 1)) {
    ctx.print(`Current branch ${here ?? "HEAD"} is up to date.`);
    ctx.emit({ type: "read", areas: ["graph"], ids: [head] });
    ctx.explain(`${here ?? "HEAD"} already sits on top of ${name}, so there was nothing to move.`);
    return;
  }
  runTodo(ctx, onto, rebaseTodo(ctx, upstream, true));
}

/** Runs a rebase plan. Interactive rebase calls this with the learner's edited list. */
export function runTodo(ctx: Ctx, onto: string, todo: TodoItem[]) {
  const { s } = ctx;
  requireCleanForRebase(ctx);
  const first = todo.find((t) => t.action !== "drop");
  if (first?.action === "squash") throw new GitError("error: cannot 'squash' without a previous commit", "The first commit in the list has to stay as pick.");
  const orig = requireHead(s);
  updateFiles(ctx, s.commits[onto].tree, "rebase");
  s.op = { type: "rebase", branch: currentBranch(s), orig, onto, current: null, todo: todo.map((t) => ({ ...t })) };
  s.head = { type: "detached", id: onto };
  s.reflog.unshift({ id: onto, message: `rebase (start): checkout ${onto}` });
  runRebase(ctx);
}

function runRebase(ctx: Ctx) {
  const { s } = ctx;
  const op = s.op as Extract<Operation, { type: "rebase" }>;
  while (op.todo.length) {
    const item = op.todo.shift()!;
    if (item.action === "drop") continue;
    const c = s.commits[item.id];
    if (item.action === "pick" && c.parents[0] === headId(s)) {
      updateFiles(ctx, c.tree, "rebase");
      moveHead(ctx, c.id, `rebase: fast-forward`);
      continue;
    }
    op.current = item;
    const parent = c.parents[0] ? s.commits[c.parents[0]].tree : {};
    if (!applyMerge(ctx, parent, c.tree, { ours: "HEAD", theirs: `${c.id} (${subject(c)})` }, "rebase")) {
      ctx.print(`error: could not apply ${c.id}... ${subject(c)}`, "error");
      tell(ctx, "rebase");
      ctx.explain(`Replaying ${c.id} hit a conflict, so the rebase is paused with ${plural(op.todo.length, "commit")} left after this one.`);
      return;
    }
    recordRebased(ctx);
  }
  const { branch, orig, onto } = op;
  const tip = headId(s)!;
  s.op = null;
  if (branch) {
    s.branches[branch] = tip;
    s.head = { type: "branch", name: branch };
    ctx.emit({ type: "refMoved", ref: branch, from: orig, to: tip });
    s.reflog.unshift({ id: tip, message: `rebase (finish): returning to refs/heads/${branch}` });
  }
  ctx.print(`Successfully rebased and updated ${branch ? `refs/heads/${branch}` : "detached HEAD"}.`);
  const copies = ctx.events.filter((e) => e.type === "commitCopied").length;
  ctx.explain(
    copies
      ? copies === 1
        ? `1 commit was replayed as a new copy with a new hash, and ${branch ?? "HEAD"} now points to it. The faded commit is the original.`
        : `${copies} commits were replayed as new copies with new hashes, and ${branch ?? "HEAD"} now points to the last one. The faded commits are the originals.`
      : `${branch ?? "HEAD"} now points to ${tip === onto ? "the new base" : tip}.`,
  );
}

function recordRebased(ctx: Ctx, message?: string) {
  const { s } = ctx;
  const op = s.op as Extract<Operation, { type: "rebase" }>;
  const item = op.current!;
  op.current = null;
  const c = s.commits[item.id];
  const head = s.commits[requireHead(s)];
  if (item.action === "squash") {
    const made = newCommit(s, { parents: head.parents, message: message ?? `${head.message}\n\n${c.message}`, tree: s.index, author: head.author });
    ctx.emit({ type: "commitCopied", from: c.id, to: made.id });
    moveHead(ctx, made.id, `rebase (squash): ${subject(made)}`);
    return;
  }
  if (sameTree(s.index, head.tree) && !startedEmpty(ctx, c)) {
    ctx.print(`dropping ${c.id} ${subject(c)} -- patch contents already upstream`, "muted");
    return;
  }
  const made = newCommit(s, { parents: [head.id], message: message ?? (item.action === "reword" && item.message?.trim() ? item.message : c.message), tree: s.index, author: c.author });
  ctx.emit({ type: "commitCopied", from: c.id, to: made.id });
  moveHead(ctx, made.id, `rebase (${item.action}): ${subject(made)}`);
}

/* ---- shared ---- */

/** Finishes the paused step, then carries on. Also what plain "git commit" does mid-operation. */
export function continueOperation(ctx: Ctx, message?: string) {
  const { s } = ctx;
  requireNoConflicts(s);
  const op = s.op!;
  if (Object.keys(s.index).some((f) => get(s.work, f) !== s.index[f]))
    ctx.hint("Some files have edits that aren't staged. They were left out.");
  if (op.type === "merge") {
    s.op = null;
    finishMerge(ctx, op.theirs, message ?? op.message);
    ctx.print(`[${headName(s)} ${headId(s)}] ${subject(s.commits[headId(s)!])}`);
  } else if (op.type === "rebase") {
    if (op.current) recordRebased(ctx, message);
    runRebase(ctx);
  } else {
    if (sameTree(s.index, headTree(s))) ctx.print("Nothing left to commit for this step, so it was skipped.", "muted");
    else finishPick(ctx, message);
    s.op = null;
    if (op.todo.length) runPicks(ctx, op.type, op.todo, op.orig, op.mainline);
  }
}

function abort(ctx: Ctx, type: Operation["type"]) {
  const { s } = ctx;
  const op = s.op;
  if (op?.type !== type) throw new GitError(`fatal: There is no ${type} in progress to abort.`);
  hardReset(s, s.commits[op.orig].tree);
  if (op.type === "rebase") {
    s.head = op.branch ? { type: "branch", name: op.branch } : { type: "detached", id: op.orig };
    s.reflog.unshift({ id: op.orig, message: `rebase (abort): returning to ${op.branch ?? op.orig}` });
  } else if (headId(s) !== op.orig) moveHead(ctx, op.orig, `${type}: abort`);
  s.op = null;
  ctx.emit({ type: "headMoved", to: op.orig });
  ctx.print(`The ${type} was cancelled.`, "muted");
  ctx.explain(`Everything is back to how it was before the ${type} started.`);
}
