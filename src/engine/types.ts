/** The contract between the git simulator and everything that uses it. */

export type Files = Record<string, string>;

export interface Commit {
  id: string;
  parents: string[];
  message: string;
  tree: Files;
  author: string;
  /** Creation order. Parents always have a lower seq than their children. */
  seq: number;
}

export type Head = { type: "branch"; name: string } | { type: "detached"; id: string };

export interface StashEntry {
  base: string;
  message: string;
  work: Files;
  untracked: Files;
}

export interface ReflogEntry {
  id: string;
  message: string;
}

export type TodoAction = "pick" | "reword" | "squash" | "drop";

export interface TodoItem {
  action: TodoAction;
  id: string;
  /** New message, for reword. */
  message?: string;
}

export type Operation =
  | { type: "merge"; theirs: string; message: string; orig: string }
  | { type: "cherry-pick" | "revert"; current: string; todo: string[]; orig: string; mainline?: number }
  | {
      type: "rebase";
      branch: string | null;
      orig: string;
      onto: string;
      current: TodoItem | null;
      todo: TodoItem[];
    };

/** The three versions of a file that could not be merged automatically. */
export interface ConflictSides {
  ours?: string;
  theirs?: string;
}

export interface RemoteRepo {
  url: string;
  commits: Record<string, Commit>;
  branches: Record<string, string>;
  tags: Record<string, string>;
}

export interface RepoState {
  initialized: boolean;
  commits: Record<string, Commit>;
  branches: Record<string, string>;
  tags: Record<string, string>;
  head: Head;
  index: Files;
  work: Files;
  conflicts: Record<string, ConflictSides>;
  stash: StashEntry[];
  reflog: ReflogEntry[];
  op: Operation | null;
  /** The simulated server. It can exist before the local repo knows about it. */
  remote: RemoteRepo | null;
  /** Local name of the remote ("origin"), or null when it is not configured. */
  remoteName: string | null;
  remoteRefs: Record<string, string>;
  upstream: Record<string, string>;
  seq: number;
}

export type Tone = "normal" | "muted" | "add" | "del" | "accent" | "error" | "hint";

export interface Line {
  text: string;
  tone: Tone;
}

export type Area = "graph" | "work" | "index" | "remote" | "stash";

export type GitEvent =
  | { type: "init" }
  | { type: "commitCreated"; id: string }
  | { type: "commitCopied"; from: string; to: string }
  | { type: "refMoved"; ref: string; from: string | null; to: string }
  | { type: "refDeleted"; ref: string }
  | { type: "headMoved"; to: string }
  | { type: "staged"; paths: string[] }
  | { type: "unstaged"; paths: string[] }
  | { type: "workChanged"; paths: string[] }
  | { type: "conflict"; paths: string[] }
  | { type: "stashed" }
  | { type: "unstashed" }
  | { type: "pushed"; ids: string[] }
  | { type: "fetched"; ids: string[] }
  | { type: "read"; areas: Area[]; ids?: string[] };

/** Something the page has to do, because it is outside the repository. */
export type UiAction =
  | { type: "clear" | "undo" | "reset" | "hint" | "levels" }
  | { type: "edit"; path: string }
  | { type: "rebase"; onto: string; todo: TodoItem[] };

export interface Result {
  state: RepoState;
  output: Line[];
  events: GitEvent[];
  /** One plain-English sentence about what happened. */
  explanation: string;
  /** "attention" means state changed but the learner has to act, e.g. a conflict. */
  status: "ok" | "error" | "attention";
  ui?: UiAction;
}

export class GitError extends Error {
  constructor(
    message: string,
    readonly hint?: string,
  ) {
    super(message);
  }
}
