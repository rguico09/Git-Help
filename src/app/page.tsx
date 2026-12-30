import Link from "next/link";
import { HeroDemo } from "@/components/HeroDemo";
import { chapters, levels } from "@/curriculum";

export default function Page() {
  return (
    <main id="main">
      <div className="mx-auto max-w-6xl px-5 pt-12 pb-10 sm:px-8 sm:pt-16">
        <h1 className="max-w-[14ch] text-5xl sm:text-7xl">Learn git by watching it move</h1>
        <p className="mt-5 mb-7 max-w-[52ch] text-lg sm:text-xl">Type real git commands and see what each one does on a map of your repository. It all happens in this page, so you can&apos;t break anything.</p>
        <div className="flex flex-wrap gap-3">
          <Link href="/learn/" className="btn btn-main min-h-12 px-6 text-lg">Start the levels</Link>
          <Link href="/sandbox/" className="btn min-h-12 px-6 text-lg">Open the sandbox</Link>
        </div>
      </div>
      <HeroDemo />
      <div className="mx-auto max-w-6xl px-5 py-14 sm:px-8">
        <h2 className="mb-2 text-3xl">From your first commit to teamwork</h2>
        <p className="mb-8 max-w-prose text-lg">{levels.length} short levels in {chapters.length} chapters. Each one checks the result, not your exact keystrokes, so you can solve it your own way.</p>
        <ul className="grid gap-x-10 gap-y-7 sm:grid-cols-2 lg:grid-cols-3">
          {chapters.map((c, i) => (
            <li key={c.id} className="border-t-8 pt-3" style={{ borderColor: `var(--line-${i})` }}>
              <Link href={`/learn/#${c.id}`} className="text-xl font-bold underline-offset-4 hover:underline">{c.title}</Link>
              <p className="text-quiet">{c.summary}</p>
            </li>
          ))}
        </ul>
      </div>
    </main>
  );
}
