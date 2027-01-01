import { describe, expect, it } from "vitest";
import { emptyRepo, execute } from "@/engine";
import { checkLevel, isSolved, levelGoal, levelStart } from "./compare";
import { chapters, levels, findLevel } from "./index";
import { playFrom, runStep, type Step } from "./run";

const typed = (steps: Step[]) => steps.map((s) => (typeof s === "string" ? s : `git rebase -i ${s.onto}`));
function attempt(id: string, ...steps: Step[]) {
  const level = findLevel(id)!;
  const start = levelStart(level);
  return checkLevel(level, start, levelGoal(level), playFrom(start, ...steps), typed(steps));
}

describe("every level", () => {
  it("there are 49, with unique ids", () => {
    expect(levels).toHaveLength(49);
    expect(new Set(levels.map((l) => l.id)).size).toBe(49);
  });
  it.each(levels.map((l) => [l.id, l] as const))("%s", (_, level) => {
    const start = levelStart(level);
    const goal = levelGoal(level);
    expect(isSolved(checkLevel(level, start, goal, start, [])), "must not start solved").toBe(false);
    // Every step before the last must leave it unsolved, so nobody finishes halfway.
    let state = start;
    level.solution.forEach((step, i) => {
      const r = runStep(state, step);
      expect(r.status, JSON.stringify(step)).not.toBe("error");
      state = r.state;
      const checks = checkLevel(level, start, goal, state, typed(level.solution.slice(0, i + 1)));
      expect(isSolved(checks), `${JSON.stringify(step)} ${JSON.stringify(checks.filter((c) => !c.done))}`).toBe(i === level.solution.length - 1);
    });
  });
  it.each(levels.map((l) => [l.id, l] as const))("%s: commands in the text are valid", (_, level) => {
    const prose = [...level.intro, ...level.hints, ...level.task, level.takeaway].join("\n");
    for (const [, cmd] of prose.matchAll(/`((?:git|echo|edit) [^`]+)`/g)) {
      const out = execute({ ...emptyRepo(), ...levelGoal(level) }, cmd).output.map((l) => l.text).join("\n");
      expect(out, cmd).not.toMatch(/isn't available|command not found/);
      // A bare "git revert" in prose names the command, so only fuller examples must parse.
      if (cmd.split(" ").length > 2) expect(out, cmd).not.toMatch(/usage:/);
    }
  });
});

describe("challenges", () => {
  it("end every chapter", () => {
    for (const c of chapters) expect(c.levels.map((l) => !!l.challenge), c.id).toEqual(c.levels.map((_, i) => i === c.levels.length - 1));
  });
  it("name commands only in the hints", () => {
    for (const l of levels.filter((l) => l.challenge)) expect([l.title, l.summary, ...l.intro, ...l.task].join("\n"), l.id).not.toMatch(/`git /);
  });
});

describe("other ways to solve a level", () => {
  it("accepts different names, contents and commands", () => {
    expect(isSolved(attempt("first-commit", 'git commit -m "my words"', 'echo "Rye" > bread.txt', "git add .", 'git commit -m "bread!"'))).toBe(true);
    expect(isSolved(attempt("fast-forward", "git checkout main", "git rebase dessert"))).toBe(true);
    expect(isSolved(attempt("reflog", "git reflog", "git merge HEAD@{1}"))).toBe(true);
    expect(isSolved(attempt("merge-conflict", "git merge party", "git checkout --ours soup.txt", 'echo "Serves 9" > soup.txt', "git add .", "git merge --continue"))).toBe(true);
    expect(isSolved(attempt("interactive-rebase", "git reset --soft HEAD~3", "git restore --staged debug.txt", 'git commit -m "Add cake"', "rm debug.txt"))).toBe(true);
    expect(isSolved(attempt("restore-old-version", "git checkout HEAD~2 soup.txt", 'git commit -m "Soup again"'))).toBe(true);
    expect(isSolved(attempt("rebase-onto", "git switch main", "git branch -f dessert main", "git switch dessert", "git cherry-pick HEAD@{2}~1 HEAD@{2}"))).toBe(true);
    expect(isSolved(attempt("several-stashes", "git stash list", "git stash drop", "git stash pop"))).toBe(true);
    expect(isSolved(attempt("challenge-undoing", "git restore bread.txt", "git merge HEAD@{1}", "git revert HEAD~2"))).toBe(true);
    expect(isSolved(attempt("challenge-rewriting", "git reset --soft HEAD~3", "git restore --staged debug.txt", 'git commit -m "Add cake"', "rm debug.txt", "git rebase main", "git switch main", "git merge dessert"))).toBe(true);
    expect(isSolved(attempt("challenge-remotes", "git pull --rebase", "git switch -c tea", "git push -u origin tea", "git branch -f main origin/main"))).toBe(true);
    expect(isSolved(attempt("hotfix", "git checkout v1.0", "git switch -c hotfix", 'echo "Fix" > soup.txt', 'git commit -am "Fix"', "git tag v1.1"))).toBe(true);
  });
  it("rejects wrong results and says why", () => {
    const merged = attempt("rebase", "git merge main", "git switch main", "git merge dessert");
    expect(isSolved(merged)).toBe(false);
    expect(isSolved(attempt("no-ff", "git merge dessert"))).toBe(false);
    expect(isSolved(attempt("several-stashes", "git stash list", "git stash pop", "git stash drop"))).toBe(false);
    expect(isSolved(attempt("reword-and-reorder", { onto: "HEAD~3", plan: ["pick", "reword", "pick"], messages: { 1: "Add cake" } }))).toBe(false);
    expect(isSolved(attempt("challenge-basics", "git add .", 'git commit --amend -m "Add soup recipe"'))).toBe(false);
    expect(isSolved(attempt("rebase-onto", "git rebase main"))).toBe(false);
    expect(isSolved(attempt("untrack", "git rm notes.txt", 'git commit -m "Remove notes"'))).toBe(false);
    expect(isSolved(attempt("find-the-change", "git show HEAD~1", "git tag bug HEAD~1"))).toBe(false);
    const early = attempt("staging", "git add .");
    expect(early.some((c) => !c.done)).toBe(true);
    const moved = attempt("cherry-pick", "git merge experiments");
    expect(moved).toContainEqual({ label: "Branch `main` has the right history", done: false });
  });
});
