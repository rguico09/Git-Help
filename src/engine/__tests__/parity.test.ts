/** Runs the same commands in real git and in the simulator, comparing the whole state after every step. */
import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdtemp, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { emptyRepo, headId, type Commit, type Files, type RepoState } from "@/engine";
import { tokenize } from "@/engine/parser";
import { base, runStep, type Step } from "./helpers";

const blob = (t: string) => createHash("sha1").update(`blob ${Buffer.byteLength(t)}\0${t}`).digest("hex");
const blobs = (f: Files) => Object.fromEntries(Object.entries(f).sort().map(([p, t]) => [p, blob(t)]));
const hideHashes = (t: string) => t.replace(/\b[0-9a-f]{7,40}\b/g, "<id>");

function canon(commits: Record<string, { parents: string[]; message: string; tree: unknown }>) {
  const memo = new Map<string, string>();
  const of = (id: string): string => {
    if (!memo.has(id)) {
      const c = commits[id];
      memo.set(id, createHash("sha1").update(JSON.stringify([hideHashes(c.message.trim()), c.tree, c.parents.map(of)])).digest("hex"));
    }
    return memo.get(id)!;
  };
  return of;
}
const mapValues = (r: Record<string, string>, f: (v: string) => string) => Object.fromEntries(Object.entries(r).sort().map(([k, v]) => [k, f(v)]));

function simSnapshot(s: RepoState) {
  const wrap = (c: Record<string, Commit>) => Object.fromEntries(Object.entries(c).map(([k, v]) => [k, { ...v, tree: blobs(v.tree) }]));
  const of = canon(wrap(s.commits));
  const head = headId(s);
  const index = { ...s.index };
  for (const p of Object.keys(s.conflicts)) delete index[p];
  return {
    head: head && of(head),
    on: s.head.type === "branch" ? s.head.name : null,
    branches: mapValues(s.branches, of),
    tags: mapValues(s.tags, of),
    tracking: mapValues(s.remoteRefs, of),
    server: s.remoteName && s.remote ? mapValues(s.remote.branches, canon(wrap(s.remote.commits))) : {},
    index: blobs(index),
    conflicts: Object.keys(s.conflicts).sort(),
    work: Object.fromEntries(Object.entries(s.work).sort().map(([k, v]) => [k, hideHashes(v)])),
    stashes: s.stash.length,
  };
}

class RealGit {
  clock = 1_767_600_000;
  /** Commits never change, so each tree only has to be read once. */
  /** Only a push can change the server, so it is re-read after those steps alone. */
  server: Promise<Record<string, string>> | null = null;
  trees = new Map<string, Promise<Record<string, string>>>();
  constructor(readonly root: string, readonly dir = join(root, "work")) {}
  git(args: string[], cwd = this.dir, extra: Record<string, string> = {}): Promise<{ ok: boolean; out: string }> {
    const time = `${(this.clock += 60)} +0000`;
    const env = {
      PATH: process.env.PATH!, HOME: this.root, GIT_CONFIG_NOSYSTEM: "1", GIT_CONFIG_GLOBAL: join(this.root, "config"),
      GIT_EDITOR: "true", GIT_AUTHOR_DATE: time, GIT_COMMITTER_DATE: time, GIT_TERMINAL_PROMPT: "0", LC_ALL: "C", ...extra,
    };
    return new Promise((done) => execFile("git", args, { cwd, env: env as unknown as NodeJS.ProcessEnv }, (err, out) => done({ ok: !err, out })));
  }
  async run(step: Step): Promise<boolean> {
    if (typeof step === "string" && /^(git push|teammate)/.test(step)) this.server = null;
    if (typeof step !== "string") {
      const count = step.plan.length;
      const script = join(this.root, "plan.js");
      await writeFile(script, `const fs=require("fs"),f=process.argv[2],p=${JSON.stringify(step.plan)};let i=0;fs.writeFileSync(f,fs.readFileSync(f,"utf8").split("\\n").filter(l=>l.startsWith("pick")).map(l=>l.replace("pick",p[i++])).join("\\n")+"\\n");if(i!==${count})process.exit(1)`);
      return (await this.git(["rebase", "-i", step.onto], this.dir, { GIT_SEQUENCE_EDITOR: `"${process.execPath}" "${script}"` })).ok;
    }
    const tokens = tokenize(step);
    const words = tokens.map((t) => t.text);
    if (words[0] === "git") return (await this.git(words.slice(1).map((w) => (w === "SERVER" ? join(this.root, "server") : w)))).ok;
    if (words[0] === "echo") {
      const [value, op, file] = words.slice(1);
      await writeFile(join(this.dir, file), `${value.replaceAll("\\n", "\n")}\n`, { flag: op === ">>" ? "a" : "w" });
      return true;
    }
    if (words[0] === "rm") {
      await rm(join(this.dir, words[1]));
      return true;
    }
    if (words[0] === "teammate") {
      const opt = (f: string, d: string) => (words.includes(f) ? words[words.indexOf(f) + 1] : d);
      const mate = join(this.root, "mate");
      const branch = opt("-b", "main");
      await rm(mate, { recursive: true, force: true });
      await this.git(["clone", "-q", join(this.root, "server"), mate], this.root);
      await this.git(["checkout", "-B", branch, `origin/${branch}`], mate);
      await writeFile(join(mate, opt("-f", "")), `${opt("-t", "")}\n`, { flag: "a" });
      await this.git(["add", "."], mate);
      await this.git(["commit", "-m", opt("-m", "")], mate);
      return (await this.git(["push", "origin", branch], mate)).ok;
    }
    throw new Error(`No real equivalent for: ${step}`);
  }
  async commits(dir: string) {
    const { out } = await this.git(["log", "--all", "--reflog", "--format=%H%x00%P%x00%B%x01"], dir);
    const rows = out.replaceAll(join(this.root, "server"), "SERVER").split("\x01").map((r) => r.trim()).filter(Boolean);
    return Object.fromEntries(
      await Promise.all(
        rows.map(async (row) => {
          const [id, parents, message] = row.split("\0");
          if (!this.trees.has(id)) this.trees.set(id, this.tree(id, dir));
          return [id, { parents: parents.split(" ").filter(Boolean), message, tree: await this.trees.get(id)! }] as const;
        }),
      ),
    );
  }
  async tree(id: string, dir: string) {
    const { out } = await this.git(["ls-tree", "-r", id], dir);
    const rows = out.split("\n").filter(Boolean).map((l) => /^\S+ \S+ (\S+)\t(.+)$/.exec(l)!);
    return Object.fromEntries(rows.map((m) => [m[2], m[1]])) as Record<string, string>;
  }
  async refs(dir: string) {
    const { out } = await this.git(["for-each-ref", "--format=%(refname) %(objectname)"], dir);
    const lines = out.split("\n").filter((l) => l && !l.includes("/HEAD "));
    return (prefix: string): Record<string, string> =>
      Object.fromEntries(lines.filter((l) => l.startsWith(`${prefix}/`)).map((l) => l.slice(prefix.length + 1).split(" ")));
  }
  async readServer() {
    const dir = join(this.root, "server");
    const [commits, refs] = await Promise.all([this.commits(dir), this.refs(dir)]);
    return mapValues(refs("refs/heads"), canon(commits));
  }
  async snapshot() {
    this.server ??= this.readServer();
    const [commits, head, on, refs, server, staged, names, stashes] = await Promise.all([
      this.commits(this.dir), this.git(["rev-parse", "-q", "--verify", "HEAD"]), this.git(["symbolic-ref", "-q", "--short", "HEAD"]),
      this.refs(this.dir),
      this.server, this.git(["ls-files", "-s"]), readdir(this.dir), this.git(["stash", "list"]),
    ]);
    const of = canon(commits);
    const entries = staged.out.split("\n").filter(Boolean).map((l) => /^\S+ (\S+) (\d)\t(.+)$/.exec(l)!);
    const files = names.filter((n) => n !== ".git").sort();
    return {
      head: head.ok ? of(head.out.trim()) : null,
      on: on.ok ? on.out.trim() : null,
      branches: mapValues(refs("refs/heads"), of),
      tags: mapValues(refs("refs/tags"), of),
      tracking: mapValues(refs("refs/remotes"), of),
      server,
      index: Object.fromEntries(entries.filter((m) => m[2] === "0").map((m) => [m[3], m[1]])),
      conflicts: [...new Set(entries.filter((m) => m[2] !== "0").map((m) => m[3]))].sort(),
      work: Object.fromEntries(await Promise.all(files.map(async (n) => [n, hideHashes(await readFile(join(this.dir, n), "utf8"))]))),
      stashes: stashes.out.split("\n").filter(Boolean).length,
    };
  }
}

const c = (file: string, value: string, message = value) => [`echo "${value}" >> ${file}`, "git add .", `git commit -m "${message}"`];
const forked = [...base, "git switch -c feature", ...c("f.txt", "f1"), ...c("f.txt", "f2"), "git switch main", ...c("m.txt", "m1")];
const clash = [...base, "git switch -c feature", 'echo "theirs" > a.txt', 'git commit -am "theirs"', "git switch main", 'echo "ours" > a.txt', 'git commit -am "ours"'];
const published = [...base, "git remote add origin SERVER", "git push -u origin main"];
const mate = (value: string, file = "team.txt", branch = "main") => `teammate commit -b ${branch} -f ${file} -m "${value}" -t "${value}"`;

const scenarios: Record<string, Step[]> = {
  "add, commit, amend": [...base, 'echo "two" >> a.txt', 'echo "x" > b.txt', "git commit -m nothing-staged", "git add b.txt", 'git commit -m "b"', "git add .", "git commit --amend --no-edit", 'git commit --amend -m "renamed"', 'git commit -m "empty"'],
  "deleting files": [...base, ...c("b.txt", "b"), "rm b.txt", "git add .", 'git commit -m "gone"', "git rm a.txt", 'git commit -m "all gone"'],
  "rm --cached": [...base, "git rm --cached a.txt", 'git commit -m "untrack"'],
  "fast-forward and --no-ff": [...base, "git switch -c feature", ...c("f.txt", "f"), "git switch main", "git merge feature", "git switch -c two", ...c("g.txt", "g"), "git switch main", "git merge --no-ff two", "git branch -d two", "git merge feature"],
  "three-way merge": [...forked, "git merge feature", "git branch -d feature"],
  "merge into another branch names it": [...forked, "git switch feature", "git merge main"],
  "ff-only refuses": [...forked, "git merge --ff-only feature"],
  "unmerged branch delete": [...forked, "git branch -d feature", "git branch -D feature"],
  "merge conflict resolved": [...clash, "git merge feature", 'git commit -m "too early"', 'echo "both" > a.txt', "git add a.txt", 'git commit -m "resolved"'],
  "merge conflict continued": [...clash, "git merge feature", "git switch feature", 'echo "both" > a.txt', "git add a.txt", "git merge --continue"],
  "merge conflict aborted": [...clash, "git merge feature", "git merge --abort"],
  "taking a side": [...clash, "git merge feature", "git checkout --theirs a.txt", "git add a.txt", 'git commit -m "theirs won"'],
  "modify/delete conflict": [...base, "git switch -c feature", "git rm a.txt", 'git commit -m "del"', "git switch main", ...c("a.txt", "more"), "git merge feature", "git add a.txt", 'git commit -m "keep"'],
  "separate lines merge cleanly": ["git init", 'echo "1\\n2\\n3\\n4\\n5\\n6" > n.txt', "git add .", 'git commit -m "n"', "git switch -c feature", 'echo "one\\n2\\n3\\n4\\n5\\n6" > n.txt', 'git commit -am "top"', "git switch main", 'echo "1\\n2\\n3\\n4\\n5\\nsix" > n.txt', 'git commit -am "bottom"', "git merge feature"],
  "partial conflict": ["git init", 'echo "1\\n2\\n3\\n4\\n5\\n6" > n.txt', "git add .", 'git commit -m "n"', "git switch -c feature", 'echo "one\\n2\\n3\\n4\\n5\\nSIX" > n.txt', 'git commit -am "f"', "git switch main", 'echo "1\\n2\\n3\\n4\\n5\\nsix" > n.txt', 'git commit -am "m"', "git merge feature"],
  rebase: [...forked, "git switch feature", "git rebase main", "git switch main", "git merge feature"],
  "rebase when already on top": [...base, "git switch -c feature", ...c("f.txt", "f"), "git rebase main", "git switch main", "git rebase feature"],
  "rebase conflict continued": [...clash, "git switch feature", ...c("z.txt", "z"), "git rebase main", "git rebase --continue", 'echo "both" > a.txt', "git add .", "git rebase --continue"],
  "rebase conflict skipped": [...clash, "git switch feature", ...c("z.txt", "z"), "git rebase main", "git rebase --skip"],
  "rebase conflict aborted": [...clash, "git switch feature", "git rebase main", "git rebase --abort"],
  "rebase --onto": [...forked, "git switch feature", "git switch -c topic", ...c("t.txt", "t"), "git rebase --onto main feature"],
  "rebase keeps commits that started empty": [...forked, "git switch feature", 'git commit --allow-empty -m "nothing"', "git rebase main"],
  "rebase refuses dirty files": [...forked, "git switch feature", 'echo "dirt" >> f.txt', "git rebase main"],
  "interactive squash and drop": [...base, ...c("b.txt", "b"), ...c("c.txt", "c"), ...c("d.txt", "d"), ...c("e.txt", "e"), { onto: "HEAD~4", plan: ["pick", "squash", "drop", "pick"] }],
  "cherry-pick": [...forked, "git cherry-pick feature~1", "git cherry-pick feature"],
  "cherry-pick range": [...forked, "git cherry-pick main..feature"],
  "cherry-pick conflict": [...clash, "git cherry-pick feature", 'echo "both" > a.txt', "git add .", "git cherry-pick --continue"],
  "rebase skips picked commits": [...forked, "git cherry-pick feature~1", "git switch feature", "git rebase main"],
  revert: [...base, ...c("a.txt", "two"), ...c("b.txt", "b"), "git revert --no-edit HEAD~1", "git revert --no-edit HEAD"],
  "revert conflict": [...base, ...c("a.txt", "two"), ...c("a.txt", "three"), "git revert --no-edit HEAD~1", "git revert --abort"],
  "revert a merge": [...forked, "git merge feature", "git revert --no-edit HEAD", "git revert --no-edit -m 1 HEAD"],
  "reset modes": [...base, ...c("b.txt", "b"), ...c("c.txt", "c"), "git reset --soft HEAD~1", 'git commit -m "again"', "git reset HEAD~1", "git add .", 'git commit -m "third"', "git reset --hard HEAD~2", "git reset --hard HEAD@{1}"],
  "reset one file": [...base, 'echo "x" >> a.txt', "git add a.txt", "git reset a.txt", "git add .", "git restore --staged a.txt", "git restore a.txt"],
  "reset --hard keeps untracked": [...base, 'echo "u" > u.txt', 'echo "x" >> a.txt', "git reset --hard"],
  "restore from an older commit": [...base, ...c("a.txt", "two"), "git restore --source HEAD~1 a.txt", "git checkout HEAD -- a.txt", "git restore --source=HEAD~1 --staged --worktree a.txt"],
  "switching with local edits": [...forked, 'echo "wip" >> a.txt', "git switch feature", "git switch main", 'echo "wip" >> m.txt', "git switch feature"],
  "untracked file in the way": [...forked, 'echo "mine" > f.txt', "git switch feature"],
  "detached HEAD": [...base, ...c("b.txt", "b"), "git checkout HEAD~1", ...c("d.txt", "d"), "git switch -c kept", "git switch -", "git switch main", "git switch HEAD~1", "git switch --detach HEAD~1", "git switch -"],
  "branch moves": [...base, ...c("b.txt", "b"), "git branch old HEAD~1", "git branch -f old main", "git branch -m old new", "git branch -f main HEAD~1", "git branch -m trunk", "git branch new"],
  tags: [...base, "git tag v1", ...c("b.txt", "b"), "git tag v0 HEAD~1", "git tag v1", "git checkout v1", "git tag -d v1"],
  stash: [...forked, 'echo "wip" >> a.txt', "git stash", "git switch feature", "git stash pop", "git stash", "git stash apply", "git stash drop"],
  "stash new and untracked": [...base, 'echo "n" > n.txt', "git stash", "git add n.txt", "git stash", "git stash pop", "git reset", "git stash -u", "git stash pop"],
  "stash conflict": [...base, 'echo "wip" > a.txt', "git stash", 'echo "other" > a.txt', 'git commit -am "other"', "git stash pop"],
  push: [...base, "git remote add origin SERVER", "git push", "git push -u origin main", ...c("b.txt", "b"), "git push", "git switch -c topic", ...c("t.txt", "t"), "git push", "git push -u origin topic", "git push origin --delete topic"],
  "fetch then merge": [...published, mate("t1"), mate("t2"), "git fetch", "git merge origin/main", mate("t3"), "git pull"],
  "rejected push, pull with merge": [...published, mate("t1"), ...c("b.txt", "b"), "git push", "git pull", "git pull --no-rebase", "git push"],
  "pull --rebase": [...published, mate("t1"), ...c("b.txt", "b"), "git pull --rebase", "git push"],
  "pull conflict": [...published, mate("t1", "a.txt"), ...c("a.txt", "mine"), "git pull --rebase", 'echo "both" > a.txt', "git add .", "git rebase --continue", "git push"],
  "force push": [...published, ...c("b.txt", "b"), "git push", 'git commit --amend -m "b2"', "git push", "git push --force-with-lease", mate("t1"), 'git commit --amend -m "b3"', "git push --force-with-lease", "git push --force"],
  "remote branches": [...published, "git push origin main:plan", mate("p1", "plan.txt", "plan"), "git fetch", "git switch plan", ...c("plan.txt", "p2"), "git push"],
};

describe("matches real git after every step", () => {
  it.concurrent.each(Object.entries(scenarios))("%s", async (_, steps) => {
    const root = await mkdtemp(join(tmpdir(), "git-help-parity-"));
    try {
      const real = new RealGit(root);
      await writeFile(join(root, "config"), "[user]\n\tname = You\n\temail = you@example.com\n[init]\n\tdefaultBranch = main\n[advice]\n\tdetachedHead = false\n");
      await real.git(["init", "-q", "--bare", join(root, "server")], root);
      await real.git(["init", "-q", real.dir], root);
      let sim = emptyRepo();
      for (const step of steps) {
        const ok = await real.run(step);
        const r = runStep(sim, step);
        sim = r.state;
        const label = `after ${JSON.stringify(step)}`;
        expect(r.status === "ok", `${label}: ${r.output.map((l) => l.text).join("\n")}`).toBe(ok);
        expect(simSnapshot(sim), label).toEqual(await real.snapshot());
      }
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });
});
