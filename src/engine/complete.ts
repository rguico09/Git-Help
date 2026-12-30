import { gitCommands, helperCommands } from "./execute";
import type { RepoState } from "./types";

const FILE_COMMANDS = new Set(["add", "restore", "rm", "diff"]);
const NO_ARGUMENT = new Set(["init", "clone", "commit", "status"]);

/** Tab completion. Returns the completed input and, when ambiguous, the options. */
export function complete(state: RepoState, input: string): { input: string; options: string[] } {
  const at = input.lastIndexOf(" ") + 1;
  const word = input.slice(at);
  const before = input.slice(0, at).trim().split(/\s+/).filter(Boolean);
  let pool: string[];
  if (!before.length) pool = ["git", ...helperCommands];
  else if (before[0] === "git" && before.length === 1) pool = gitCommands;
  else {
    const files = [...new Set([...Object.keys(state.work), ...Object.keys(state.index)])];
    const refs = [...Object.keys(state.branches), ...Object.keys(state.tags), ...Object.keys(state.remoteRefs)];
    if (before[0] !== "git") pool = ["help", "clear", "undo"].includes(before[0]) ? [] : files;
    else if (FILE_COMMANDS.has(before[1])) pool = before[1] === "diff" ? [...files, ...refs] : files;
    else if (NO_ARGUMENT.has(before[1])) pool = [];
    else if (["push", "pull", "fetch"].includes(before[1])) pool = [...(state.remoteName ? [state.remoteName] : []), ...Object.keys(state.branches)];
    else pool = before[1] === "checkout" ? [...refs, ...files] : refs;
  }
  const options = [...new Set(pool)].filter((p) => p.startsWith(word)).sort();
  if (!options.length) return { input, options: [] };
  if (options.length === 1) return { input: `${input.slice(0, at)}${options[0]} `, options: [] };
  let shared = options[0];
  for (const o of options) while (!o.startsWith(shared)) shared = shared.slice(0, -1);
  return { input: input.slice(0, at) + shared, options };
}
