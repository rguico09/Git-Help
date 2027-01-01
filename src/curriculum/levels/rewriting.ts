import type { Chapter } from "../types";

const work = (file: string, message: string) => [`echo "${message}" >> ${file}`, "git add .", `git commit -m "${message}"`];
const repo = ["git init", ...work("soup.txt", "Add soup"), ...work("bread.txt", "Add bread")];
const clash = [
  "git init", 'echo "Serves 2" > soup.txt', "git add .", 'git commit -m "Add soup"',
  "git switch -c party", 'echo "Serves 20" > soup.txt', 'git commit -am "Cook for a party"',
  "git switch main", 'echo "Serves 4" > soup.txt', 'git commit -am "Cook for the family"',
];

export const rewriting: Chapter = {
  id: "rewriting",
  title: "Rewriting and conflicts",
  summary: "Tidy up history and settle disagreements.",
  levels: [
    {
      id: "rebase",
      title: "Rebase a branch",
      summary: "Replay your work on top of main.",
      intro: [
        "Merging joins two lines. Rebasing moves one line so it starts from the end of the other, which leaves a straight history.",
        "`git rebase main` takes the commits on your branch and replays them on top of `main`. The replayed commits are copies with new hashes, and the originals fade.",
      ],
      task: ["Rebase `dessert` onto `main`.", "Then fast-forward `main` to include it."],
      hints: ["You are on `dessert`, so type `git rebase main`.", "Then `git switch main` and `git merge dessert`."],
      takeaway: "Rebase your own unshared branches. Don't rebase commits other people are building on.",
      setup: [...repo, "git switch -c dessert", ...work("cake.txt", "Add cake"), ...work("tart.txt", "Add tart"), "git switch main", ...work("salad.txt", "Add salad"), "git switch dessert"],
      solution: ["git rebase main", "git switch main", "git merge dessert"],
    },
    {
      id: "rebase-onto",
      title: "Move a branch elsewhere",
      summary: "Detach your work from the wrong starting point.",
      intro: [
        "You started `dessert` from `experiments` by mistake. It should have started from `main`. A plain `git rebase main` would bring the experiments along too.",
        "`git rebase --onto main experiments` means: take the commits that come after `experiments`, and replay them on `main`.",
      ],
      task: ["Move the two `dessert` commits onto `main`, without the experiments."],
      hints: ["You are already on `dessert`.", "The new base comes first, then the branch to leave behind.", "Type `git rebase --onto main experiments`."],
      takeaway: "Read it as: onto here, starting after there.",
      setup: [...repo, "git switch -c experiments", ...work("foam.txt", "Try foam"), ...work("smoke.txt", "Try smoke"), "git switch -c dessert", ...work("cake.txt", "Add cake"), ...work("tart.txt", "Add tart")],
      solution: ["git rebase --onto main experiments"],
    },
    {
      id: "cherry-pick",
      title: "Copy a single commit",
      summary: "Take one commit and leave the rest.",
      intro: [
        "The `experiments` branch has three commits. Only the middle one, \"Fix oven temperature\", is ready for `main`.",
        "`git cherry-pick` copies one commit onto the branch you are on.",
      ],
      task: ["Copy \"Fix oven temperature\" onto `main`."],
      hints: ["It is one before the end of the branch, so `experiments~1`.", "Type `git cherry-pick experiments~1`."],
      takeaway: "Handy for getting one fix out of a branch that isn't finished.",
      setup: [...repo, "git switch -c experiments", ...work("foam.txt", "Try foam"), ...work("oven.txt", "Fix oven temperature"), ...work("smoke.txt", "Try smoke"), "git switch main"],
      solution: ["git cherry-pick experiments~1"],
    },
    {
      id: "interactive-rebase",
      title: "Clean up before sharing",
      summary: "Squash and drop commits.",
      intro: [
        "Your last three commits are messy. One is a tiny fix to the commit before it, and one is debugging you don't want to keep.",
        "`git rebase -i HEAD~3` opens a list of the last three commits. `squash` folds a commit into the one above it, and `drop` removes it.",
      ],
      task: ["Squash \"Fix cake typo\" into \"Add cake\".", "Drop \"Debug notes\"."],
      hints: ["Type `git rebase -i HEAD~3` to open the list.", "Leave the first as pick, set the second to squash and the third to drop. Then choose Start rebase."],
      takeaway: "Nobody has to see how messy the work was. They get one clear commit.",
      setup: [...repo, ...work("cake.txt", "Add cake"), ...work("cake.txt", "Fix cake typo"), ...work("debug.txt", "Debug notes")],
      solution: [{ onto: "HEAD~3", plan: ["pick", "squash", "drop"] }],
    },
    {
      id: "abort-merge",
      title: "Back out of a merge",
      summary: "Cancel a conflict and return to safety.",
      intro: [
        "You are in the middle of a merge. `main` and `party` disagree about `soup.txt`, and you'd rather ask someone before choosing.",
        "You don't have to finish. `git merge --abort` puts everything back to how it was before the merge began.",
      ],
      task: ["Check the status to see what state you are in.", "Cancel the merge."],
      hints: ["Type `git status` and read what git suggests.", "Then type `git merge --abort`."],
      takeaway: "Rebase, cherry-pick and revert all have `--abort` too, so trying one is low risk.",
      setup: [...clash, "git merge party"],
      solution: ["git status", "git merge --abort"],
      ran: [{ pattern: /^git status/, label: "You checked the status" }],
    },
    {
      id: "merge-conflict",
      title: "Resolve a merge conflict",
      summary: "Decide when both sides changed a line.",
      intro: [
        "`main` says the soup serves 4 and `party` says it serves 20. Git can't know which is right, so the merge pauses and asks you.",
        "Git writes both versions into the file. Your side is between `<<<<<<<` and `=======`, and the incoming side is between `=======` and `>>>>>>>`.",
        "Edit the file so it says what you want, with the marker lines removed. Then stage it and commit.",
      ],
      task: ["Merge `party` into `main`.", "Fix `soup.txt` and finish the merge."],
      hints: [
        "Start with `git merge party`, then open the file with `edit soup.txt`.",
        "You can also replace the whole file: `echo \"Serves 12\" > soup.txt`.",
        "Then run `git add soup.txt` and `git commit`.",
      ],
      takeaway: "A conflict is a question, not a failure. `git merge --abort` always gets you out.",
      setup: clash,
      solution: ["git merge party", 'echo "Serves 12" > soup.txt', "git add soup.txt", "git commit"],
    },
    {
      id: "rebase-conflict",
      title: "Resolve a rebase conflict",
      summary: "Settle a conflict in the middle of a rebase.",
      intro: [
        "A rebase replays commits one at a time, so it can pause on any of them. You fix the file and stage it as before.",
        "The difference is how you finish. Run `git rebase --continue` and git carries on with the remaining commits.",
      ],
      task: ["Rebase `party` onto `main`.", "Resolve the conflict and let the rebase finish."],
      hints: ["You are on `party`, so type `git rebase main`.", 'Fix the file with `edit soup.txt` or `echo "Serves 24" > soup.txt`, then `git add soup.txt`.', "Finish with `git rebase --continue`."],
      takeaway: "Lost track? `git status` says what to do next, and `git rebase --abort` starts over.",
      setup: [...clash, "git switch party", ...work("games.txt", "Plan party games")],
      solution: ["git rebase main", 'echo "Serves 24" > soup.txt', "git add soup.txt", "git rebase --continue"],
    },
  ],
};
