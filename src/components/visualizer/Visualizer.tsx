"use client";
import { MotionConfig } from "motion/react";
import { useMemo, useState } from "react";
import { get, headTree, type Commit, type GitEvent, type RepoState } from "@/engine";
import { Dialog } from "@/components/ui/Dialog";
import { CommitGraph } from "./CommitGraph";
import { DiffView } from "./DiffView";
import { FileAreas, type FileSpot } from "./FileAreas";
import { localGraph, remoteGraph } from "./layout";

type Detail = { type: "commit"; commit: Commit; store: Record<string, Commit> } | { type: "file"; spot: FileSpot };

export function Visualizer({ repo, goal, events, explanation, status, onEdit }: {
  repo: RepoState;
  goal: RepoState | null;
  events: GitEvent[];
  explanation: string;
  status: string;
  onEdit: (path: string) => void;
}) {
  const [showGoal, setShowGoal] = useState(false);
  const [detail, setDetail] = useState<Detail | null>(null);
  const local = useMemo(() => localGraph(repo), [repo]);
  const remote = useMemo(() => (repo.remote && Object.keys(repo.remote.commits).length ? remoteGraph(repo.remote) : null), [repo]);
  const goalGraph = useMemo(() => goal && localGraph(goal), [goal]);

  const reading = events.flatMap((e) => (e.type === "read" ? e.areas : []));
  const highlight = events.flatMap((e) => (e.type === "read" ? (e.ids ?? []) : []));
  const copiedFrom = Object.fromEntries(events.flatMap((e) => (e.type === "commitCopied" ? [[e.to, e.from]] : [])));
  const open = (spot: FileSpot) => (spot.note === "conflict" ? onEdit(spot.path) : setDetail({ type: "file", spot }));

  return (
    <MotionConfig reducedMotion="user">
      <div className="flex min-h-0 flex-1 flex-col bg-paper">
        <section aria-label="Your repository" className="relative flex min-h-0 flex-[3] flex-col">
          <div className="flex min-h-10 flex-wrap items-center gap-x-3 px-4 pt-2">
            <h2 className="mr-auto text-base">{showGoal ? "The goal" : "Your repository"}</h2>
            {repo.stash.length > 0 && !showGoal && (
              <span className={`rounded border-2 border-dashed border-rule px-2 pt-0.5 text-sm ${reading.includes("stash") ? "bg-signal/30" : ""}`}>
                Stash: {repo.stash.length}
              </span>
            )}
            {goal && (
              <button type="button" aria-pressed={showGoal} onClick={() => setShowGoal(!showGoal)} className="rounded px-2 pt-1 text-sm font-bold underline decoration-2 underline-offset-4 hover:bg-raised">
                {showGoal ? "Back to your repository" : "Show the goal"}
              </button>
            )}
          </div>
          <div className={`min-h-0 flex-1 ${showGoal ? "bg-raised [--map:var(--raised)]" : ""}`}>
            {showGoal && goalGraph ? (
              <CommitGraph key="goal" input={goalGraph} name="The goal" animate={false} emptyText="This level's goal has no commits. Check the list of tasks instead." />
            ) : (
              <CommitGraph
                key="local"
                input={local}
                name="Your repository"
                highlight={highlight}
                copiedFrom={copiedFrom}
                onSelect={(commit) => setDetail({ type: "commit", commit, store: repo.commits })}
                emptyText={repo.initialized ? "No commits yet. The first one will appear here." : "This folder isn't a repository yet."}
              />
            )}
          </div>
        </section>
        {remote && repo.remote && (
          <section aria-label="Remote" className={`flex min-h-0 flex-[2] flex-col border-t-2 border-dashed border-rule bg-raised [--map:var(--raised)] ${reading.includes("remote") ? "shadow-[inset_0_0_0_3px_var(--signal)]" : ""}`}>
            <h2 className="px-4 pt-2 text-base">
              {repo.remoteName ? `The remote, ${repo.remoteName}` : "A remote you could clone"} <span className="font-normal text-quiet max-sm:hidden">(simulated)</span>
            </h2>
            <div className="min-h-0 flex-1">
              <CommitGraph
                input={remote}
                name="The remote"
                onSelect={(commit) => setDetail({ type: "commit", commit, store: repo.remote!.commits })}
                emptyText="Nothing has been pushed yet."
              />
            </div>
          </section>
        )}
        <div className="shrink-0 border-t border-rule">
          <FileAreas repo={repo} reading={reading} onOpen={open} />
        </div>
        <p data-testid="explanation" className={`flex min-h-12 shrink-0 items-center border-t border-l-8 border-rule px-4 pt-2.5 pb-2 leading-snug ${status === "error" || status === "attention" ? "border-l-bad" : "border-l-signal"}`}>
          {explanation || "Type a command below. What it does will show up here."}
        </p>
      </div>
      {detail && <DetailDialog detail={detail} repo={repo} onEdit={onEdit} onClose={() => setDetail(null)} />}
    </MotionConfig>
  );
}

function DetailDialog({ detail, repo, onEdit, onClose }: { detail: Detail; repo: RepoState; onEdit: (path: string) => void; onClose: () => void }) {
  if (detail.type === "commit") {
    const { commit, store } = detail;
    const parent = commit.parents[0] ? get(store, commit.parents[0]) : undefined;
    return (
      <Dialog title={commit.message.split("\n")[0]} onClose={onClose}>
        <p className="mb-4 text-quiet">
          Commit <code className="code text-ink">{commit.id}</code> by {commit.author.replace(/ <.*/, "")}.{" "}
          {commit.parents.length ? `Parent${commit.parents.length > 1 ? "s" : ""}: ${commit.parents.join(" and ")}.` : "The first commit, so it has no parent."}
        </p>
        <DiffView before={parent?.tree ?? {}} after={commit.tree} />
      </Dialog>
    );
  }
  const { path, area } = detail.spot;
  const only = (files: Record<string, string>) => (get(files, path) === undefined ? {} : { [path]: files[path] });
  const head = headTree(repo);
  const [before, after, text] =
    area === "work"
      ? [repo.index, repo.work, "Compared with staging. These edits aren't staged yet."]
      : area === "index"
        ? [head, repo.index, "Compared with the last commit. These changes go into the next one."]
        : [head, head, ""];
  return (
    <Dialog title={path} onClose={onClose}>
      {area === "repo" ? (
        <>
          <p className="mb-3 text-quiet">As saved in the last commit.</p>
          <pre className="overflow-x-auto rounded-md border border-rule bg-ground p-3 font-mono text-sm">{get(head, path) || "(empty file)"}</pre>
        </>
      ) : (
        <>
          <p className="mb-3 text-quiet">{text}</p>
          <DiffView before={only(before)} after={only(after)} />
        </>
      )}
      {get(repo.work, path) !== undefined && (
        <button type="button" className="btn mt-4" onClick={() => { onClose(); onEdit(path); }}>
          Edit this file
        </button>
      )}
    </Dialog>
  );
}
