"use client";
import { AnimatePresence, LayoutGroup, motion, useReducedMotion } from "motion/react";
import { headTree, type Area, type RepoState } from "@/engine";
import { diffTrees } from "@/engine/diff";

export type FileSpot = { path: string; area: "work" | "index" | "repo"; note: string };

/** Where each file's changes are. A file can be in several places at once. */
export function fileSpots(s: RepoState): FileSpot[] {
  const head = headTree(s);
  const notes = { A: "new", M: "changed", D: "deleted" };
  const conflicts = Object.keys(s.conflicts);
  const clash = (path: string) => conflicts.includes(path);
  return [
    ...conflicts.sort().map((path) => ({ path, area: "work" as const, note: "conflict" })),
    ...diffTrees(s.index, s.work).filter((c) => !clash(c.path)).map((c) => ({ path: c.path, area: "work" as const, note: c.kind === "A" ? "untracked" : notes[c.kind] })),
    ...diffTrees(head, s.index).filter((c) => !clash(c.path)).map((c) => ({ path: c.path, area: "index" as const, note: notes[c.kind] })),
    ...Object.keys(head).sort().map((path) => ({ path, area: "repo" as const, note: "" })),
  ];
}

const columns = [
  { area: "work", title: "Working directory", empty: "No changes" },
  { area: "index", title: "Staging", empty: "Nothing staged" },
  { area: "repo", title: "Last commit", empty: "No commits yet" },
] as const;

export function FileAreas({ repo, reading, onOpen }: { repo: RepoState; reading: Area[]; onOpen: (spot: FileSpot) => void }) {
  const still = useReducedMotion();
  const spots = fileSpots(repo);
  const seen = new Set<string>();
  return (
    <LayoutGroup>
      <div className="grid grid-cols-3 divide-x divide-rule">
        {columns.map(({ area, title, empty }) => {
          const here = spots.filter((s) => s.area === area);
          const read = area !== "repo" && reading.includes(area);
          return (
            <section key={area} aria-label={title} data-area={area} className={`min-w-0 px-2.5 py-2 transition-colors sm:px-4 ${read ? "bg-signal/20" : ""}`}>
              <h3 className="mb-1.5 text-sm leading-tight font-bold">{title}</h3>
              <ul className="flex max-h-24 flex-wrap gap-1.5 overflow-y-auto pb-1">
                <AnimatePresence mode="popLayout" initial={false}>
                  {here.map((spot) => {
                    // Only one card per file carries the shared id: the one closest to the learner.
                    const first = !seen.has(spot.path);
                    seen.add(spot.path);
                    const conflict = spot.note === "conflict";
                    return (
                      <motion.li
                        key={spot.path}
                        layout={!still}
                        layoutId={first && !still ? spot.path : undefined}
                        initial={{ opacity: 0 }}
                        animate={{ opacity: 1 }}
                        exit={{ opacity: 0 }}
                        transition={{ type: "spring", stiffness: 220, damping: 26 }}
                        className="max-w-full"
                      >
                        <button
                          type="button"
                          onClick={() => onOpen(spot)}
                          className={`flex max-w-full flex-wrap items-baseline gap-x-2 rounded border-2 bg-paper px-2 pt-1 pb-0.5 text-left text-sm hover:border-ink ${
                            conflict ? "border-bad" : area === "index" ? "border-good" : area === "work" ? "border-signal" : "border-rule"
                          }`}
                        >
                          <span className="truncate font-mono">{spot.path}</span>
                          {spot.note && <span className={conflict ? "font-bold text-bad" : "text-quiet"}>{spot.note}</span>}
                        </button>
                      </motion.li>
                    );
                  })}
                </AnimatePresence>
                {!here.length && <li className="py-1 text-sm text-quiet">{empty}</li>}
              </ul>
            </section>
          );
        })}
      </div>
    </LayoutGroup>
  );
}
