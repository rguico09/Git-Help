"use client";
import { MotionConfig } from "motion/react";
import { useMemo, useState } from "react";
import { useStore } from "zustand";
import { createSession } from "@/store/session";
import { CommitGraph } from "./visualizer/CommitGraph";
import { localGraph } from "./visualizer/layout";

/** The first thing visitors meet: a real repository they can change with one click. */
const script = [
  "git merge dessert",
  "git switch -c drinks",
  'git commit --allow-empty -m "Add tea"',
  "git switch main",
  'git commit --allow-empty -m "Add rice"',
  "git switch drinks",
  "git rebase main",
];

export function HeroDemo() {
  const [store] = useState(() => createSession(null));
  const s = useStore(store);
  const [step, setStep] = useState(0);
  const graph = useMemo(() => localGraph(s.repo), [s.repo]);
  const copiedFrom = Object.fromEntries(s.last.events.flatMap((e) => (e.type === "commitCopied" ? [[e.to, e.from]] : [])));
  const command = script[step];
  return (
    <MotionConfig reducedMotion="user">
      <section aria-label="Live example" className="border-y border-rule bg-paper">
        <div className="h-72 sm:h-96">
          <CommitGraph input={graph} name="Example repository" copiedFrom={copiedFrom} scale={1.25} emptyText="" />
        </div>
        <div className="terminal">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-x-5 gap-y-3 px-5 py-4 sm:px-8">
          <button
            type="button"
            className="btn btn-main"
            onClick={() => {
              if (command) {
                s.run(command);
                setStep(step + 1);
              } else {
                s.reset();
                setStep(0);
              }
            }}
          >
            {command ? "Run" : "Start again"}
          </button>
          <code className="min-w-0 pt-1 text-base break-words sm:text-lg">{command ? <><span className="text-signal">$</span> {command}</> : "That's the idea."}</code>
          <p aria-live="polite" className="min-h-[3em] w-full max-w-prose text-quiet sm:min-h-[1.55em] lg:w-auto lg:flex-1">
            {s.last.explanation || "Run the command and watch the map change."}
          </p>
        </div>
        </div>
      </section>
    </MotionConfig>
  );
}
