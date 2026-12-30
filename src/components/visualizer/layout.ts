/** Lays commits out like a transit map: time runs left to right, and each branch is a line. */
import { get, headId, reachable, type Commit, type RemoteRepo, type RepoState } from "@/engine";

export const COLUMN = 116;
const LEFT = 64;
const NODE_SPACE = 74;
const SIGN = 24;
const MAX_LOST = 8;
export const LINE_COLORS = 6;

export interface Sign {
  name: string;
  kind: "head" | "branch" | "remote" | "tag";
  current?: boolean;
  color: number;
}
export interface GraphNode {
  id: string;
  commit: Commit;
  x: number;
  y: number;
  color: number;
  signs: Sign[];
  isHead: boolean;
  /** No branch or tag leads here any more. */
  lost: boolean;
}
export interface GraphEdge {
  key: string;
  d: string;
  color: number;
  lost: boolean;
}
export interface Graph {
  nodes: GraphNode[];
  edges: GraphEdge[];
  width: number;
  height: number;
}

export interface GraphInput {
  commits: Record<string, Commit>;
  branches: Record<string, string>;
  tags?: Record<string, string>;
  remoteRefs?: Record<string, string>;
  head?: string | null;
  currentBranch?: string | null;
  alive: Set<string>;
}

export const localGraph = (s: RepoState): GraphInput => ({
  commits: s.commits,
  branches: s.branches,
  tags: s.tags,
  remoteRefs: s.remoteRefs,
  head: headId(s),
  currentBranch: s.head.type === "branch" ? s.head.name : null,
  alive: reachable(s),
});

export function remoteGraph(r: RemoteRepo): GraphInput {
  const alive = new Set<string>();
  const queue = [...Object.values(r.branches), ...Object.values(r.tags)];
  while (queue.length) {
    const id = queue.pop()!;
    if (alive.has(id)) continue;
    alive.add(id);
    queue.push(...r.commits[id].parents);
  }
  return { commits: r.commits, branches: r.branches, tags: r.tags, alive };
}

/**
 * main is always the first colour. Other names prefer the same colour everywhere, and move to
 * the next free one when two branches on a map would match.
 */
function colorNames(names: string[]): (name: string) => number {
  const colors = new Map<string, number>([["main", 0], ["master", 0]]);
  const short = (name: string) => name.replace(/^origin\//, "");
  for (const name of names.map(short)) {
    if (colors.has(name)) continue;
    const used = new Set(colors.values());
    let color = preferredColor(name);
    for (let i = 1; i < LINE_COLORS && used.has(color); i++) color = 1 + (color % (LINE_COLORS - 1));
    colors.set(name, color);
  }
  return (name) => colors.get(short(name)) ?? 1;
}

function preferredColor(short: string): number {
  let h = 0;
  for (let i = 0; i < short.length; i++) h = (h * 31 + short.charCodeAt(i)) >>> 0;
  return 1 + (h % (LINE_COLORS - 1));
}

interface MapLine {
  ids: string[];
  color: number;
  from: number;
  to: number;
  lane: number;
}

export function layoutGraph(input: GraphInput): Graph {
  const { commits, branches, tags = {}, remoteRefs = {}, head, currentBranch, alive } = input;
  const colorOf = colorNames([...Object.keys(branches), ...Object.keys(remoteRefs)]);
  const bySeq = Object.values(commits).sort((a, b) => a.seq - b.seq);
  const lostIds = bySeq.filter((c) => !alive.has(c.id)).slice(-MAX_LOST).map((c) => c.id);
  const shown = new Set([...alive, ...lostIds]);
  const visible = bySeq.filter((c) => shown.has(c.id));
  if (!visible.length) return { nodes: [], edges: [], width: 0, height: 0 };

  const column = new Map<string, number>();
  for (const c of visible) column.set(c.id, Math.max(-1, ...c.parents.map((p) => column.get(p) ?? -1)) + 1);

  // Walk back from each tip, giving every commit to the first line that reaches it.
  const lines: MapLine[] = [];
  const lineOf = new Map<string, MapLine>();
  const claim = (tip: string | undefined | null, color: number) => {
    const ids: string[] = [];
    for (let id = tip; id && shown.has(id) && !lineOf.has(id); id = commits[id].parents[0]) {
      ids.push(id);
      lineOf.set(id, { ids: [], color: 0, from: 0, to: 0, lane: 0 });
    }
    if (!ids.length) return;
    const line: MapLine = { ids, color, from: column.get(ids[ids.length - 1])!, to: column.get(ids[0])!, lane: 0 };
    ids.forEach((id) => lineOf.set(id, line));
    lines.push(line);
  };
  const order = (names: string[]) => names.sort((a, b) => Number(colorOf(a) !== 0) - Number(colorOf(b) !== 0) || a.localeCompare(b));
  for (const b of order(Object.keys(branches))) claim(branches[b], colorOf(b));
  for (const r of order(Object.keys(remoteRefs))) claim(remoteRefs[r], colorOf(r));
  for (const t of Object.values(tags)) claim(t, 1);
  claim(head, 2);
  for (const c of [...visible].reverse()) if (alive.has(c.id)) claim(c.id, 1 + (c.seq % (LINE_COLORS - 1)));
  for (const c of [...visible].reverse()) claim(c.id, 1 + (c.seq % (LINE_COLORS - 1)));

  // A line needs its lane from where it leaves its parent to where it is merged.
  for (const line of lines) {
    const start = commits[line.ids[line.ids.length - 1]];
    const parents = start.parents.filter((p) => column.has(p)).map((p) => column.get(p)! + 1);
    line.from = Math.min(line.from, ...parents);
    for (const c of visible) if (c.parents.slice(1).some((p) => lineOf.get(p) === line)) line.to = Math.max(line.to, column.get(c.id)! - 1);
    for (let lane = 0; ; lane++) {
      const clash = lines.some((o) => o !== line && o.lane === lane && lines.indexOf(o) < lines.indexOf(line) && o.from <= line.to && line.from <= o.to);
      if (!clash) {
        line.lane = lane;
        break;
      }
    }
  }

  const signsAt = (id: string): Sign[] => {
    const at = (r: Record<string, string>) => Object.keys(r).filter((n) => r[n] === id).sort();
    const signs: Sign[] = [];
    if (id === head) signs.push({ name: "HEAD", kind: "head", color: -1 });
    for (const n of at(branches).sort((a, b) => Number(b === currentBranch) - Number(a === currentBranch))) signs.push({ name: n, kind: "branch", current: n === currentBranch, color: colorOf(n) });
    for (const n of at(remoteRefs)) signs.push({ name: n, kind: "remote", color: colorOf(n) });
    for (const n of at(tags)) signs.push({ name: n, kind: "tag", color: -1 });
    return signs;
  };
  const signs = new Map(visible.map((c) => [c.id, signsAt(c.id)]));

  // Lanes grow to fit the tallest stack of signs in them.
  const laneCount = Math.max(...lines.map((l) => l.lane)) + 1;
  const laneY: number[] = [];
  let y = 0;
  for (let lane = 0; lane < laneCount; lane++) {
    const tallest = Math.max(0, ...lines.filter((l) => l.lane === lane).flatMap((l) => l.ids.map((id) => signs.get(id)!.length)));
    y += tallest * SIGN + 26;
    laneY.push(y);
    y += NODE_SPACE - 26;
  }

  const nodes = visible.map((commit): GraphNode => {
    const line = lineOf.get(commit.id)!;
    return {
      id: commit.id,
      commit,
      x: LEFT + column.get(commit.id)! * COLUMN,
      y: laneY[line.lane],
      color: line.color,
      signs: signs.get(commit.id)!,
      isHead: commit.id === head,
      lost: !alive.has(commit.id),
    };
  });
  const nodeOf = new Map(nodes.map((n) => [n.id, n]));
  const edges = nodes.flatMap((child) =>
    child.commit.parents.flatMap((p, i): GraphEdge[] => {
      const parent = nodeOf.get(p);
      if (!parent) return [];
      return [{ key: `${p}-${child.id}`, d: route(parent, child, i > 0), color: i > 0 ? parent.color : child.color, lost: child.lost }];
    }),
  );
  return { nodes, edges, width: LEFT * 2 + Math.max(...column.values()) * COLUMN, height: y };
}

/**
 * Horizontal runs joined by one diagonal, as on a transit map. Every path has the same commands,
 * so it can be animated from one shape to another.
 */
function route(a: { x: number; y: number }, b: { x: number; y: number }, merging: boolean): string {
  const dy = b.y - a.y;
  const slope = Math.min(COLUMN - 44, Math.max(36, Math.abs(dy)));
  const start = merging ? b.x - slope - 14 : a.x + 14;
  const end = start + slope;
  const r = 9;
  const steep = dy === 0 ? 0 : (r * dy) / slope;
  return `M ${a.x} ${a.y} L ${start - r} ${a.y} Q ${start} ${a.y} ${start + r} ${a.y + steep} L ${end - r} ${b.y - steep} Q ${end} ${b.y} ${end + r} ${b.y} L ${b.x} ${b.y}`;
}

export function describeGraph(input: GraphInput, name: string): string {
  const count = [...input.alive].length;
  if (!count) return `${name}: no commits yet.`;
  const refs = Object.entries(input.branches).map(([b, id]) => `${b} at ${id}, ${get(input.commits, id)!.message.split("\n")[0]}`);
  const where = input.head === undefined ? "" : input.currentBranch ? ` You are on ${input.currentBranch}.` : ` HEAD is detached at ${input.head}.`;
  return `${name}: ${count} ${count === 1 ? "commit" : "commits"}. Branches: ${refs.join("; ")}.${where}`;
}
