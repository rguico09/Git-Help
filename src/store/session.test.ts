import { describe, expect, it } from "vitest";
import { findLevel } from "@/curriculum";
import { createSession } from "./session";

describe("session", () => {
  it("solves a level, and undo and reset go back", () => {
    const store = createSession(findLevel("staging")!);
    const s = () => store.getState();
    s().run("git add .");
    expect(s().solved).toBe(false);
    s().run("undo");
    expect(s().repo).toBe(s().start);
    s().run("git add soup.txt");
    expect(s().solved).toBe(true);
    s().run("reset");
    expect(s().repo).toBe(s().start);
    expect(s().solved).toBe(false);
  });
  it("opens the editor and the rebase plan", () => {
    const store = createSession(findLevel("interactive-rebase")!);
    const s = () => store.getState();
    s().run("edit cake.txt");
    expect(s().editing).toBe("cake.txt");
    s().run("git rebase -i HEAD~3");
    expect(s().plan!.todo).toHaveLength(3);
    const actions = ["squash", "squash", "drop"] as const;
    s().startRebase(s().plan!.onto, s().plan!.todo.map((t, i) => ({ ...t, action: actions[i] })));
    expect(s().plan).not.toBeNull();
    s().startRebase(s().plan!.onto, s().plan!.todo.map((t, i) => ({ ...t, action: i ? actions[i] : "pick" })));
    expect(s().solved).toBe(true);
  });
  it("reveals hints one at a time", () => {
    const store = createSession(findLevel("first-commit")!);
    for (let i = 1; i <= 5; i++) {
      store.getState().run("hint");
      expect(store.getState().hints).toBe(Math.min(i, 3));
    }
  });
});
