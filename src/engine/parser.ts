import { GitError } from "./types";

export const MAX_INPUT = 2000;

export interface Token {
  text: string;
  /** True for an unquoted > or >>. */
  redirect?: boolean;
}

/** Splits a command line into words. Shell features other than quotes and > are refused. */
export function tokenize(input: string): Token[] {
  if (input.length > MAX_INPUT) throw new GitError(`That command is too long (the limit is ${MAX_INPUT} characters).`);
  const tokens: Token[] = [];
  let word: string | null = null;
  let quote: string | null = null;

  const flush = () => {
    if (word !== null) tokens.push({ text: word });
    word = null;
  };

  for (let i = 0; i < input.length; i++) {
    const ch = input[i];
    if (quote) {
      if (ch === quote) quote = null;
      else if (ch === "\\" && quote === '"' && (input[i + 1] === '"' || input[i + 1] === "\\")) word += input[++i];
      else word += ch;
    } else if (ch === '"' || ch === "'") {
      quote = ch;
      word ??= "";
    } else if (/\s/.test(ch)) {
      flush();
    } else if (ch === ">") {
      flush();
      const double = input[i + 1] === ">";
      if (double) i++;
      tokens.push({ text: double ? ">>" : ">", redirect: true });
    } else if (ch === "\\" && i + 1 < input.length) {
      word = (word ?? "") + input[++i];
    } else if ("|;&<`".includes(ch) || (ch === "$" && input[i + 1] === "(")) {
      throw new GitError(
        `This practice terminal doesn't run shell features such as "${ch}".`,
        "Enter one command at a time. If the character is part of a message, put the message in quotes.",
      );
    } else {
      word = (word ?? "") + ch;
    }
  }
  if (quote) throw new GitError(`A ${quote === '"' ? "double" : "single"} quote was opened but never closed.`);
  flush();
  return tokens;
}

export interface FlagSpec {
  /** Flag spelling to option name, for flags without a value. */
  bool?: Record<string, string>;
  /** Flag spelling to option name, for flags that take a value. */
  value?: Record<string, string>;
}

export interface Parsed {
  on: Set<string>;
  values: Record<string, string[]>;
  args: string[];
  /** Everything after a bare --, or null when there was none. */
  paths: string[] | null;
}

/** Parses flags strictly: a flag we don't simulate is an error, never silently ignored. */
export function parseFlags(command: string, words: string[], spec: FlagSpec): Parsed {
  const bool = new Map(Object.entries(spec.bool ?? {}));
  const value = new Map(Object.entries(spec.value ?? {}));
  const parsed: Parsed = { on: new Set(), values: {}, args: [], paths: null };

  const unsupported = (flag: string): never => {
    const known = [...bool.keys(), ...value.keys()];
    throw new GitError(
      `${command}: the option ${flag} isn't available in this practice terminal.`,
      known.length ? `Options you can use here: ${known.join(", ")}` : `${command} takes no options here.`,
    );
  };
  const addValue = (flag: string, v: string | undefined) => {
    if (v === undefined) throw new GitError(`${command}: the option ${flag} needs a value.`);
    (parsed.values[value.get(flag)!] ??= []).push(v);
  };

  for (let i = 0; i < words.length; i++) {
    const w = words[i];
    if (w === "--") {
      parsed.paths = words.slice(i + 1);
      break;
    }
    if (!w.startsWith("-") || w === "-") {
      parsed.args.push(w);
    } else if (bool.has(w)) {
      parsed.on.add(bool.get(w)!);
    } else if (value.has(w)) {
      addValue(w, words[++i]);
    } else if (w.startsWith("--")) {
      const eq = w.indexOf("=");
      const name = eq > 0 ? w.slice(0, eq) : w;
      if (eq > 0 && value.has(name)) addValue(name, w.slice(eq + 1));
      else unsupported(name);
    } else {
      // Combined short flags such as -am "message" or -n3.
      for (let j = 1; j < w.length; j++) {
        const f = `-${w[j]}`;
        if (bool.has(f)) parsed.on.add(bool.get(f)!);
        else if (value.has(f)) {
          addValue(f, j + 1 < w.length ? w.slice(j + 1) : words[++i]);
          break;
        } else unsupported(w);
      }
    }
  }
  return parsed;
}

/** Closest known word, for "did you mean" suggestions. */
export function suggest(word: string, known: string[]): string | null {
  if (word.length > 30) return null;
  let best: string | null = null;
  let bestDistance = Math.max(2, Math.floor(word.length / 3)) + 1;
  for (const k of known) {
    let row = Array.from({ length: k.length + 1 }, (_, i) => i);
    for (let i = 1; i <= word.length; i++) {
      const next = [i];
      for (let j = 1; j <= k.length; j++) {
        next[j] = Math.min(row[j] + 1, next[j - 1] + 1, row[j - 1] + (word[i - 1] === k[j - 1] ? 0 : 1));
      }
      row = next;
    }
    if (row[k.length] < bestDistance) [best, bestDistance] = [k, row[k.length]];
  }
  return best;
}
