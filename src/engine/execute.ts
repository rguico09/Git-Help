import * as basics from "./commands/basics";
import * as branching from "./commands/branching";
import * as inspecting from "./commands/inspecting";
import * as remotes from "./commands/remotes";
import * as sequencer from "./commands/sequencer";
import * as undoing from "./commands/undoing";
import { helpText } from "./help";
import { suggest, tokenize, type Token } from "./parser";
import { Ctx } from "./repo";
import { GitError, type RepoState, type Result, type TodoItem } from "./types";

type Handler = (ctx: Ctx, words: string[]) => void;

/** The complete list of git commands that can run. Anything else is refused. */
const GIT = new Map<string, Handler>([
  ["init", basics.init], ["add", basics.add], ["rm", basics.rm], ["commit", basics.commit], ["status", basics.status],
  ["log", inspecting.log], ["show", inspecting.show], ["diff", inspecting.diff], ["reflog", inspecting.reflog],
  ["branch", branching.branch], ["switch", branching.switchTo], ["checkout", branching.checkout], ["tag", branching.tag],
  ["merge", sequencer.merge], ["rebase", sequencer.rebase], ["cherry-pick", sequencer.cherryPick], ["revert", sequencer.revert],
  ["reset", undoing.reset], ["restore", undoing.restore], ["stash", undoing.stash],
  ["remote", remotes.remote], ["clone", remotes.clone], ["fetch", remotes.fetch], ["pull", remotes.pull], ["push", remotes.push],
]);

const page = (type: "clear" | "undo" | "reset" | "hint" | "levels"): Handler => (ctx, words) => {
  if (words.length) throw new GitError(`${type} takes no options here.`, type === "reset" ? 'Did you mean "git reset"? Plain "reset" restarts the practice repository.' : undefined);
  ctx.ui = { type };
};

const HELPERS = new Map<string, Handler>([
  ["ls", basics.ls], ["cat", basics.cat], ["touch", basics.touch], ["rm", basics.removeFile], ["edit", basics.edit],
  ["teammate", remotes.teammate],
  ["help", (ctx) => { ctx.print(helpText()); ctx.explain("Every command here is simulated. Nothing runs on your computer."); }],
  ["clear", page("clear")], ["undo", page("undo")], ["reset", page("reset")], ["hint", page("hint")], ["levels", page("levels")],
]);

export const gitCommands = [...GIT.keys()];
export const helperCommands = [...HELPERS.keys(), "echo"];

function dispatch(ctx: Ctx, tokens: Token[]) {
  const [first, ...rest] = tokens;
  if (!first) return;
  if (first.text === "echo") return basics.echo(ctx, rest);
  if (tokens.some((t) => t.redirect)) throw new GitError("Saving output with > only works with echo here.", 'For example: echo "hello" > notes.txt');
  const words = rest.map((t) => t.text);

  if (first.text !== "git") {
    const helper = HELPERS.get(first.text);
    if (helper) return helper(ctx, words);
    if (GIT.has(first.text)) throw new GitError(`${first.text}: command not found`, `Git commands start with "git": git ${ctx.input}`);
    const near = suggest(first.text, ["git", ...helperCommands]);
    throw new GitError(`${first.text}: command not found`, near ? `Did you mean "${near}"?` : 'Only git and a few helper commands work here. Type "help" to see them.');
  }

  const [name, ...args] = words;
  if (!name || name === "help" || name === "--help") {
    ctx.print(helpText());
    ctx.explain("These are the git commands you can practise here.");
    return;
  }
  if (name === "--version" || name === "version") {
    ctx.print("git version 2.50 (simulated)");
    return;
  }
  const handler = GIT.get(name);
  if (!handler) {
    const near = suggest(name, gitCommands);
    throw new GitError(`git: '${name}' isn't available in this practice terminal.`, near ? `Did you mean "git ${near}"?` : 'Type "help" to see the commands you can use.');
  }
  if (!ctx.s.initialized && name !== "init" && name !== "clone")
    throw new GitError("fatal: not a git repository (or any of the parent directories): .git", 'Create one with "git init".');
  handler(ctx, args);
}

function run(state: RepoState, input: string, action: (ctx: Ctx) => void): Result {
  const ctx = new Ctx(structuredClone(state), input);
  try {
    action(ctx);
  } catch (error) {
    if (!(error instanceof GitError)) throw error;
    // The draft is thrown away, so a failed command can never leave a half-finished change.
    ctx.output = [];
    ctx.print(error.message, "error");
    if (error.hint) ctx.hint(error.hint);
    return { state, output: ctx.output, events: [], explanation: "Nothing changed. Check the message in the terminal.", status: "error" };
  }
  const changed = JSON.stringify(ctx.s) !== JSON.stringify(state);
  return { state: changed ? ctx.s : state, output: ctx.output, events: ctx.events, explanation: ctx.explanation, status: ctx.status, ui: ctx.ui };
}

/** Runs one typed command. Pure: the given state is never modified. */
export function execute(state: RepoState, input: string): Result {
  const line = input.trim();
  return run(state, line, (ctx) => dispatch(ctx, tokenize(line)));
}

/** Saves a file from the page's editor. */
export const saveFile = (state: RepoState, path: string, text: string): Result =>
  run(state, `edit ${path}`, (ctx) => basics.writeFile(ctx, path, text && !text.endsWith("\n") ? `${text}\n` : text));

/** Starts an interactive rebase with the plan chosen in the page's panel. */
export const runInteractiveRebase = (state: RepoState, onto: string, todo: TodoItem[]): Result =>
  run(state, "git rebase -i", (ctx) => sequencer.runTodo(ctx, onto, todo));
