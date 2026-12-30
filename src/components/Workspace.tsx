"use client";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { useStore } from "zustand";
import { findLevel } from "@/curriculum";
import { useProgress } from "@/store/progress";
import { createSession, prompt, starters, type Starter } from "@/store/session";
import { Editor } from "./lesson/Editor";
import { Lesson } from "./lesson/Lesson";
import { RebasePlan } from "./lesson/RebasePlan";
import { Terminal } from "./terminal/Terminal";
import { Splitter } from "./ui/Splitter";
import { Visualizer } from "./visualizer/Visualizer";

/** The practice screen. Without a level it is the sandbox. */
export function Workspace({ levelId }: { levelId?: string }) {
  const [store] = useState(() => createSession(levelId ? (findLevel(levelId) ?? null) : null));
  const s = useStore(store);
  const router = useRouter();
  const complete = useProgress((p) => p.complete);
  const [terminalHeight, setTerminalHeight] = useState(270);
  const [lessonWidth, setLessonWidth] = useState(390);
  /** Only matters on small screens, where the lesson is a drawer. */
  const [lessonOpen, setLessonOpen] = useState(true);
  const [starter, setStarter] = useState<Starter>("sample");
  const { level } = s;

  useEffect(() => {
    if (!s.solved || !level) return;
    // Read saved progress first, so finishing a level never overwrites earlier ones.
    void Promise.resolve(useProgress.persist.rehydrate()).then(() => complete(level.id));
  }, [s.solved, level, complete]);

  const run = (input: string) => {
    s.run(input);
    if (input.trim() === "levels") router.push("/learn/");
  };

  return (
    <main id="main" className="flex h-[calc(100dvh-3.5rem)] min-h-0 max-lg:flex-col" style={{ "--lesson": `${lessonWidth}px`, "--terminal": `${terminalHeight}px` } as React.CSSProperties}>
      {level && (
        <>
          <button type="button" aria-expanded={lessonOpen} aria-controls="lesson" onClick={() => setLessonOpen(!lessonOpen)} className="flex min-h-11 shrink-0 items-center justify-between gap-3 border-b border-rule bg-raised px-4 text-left font-bold lg:hidden">
            <span className="truncate pt-1">{s.solved ? "Level complete" : level.title}</span>
            <span className="shrink-0 pt-1 underline underline-offset-4">{lessonOpen ? "Hide lesson" : s.solved ? "See what's next" : "Show lesson"}</span>
          </button>
          <aside id="lesson" aria-label="Lesson" className={`shrink-0 overflow-y-auto bg-paper lg:w-(--lesson) ${lessonOpen ? "max-lg:min-h-0 max-lg:flex-1" : "max-lg:hidden"}`}>
            <Lesson level={level} checks={s.checks} solved={s.solved} hints={s.hints} onHint={s.showHint} onReset={s.reset} onStart={() => setLessonOpen(false)} />
          </aside>
          <Splitter label="Lesson width" direction="x" value={lessonWidth} min={280} max={640} onChange={setLessonWidth} className="max-lg:hidden" />
        </>
      )}
      <div className={`flex min-h-0 min-w-0 flex-1 flex-col ${level && lessonOpen ? "max-lg:hidden" : ""}`}>
        {!level && (
          <div className="flex shrink-0 flex-wrap items-center gap-x-4 gap-y-1 border-b border-rule bg-raised px-4 py-2">
            <h1 className="pt-1 text-lg">Sandbox</h1>
            <label className="flex items-center gap-2 text-sm">
              <span className="pt-0.5">Start from</span>
              <select
                value={starter}
                onChange={(e) => {
                  const name = e.target.value as Starter;
                  setStarter(name);
                  s.load(starters[name].make());
                }}
                className="h-9 rounded border-2 border-rule bg-paper px-2"
              >
                {Object.entries(starters).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
              </select>
            </label>
            <span className="ml-auto flex gap-2">
              <button type="button" className="btn min-h-9 px-3 text-sm" disabled={!s.past.length} onClick={s.undo}>Undo</button>
              <button type="button" className="btn min-h-9 px-3 text-sm" onClick={s.reset}>Start over</button>
            </span>
          </div>
        )}
        <Visualizer repo={s.repo} goal={s.goal} events={s.last.events} explanation={s.last.explanation} status={s.last.status} onEdit={s.openEditor} />
        <Splitter label="Terminal height" direction="y" value={terminalHeight} min={140} max={560} onChange={setTerminalHeight} className="max-lg:hidden" />
        <div className="h-(--terminal) max-h-[60%] shrink-0 max-lg:h-[36dvh]">
          <Terminal repo={s.repo} branch={prompt(s.repo)} entries={s.entries} typed={s.typed} onRun={run} onClear={() => run("clear")} autoFocus />
        </div>
      </div>
      {s.editing && <Editor key={s.editing} repo={s.repo} path={s.editing} onSave={(text) => s.save(s.editing!, text)} onClose={s.closeDialogs} />}
      {s.plan && <RebasePlan repo={s.repo} todo={s.plan.todo} onStart={(todo) => s.startRebase(s.plan!.onto, todo)} onClose={s.closeDialogs} />}
    </main>
  );
}
