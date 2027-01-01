import type { Metadata } from "next";
import { LevelMap } from "@/components/lesson/LevelMap";

export const metadata: Metadata = { title: "Levels", description: "Short git levels, from your first commit to working with a team. Each one checks the result, so you can solve it your own way." };

export default function Page() {
  return (
    <main id="main" className="mx-auto w-full max-w-6xl px-5 py-10 sm:px-8">
      <h1 className="mb-3 text-4xl sm:text-5xl">Levels</h1>
      <p className="mb-6 max-w-prose text-lg">Start at the top if git is new to you. If not, jump in anywhere: every level is open. Your progress is saved in this browser.</p>
      <LevelMap />
    </main>
  );
}
