"use client";
import { useState } from "react";
import { Dialog } from "@/components/ui/Dialog";
import { get, type RepoState } from "@/engine";

const BLOCK = /^<<<<<<< .*\n([^]*?)^=======\n([^]*?)^>>>>>>> .*\n?/m;

export function Editor({ repo, path, onSave, onClose }: { repo: RepoState; path: string; onSave: (text: string) => void; onClose: () => void }) {
  const [text, setText] = useState(get(repo.work, path) ?? "");
  const clash = BLOCK.exec(text);
  const settle = (keep: (ours: string, theirs: string) => string) => setText(text.replace(BLOCK, (_, a: string, b: string) => keep(a, b)));
  return (
    <Dialog title={`Edit ${path}`} onClose={onClose}>
      {clash && (
        <div className="mb-4 border-l-8 border-bad bg-raised px-4 py-3">
          <p className="mb-3">Both sides changed these lines. Pick a version, or type your own and remove the marker lines.</p>
          <div className="flex flex-wrap gap-2">
            <button type="button" className="btn" onClick={() => settle((a) => a)}>Keep current</button>
            <button type="button" className="btn" onClick={() => settle((_, b) => b)}>Keep incoming</button>
            <button type="button" className="btn" onClick={() => settle((a, b) => a + b)}>Keep both</button>
          </div>
        </div>
      )}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          onSave(text);
        }}
      >
        <label htmlFor="editor" className="sr-only">Contents of {path}</label>
        <textarea
          id="editor"
          data-autofocus
          value={text}
          onChange={(e) => setText(e.target.value)}
          spellCheck={false}
          rows={12}
          className="block w-full resize-y rounded-md border-2 border-rule bg-ground p-3 font-mono"
        />
        <div className="mt-4 flex flex-wrap items-center gap-2">
          <button type="submit" className="btn btn-main">Save file</button>
          <button type="button" className="btn" onClick={onClose}>Cancel</button>
          {repo.conflicts[path] && <span className="text-quiet">After saving, run <code className="code">git add {path}</code></span>}
        </div>
      </form>
    </Dialog>
  );
}
