import type { Result } from "@/engine";

export { play, playFrom, runStep, type Step } from "@/curriculum/run";
export const text = (r: Result) => r.output.map((l) => l.text).join("\n");
export const base = ["git init", 'echo "one" > a.txt', "git add .", 'git commit -m "first"'];
