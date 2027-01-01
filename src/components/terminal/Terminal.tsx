"use client";
import { useEffect, useRef, useState } from "react";
import { complete, type RepoState, type Tone } from "@/engine";
import type { Entry } from "@/store/session";

const tones: Record<Tone, string> = {
  normal: "",
  muted: "text-quiet",
  add: "text-good",
  del: "text-bad",
  accent: "text-signal",
  error: "text-bad",
  hint: "text-[#9ccfff]",
};

const marks = {
  ok: { label: "Worked", path: "M3 8.5l3.5 3.5L13 4.5", color: "var(--good)" },
  attention: { label: "Needs your attention", path: "M8 3v6M8 11.5v1.5", color: "var(--signal)" },
  error: { label: "Did not work", path: "M4 4l8 8M12 4l-8 8", color: "var(--bad)" },
};

export function Prompt({ branch }: { branch: string }) {
  return (
    <span className="shrink-0 select-none">
      {branch && <span className="text-[#58a9ff]">{branch} </span>}
      <span className="text-signal">$</span>
    </span>
  );
}

export function Terminal({ repo, branch, entries, typed, onRun, onClear, autoFocus }: {
  repo: RepoState;
  branch: string;
  entries: Entry[];
  typed: string[];
  onRun: (input: string) => void;
  onClear: () => void;
  autoFocus?: boolean;
}) {
  const [value, setValue] = useState("");
  const [options, setOptions] = useState<string[]>([]);
  /** Position in history, counted back from the newest. 0 is the line being typed. */
  const [back, setBack] = useState(0);
  const draft = useRef("");
  const input = useRef<HTMLInputElement>(null);
  const log = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (log.current) log.current.scrollTop = log.current.scrollHeight;
  }, [entries, options]);
  useEffect(() => {
    // Touch keyboards would cover the lesson, so only focus where there is a real pointer.
    if (autoFocus && matchMedia("(pointer: fine)").matches) input.current?.focus({ preventScroll: true });
  }, [autoFocus]);

  const change = (text: string) => {
    setValue(text);
    setOptions([]);
  };
  const recall = (step: number) => {
    const next = Math.min(typed.length, Math.max(0, back + step));
    if (next === back) return;
    if (back === 0) draft.current = value;
    setBack(next);
    change(next ? typed[typed.length - next] : draft.current);
  };

  const onKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "ArrowUp" || e.key === "ArrowDown") {
      e.preventDefault();
      recall(e.key === "ArrowUp" ? 1 : -1);
    } else if (e.key === "Tab" && !e.shiftKey && value.trim()) {
      // With nothing typed, Tab moves on as usual, so keyboard users are never trapped.
      e.preventDefault();
      const done = complete(repo, value);
      setValue(done.input);
      setOptions(done.options);
    } else if (e.ctrlKey && e.key === "l") {
      e.preventDefault();
      onClear();
    } else if (e.ctrlKey && e.key === "c" && !getSelection()?.toString()) {
      e.preventDefault();
      setBack(0);
      change("");
    }
  };

  return (
    <section
      aria-label="Practice terminal"
      className="terminal flex h-full min-h-0 flex-col font-mono text-[0.9375rem] leading-relaxed"
      onClick={() => !getSelection()?.toString() && input.current?.focus({ preventScroll: true })}
    >
      <div className="flex h-9 shrink-0 items-center gap-2 border-b border-rule bg-raised px-4 font-sans text-sm">
        <span className="flex gap-1.5" aria-hidden="true">
          <i className="size-3 rounded-full bg-[#ff6b5e]" />
          <i className="size-3 rounded-full bg-[#ffd23f]" />
          <i className="size-3 rounded-full bg-[#46d39a]" />
        </span>
        <h2 className="ml-2 pt-0.5 text-sm font-semibold tracking-normal">Terminal</h2>
        <span className="truncate pt-0.5 text-quiet">Simulated, so it can&apos;t touch your computer</span>
      </div>
      {/* Positioned so the screen-reader text inside scrolls with the log instead of stretching the page. */}
      <div ref={log} className="relative min-h-0 flex-1 overflow-y-auto px-4 pt-3 pb-3">
        <div role="log" aria-label="Command output">
          {!entries.length && (
            <p className="mb-2 text-quiet">
              Type a git command and press Enter. Try <span className="text-ink">git status</span>, or <span className="text-ink">help</span> for the full list.
            </p>
          )}
          {entries.map((e) => (
            <div key={e.key} className="mb-2" data-status={e.status}>
              <div className="flex gap-2">
                <Prompt branch={e.prompt} />
                <span className="min-w-0 flex-1 break-words whitespace-pre-wrap">{e.input}</span>
                <svg width="16" height="16" viewBox="0 0 16 16" role="img" aria-label={marks[e.status].label} className="mt-1 shrink-0">
                  <path d={marks[e.status].path} fill="none" stroke={marks[e.status].color} strokeWidth="2.5" />
                </svg>
              </div>
              {e.output.map((line, i) => (
                <div key={i} className={`min-h-[1.2em] break-words whitespace-pre-wrap [tab-size:4] ${tones[line.tone]}`}>
                  {line.text}
                </div>
              ))}
              <span className="sr-only">{e.explanation}</span>
            </div>
          ))}
        </div>
        {options.length > 0 && <p className="mb-1 text-quiet">{options.join("   ")}</p>}
        <form
          className="flex gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            onRun(value);
            setBack(0);
            change("");
          }}
        >
          <Prompt branch={branch} />
          <input
            ref={input}
            value={value}
            onChange={(e) => change(e.target.value)}
            onKeyDown={onKeyDown}
            aria-label="Type a command"
            autoComplete="off"
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            enterKeyHint="go"
            maxLength={2000}
            className="min-w-0 flex-1 bg-transparent caret-signal outline-none max-sm:text-base"
          />
        </form>
      </div>
    </section>
  );
}
