import { diffTrees } from "../diff";
import { commitsBetween } from "../merge";
import { parseFlags } from "../parser";
import {
  currentBranch, get, headId, headTree, list, matchPaths, moveHead, newCommit, plural, printStat,
  requireHead, requireNoConflicts, selectPaths, subject, type Ctx,
} from "../repo";
import { GitError } from "../types";
import { continueOperation } from "./sequencer";

export function init(ctx: Ctx, words: string[]) {
  const p = parseFlags("git init", words, { value: { "-b": "branch", "--initial-branch": "branch" } });
  if (p.args.length) throw new GitError("git init: creating a repository in another folder isn't available here.", "Run plain: git init");
  const { s } = ctx;
  if (s.initialized) {
    ctx.print("Reinitialized existing Git repository in /practice/.git/");
    ctx.explain("This folder was already a repository, so nothing changed.");
    return;
  }
  s.initialized = true;
  if (p.values.branch) s.head = { type: "branch", name: p.values.branch[0] };
  ctx.print("Initialized empty Git repository in /practice/.git/");
  ctx.emit({ type: "init" });
  ctx.explain("Git now tracks this folder. There are no commits yet, so the graph is still empty.");
}

export function add(ctx: Ctx, words: string[]) {
  const { s } = ctx;
  const p = parseFlags("git add", words, { bool: { "-A": "all", "--all": "all", "-u": "update", "--update": "update" } });
  const specs = [...p.args, ...(p.paths ?? [])];
  if (!specs.length && !p.on.size)
    throw new GitError("Nothing specified, nothing added.", 'Name a file, or use "git add ." for everything.');
  let paths = selectPaths(specs.length ? specs : ["."], new Set([...Object.keys(s.work), ...Object.keys(s.index), ...Object.keys(s.conflicts)]));
  if (p.on.has("update")) paths = paths.filter((f) => get(s.index, f) !== undefined);
  const changed: string[] = [];
  for (const path of paths) {
    const text = get(s.work, path);
    if (get(s.conflicts, path)) {
      if (text?.includes("<<<<<<< ")) ctx.hint(`${path} still contains conflict markers (<<<<<<<). Run "edit ${path}" to clean it up.`);
      delete s.conflicts[path];
      changed.push(path);
    } else if (text !== get(s.index, path)) changed.push(path);
    if (text === undefined) delete s.index[path];
    else s.index[path] = text;
  }
  if (changed.length) {
    ctx.emit({ type: "staged", paths: changed });
    ctx.explain(`${list(changed)} moved to staging, ready for the next commit.`);
  } else {
    ctx.emit({ type: "read", areas: ["work", "index"] });
    ctx.explain("Those files have no new changes, so staging stayed the same.");
  }
}

export function rm(ctx: Ctx, words: string[]) {
  const { s } = ctx;
  const p = parseFlags("git rm", words, { bool: { "--cached": "cached" } });
  const specs = [...p.args, ...(p.paths ?? [])];
  if (!specs.length) throw new GitError("usage: git rm [--cached] <file>...");
  const paths = selectPaths(specs, Object.keys(s.index));
  for (const path of paths) {
    if (!p.on.has("cached") && (get(s.work, path) !== s.index[path] || s.index[path] !== get(headTree(s), path)))
      throw new GitError(`error: '${path}' has changes that are not committed.`, "Commit or restore it first, or use --cached to keep the file.");
  }
  for (const path of paths) {
    delete s.index[path];
    if (!p.on.has("cached")) delete s.work[path];
    ctx.print(`rm '${path}'`);
  }
  ctx.emit({ type: "staged", paths });
  ctx.explain(`The removal of ${list(paths)} is staged. Commit to record it.`);
}

export function commit(ctx: Ctx, words: string[]) {
  const { s } = ctx;
  const p = parseFlags("git commit", words, {
    bool: { "-a": "all", "--all": "all", "--amend": "amend", "--no-edit": "noEdit", "--allow-empty": "empty" },
    value: { "-m": "message", "--message": "message" },
  });
  if (p.args.length || p.paths)
    throw new GitError("git commit: naming files isn't available here.", 'Stage files with "git add", and put the message in quotes: git commit -m "my message"');
  requireNoConflicts(s);
  const amend = p.on.has("amend");
  const message = p.values.message?.join("\n\n");
  if (message !== undefined && !message.trim()) throw new GitError("Aborting commit due to empty commit message.");
  if (p.on.has("all")) for (const path of Object.keys(s.index)) {
    const text = get(s.work, path);
    if (text === undefined) delete s.index[path];
    else s.index[path] = text;
  }

  if (s.op && !amend) {
    continueOperation(ctx, message);
    return;
  }

  const before = headTree(s);
  const parentId = headId(s);
  if (amend) {
    const old = s.commits[requireHead(s)];
    if (s.op && s.op.type !== "rebase") throw new GitError(`fatal: You are in the middle of a ${s.op.type} -- cannot amend.`);
    if (message === undefined && !p.on.has("noEdit"))
      throw new GitError("This terminal has no message editor.", 'Give a new message with -m "message", or keep the old one with --no-edit.');
    const c = newCommit(s, { parents: old.parents, message: message ?? old.message, tree: s.index, author: old.author });
    ctx.emit({ type: "commitCopied", from: old.id, to: c.id });
    moveHead(ctx, c.id, `commit (amend): ${subject(c)}`);
    ctx.print(`[${currentBranch(s) ?? "detached HEAD"} ${c.id}] ${subject(c)}`);
    printStat(ctx, old.parents[0] ? s.commits[old.parents[0]].tree : {}, c.tree, false);
    ctx.explain(`Commit ${old.id} was replaced by a new one, ${c.id}. Amending never edits a commit in place.`);
    return;
  }

  if (!diffTrees(before, s.index).length && !p.on.has("empty")) {
    const unstaged = Object.keys(s.index).filter((f) => get(s.work, f) !== s.index[f]);
    const untracked = Object.keys(s.work).filter((f) => get(s.index, f) === undefined);
    if (unstaged.length) throw new GitError("no changes added to commit", `Changed but not staged: ${list(unstaged)}. Run "git add" first, or use "git commit -a".`);
    if (untracked.length) throw new GitError("nothing added to commit but untracked files present", `Untracked: ${list(untracked)}. Run "git add" to include them.`);
    throw new GitError(`On branch ${currentBranch(s) ?? "(detached HEAD)"}\nnothing to commit, working tree clean`, "Change a file first, for example: echo \"hello\" > notes.txt");
  }
  if (message === undefined)
    throw new GitError("This terminal has no message editor.", 'Write the message on the command line: git commit -m "message"');

  const c = newCommit(s, { parents: parentId ? [parentId] : [], message, tree: s.index });
  ctx.emit({ type: "commitCreated", id: c.id });
  moveHead(ctx, c.id, `commit${parentId ? "" : " (initial)"}: ${subject(c)}`);
  const branch = currentBranch(s);
  ctx.print(`[${branch ?? "detached HEAD"}${parentId ? "" : " (root-commit)"} ${c.id}] ${subject(c)}`);
  printStat(ctx, before, c.tree, false);
  ctx.explain(
    branch
      ? `New commit ${c.id} saves everything that was staged, and ${branch} moved forward to it.`
      : `New commit ${c.id} was made, but no branch points to it. Create a branch if you want to keep it.`,
  );
}

export function aheadBehind(ctx: Ctx, branch: string) {
  const { s } = ctx;
  const up = get(s.upstream, branch);
  const upId = up && get(s.remoteRefs, up);
  const id = get(s.branches, branch);
  if (!up || !upId || !id) return null;
  return {
    name: up,
    ahead: commitsBetween(s.commits, [upId], [id]).length,
    behind: commitsBetween(s.commits, [id], [upId]).length,
  };
}

export function status(ctx: Ctx, words: string[]) {
  const { s } = ctx;
  const p = parseFlags("git status", words, { bool: { "-s": "short", "--short": "short" } });
  if (p.args.length) throw new GitError("git status: naming files isn't available here.", "Run plain: git status");
  const conflicts = Object.keys(s.conflicts).sort();
  const ok = (c: { path: string }) => !conflicts.includes(c.path);
  const staged = diffTrees(headTree(s), s.index).filter(ok);
  const unstaged = diffTrees(s.index, s.work).filter((c) => c.kind !== "A" && ok(c));
  const untracked = Object.keys(s.work).filter((f) => get(s.index, f) === undefined && !conflicts.includes(f)).sort();
  ctx.emit({ type: "read", areas: ["work", "index"] });
  const parts = [
    conflicts.length && `${plural(conflicts.length, "conflict")} to resolve`,
    staged.length && `${plural(staged.length, "staged change")}`,
    unstaged.length && `${plural(unstaged.length, "unstaged change")}`,
    untracked.length && `${plural(untracked.length, "untracked file")}`,
  ].filter((x): x is string => !!x);
  ctx.explain(parts.length ? `Git compared your files, staging and the last commit: ${list(parts)}.` : "Your files, staging and the last commit all match.");

  if (p.on.has("short")) {
    for (const f of conflicts) ctx.print(`UU ${f}`, "error");
    const all = new Set([...staged, ...unstaged].map((c) => c.path));
    for (const f of [...all].sort())
      ctx.print(`${staged.find((c) => c.path === f)?.kind ?? " "}${unstaged.find((c) => c.path === f)?.kind ?? " "} ${f}`);
    for (const f of untracked) ctx.print(`?? ${f}`, "del");
    return;
  }

  const branch = currentBranch(s);
  ctx.print(branch ? `On branch ${branch}` : `HEAD detached at ${headId(s)}`);
  const track = branch && aheadBehind(ctx, branch);
  if (track) {
    const { name, ahead, behind } = track;
    if (ahead && behind) {
      ctx.print(`Your branch and '${name}' have diverged,\nand have ${ahead} and ${behind} different commits each, respectively.`);
    } else if (ahead) {
      ctx.print(`Your branch is ahead of '${name}' by ${plural(ahead, "commit")}.`);
      ctx.hint('  (use "git push" to publish your local commits)');
    } else if (behind) {
      ctx.print(`Your branch is behind '${name}' by ${plural(behind, "commit")}, and can be fast-forwarded.`);
      ctx.hint('  (use "git pull" to update your local branch)');
    } else ctx.print(`Your branch is up to date with '${name}'.`);
  }
  if (!headId(s)) ctx.print("\nNo commits yet");
  if (s.op) {
    ctx.print(`\nYou are currently in the middle of a ${s.op.type}.`);
    ctx.hint(`  (${conflicts.length ? "fix conflicts, git add them, and then" : "all conflicts fixed:"} run "git ${s.op.type} --continue")\n  (use "git ${s.op.type} --abort" to cancel)`);
  }
  const words2: Record<string, string> = { A: "new file:   ", M: "modified:   ", D: "deleted:    " };
  if (staged.length) {
    ctx.print("\nChanges to be committed:");
    ctx.hint('  (use "git restore --staged <file>..." to unstage)');
    for (const c of staged) ctx.print(`\t${words2[c.kind]}${c.path}`, "add");
  }
  if (conflicts.length) {
    ctx.print("\nUnmerged paths:");
    ctx.hint('  (use "git add <file>..." to mark resolution)');
    for (const f of conflicts) ctx.print(`\tboth modified:   ${f}`, "del");
  }
  if (unstaged.length) {
    ctx.print("\nChanges not staged for commit:");
    ctx.hint('  (use "git add <file>..." to update what will be committed)\n  (use "git restore <file>..." to discard changes in working directory)');
    for (const c of unstaged) ctx.print(`\t${words2[c.kind]}${c.path}`, "del");
  }
  if (untracked.length) {
    ctx.print("\nUntracked files:");
    ctx.hint('  (use "git add <file>..." to include in what will be committed)');
    for (const f of untracked) ctx.print(`\t${f}`, "del");
  }
  if (!staged.length) {
    if (unstaged.length || conflicts.length) ctx.print('\nno changes added to commit (use "git add" and/or "git commit -a")');
    else if (untracked.length) ctx.print('\nnothing added to commit but untracked files present (use "git add" to track)');
    else ctx.print("nothing to commit, working tree clean");
  }
}

/* ---- Files in the simulated working directory ---- */

export function checkPath(path: string): string {
  const clean = path.replace(/^\.\//, "");
  if (!/^[\w][\w.\- ]*(\/[\w][\w.\- ]*)*$/.test(clean) || clean.length > 80 || clean.split("/").some((x) => x === "__proto__"))
    throw new GitError(`'${path}' can't be used as a file name here.`, "Use a simple name such as notes.txt or docs/intro.md.");
  return clean;
}

export function writeFile(ctx: Ctx, path: string, text: string) {
  const { s } = ctx;
  const clean = checkPath(path);
  const names = Object.keys(s.work);
  if (names.some((f) => f.startsWith(clean + "/") || clean.startsWith(f + "/"))) throw new GitError(`'${clean}' clashes with an existing file or folder.`);
  if (get(s.work, clean) === undefined && names.length >= 40) throw new GitError("This practice folder is full (40 files).");
  if (text.length > 20000) throw new GitError("That file is too big for this practice folder.");
  const isNew = get(s.work, clean) === undefined;
  s.work[clean] = text;
  ctx.emit({ type: "workChanged", paths: [clean] });
  ctx.explain(`${clean} ${isNew ? "was created" : "changed"} in your working directory. Git hasn't recorded it yet.`);
}

export function echo(ctx: Ctx, words: { text: string; redirect?: boolean }[]) {
  const at = words.findIndex((w) => w.redirect);
  const text = words.slice(0, at < 0 ? undefined : at).map((w) => w.text).join(" ");
  if (at < 0) {
    ctx.print(text);
    ctx.explain('That printed text only. To save it in a file, add > and a name: echo "text" > notes.txt');
    return;
  }
  const target = words.slice(at + 1);
  if (target.length !== 1 || target[0].redirect) throw new GitError('usage: echo "text" > file');
  const path = checkPath(target[0].text);
  const old = words[at].text === ">>" ? (get(ctx.s.work, path) ?? "") : "";
  writeFile(ctx, path, `${old}${text.replaceAll("\\n", "\n")}\n`);
}

export function touch(ctx: Ctx, words: string[]) {
  if (!words.length) throw new GitError("usage: touch <file>...");
  for (const w of words) if (get(ctx.s.work, checkPath(w)) === undefined) writeFile(ctx, w, "");
  if (!ctx.explanation) ctx.explain("Those files already exist, so nothing changed.");
}

export function removeFile(ctx: Ctx, words: string[]) {
  if (!words.length) throw new GitError("usage: rm <file>...");
  if (words.some((w) => w.startsWith("-")))
    throw new GitError("rm: options aren't available here.", "This only removes practice files, one name at a time: rm notes.txt");
  const paths = words.flatMap((w) => {
    const hits = matchPaths(checkPath(w), Object.keys(ctx.s.work)).filter((f) => f === checkPath(w));
    if (!hits.length) throw new GitError(`rm: ${w}: No such file`);
    return hits;
  });
  for (const f of paths) delete ctx.s.work[f];
  ctx.emit({ type: "workChanged", paths });
  ctx.explain(`${list(paths)} was deleted from your working directory.`);
}

export function cat(ctx: Ctx, words: string[]) {
  if (!words.length) throw new GitError("usage: cat <file>");
  for (const w of words) {
    const text = get(ctx.s.work, w.replace(/^\.\//, ""));
    if (text === undefined) throw new GitError(`cat: ${w}: No such file`, 'Run "ls" to see your files.');
    if (text) ctx.print(text.replace(/\n$/, ""));
  }
  ctx.emit({ type: "read", areas: ["work"] });
  ctx.explain(`Showing ${list(words)} from your working directory.`);
}

export function ls(ctx: Ctx, words: string[]) {
  parseFlags("ls", words, { bool: { "-a": "a", "-l": "l" } });
  const files = Object.keys(ctx.s.work).sort();
  ctx.print(files.length ? files.join("\n") : "(this folder is empty)", files.length ? "normal" : "muted");
  ctx.emit({ type: "read", areas: ["work"] });
  ctx.explain(`Your working directory holds ${plural(files.length, "file")}.`);
}

export function edit(ctx: Ctx, words: string[]) {
  if (words.length !== 1) throw new GitError("usage: edit <file>");
  const path = checkPath(words[0]);
  ctx.ui = { type: "edit", path };
  ctx.explain(`Opened ${path}. Save it to update your working directory.`);
}
