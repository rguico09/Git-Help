"use client";
import Link from "next/link";
import { Rich } from "@/components/ui/Rich";
import { chapters, nextLevel, type Level } from "@/curriculum";
import type { Check } from "@/curriculum/compare";

function Mark({ done }: { done: boolean }) {
  return (
    <svg width="20" height="20" viewBox="0 0 20 20" role="img" aria-label={done ? "Done" : "Not done yet"} className="mt-0.5 shrink-0">
      <circle cx="10" cy="10" r="7.5" fill={done ? "var(--good)" : "none"} stroke={done ? "var(--good)" : "var(--quiet)"} strokeWidth="3" />
      {done && <path d="M6 10.5l2.8 2.8L14 7.5" fill="none" stroke="var(--paper)" strokeWidth="2.5" />}
    </svg>
  );
}

export function Lesson({ level, checks, solved, hints, onHint, onReset, onStart }: {
  level: Level;
  checks: Check[];
  solved: boolean;
  hints: number;
  onHint: () => void;
  onReset: () => void;
  /** Closes the lesson on small screens. */
  onStart: () => void;
}) {
  const chapter = chapters.find((c) => c.levels.includes(level))!;
  const next = nextLevel(level.id);
  return (
    <div className="px-5 py-5">
      <p className="mb-1 text-quiet">
        {chapter.title}, level {chapter.levels.indexOf(level) + 1} of {chapter.levels.length}
        {level.challenge && ". Challenge"}
      </p>
      <h1 className="mb-4 text-3xl">{level.title}</h1>

      {solved && (
        <section role="status" className="mb-6 border-l-8 border-good bg-raised px-4 py-4">
          <h2 className="mb-1 text-xl">Level complete</h2>
          <p className="mb-4"><Rich text={level.takeaway} /></p>
          <div className="flex flex-wrap gap-2">
            <Link href={next ? `/learn/${next.id}/` : "/sandbox/"} className="btn btn-main">{next ? `Next: ${next.title}` : "Try the sandbox"}</Link>
            <button type="button" className="btn" onClick={onReset}>Play again</button>
          </div>
        </section>
      )}

      {level.challenge && <p className="mb-4 border-l-4 border-signal pl-3">This one doesn&apos;t tell you which commands to use. If you get stuck, the hints will.</p>}
      <div className="space-y-3">{level.intro.map((p) => <p key={p}><Rich text={p} /></p>)}</div>

      <h2 className="mt-6 mb-2 text-xl">Your task</h2>
      <ol className="list-decimal space-y-1.5 pl-5 marker:font-bold">{level.task.map((t) => <li key={t}><Rich text={t} /></li>)}</ol>

      <h2 className="mt-6 mb-2 text-xl">Checks</h2>
      <ul className="space-y-1.5" data-testid="checks">
        {checks.map((c) => (
          <li key={c.label} className="flex gap-2.5"><Mark done={c.done} /><span className="min-w-0"><Rich text={c.label} /></span></li>
        ))}
      </ul>

      {hints > 0 && (
        <div className="mt-6">
          <h2 className="mb-2 text-xl">Hints</h2>
          <ul className="space-y-2">{level.hints.slice(0, hints).map((h) => <li key={h} className="border-l-4 border-signal pl-3"><Rich text={h} /></li>)}</ul>
        </div>
      )}
      <div className="mt-6 flex flex-wrap gap-2">
        <button type="button" className="btn btn-main lg:hidden" onClick={onStart}>Start typing</button>
        {hints < level.hints.length && <button type="button" className="btn" onClick={onHint}>{hints ? "Show another hint" : "Show a hint"}</button>}
        <button type="button" className="btn" onClick={onReset}>Restart level</button>
      </div>
    </div>
  );
}
