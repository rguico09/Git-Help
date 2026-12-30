"use client";
import { useState } from "react";
import { Dialog } from "@/components/ui/Dialog";
import { subject, type RepoState, type TodoAction, type TodoItem } from "@/engine";

const actions: { value: TodoAction; label: string }[] = [
  { value: "pick", label: "pick: keep it" },
  { value: "reword", label: "reword: change the message" },
  { value: "squash", label: "squash: fold into the one above" },
  { value: "drop", label: "drop: leave it out" },
];

export function RebasePlan({ repo, todo: first, onStart, onClose }: { repo: RepoState; todo: TodoItem[]; onStart: (todo: TodoItem[]) => void; onClose: () => void }) {
  const [todo, setTodo] = useState(first);
  const update = (i: number, change: Partial<TodoItem>) => setTodo(todo.map((t, j) => (j === i ? { ...t, ...change } : t)));
  const swap = (i: number, j: number) => {
    const next = [...todo];
    [next[i], next[j]] = [next[j], next[i]];
    setTodo(next);
  };
  const lead = todo.find((t) => t.action !== "drop");
  const invalid = lead?.action === "squash";
  return (
    <Dialog title="Interactive rebase" onClose={onClose}>
      <p className="mb-4 max-w-prose text-quiet">The oldest commit is at the top, and they are replayed from top to bottom. Real git shows this same list in a text editor.</p>
      <ol className="space-y-2">
        {todo.map((t, i) => {
          const name = subject(repo.commits[t.id]);
          return (
            <li key={t.id} className={`flex flex-wrap items-center gap-2 rounded-md border-2 border-rule p-2 ${t.action === "drop" ? "bg-raised text-quiet" : ""}`}>
              <select data-autofocus={i === 0 || undefined} aria-label={`Action for ${name}`} value={t.action} onChange={(e) => update(i, { action: e.target.value as TodoAction })} className="h-10 rounded border-2 border-rule bg-ground px-2 text-ink max-sm:w-full">
                {actions.map((a) => <option key={a.value} value={a.value}>{a.label}</option>)}
              </select>
              <code className="text-sm text-quiet">{t.id}</code>
              <span className={`min-w-0 flex-1 break-words ${t.action === "drop" ? "line-through" : "font-semibold"}`}>{name}</span>
              <button type="button" className="btn px-3" disabled={i === 0} aria-label={`Move ${name} up`} onClick={() => swap(i, i - 1)}>Up</button>
              <button type="button" className="btn px-3" disabled={i === todo.length - 1} aria-label={`Move ${name} down`} onClick={() => swap(i, i + 1)}>Down</button>
              {t.action === "reword" && (
                <input aria-label={`New message for ${name}`} value={t.message ?? name} onChange={(e) => update(i, { message: e.target.value })} className="h-10 w-full rounded border-2 border-rule bg-ground px-3 text-ink" />
              )}
            </li>
          );
        })}
      </ol>
      {invalid && <p role="alert" className="mt-3 font-semibold text-bad">The first commit you keep can&apos;t be squashed, because there is nothing above it.</p>}
      <div className="mt-5 flex gap-2">
        <button type="button" className="btn btn-main" disabled={invalid} onClick={() => onStart(todo)}>Start rebase</button>
        <button type="button" className="btn" onClick={onClose}>Cancel</button>
      </div>
    </Dialog>
  );
}
