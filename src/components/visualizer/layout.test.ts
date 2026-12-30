import { describe, expect, it } from "vitest";
import { play } from "@/curriculum/run";
import { levels } from "@/curriculum";
import { levelGoal } from "@/curriculum/compare";
import { emptyRepo } from "@/engine";
import { layoutGraph, localGraph, remoteGraph } from "./layout";

const c = (f: string) => [`echo "${f}" >> ${f}`, "git add .", `git commit -m "${f}"`];

describe("layoutGraph", () => {
  it("handles an empty repository", () => expect(layoutGraph(localGraph(emptyRepo())).nodes).toEqual([]));

  it("puts main on the top line and a side branch below", () => {
    const g = layoutGraph(localGraph(play("git init", ...c("a"), "git switch -c side", ...c("b"), "git switch main", ...c("c"), "git merge side")));
    const y = Object.fromEntries(g.nodes.map((n) => [n.commit.message, n.y]));
    expect(y.c).toBe(y.a);
    expect(y.b).toBeGreaterThan(y.a);
    expect(g.edges).toHaveLength(4);
  });

  it("gives branches on one map different colours", () => {
    const g = layoutGraph(localGraph(play("git init", ...c("a"), "git branch dessert", "git branch drinks", "git branch b3", "git branch b4", "git branch b5")));
    const colors = g.nodes[0].signs.filter((s) => s.kind === "branch").map((s) => s.color);
    expect(new Set(colors).size).toBe(6);
  });

  it("marks replaced commits as lost instead of removing them", () => {
    const g = layoutGraph(localGraph(play("git init", ...c("a"), 'git commit --amend -m "z"')));
    expect(g.nodes.map((n) => [n.commit.message, n.lost])).toEqual([["a", true], ["z", false]]);
  });

  it.each(levels.map((l) => [l.id, l] as const))("never overlaps two commits: %s", (_, level) => {
    const s = levelGoal(level);
    for (const input of [localGraph(s), ...(s.remote ? [remoteGraph(s.remote)] : [])]) {
      const g = layoutGraph(input);
      expect(new Set(g.nodes.map((n) => `${n.x},${n.y}`)).size).toBe(g.nodes.length);
      for (const e of g.edges) expect(e.d).not.toContain("NaN");
    }
  });
});
