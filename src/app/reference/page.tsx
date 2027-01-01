import type { Metadata } from "next";
import { reference } from "@/engine/help";

export const metadata: Metadata = { title: "Commands", description: "The git commands you can practise here, with a plain explanation and examples for each." };

const slug = (t: string) => t.toLowerCase().replaceAll(" ", "-");

export default function Page() {
  return (
    <main id="main" className="mx-auto grid w-full max-w-6xl gap-x-12 px-5 py-10 sm:px-8 lg:grid-cols-[14rem_1fr]">
      <div className="lg:col-span-2">
        <h1 className="mb-3 text-4xl sm:text-5xl">Commands</h1>
        <p className="mb-8 max-w-prose text-lg">Everything the practice terminal understands. The git commands work the same way in a real terminal. Real git has more options than these.</p>
      </div>
      <nav aria-label="Sections" className="mb-8 lg:sticky lg:top-20 lg:self-start">
        <ul className="flex flex-wrap gap-x-5 gap-y-2 lg:block lg:space-y-2">
          {reference.map((g) => <li key={g.title}><a href={`#${slug(g.title)}`} className="font-semibold underline-offset-4 hover:underline">{g.title}</a></li>)}
        </ul>
      </nav>
      <div className="min-w-0 space-y-12">
        {reference.map((g, i) => (
          <section key={g.title} id={slug(g.title)} className="scroll-mt-6">
            <h2 className="mb-4 border-b-8 pb-2 text-2xl" style={{ borderColor: `var(--line-${i})` }}>{g.title}</h2>
            <dl className="divide-y divide-rule">
              {g.commands.map((c) => (
                <div key={c.name} className="py-4">
                  <dt className="font-mono text-lg font-bold">{c.name}</dt>
                  <dd>
                    <p className="mb-2">{c.summary}</p>
                    <ul className="space-y-1.5">
                      {c.examples.map(([cmd, does]) => (
                        <li key={cmd} className="grid gap-x-4 sm:grid-cols-2"><span><code className="code">{cmd}</code></span><span className="text-quiet">{does}</span></li>
                      ))}
                    </ul>
                  </dd>
                </div>
              ))}
            </dl>
          </section>
        ))}
      </div>
    </main>
  );
}
