import type { Chapter } from "../types";

const repo = ["git init", 'echo "Tomatoes" > soup.txt', "git add .", 'git commit -m "Add soup recipe"', 'echo "Flour" > bread.txt', "git add .", 'git commit -m "Add bread recipe"'];
const work = (file: string, message: string) => [`echo "${message}" > ${file}`, "git add .", `git commit -m "${message}"`];

export const branching: Chapter = {
  id: "branching",
  title: "Branching",
  summary: "Work on ideas side by side, then join them.",
  levels: [
    {
      id: "create-branch",
      title: "Create a branch",
      summary: "Add a second label to the graph.",
      intro: [
        "A branch is a movable label that points to a commit. Creating one is instant because nothing gets copied.",
        "`git branch dessert` creates the label but leaves you where you are. The yellow marker shows where HEAD is, which means where you are.",
      ],
      task: ["Create a branch called `dessert`.", "Stay on `main` and make one commit there."],
      hints: ["Type `git branch dessert`.", 'Change something, for example `echo "Salt" >> soup.txt`, then `git commit -am "Add salt"`.', "The `-a` in `-am` stages files git already tracks."],
      takeaway: "Only the branch you are on moves when you commit. `dessert` stayed behind.",
      setup: repo,
      solution: ["git branch dessert", 'echo "Salt" >> soup.txt', 'git commit -am "Add salt"'],
    },
    {
      id: "rename-branch",
      title: "Rename a branch",
      summary: "Fix a name without losing any work.",
      intro: [
        "You meant to call this branch `dessert`, but you typed `desert`. A branch is only a label, so renaming it doesn't touch the commits.",
        "Add `-m` to `git branch`, then give the old name and the new one. The `m` stands for move.",
      ],
      task: ["Rename `desert` to `dessert`."],
      hints: ["The old name comes first.", "Type `git branch -m desert dessert`."],
      takeaway: "If you are on the branch already, the new name alone is enough: `git branch -m dessert`.",
      setup: [...repo, "git switch -c desert", ...work("cake.txt", "Add cake")],
      solution: ["git branch -m desert dessert"],
    },
    {
      id: "switch",
      title: "Switch branches",
      summary: "Move between branches with work in progress.",
      intro: [
        "`git switch` moves you to another branch and updates your files to match. Add `-c` to create the branch as you go.",
        "You have an unfinished edit in `soup.txt` that isn't ready to commit. `git stash` sets it aside, and `git stash pop` brings it back.",
      ],
      task: ["Stash the unfinished edit.", "Create a branch called `dessert` and switch to it.", "Commit a new file called `cake.txt` there.", "Go back to `main` and bring the edit back."],
      hints: [
        "Start with `git stash`, then `git switch -c dessert`.",
        'Make the commit with `echo "Sugar" > cake.txt`, `git add cake.txt`, `git commit -m "Add cake"`.',
        "Finish with `git switch main` and `git stash pop`.",
      ],
      takeaway: "Stash when you need a clean desk for a moment. Commit when the work is worth keeping.",
      setup: [...repo, 'echo "Half an idea" >> soup.txt'],
      solution: ["git stash", "git switch -c dessert", ...work("cake.txt", "Add cake"), "git switch main", "git stash pop"],
      ran: [{ pattern: /^git stash( push)?\b(?! (pop|list|apply|drop|show))/, label: "You used the stash" }],
    },
    {
      id: "fast-forward",
      title: "Merge by fast-forward",
      summary: "Catch main up with finished work.",
      intro: [
        "The work on `dessert` is done, so bring it into `main`. Merging always changes the branch you are on, so go to `main` first.",
        "`main` hasn't gained any commits of its own since `dessert` split off. Git can simply slide the label forward. That is a fast-forward.",
      ],
      task: ["Switch to `main`.", "Merge `dessert` into it."],
      hints: ["Which branch should change? Be on that one.", "Type `git switch main`, then `git merge dessert`."],
      takeaway: "No new commit was needed because nothing had to be combined.",
      setup: [...repo, "git switch -c dessert", ...work("cake.txt", "Add cake"), ...work("tart.txt", "Add tart")],
      solution: ["git switch main", "git merge dessert"],
    },
    {
      id: "merge-commit",
      title: "Make a merge commit",
      summary: "Join two lines that both moved on.",
      intro: [
        "This time both branches have new commits. Sliding the label forward would lose the work on `main`, so git makes a merge commit instead.",
        "A merge commit has two parents. In the graph it's the interchange where two lines meet.",
      ],
      task: ["Merge `dessert` into `main`."],
      hints: ["You are already on `main`.", "Type `git merge dessert`."],
      takeaway: "Git combined both sides by itself because they touched different files.",
      setup: [...repo, "git switch -c dessert", ...work("cake.txt", "Add cake"), "git switch main", ...work("salad.txt", "Add salad")],
      solution: ["git merge dessert"],
    },
    {
      id: "no-ff",
      title: "Keep a branch visible",
      summary: "Ask for a merge commit when git wouldn't make one.",
      intro: [
        "`main` hasn't moved since `dessert` split off, so a normal merge would fast-forward. Afterwards, nothing would show that the two commits were made together.",
        "Adding `--no-ff` to `git merge` makes a merge commit anyway. Some teams prefer this because each finished feature stays visible in the graph.",
      ],
      task: ["Merge `dessert` into `main` with a merge commit."],
      hints: ["You are already on `main`.", "Type `git merge --no-ff dessert`. If you fast-forwarded by mistake, `undo` takes it back."],
      takeaway: "A merge commit also makes it easy to undo the whole feature later.",
      setup: [...repo, "git switch -c dessert", ...work("cake.txt", "Add cake"), ...work("tart.txt", "Add tart"), "git switch main"],
      solution: ["git merge --no-ff dessert"],
    },
    {
      id: "delete-branch",
      title: "Delete old branches",
      summary: "Tidy up, and see when git stops you.",
      intro: [
        "Once a branch is merged, its label has done its job. `git branch -d` deletes it and leaves the commits alone.",
        "If a branch has commits that aren't merged, `-d` refuses, because you could lose them. Use `-D` when you really mean it.",
      ],
      task: ["Delete `dessert`, which is merged.", "Delete `bad-idea`, which was never merged."],
      hints: ["Start with `git branch -d dessert`.", "Try `git branch -d bad-idea`, read the message, then use `-D`."],
      takeaway: "Try `-d` first. A refusal tells you there is unmerged work.",
      setup: [...repo, "git switch -c dessert", ...work("cake.txt", "Add cake"), "git switch main", "git merge dessert", "git switch -c bad-idea", ...work("jelly.txt", "Add fish jelly"), "git switch main"],
      solution: ["git branch -d dessert", "git branch -D bad-idea"],
    },
  ],
};
