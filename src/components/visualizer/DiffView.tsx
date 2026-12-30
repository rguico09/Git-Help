import { diffLines, diffTrees } from "@/engine/diff";
import { get, type Files } from "@/engine";

const tone = { "+": "bg-good/15 text-good", "-": "bg-bad/15 text-bad", " ": "" };

export function DiffView({ before, after }: { before: Files; after: Files }) {
  const changes = diffTrees(before, after);
  if (!changes.length) return <p className="text-quiet">No files changed.</p>;
  return changes.map(({ path, kind }) => {
    const ops = diffLines(get(before, path) ?? "", get(after, path) ?? "");
    return (
      <section key={path} className="mb-4 last:mb-0">
        <h3 className="mb-1.5 font-mono text-sm">
          {path} <span className="font-normal text-quiet">{{ A: "added", M: "changed", D: "deleted" }[kind]}</span>
        </h3>
        <pre className="overflow-x-auto rounded-md border border-rule bg-ground py-2 font-mono text-sm">
          {ops.length ? (
            ops.map((op, i) => (
              <div key={i} className={`px-3 ${tone[op.type]}`}>
                {op.type} {op.text}
              </div>
            ))
          ) : (
            <div className="px-3 text-quiet">(empty file)</div>
          )}
        </pre>
      </section>
    );
  });
}
