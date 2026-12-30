"use client";
import { create } from "zustand";
import { persist } from "zustand/middleware";

interface Progress {
  done: string[];
  complete: (id: string) => void;
  clear: () => void;
}

/** Saved in this browser only. Read after the first render so it matches the static page. */
export const useProgress = create<Progress>()(
  persist(
    (set) => ({
      done: [],
      complete: (id) => set((s) => (s.done.includes(id) ? s : { done: [...s.done, id] })),
      clear: () => set({ done: [] }),
    }),
    { name: "git-help-progress", skipHydration: true, partialize: (s) => ({ done: s.done }) },
  ),
);
