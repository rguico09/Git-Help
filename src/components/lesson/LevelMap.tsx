"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { Dialog } from "@/components/ui/Dialog";
import { chapters, levels } from "@/curriculum";
import { useProgress } from "@/store/progress";

/** Each chapter is a line, and each level a station on it. */
export function LevelMap() {
  const { done, clear } = useProgress();
  const [confirming, setConfirming] = useState(false);
  useEffect(() => void useProgress.persist.rehydrate(), []);
  const next = levels.find((l) => !done.includes(l.id));
  return (
    <>
      <div className="mb-10 flex flex-wrap items-center gap-x-5 gap-y-3">
        {next && <Link href={`/learn/${next.id}/`} className="btn btn-main">{done.length ? `Continue: ${next.title}` : "Start the first level"}</Link>}
        <p className="pt-1" data-testid="progress">{done.length} of {levels.length} levels complete</p>
        {done.length > 0 && (
          <button type="button" className="pt-1 text-quiet underline underline-offset-4 hover:text-ink" onClick={() => setConfirming(true)}>
            Clear progress
          </button>
        )}
      </div>
      {confirming && (
        <Dialog title="Clear your progress?" narrow onClose={() => setConfirming(false)}>
          <p>All levels will be marked as not complete. You can’t undo this.</p>
          <div className="mt-5 flex flex-wrap justify-end gap-3">
            <button type="button" data-autofocus className="btn" onClick={() => setConfirming(false)}>
              Cancel
            </button>
            <button
              type="button"
              className="btn btn-main"
              onClick={() => {
                clear();
                setConfirming(false);
              }}
            >
              Clear progress
            </button>
          </div>
        </Dialog>
      )}
      <div className="grid gap-x-12 gap-y-12 md:grid-cols-2 lg:grid-cols-3">
        {chapters.map((chapter, c) => (
          <section key={chapter.id} aria-labelledby={chapter.id}>
            <h2 id={chapter.id} className="text-2xl">{chapter.title}</h2>
            <p className="mt-1 mb-4 text-quiet">{chapter.summary}</p>
            <ol>
              {chapter.levels.map((level, i) => {
                const complete = done.includes(level.id);
                return (
                  <li key={level.id} className="relative">
                    <span aria-hidden="true" className="absolute left-[11px] w-2" style={{ background: `var(--line-${c})`, top: i ? 0 : 24, bottom: i < chapter.levels.length - 1 ? 0 : "calc(100% - 24px)" }} />
                    <Link href={`/learn/${level.id}/`} className="group relative flex gap-4 rounded-md py-2.5">
                      <svg width="30" height="30" viewBox="0 0 30 30" className="shrink-0" aria-hidden="true">
                        <circle cx="15" cy="15" r="10" fill={complete ? "var(--ink)" : level === next ? "var(--signal)" : "var(--paper)"} stroke="var(--ink)" strokeWidth="4" />
                        {complete && <path d="M10 15.5l3.5 3.5L20 12" fill="none" stroke="var(--paper)" strokeWidth="3" />}
                      </svg>
                      <span className="pt-0.5">
                        <span className="block font-bold underline-offset-4 group-hover:underline">
                          {level.title}{" "}
                          {level.challenge && <span className="inline-block rounded border-2 border-rule px-1.5 pt-0.5 text-sm leading-tight text-quiet">Challenge</span>}
                          {complete && <span className="sr-only"> (complete)</span>}
                        </span>
                        <span className="block text-quiet">{level.summary}</span>
                      </span>
                    </Link>
                  </li>
                );
              })}
            </ol>
          </section>
        ))}
      </div>
    </>
  );
}
