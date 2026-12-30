import { createStore } from "zustand/vanilla";
import { checkLevel, isSolved, levelGoal, levelStart, type Check } from "@/curriculum/compare";
import { play } from "@/curriculum/run";
import type { Level } from "@/curriculum/types";
import {
  currentBranch, emptyRepo, execute, headId, runInteractiveRebase, saveFile, type Line, type RepoState, type Result, type TodoItem,
} from "@/engine";

export interface Entry {
  key: number;
  prompt: string;
  input: string;
  output: Line[];
  status: Result["status"];
  explanation: string;
}

export interface Session {
  repo: RepoState;
  start: RepoState;
  goal: RepoState | null;
  level: Level | null;
  checks: Check[];
  solved: boolean;
  past: RepoState[];
  entries: Entry[];
  /** Everything typed, for the up and down arrows. */
  typed: string[];
  /** Commands that worked, for levels that ask you to try something read-only. */
  succeeded: string[];
  last: { key: number; events: Result["events"]; explanation: string; status: Result["status"] };
  hints: number;
  editing: string | null;
  plan: { onto: string; todo: TodoItem[] } | null;
  run: (input: string) => void;
  save: (path: string, text: string) => void;
  startRebase: (onto: string, todo: TodoItem[]) => void;
  closeDialogs: () => void;
  openEditor: (path: string) => void;
  undo: () => void;
  reset: () => void;
  load: (repo: RepoState) => void;
  showHint: () => void;
}

export const prompt = (s: RepoState) => (s.initialized ? (currentBranch(s) ?? `(${headId(s)})`) : "");

const commit = (file: string, text: string, message: string) => [`echo "${text}" >> ${file}`, "git add .", `git commit -m "${message}"`];
export const starters = {
  sample: {
    label: "Sample project",
    make: () =>
      play(
        "git init", ...commit("soup.txt", "Tomatoes", "Add soup"), ...commit("bread.txt", "Flour", "Add bread"),
        "git switch -c dessert", ...commit("cake.txt", "Sugar", "Add cake"), "git switch main", ...commit("salad.txt", "Lettuce", "Add salad"),
      ),
  },
  remote: { label: "Project with a remote", make: () => play("git clone https://example.com/cookbook.git", 'teammate commit -f curry.txt -m "Add curry" -t "Rice"') },
  empty: { label: "Empty folder", make: emptyRepo },
};
export type Starter = keyof typeof starters;

export function createSession(level: Level | null, first: RepoState = level ? levelStart(level) : starters.sample.make()) {
  const goal = level ? levelGoal(level) : null;
  const check = (repo: RepoState, start: RepoState, commands: string[]) => (level && goal ? checkLevel(level, start, goal, repo, commands) : []);
  const fresh = (repo: RepoState) => ({
    repo,
    start: repo,
    checks: check(repo, repo, []),
    solved: false,
    past: [] as RepoState[],
    succeeded: [] as string[],
    editing: null,
    plan: null,
  });
  let key = 0;

  return createStore<Session>((set, get) => {
    /** Applies a result: records it in the terminal and rechecks the goal. */
    const apply = (input: string, r: Result, counts = true) => {
      const s = get();
      const succeeded = r.status === "error" || !counts ? s.succeeded : [...s.succeeded, input];
      const checks = check(r.state, s.start, succeeded);
      const solved = s.solved || isSolved(checks);
      key++;
      set({
        repo: r.state,
        past: r.state === s.repo ? s.past : [...s.past.slice(-99), s.repo],
        entries: [...s.entries.slice(-199), { key, prompt: prompt(s.repo), input, output: r.output, status: r.status, explanation: r.explanation }],
        succeeded,
        checks,
        solved,
        last: { key, events: r.events, explanation: r.explanation, status: r.status },
        editing: null,
        plan: null,
      });
    };
    const note = (input: string, text: string, status: Result["status"] = "ok") =>
      apply(input, { state: get().repo, output: [{ text, tone: status === "error" ? "error" : "muted" }], events: [], explanation: text, status }, false);

    return {
      ...fresh(first),
      goal,
      level,
      entries: [],
      typed: [],
      hints: 0,
      last: { key: 0, events: [], explanation: "", status: "ok" },

      run: (raw) => {
        const input = raw.trim();
        if (!input) return;
        const s = get();
        set({ typed: s.typed[s.typed.length - 1] === input ? s.typed : [...s.typed.slice(-199), input] });
        const r = execute(s.repo, input);
        const { ui } = r;
        if (!ui) return apply(input, r);
        if (ui.type === "clear") return set({ entries: [] });
        if (ui.type === "undo") return s.undo();
        if (ui.type === "reset") return s.reset();
        if (ui.type === "hint") return s.showHint();
        // The page listens for this one, because it has to navigate.
        if (ui.type === "levels") return note(input, "Opening the level map.");
        apply(input, r, false);
        if (ui.type === "edit") set({ editing: ui.path });
        else if (ui.type === "rebase") set({ plan: { onto: ui.onto, todo: ui.todo } });
      },
      save: (path, text) => apply(`edit ${path}`, saveFile(get().repo, path, text)),
      startRebase: (onto, todo) => {
        const r = runInteractiveRebase(get().repo, onto, todo);
        // Keep the plan open when it can't run, so the choices aren't lost.
        const { plan } = get();
        apply("git rebase -i", r);
        if (r.status === "error") set({ plan: plan && { ...plan, todo } });
      },
      closeDialogs: () => set({ editing: null, plan: null }),
      openEditor: (path) => set({ editing: path }),
      undo: () => {
        const { past } = get();
        if (!past.length) return note("undo", "There is nothing to undo.", "error");
        const previous = past[past.length - 1];
        apply("undo", { state: previous, output: [], events: [], explanation: "The last change was taken back.", status: "ok" }, false);
        set({ past: past.slice(0, -1) });
      },
      reset: () => {
        set(fresh(get().start));
        note("reset", level ? "Back to the start of the level." : "Back to the start.");
      },
      load: (repo) => {
        set({ ...fresh(repo), entries: [], last: { key: ++key, events: [], explanation: "", status: "ok" } });
      },
      showHint: () => {
        if (!level) return note("hint", 'Hints are for levels. Type "help" to see what you can do here.', "error");
        const n = Math.min(get().hints + 1, level.hints.length);
        set({ hints: n });
        note("hint", level.hints[n - 1].replaceAll("`", ""));
      },
    };
  });
}
export type SessionStore = ReturnType<typeof createSession>;
