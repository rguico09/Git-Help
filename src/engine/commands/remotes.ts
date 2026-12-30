import { ancestors, isAncestor } from "../merge";
import { parseFlags } from "../parser";
import {
  currentBranch, get, headId, moveHead, newCommit, plural, requireNoOperation, subject, TEAMMATE,
  updateFiles, type Ctx,
} from "../repo";
import { checkRefName, resolve } from "../revisions";
import { GitError, type RemoteRepo, type RepoState } from "../types";
import { checkPath } from "./basics";
import { mergeInto, startRebase } from "./sequencer";

export const emptyRemote = (url: string): RemoteRepo => ({ url, commits: {}, branches: {}, tags: {} });

/** The project you get when cloning without a prepared remote. */
function sampleRemote(s: RepoState, url: string): RemoteRepo {
  const r = emptyRemote(url);
  s.remote = r;
  const a = newCommit(s, { parents: [], message: "Start the project", tree: { "README.md": "# Demo project\n" }, author: TEAMMATE }, r.commits);
  const b = newCommit(s, { parents: [a.id], message: "Add a to-do list", tree: { ...a.tree, "todo.txt": "Write the docs\n" }, author: TEAMMATE }, r.commits);
  r.branches.main = b.id;
  return r;
}

function requireRemote(s: RepoState, name?: string): { remote: RemoteRepo; name: string } {
  if (!s.remoteName || !s.remote) throw new GitError("fatal: No remote is configured.", "Add one first: git remote add origin https://example.com/demo.git");
  if (name && name !== s.remoteName) throw new GitError(`fatal: '${name}' does not appear to be a git repository`, `The remote here is called ${s.remoteName}.`);
  return { remote: s.remote, name: s.remoteName };
}

export function remote(ctx: Ctx, words: string[]) {
  const { s } = ctx;
  const p = parseFlags("git remote", words, { bool: { "-v": "verbose" } });
  const [sub, name, url] = p.args;
  if (!sub) {
    if (s.remoteName && s.remote) {
      if (p.on.has("verbose")) ctx.print(`${s.remoteName}\t${s.remote.url} (fetch)\n${s.remoteName}\t${s.remote.url} (push)`);
      else ctx.print(s.remoteName);
    }
    ctx.emit({ type: "read", areas: ["remote"] });
    ctx.explain(s.remoteName ? `This repository is connected to one remote, ${s.remoteName}.` : "This repository isn't connected to a remote yet.");
  } else if (sub === "add") {
    if (!name || !url) throw new GitError("usage: git remote add <name> <url>", "For example: git remote add origin https://example.com/demo.git");
    checkRefName(name, "remote");
    if (s.remoteName) throw new GitError(s.remoteName === name ? `error: remote ${name} already exists.` : "This practice terminal supports one remote at a time.");
    s.remote ??= emptyRemote(url);
    s.remote.url = url;
    s.remoteName = name;
    ctx.emit({ type: "read", areas: ["remote"] });
    ctx.explain(`${name} is now a nickname for that address. Nothing has been sent or received yet. (The remote is simulated: no network is used.)`);
  } else if (sub === "remove" || sub === "rm") {
    requireRemote(s, name);
    s.remoteName = null;
    s.remoteRefs = {};
    s.upstream = {};
    ctx.explain(`The connection to ${name} was removed. The remote itself is untouched.`);
  } else throw new GitError(`git remote ${sub} isn't available here.`, "You can use: git remote, git remote -v, git remote add, git remote remove");
}

export function clone(ctx: Ctx, words: string[]) {
  const { s } = ctx;
  const p = parseFlags("git clone", words, {});
  if (!p.args.length) throw new GitError("fatal: You must specify a repository to clone.", "For example: git clone https://example.com/demo.git");
  if (s.initialized) throw new GitError("This practice folder already holds a repository.", 'Clone into an empty one: run "reset" first (in the sandbox), or open the clone level.');
  if (Object.keys(s.work).length) throw new GitError("fatal: destination path already exists and is not an empty directory.");
  const url = p.args[0];
  const r = s.remote ?? sampleRemote(s, url);
  r.url = url;
  s.initialized = true;
  s.remoteName = "origin";
  ctx.print(`Cloning into '${p.args[1] ?? (url.replace(/\/+$/, "").replace(/\.git$/, "").split(/[/:]/).pop() || "demo")}'...`);
  const { ids } = download(ctx);
  const start = get(r.branches, "main") ? "main" : Object.keys(r.branches)[0];
  if (start) {
    const id = r.branches[start];
    updateFiles(ctx, s.commits[id].tree, "clone");
    s.head = { type: "branch", name: start };
    moveHead(ctx, id, `clone: from ${url}`);
    s.upstream[start] = `origin/${start}`;
  } else ctx.print("warning: You appear to have cloned an empty repository.");
  ctx.print(`Receiving objects: 100% (${ids.length}/${ids.length}), done.`);
  ctx.emit({ type: "init" });
  ctx.explain(`You now have your own full copy: ${plural(ids.length, "commit")}, your files, and a remote called origin that remembers where it came from.`);
}

/** Copies new commits from the remote and updates the remote-tracking refs. */
function download(ctx: Ctx, prune = false) {
  const { s } = ctx;
  const r = s.remote!;
  const name = s.remoteName!;
  const ids = Object.keys(r.commits).filter((id) => !get(s.commits, id) && ancestors(r.commits, ...Object.values(r.branches), ...Object.values(r.tags)).has(id));
  for (const id of ids) s.commits[id] = structuredClone(r.commits[id]);
  const lines: string[] = [];
  for (const [b, id] of Object.entries(r.branches)) {
    const ref = `${name}/${b}`;
    const old = get(s.remoteRefs, ref);
    if (old === id) continue;
    s.remoteRefs[ref] = id;
    ctx.emit({ type: "refMoved", ref, from: old ?? null, to: id });
    const forced = old && !isAncestor(s.commits, old, id);
    lines.push(old ? ` ${forced ? "+" : " "} ${old}${forced ? "..." : ".."}${id}  ${b} -> ${ref}${forced ? "  (forced update)" : ""}` : ` * [new branch]  ${b} -> ${ref}`);
  }
  for (const [t, id] of Object.entries(r.tags))
    if (!get(s.tags, t)) {
      s.tags[t] = id;
      lines.push(` * [new tag]  ${t} -> ${t}`);
    }
  if (prune)
    for (const ref of Object.keys(s.remoteRefs))
      if (!get(r.branches, ref.slice(name.length + 1))) {
        delete s.remoteRefs[ref];
        ctx.emit({ type: "refDeleted", ref });
        lines.push(` - [deleted]  (none) -> ${ref}`);
      }
  if (ids.length) ctx.emit({ type: "fetched", ids });
  return { ids, lines };
}

export function fetch(ctx: Ctx, words: string[]) {
  const { s } = ctx;
  const p = parseFlags("git fetch", words, { bool: { "--all": "all", "-p": "prune", "--prune": "prune" } });
  const { remote: r, name } = requireRemote(s, p.args[0]);
  if (p.args[1] && !get(r.branches, p.args[1])) throw new GitError(`fatal: couldn't find remote ref ${p.args[1]}`);
  const { ids, lines } = download(ctx, p.on.has("prune"));
  if (lines.length) ctx.print(`From ${r.url}\n${lines.join("\n")}`);
  ctx.emit({ type: "read", areas: ["remote"] });
  ctx.explain(
    ids.length
      ? `Downloaded ${plural(ids.length, "commit")} and updated the ${name}/ labels. Your own branches and files haven't changed.`
      : lines.length
        ? `The ${name}/ labels were updated. Your own branches and files haven't changed.`
        : `You already have everything that is on ${name}.`,
  );
}

export function pull(ctx: Ctx, words: string[]) {
  const { s } = ctx;
  const p = parseFlags("git pull", words, {
    bool: { "--rebase": "rebase", "-r": "rebase", "--no-rebase": "merge", "--ff-only": "ffOnly", "--no-edit": "noEdit" },
  });
  requireNoOperation(s);
  const { remote: r, name } = requireRemote(s, p.args[0]);
  const here = currentBranch(s);
  if (!here) throw new GitError("You are not currently on a branch.", "Switch to a branch before pulling.");
  const up = p.args[1] ? `${name}/${p.args[1]}` : get(s.upstream, here);
  if (!up) throw new GitError("There is no tracking information for the current branch.", `Say what to pull: git pull ${name} main`);
  if (!get(r.branches, up.slice(name.length + 1))) throw new GitError(`fatal: couldn't find remote ref ${up.slice(name.length + 1)}`);
  const { ids, lines } = download(ctx);
  if (lines.length) ctx.print(`From ${r.url}\n${lines.join("\n")}`);
  const theirs = s.remoteRefs[up];
  const ours = headId(s);
  const got = ids.length ? `Fetched ${plural(ids.length, "commit")}, then updated ${here}. ` : "";
  const diverged = ours && !isAncestor(s.commits, ours, theirs) && !isAncestor(s.commits, theirs, ours);
  if (diverged && !p.on.size) {
    ctx.status = "attention";
    ctx.print("fatal: Need to specify how to reconcile divergent branches.", "error");
    ctx.hint("Both you and the remote have new commits. Choose one:\n  git pull --no-rebase   (join them with a merge commit)\n  git pull --rebase      (replay your commits on top)");
    ctx.explain(`The new commits were fetched, but ${here} didn't move because both sides have new work.`);
    return;
  }
  if (p.on.has("rebase")) startRebase(ctx, theirs, theirs, up);
  else
    mergeInto(ctx, theirs, up, {
      ffOnly: p.on.has("ffOnly"),
      message: `Merge branch '${up.slice(name.length + 1)}' of ${r.url.replace(/\/+$/, "").replace(/\.git$/, "")}${here === "main" ? "" : ` into ${here}`}`,
    });
  ctx.explain(got + ctx.explanation);
}

export function push(ctx: Ctx, words: string[]) {
  const { s } = ctx;
  const p = parseFlags("git push", words, {
    bool: {
      "-u": "upstream", "--set-upstream": "upstream", "-f": "force", "--force": "force", "--force-with-lease": "lease",
      "--tags": "tags", "-d": "delete", "--delete": "delete",
    },
  });
  const { remote: r, name } = requireRemote(s, p.args[0]);
  const upload = (id: string) => {
    const ids = [...ancestors(s.commits, id)].filter((c) => !get(r.commits, c));
    for (const c of ids) r.commits[c] = structuredClone(s.commits[c]);
    return ids;
  };

  if (p.on.has("delete")) {
    const b = p.args[1];
    if (!b) throw new GitError("fatal: --delete needs a branch name", `For example: git push ${name} --delete old-branch`);
    if (!get(r.branches, b)) throw new GitError(`error: unable to delete '${b}': remote ref does not exist`);
    if (b === "main") throw new GitError("! [remote rejected] main (refusing to delete the default branch)");
    delete r.branches[b];
    delete s.remoteRefs[`${name}/${b}`];
    ctx.emit({ type: "refDeleted", ref: `${name}/${b}` });
    ctx.print(`To ${r.url}\n - [deleted]  ${b}`);
    ctx.explain(`${b} was deleted on ${name}. Any local branch with that name is still here.`);
    return;
  }
  const tags = p.on.has("tags") ? Object.keys(s.tags) : p.args[1] && !get(s.branches, p.args[1]) && get(s.tags, p.args[1]) ? [p.args[1]] : null;
  if (tags) {
    const fresh = tags.filter((t) => get(r.tags, t) !== s.tags[t]);
    const ids = fresh.flatMap((t) => {
      const sent = upload(s.tags[t]);
      r.tags[t] = s.tags[t];
      return sent;
    });
    ctx.print(fresh.length ? `To ${r.url}\n${fresh.map((t) => ` * [new tag]  ${t} -> ${t}`).join("\n")}` : "Everything up-to-date");
    ctx.emit({ type: "pushed", ids });
    ctx.explain(fresh.length ? `Published ${plural(fresh.length, "tag")}. A plain git push doesn't send tags.` : `${name} already has your tags.`);
    return;
  }

  const here = currentBranch(s);
  if (!p.args[1] && !here) throw new GitError("fatal: You are not currently on a branch.", `Say what to push, for example: git push ${name} HEAD:main`);
  const [src, dstRaw] = (p.args[1] ?? here!).split(":");
  let dst = dstRaw ?? (src === "HEAD" ? here! : src);
  if (!p.args[1]) {
    const up = get(s.upstream, here!);
    if (!up && !p.on.has("upstream"))
      throw new GitError(`fatal: The current branch ${here} has no upstream branch.`, `Connect it to a branch on the remote with: git push -u ${name} ${here}`);
    if (up) dst = up.slice(name.length + 1);
  }
  checkRefName(dst, "branch");
  if (!headId(s) && src === here) throw new GitError(`error: src refspec ${src} does not match any`, "Make a commit first. There is nothing to push yet.");
  const id = resolve(s, src);
  const ref = `${name}/${dst}`;
  const old = get(r.branches, dst);
  const force = p.on.has("force") || p.on.has("lease");
  if (p.on.has("lease") && old && old !== get(s.remoteRefs, ref))
    throw new GitError(`To ${r.url}\n ! [rejected]  ${src} -> ${dst} (stale info)`, "Someone pushed since you last fetched. Run git fetch and look before overwriting.");
  const forward = !old || (!!get(s.commits, old) && isAncestor(s.commits, old, id));
  if (!forward && !force)
    throw new GitError(
      `To ${r.url}\n ! [rejected]  ${src} -> ${dst} (${get(s.commits, old!) ? "non-fast-forward" : "fetch first"})\nerror: failed to push some refs to '${r.url}'`,
      `${ref.replace("/", "'s ")} has commits you don't have in ${src}. Bring them in with git pull, then push again.`,
    );
  const ids = upload(id);
  r.branches[dst] = id;
  s.remoteRefs[ref] = id;
  if (p.on.has("upstream") && get(s.branches, src)) s.upstream[src] = ref;
  if (old === id) ctx.print("Everything up-to-date");
  else ctx.print(`To ${r.url}\n${!old ? ` * [new branch]  ${src} -> ${dst}` : ` ${forward ? " " : "+"} ${old}${forward ? ".." : "..."}${id}  ${src} -> ${dst}${forward ? "" : " (forced update)"}`}`);
  if (p.on.has("upstream") && get(s.branches, src)) ctx.print(`branch '${src}' set up to track '${ref}'.`);
  ctx.emit({ type: "pushed", ids });
  if (old !== id) ctx.emit({ type: "refMoved", ref, from: old ?? null, to: id });
  ctx.explain(
    old === id
      ? `${name} already has everything on ${src}.`
      : !forward
        ? `${dst} on ${name} was overwritten to match yours. Commits that were only there are no longer on the branch.`
        : `${ids.length ? `${plural(ids.length, "commit")} went up to ${name}` : `${name} already had the commits`}, and ${dst} there now matches your ${src}.`,
  );
}

/** Not a git command: simulates somebody else pushing to the remote. */
export function teammate(ctx: Ctx, words: string[]) {
  const { s } = ctx;
  if (words[0] !== "commit") throw new GitError('usage: teammate commit [-m "message"] [-b branch] [-f file] [-t "text"]', "This pretends a colleague pushed a commit to the remote.");
  const p = parseFlags("teammate commit", words.slice(1), { value: { "-m": "message", "-b": "branch", "-f": "file", "-t": "text" } });
  if (!s.remote) throw new GitError("There is no remote for a teammate to push to.", "Connect one with git remote add, or start with git clone.");
  const r = s.remote;
  const b = p.values.branch?.[0] ?? "main";
  checkRefName(b, "branch");
  const parent = get(r.branches, b) ?? get(r.branches, "main");
  const tree = parent ? { ...r.commits[parent].tree } : {};
  const file = checkPath(p.values.file?.[0] ?? "team-notes.txt");
  tree[file] = `${get(tree, file) ?? ""}${p.values.text?.[0] ?? `Note ${s.seq + 1} from a teammate`}\n`;
  const c = newCommit(s, { parents: parent ? [parent] : [], message: p.values.message?.[0] ?? `Update ${file}`, tree, author: TEAMMATE }, r.commits);
  r.branches[b] = c.id;
  ctx.print(`A teammate pushed ${c.id} "${subject(c)}" to ${b} on the remote.`, "muted");
  ctx.emit({ type: "commitCreated", id: c.id });
  ctx.explain(`The remote's ${b} moved on, but your repository doesn't know yet. Run git fetch to find out.`);
}

