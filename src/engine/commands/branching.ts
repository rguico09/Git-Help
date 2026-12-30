import { diffTrees } from "../diff";
import { isAncestor } from "../merge";
import { parseFlags } from "../parser";
import {
  currentBranch, get, headId, headName, headTree, list, plural, requireHead, requireNoOperation, subject,
  updateFiles, type Ctx,
} from "../repo";
import { checkRefName, resolve, tryResolve } from "../revisions";
import { GitError } from "../types";
import { aheadBehind } from "./basics";
import { restorePaths, takeSide } from "./undoing";

export function branch(ctx: Ctx, words: string[]) {
  const { s } = ctx;
  const p = parseFlags("git branch", words, {
    bool: {
      "-d": "delete", "--delete": "delete", "-D": "forceDelete", "-f": "force", "--force": "force", "-m": "move", "-M": "move",
      "-a": "all", "-r": "remotes", "-v": "verbose", "-vv": "verbose", "--show-current": "current", "--list": "list",
    },
    value: { "-u": "upstream", "--set-upstream-to": "upstream" },
  });
  const here = currentBranch(s);

  if (p.on.has("current")) {
    if (here) ctx.print(here);
    ctx.explain(here ? `You are on ${here}.` : "HEAD is detached, so you are not on any branch.");
    ctx.emit({ type: "read", areas: ["graph"] });
    return;
  }
  if (p.values.upstream) {
    const up = p.values.upstream[0];
    const name = p.args[0] ?? here;
    if (!name || !get(s.branches, name)) throw new GitError(`fatal: branch '${name}' does not exist`);
    if (!get(s.remoteRefs, up)) throw new GitError(`fatal: the requested upstream branch '${up}' does not exist`, "Run git fetch first, or publish yours with git push -u origin <branch>.");
    s.upstream[name] = up;
    ctx.print(`branch '${name}' set up to track '${up}'.`);
    ctx.explain(`${name} now compares itself with ${up}.`);
    return;
  }
  if (p.on.has("delete") || p.on.has("forceDelete")) {
    if (!p.args.length) throw new GitError("fatal: branch name required");
    for (const name of p.args) {
      const id = get(s.branches, name);
      if (!id) throw new GitError(`error: branch '${name}' not found.`, 'Run "git branch" to list your branches.');
      if (name === here) throw new GitError(`error: Cannot delete branch '${name}' because you are on it.`, "Switch to another branch first.");
      const up = get(s.upstream, name);
      const safe = (up && get(s.remoteRefs, up)) || headId(s);
      if (!p.on.has("forceDelete") && !p.on.has("force") && !(safe && isAncestor(s.commits, id, safe)))
        throw new GitError(`error: The branch '${name}' is not fully merged.`, `Its commits would be left without a branch. If you are sure, run: git branch -D ${name}`);
      delete s.branches[name];
      delete s.upstream[name];
      ctx.emit({ type: "refDeleted", ref: name });
      ctx.print(`Deleted branch ${name} (was ${id}).`);
    }
    ctx.explain(`The label ${list(p.args)} is gone. Deleting a branch removes the pointer, not the commits themselves.`);
    return;
  }
  if (p.on.has("move")) {
    const [from, to] = p.args.length > 1 ? p.args : [here, p.args[0]];
    if (!from || !to) throw new GitError("usage: git branch -m [<old>] <new>");
    checkRefName(to, "branch");
    if (get(s.branches, to) && to !== from) throw new GitError(`fatal: A branch named '${to}' already exists.`);
    const id = get(s.branches, from);
    if (!id && from !== here) throw new GitError(`fatal: no branch named '${from}'`);
    if (id) {
      delete s.branches[from];
      s.branches[to] = id;
    }
    if (get(s.upstream, from)) {
      const up = s.upstream[from];
      delete s.upstream[from];
      s.upstream[to] = up;
    }
    if (from === here) s.head = { type: "branch", name: to };
    if (id) ctx.emit({ type: "refMoved", ref: to, from: null, to: id });
    ctx.explain(`${from} is now called ${to}. It still points to the same commit.`);
    return;
  }
  if (p.args.length && !p.on.has("list")) {
    createBranch(ctx, p.args[0], p.args[1], p.on.has("force"));
    ctx.explain(`New branch ${p.args[0]} points to ${s.branches[p.args[0]]}. You are still on ${headName(s)}.`);
    return;
  }

  const names = Object.keys(s.branches).sort();
  const width = Math.max(0, ...names.map((n) => n.length));
  if (!p.on.has("remotes")) {
    if (!here && headId(s)) ctx.print(`* (HEAD detached at ${headId(s)})`, "add");
    for (const n of names) {
      let line = `${n === here ? "*" : " "} ${n}`;
      if (p.on.has("verbose")) {
        const c = s.commits[s.branches[n]];
        const track = aheadBehind(ctx, n);
        const counts = track && [track.ahead && `ahead ${track.ahead}`, track.behind && `behind ${track.behind}`].filter(Boolean).join(", ");
        line = `${line.padEnd(width + 3)}${c.id} ${track ? `[${track.name}${counts ? `: ${counts}` : ""}] ` : ""}${subject(c)}`;
      }
      ctx.print(line, n === here ? "add" : "normal");
    }
  }
  if (p.on.has("all") || p.on.has("remotes")) for (const r of Object.keys(s.remoteRefs).sort()) ctx.print(`  ${p.on.has("all") ? "remotes/" : ""}${r}`, "del");
  ctx.emit({ type: "read", areas: ["graph"] });
  ctx.explain(names.length ? `You have ${plural(names.length, "local branch").replace("branchs", "branches")}. The * marks the one you are on.` : "There are no branches yet. The first commit creates one.");
}

export function createBranch(ctx: Ctx, name: string, start?: string, force = false) {
  const { s } = ctx;
  checkRefName(name, "branch");
  if (get(s.branches, name) && !force) throw new GitError(`fatal: a branch named '${name}' already exists`, `Switch to it with: git switch ${name}`);
  if (force && name === currentBranch(s)) throw new GitError(`fatal: cannot force update the branch '${name}' because you are on it`, "Use git reset to move the current branch.");
  const from = get(s.branches, name) ?? null;
  const id = start ? resolve(s, start) : requireHead(s);
  s.branches[name] = id;
  if (start && get(s.remoteRefs, start)) {
    s.upstream[name] = start;
    ctx.print(`branch '${name}' set up to track '${start}'.`);
  }
  ctx.emit({ type: "refMoved", ref: name, from, to: id });
}

function goTo(ctx: Ctx, target: { type: "branch"; name: string } | { type: "detached"; id: string }, label: string) {
  const { s } = ctx;
  requireNoOperation(s);
  const id = target.type === "branch" ? s.branches[target.name] : target.id;
  const from = headName(s);
  updateFiles(ctx, s.commits[id].tree, "checkout");
  s.head = target;
  s.reflog.unshift({ id, message: `checkout: moving from ${from} to ${label}` });
  ctx.emit({ type: "headMoved", to: id });
  for (const c of diffTrees(headTree(s), s.work)) if (c.kind !== "A" || get(s.index, c.path) !== undefined) ctx.print(`${c.kind}\t${c.path}`, "muted");
}

function goToBranch(ctx: Ctx, name: string, created = false) {
  const { s } = ctx;
  if (!created && currentBranch(s) === name) {
    ctx.print(`Already on '${name}'`);
    ctx.explain(`You were already on ${name}, so nothing changed.`);
    ctx.emit({ type: "read", areas: ["graph"] });
    return;
  }
  goTo(ctx, { type: "branch", name }, name);
  ctx.print(`Switched to ${created ? "a new " : ""}branch '${name}'`);
  ctx.explain(created ? `New branch ${name} was created and HEAD moved onto it. New commits will land there.` : `HEAD moved to ${name}, and your files now match it.`);
}

function goDetached(ctx: Ctx, rev: string) {
  const id = resolve(ctx.s, rev);
  goTo(ctx, { type: "detached", id }, rev);
  ctx.print(`Note: switching to '${rev}'.\n\nYou are in 'detached HEAD' state.`);
  ctx.hint("To keep commits you make here, create a branch: git switch -c <name>");
  ctx.print(`HEAD is now at ${id} ${subject(ctx.s.commits[id])}`);
  ctx.explain(`HEAD points straight at commit ${id} instead of a branch. Looking around is safe, but new commits won't belong to any branch.`);
}

/** Handles names that switch and checkout treat alike. Returns false if there is no such branch. */
function toExistingBranch(ctx: Ctx, name: string, allowCommit: boolean): boolean {
  const { s } = ctx;
  if (name === "-") {
    const last = s.reflog.map((r) => /^checkout: moving from (\S+) to /.exec(r.message)?.[1]).find(Boolean);
    if (!last) throw new GitError("fatal: there is no previous branch to go back to.");
    if (get(s.branches, last)) goToBranch(ctx, last);
    else if (allowCommit) goDetached(ctx, last);
    else throw new GitError(`fatal: a branch is expected, got commit '${last}'`, `To look at a commit directly, use: git switch --detach ${last}`);
    return true;
  }
  if (get(s.branches, name)) {
    goToBranch(ctx, name);
    return true;
  }
  const tracked = s.remoteName && `${s.remoteName}/${name}`;
  if (tracked && get(s.remoteRefs, tracked)) {
    requireNoOperation(s);
    createBranch(ctx, name, tracked);
    goToBranch(ctx, name, true);
    ctx.explain(`${name} exists on the remote, so git created a local ${name} that tracks ${tracked}.`);
    return true;
  }
  return false;
}

function createAndGo(ctx: Ctx, name: string, start?: string) {
  const { s } = ctx;
  requireNoOperation(s);
  if (!headId(s) && !start) {
    checkRefName(name, "branch");
    s.head = { type: "branch", name };
    ctx.print(`Switched to a new branch '${name}'`);
    ctx.explain(`Your first commit will go on ${name}.`);
    return;
  }
  createBranch(ctx, name, start);
  goToBranch(ctx, name, true);
}

export function switchTo(ctx: Ctx, words: string[]) {
  const p = parseFlags("git switch", words, {
    bool: { "-d": "detach", "--detach": "detach" },
    value: { "-c": "create", "--create": "create" },
  });
  if (p.values.create) return createAndGo(ctx, p.values.create[0], p.args[0]);
  const [name] = p.args;
  if (p.on.has("detach")) return goDetached(ctx, name ?? "HEAD");
  if (!name) throw new GitError("fatal: missing branch name", "Name a branch: git switch main");
  if (toExistingBranch(ctx, name, false)) return;
  if (tryResolve(ctx.s, name)) throw new GitError(`fatal: a branch is expected, got commit '${name}'`, `To look at a commit directly, use: git switch --detach ${name}`);
  throw new GitError(`fatal: invalid reference: ${name}`, `To create it: git switch -c ${name}`);
}

export function checkout(ctx: Ctx, words: string[]) {
  const { s } = ctx;
  const p = parseFlags("git checkout", words, {
    bool: { "--detach": "detach", "--ours": "ours", "--theirs": "theirs" },
    value: { "-b": "create" },
  });
  if (p.values.create) return createAndGo(ctx, p.values.create[0], p.args[0]);
  if (p.on.has("ours") || p.on.has("theirs")) return takeSide(ctx, [...p.args, ...(p.paths ?? [])], p.on.has("ours") ? "ours" : "theirs");
  if (p.paths) return restorePaths(ctx, p.paths, { source: p.args[0], staged: !!p.args[0], work: true });
  const [name, ...rest] = p.args;
  if (!name) throw new GitError("usage: git checkout <branch or commit>");
  if (rest.length) return restorePaths(ctx, rest, { source: name, staged: true, work: true });
  if (!p.on.has("detach") && toExistingBranch(ctx, name, true)) return;
  if (tryResolve(s, name)) return goDetached(ctx, name);
  if (get(s.index, name) !== undefined || name === ".") return restorePaths(ctx, [name], { staged: false, work: true });
  throw new GitError(`error: pathspec '${name}' did not match any file(s) known to git`, `To create a branch with that name: git switch -c ${name}`);
}

export function tag(ctx: Ctx, words: string[]) {
  const { s } = ctx;
  const p = parseFlags("git tag", words, {
    bool: { "-d": "delete", "--delete": "delete", "-a": "annotate", "-l": "list", "--list": "list" },
    value: { "-m": "message" },
  });
  if (p.on.has("delete")) {
    for (const name of p.args) {
      const id = get(s.tags, name);
      if (!id) throw new GitError(`error: tag '${name}' not found.`);
      delete s.tags[name];
      ctx.emit({ type: "refDeleted", ref: name });
      ctx.print(`Deleted tag '${name}' (was ${id})`);
    }
    ctx.explain(`The tag ${list(p.args)} was removed. The commit it marked is still there.`);
    return;
  }
  if (!p.args.length || p.on.has("list")) {
    const names = Object.keys(s.tags).sort();
    if (names.length) ctx.print(names.join("\n"));
    ctx.emit({ type: "read", areas: ["graph"] });
    ctx.explain(names.length ? `There ${names.length === 1 ? "is" : "are"} ${plural(names.length, "tag")} in this repository.` : "There are no tags yet.");
    return;
  }
  const [name, rev] = p.args;
  checkRefName(name, "tag");
  if (get(s.tags, name)) throw new GitError(`fatal: tag '${name}' already exists`);
  if (p.on.has("annotate") && !p.values.message) throw new GitError("This terminal has no message editor.", `Add a message: git tag -a ${name} -m "message"`);
  s.tags[name] = rev ? resolve(s, rev) : requireHead(s);
  ctx.emit({ type: "refMoved", ref: name, from: null, to: s.tags[name] });
  ctx.explain(`Tag ${name} marks commit ${s.tags[name]}. Unlike a branch, it stays put when you commit.`);
}
