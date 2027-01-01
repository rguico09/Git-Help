import { emptyRepo, execute, runInteractiveRebase, type RepoState, type Result, type TodoAction } from "@/engine";

/**
 * A typed command, or an interactive rebase with the action chosen for each commit, oldest first.
 * `messages` holds new messages for reworded commits, and `order` the new order. Both use positions in the original list.
 */
export type Step = string | { onto: string; plan: TodoAction[]; messages?: Record<number, string>; order?: number[] };

export function runStep(state: RepoState, step: Step): Result {
  if (typeof step === "string") return execute(state, step);
  const opened = execute(state, `git rebase -i ${step.onto}`);
  if (opened.ui?.type !== "rebase") return opened;
  const todo = opened.ui.todo.map((t, i) => ({ ...t, action: step.plan[i] ?? t.action, message: step.messages?.[i] }));
  return runInteractiveRebase(state, opened.ui.onto, step.order ? step.order.map((i) => todo[i]) : todo);
}

/** Runs steps that are all expected to work, and returns the final state. */
export function playFrom(state: RepoState, ...steps: Step[]): RepoState {
  for (const step of steps) {
    const r = runStep(state, step);
    if (r.status === "error") throw new Error(`${JSON.stringify(step)}: ${r.output.map((l) => l.text).join("\n")}`);
    state = r.state;
  }
  return state;
}
export const play = (...steps: Step[]): RepoState => playFrom(emptyRepo(), ...steps);
