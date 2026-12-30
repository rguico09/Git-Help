import { get, headId } from "./repo";
import { GitError, type RepoState } from "./types";

/** Resolves HEAD~2, main^, origin/main, HEAD@{1}, tags and short hashes to a commit id. */
export function tryResolve(s: RepoState, rev: string): string | null {
  const m = /^(.*?)((?:~\d*|\^\d*|@\{\d+\})*)$/.exec(rev);
  if (!m) return null;
  const [, rawBase, suffix] = m;
  const base = rawBase || (suffix.startsWith("@{") ? "HEAD" : "");
  let id: string | null;
  if (base === "HEAD" || base === "@") id = headId(s);
  else id = get(s.branches, base) ?? get(s.tags, base) ?? get(s.remoteRefs, base) ?? null;
  if (!id && /^[0-9a-f]{4,40}$/i.test(base)) {
    const hits = Object.keys(s.commits).filter((c) => c.startsWith(base.toLowerCase()));
    if (hits.length === 1) id = hits[0];
  }
  for (const [part] of suffix.matchAll(/~\d*|\^\d*|@\{\d+\}/g)) {
    if (!id) return null;
    if (part.startsWith("@")) {
      if (base !== "HEAD" && base !== "@") return null;
      id = s.reflog[Number(part.slice(2, -1))]?.id ?? null;
      continue;
    }
    const n: number = part.length > 1 ? Number(part.slice(1)) : 1;
    if (part.startsWith("~")) {
      if (n > s.seq) return null;
      for (let i = 0; i < n && id; i++) id = s.commits[id].parents[0] ?? null;
    } else if (n > 0) id = s.commits[id].parents[n - 1] ?? null;
  }
  return id;
}

export function resolve(s: RepoState, rev: string): string {
  const id = tryResolve(s, rev);
  if (id) return id;
  if (/[~^]/.test(rev) && tryResolve(s, rev.replace(/[~^].*$/, "")))
    throw new GitError(`fatal: '${rev}' goes back further than your history does.`, 'Run "git log --oneline" to count your commits.');
  throw new GitError(
    `fatal: '${rev}' isn't a branch, tag or commit in this repository.`,
    'Run "git log --oneline --all" to see what you can refer to.',
  );
}

export function checkRefName(name: string, kind: string) {
  if (
    !/^[A-Za-z0-9_][A-Za-z0-9._/-]*$/.test(name) ||
    /\.\.|\/\/|\/\.|\.lock$|[/.]$/.test(name) ||
    ["HEAD", "__proto__"].includes(name) ||
    name.length > 60
  )
    throw new GitError(`fatal: '${name}' is not a valid ${kind} name.`, "Use letters, numbers, dashes and slashes, for example feature/login.");
}
