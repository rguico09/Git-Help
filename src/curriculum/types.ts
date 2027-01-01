import type { Step } from "./run";

export interface Level {
  id: string;
  /** Describes a situation without naming commands. Only the hints give them away. */
  challenge?: true;
  title: string;
  /** One line for the level map. */
  summary: string;
  /** Paragraphs. Text in `backticks` is shown as code. */
  intro: string[];
  /** What to do, in order. */
  task: string[];
  hints: string[];
  /** Shown once the level is solved. */
  takeaway: string;
  setup: Step[];
  /** One way to solve it. Running this after setup defines the goal. */
  solution: Step[];
  /** Commands that leave no trace in the repository but still have to be tried. */
  ran?: { pattern: RegExp; label: string }[];
  /** "paths" (default) accepts any file contents as long as the same files changed. */
  match?: { content?: "exact" | "paths"; messages?: boolean };
}

export interface Chapter {
  id: string;
  title: string;
  summary: string;
  levels: Level[];
}
