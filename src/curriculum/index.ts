import { basics } from "./levels/basics";
import { branching } from "./levels/branching";
import { moving } from "./levels/moving";
import { remotes } from "./levels/remotes";
import { rewriting } from "./levels/rewriting";
import { undoing } from "./levels/undoing";

export const chapters = [basics, branching, undoing, moving, rewriting, remotes];
export const levels = chapters.flatMap((c) => c.levels);
export const findLevel = (id: string) => levels.find((l) => l.id === id);
export const nextLevel = (id: string) => levels[levels.findIndex((l) => l.id === id) + 1];
export type { Chapter, Level } from "./types";
