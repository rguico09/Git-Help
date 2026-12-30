import { describe, expect, it, vi } from "vitest";
import { complete, emptyRepo, execute, saveFile, type RepoState } from "@/engine";
import { textGraph } from "@/engine/commands/inspecting";
import { reference } from "@/engine/help";
import { base, play, playFrom, runStep, text } from "./helpers";

const out = (s: RepoState, cmd: string) => text(execute(s, cmd));

describe("safety", () => {
  const hostile = [
    "rm -rf /", "rm -rf ~", "rm ../secret", "rm /etc/passwd", "cat /etc/passwd", "echo $(whoami)", "echo `id`", "git status; ls", "git status && rm a.txt",
    "ls | sh", "curl http://example.com", "sudo ls", "node -e 1", "echo x > ../../out.txt", "echo x > /etc/hosts", "echo x > __proto__", "touch a/__proto__/b",
    "git branch __proto__", "git tag __proto__", "git branch ../x", "constructor", "git constructor", "git __proto__", "git switch constructor", "git show toString",
    "git clone --upload-pack=evil x", "git -c core.pager=evil log", "git commit -m", 'echo "open', "x".repeat(100_000), `git add ${"*".repeat(1500)}b`, "git reset --hard HEAD~99999999999",
  ];
  it.each(hostile)("%.40s changes nothing", (cmd) => {
    const s = play(...base);
    const before = JSON.stringify(s);
    const r = execute(s, cmd);
    expect(r.status).toBe("error");
    expect(r.state).toBe(s);
    expect(JSON.stringify(s)).toBe(before);
    expect(({} as Record<string, unknown>).x).toBeUndefined();
  });
  it("treats markup as plain text and never uses the network", () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch");
    const s = play(...base, 'echo "<script>alert(1)</script>" > x.html', "git add .", 'git commit -m "<img src=x onerror=alert(1)>"');
    expect(out(s, "cat x.html")).toBe("<script>alert(1)</script>");
    playFrom(emptyRepo(), "git clone https://example.com/a.git", "teammate commit", "git pull");
    expect(fetchSpy).not.toHaveBeenCalled();
  });
  it("answers random input without crashing, and never mutates its input", () => {
    const words = ["git", "commit", "-m", "x", "HEAD", "~", "^2", "@{0}", "--", ".", "a.txt", "main", "f", "rebase", "merge", "reset", "--hard", "stash", "pop", "checkout", "-b", "switch", "-", "branch", "-D", "tag", "log", "--graph", "--all", "diff", "push", "origin", "fetch", "pull", "clone", "u", "teammate", "restore", "--staged", "revert", "cherry-pick", "--continue", "--abort", "-i", "echo", ">", ">>", "add", "''", "HEAD~1", "main..f", "--rebase", "-u"];
    let seed = 7;
    const rand = (n: number) => (seed = (seed * 48271) % 2147483647) % n;
    let s = play(...base);
    for (let i = 0; i < 6000; i++) {
      const cmd = `${rand(6) ? "git " : ""}${Array.from({ length: 1 + rand(4) }, () => words[rand(words.length)]).join(" ")}`;
      const before = JSON.stringify(s);
      const r = execute(s, cmd);
      expect(JSON.stringify(s), cmd).toBe(before);
      s = i % 300 === 299 ? play(...base) : r.state;
    }
  });
});

describe("messages", () => {
  it("explains how to start", () => {
    expect(out(emptyRepo(), "git status")).toContain('Create one with "git init"');
    expect(out(emptyRepo(), "status")).toContain("git status");
    expect(out(emptyRepo(), "git comit")).toContain('"git commit"');
    expect(out(emptyRepo(), "gti init")).toContain('"git"');
  });
  it("names unsupported options instead of ignoring them", () => {
    expect(out(play(...base), "git add -p")).toContain("-p isn't available");
    expect(out(play(...base), "git log --author=me")).toContain("--author isn't available");
  });
  it("reports status", () => {
    const s = play(...base, 'echo "x" >> a.txt', 'echo "n" > n.txt', 'echo "s" > s.txt', "git add s.txt");
    const t = out(s, "git status");
    expect(t).toContain("On branch main");
    expect(t).toMatch(/to be committed:[^]*new file: {3}s\.txt[^]*not staged[^]*modified: {3}a\.txt[^]*Untracked files:[^]*n\.txt/);
    expect(out(s, "git status -s")).toBe(" M a.txt\n?? n.txt".replace(" M a.txt", " M a.txt\nA  s.txt"));
    expect(out(play(...base), "git status")).toContain("nothing to commit, working tree clean");
  });
  it("writes unified diffs", () => {
    const s = play(...base, 'echo "two" >> a.txt');
    expect(out(s, "git diff")).toBe("diff --git a/a.txt b/a.txt\n--- a/a.txt\n+++ b/a.txt\n@@ -1 +1,2 @@\n one\n+two");
    expect(out(s, "git diff --staged")).toBe("(no differences)");
    expect(out(playFrom(s, "git add ."), "git diff --staged --stat")).toContain("1 file changed, 1 insertion(+)");
  });
  it("tracks ahead and behind", () => {
    const s = play("git clone https://example.com/demo.git", "teammate commit", "git fetch");
    expect(out(s, "git status")).toContain("behind 'origin/main' by 1 commit");
    const both = playFrom(s, 'echo "x" > x.txt', "git add .", 'git commit -m "x"');
    expect(out(both, "git status")).toContain("have 1 and 1 different commits");
    expect(out(both, "git branch -vv")).toContain("[origin/main: ahead 1, behind 1]");
  });
  it("draws a text graph", () => {
    const c = (id: string, seq: number, ...parents: string[]) => ({ id, seq, parents, message: id, tree: {}, author: "" });
    const rows = textGraph([c("m", 4, "b", "f"), c("f", 3, "a"), c("b", 2, "a"), c("a", 1)]);
    expect(rows.flatMap((r) => [r.prefix, ...r.after])).toEqual(["* ", "|\\", "| * ", "* | ", "|/", "* "]);
  });
  it("every reference example is a command the simulator knows", () => {
    const s = play(
      "git clone https://example.com/demo.git", 'echo "n" > notes.txt', 'echo "o" > old.txt', "git add .", 'git commit -m "n"', "git switch -c feature",
      'echo "1" > 1.txt', "git add .", 'git commit -m "1"', 'echo "2" > 2.txt', "git add .", 'git commit -m "2"', "git switch main",
    );
    for (const g of reference) for (const c of g.commands) for (const [cmd] of c.examples) expect(out(s, cmd), cmd).not.toMatch(/isn't available|command not found|usage:/);
  });
});

describe("page integration", () => {
  it("saves edited files with a trailing newline", () => {
    expect(saveFile(play(...base), "a.txt", "changed").state.work["a.txt"]).toBe("changed\n");
  });
  it("rewords during an interactive rebase", () => {
    const s = play(...base, 'echo "b" > b.txt', "git add .", 'git commit -m "b"');
    const opened = execute(s, "git rebase -i HEAD~1");
    expect(opened.state).toBe(s);
    expect(opened.ui).toMatchObject({ type: "rebase", todo: [{ action: "pick" }] });
  });
  it("refuses to squash the first commit", () => {
    const s = play(...base, 'echo "b" > b.txt', "git add .", 'git commit -m "b"');
    expect(runStep(s, { onto: "HEAD~1", plan: ["squash"] }).status).toBe("error");
  });
  it("completes commands, branches and files", () => {
    const s = play(...base, "git branch feature/login");
    expect(complete(s, "git sta").options).toEqual(["stash", "status"]);
    expect(complete(s, "git swi").input).toBe("git switch ");
    expect(complete(s, "git switch fe").input).toBe("git switch feature/login ");
    expect(complete(s, "git add a").input).toBe("git add a.txt ");
  });
});
