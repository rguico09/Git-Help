"use client";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { useEffect, useMemo, useRef } from "react";
import type { Commit } from "@/engine";
import { describeGraph, layoutGraph, type GraphInput, type GraphNode, type Sign } from "./layout";

const lineColor = (c: number) => `var(--line-${c})`;
const shorten = (t: string, n: number) => (t.length > n ? `${t.slice(0, n - 1)}…` : t);
const SIGN_TEXT = 15;
/** A background-coloured outline keeps names readable where a line passes behind them. */
const halo = { stroke: "var(--map, var(--paper))", strokeWidth: 5, strokeLinejoin: "round", paintOrder: "stroke" } as const;

function SignPost({ sign, y }: { sign: Sign; y: number }) {
  const label = shorten(sign.name, SIGN_TEXT);
  const w = label.length * 7.3 + 16;
  const style = {
    head: { fill: "var(--signal)", text: "var(--signal-ink)", stroke: "var(--signal)" },
    branch: { fill: lineColor(sign.color), text: "var(--on-line)", stroke: lineColor(sign.color) },
    remote: { fill: "var(--paper)", text: "var(--ink)", stroke: lineColor(sign.color) },
    tag: { fill: "var(--paper)", text: "var(--ink)", stroke: "var(--ink)" },
  }[sign.kind];
  return (
    <g transform={`translate(0 ${y})`}>
      <title>{sign.name}</title>
      <rect x={-w / 2} y={-10} width={w} height={20} rx={sign.kind === "tag" ? 0 : 4} fill={style.fill} stroke={style.stroke} strokeWidth={2} strokeDasharray={sign.kind === "remote" ? "4 2" : undefined} />
      <text y={4.5} textAnchor="middle" fontSize={12} fontWeight={700} fill={style.text}>
        {label}
      </text>
    </g>
  );
}

export function CommitGraph({ input, name, highlight, copiedFrom, animate = true, scale = 1, onSelect, emptyText }: {
  input: GraphInput;
  name: string;
  /** Commits the last command read. */
  highlight?: string[];
  /** New commit id to the commit it was copied from, so copies travel from the original. */
  copiedFrom?: Record<string, string>;
  animate?: boolean;
  scale?: number;
  onSelect?: (commit: Commit) => void;
  emptyText: string;
}) {
  const graph = useMemo(() => layoutGraph(input), [input]);
  const still = useReducedMotion() || !animate;
  const move = still ? { duration: 0 } : { type: "spring" as const, stiffness: 170, damping: 24 };
  const scroller = useRef<HTMLDivElement>(null);
  const byId = new Map(graph.nodes.map((n) => [n.id, n]));
  const focus = graph.nodes.find((n) => n.isHead) ?? graph.nodes[graph.nodes.length - 1];
  const focusX = focus?.x ?? 0;
  const focusY = focus?.y ?? 0;

  useEffect(() => {
    const el = scroller.current;
    el?.scrollTo?.({ left: focusX * scale - el.clientWidth * 0.65, top: focusY * scale - el.clientHeight * 0.6, behavior: still ? "auto" : "smooth" });
  }, [focusX, focusY, scale, still]);

  const from = (n: GraphNode) => {
    const source = byId.get(copiedFrom?.[n.id] ?? n.commit.parents[0] ?? "");
    return source ? { x: source.x, y: source.y } : { x: n.x, y: n.y };
  };

  if (!graph.nodes.length) return <p className="grid h-full min-h-24 place-items-center p-6 text-center text-quiet">{emptyText}</p>;
  return (
    <div ref={scroller} className="flex h-full overflow-auto">
      <p className="sr-only">{describeGraph(input, name)}</p>
      <svg width={graph.width * scale} height={graph.height * scale} viewBox={`0 0 ${graph.width} ${graph.height}`} className="m-auto shrink-0" role="group" aria-label={`Map of ${name}`}>
        <AnimatePresence initial={false}>
          {graph.edges.map((e) => (
            <motion.path
              key={e.key}
              initial={{ d: e.d, pathLength: 0, opacity: 0 }}
              animate={{ d: e.d, pathLength: 1, opacity: e.lost ? 0.28 : 1 }}
              exit={{ opacity: 0 }}
              transition={move}
              fill="none"
              stroke={lineColor(e.color)}
              strokeWidth={8}
              strokeLinejoin="round"
            />
          ))}
          {graph.nodes.map((n) => {
            const read = highlight?.includes(n.id);
            const title = n.commit.message.split("\n")[0];
            return (
              <motion.g
                key={n.id}
                data-commit={n.id}
                data-lost={n.lost || undefined}
                initial={{ ...from(n), opacity: 0 }}
                animate={{ x: n.x, y: n.y, opacity: n.lost ? 0.42 : 1 }}
                exit={{ opacity: 0 }}
                transition={move}
                {...(onSelect && {
                  role: "button",
                  tabIndex: 0,
                  className: "cursor-pointer",
                  "aria-label": `Commit ${n.id}, ${title}${n.lost ? ", no branch leads here" : ""}`,
                  onClick: () => onSelect(n.commit),
                  onKeyDown: (e: React.KeyboardEvent) => {
                    if (e.key !== "Enter" && e.key !== " ") return;
                    e.preventDefault();
                    onSelect(n.commit);
                  },
                })}
              >
                <title>{n.lost ? `${title} (no branch leads here any more)` : title}</title>
                {read && <circle r={19} fill="var(--signal)" opacity={0.45} />}
                <circle r={n.commit.parents.length > 1 ? 13 : 10.5} fill={n.isHead ? "var(--signal)" : "var(--paper)"} stroke="var(--ink)" strokeWidth={4} strokeDasharray={n.lost ? "4 3" : undefined} />
                {n.commit.parents.length > 1 && <circle r={5} fill="none" stroke="var(--ink)" strokeWidth={2.5} />}
                <text y={29} textAnchor="middle" fontSize={12.5} fontWeight={600} fill="var(--ink)" {...halo}>
                  {shorten(title, 16)}
                </text>
                <text y={43} textAnchor="middle" fontSize={11} className="font-mono" fill="var(--quiet)" {...halo}>
                  {n.id}
                </text>
                {[...n.signs].reverse().map((sign, i) => (
                  <SignPost key={`${sign.kind}-${sign.name}`} sign={sign} y={-28 - i * 24} />
                ))}
              </motion.g>
            );
          })}
        </AnimatePresence>
      </svg>
    </div>
  );
}
