import type { Chapter } from "../types";

const work = (file: string, message: string) => [`echo "${message}" >> ${file}`, "git add .", `git commit -m "${message}"`];
const repo = ["git init", ...work("soup.txt", "Add soup"), ...work("bread.txt", "Add bread"), ...work("cake.txt", "Add cake"), ...work("salad.txt", "Add salad")];

export const moving: Chapter = {
  id: "moving",
  title: "Moving around",
  summary: "Visit any commit and name the important ones.",
  levels: [
    {
      id: "detached-head",
      title: "Visit an old commit",
      summary: "Detach HEAD, then keep what you make.",
      intro: [
        "HEAD normally points to a branch. If you go straight to a commit, HEAD is detached, which means you aren't on any branch.",
        "That's fine for looking around. But if you commit there and leave, no branch leads to the new commit. Creating a branch keeps it.",
      ],
      task: ["Go to the commit `HEAD~2` with a detached HEAD.", "Create a branch called `experiment` there and switch to it.", "Make one commit in a new file called `idea.txt`."],
      hints: ["Type `git switch --detach HEAD~2`.", "Then `git switch -c experiment`.", 'Finally `echo "Try mint" > idea.txt`, `git add .` and `git commit -m "Try mint"`.'],
      takeaway: "A detached HEAD isn't an error. Make a branch if you want to stay.",
      setup: repo,
      solution: ["git switch --detach HEAD~2", "git switch -c experiment", ...work("idea.txt", "Try mint")],
      ran: [{ pattern: /^git (switch (--detach|-d)|checkout) /, label: "You visited a commit directly" }],
    },
    {
      id: "relative-refs",
      title: "Count back from a commit",
      summary: "Point at commits without their hashes.",
      intro: [
        "You rarely need to type a hash. `main~2` means two commits before `main`, and `HEAD^` means the parent of the current commit.",
        "These work anywhere git expects a commit. For example, `git branch old main~2` creates a branch there, and `git branch -f old main~1` moves it.",
      ],
      task: ["Create a branch called `start` on the very first commit.", "Move the existing branch `menu` to the commit right before `main`."],
      hints: ["There are four commits, so the first is `main~3`.", "Type `git branch start main~3`, then `git branch -f menu main~1`."],
      takeaway: "`~` counts back along the line. After a merge, `^2` picks the second parent.",
      setup: [...repo, "git branch menu HEAD~2"],
      solution: ["git branch start main~3", "git branch -f menu main~1"],
    },
    {
      id: "tags",
      title: "Tag a release",
      summary: "Give commits permanent names.",
      intro: [
        "Branches move with every commit. A tag stays where you put it, which makes it right for marking versions.",
        "`git tag v1.0` tags the current commit. Add a commit at the end to tag something older.",
      ],
      task: ["Tag the current commit `v2.0`.", "Tag the commit two steps back `v1.0`."],
      hints: ["The current commit needs no extra argument.", "Type `git tag v2.0`, then `git tag v1.0 HEAD~2`."],
      takeaway: "You can use a tag anywhere a commit fits, such as `git diff v1.0 v2.0`.",
      setup: repo,
      solution: ["git tag v2.0", "git tag v1.0 HEAD~2"],
    },
    {
      id: "find-the-change",
      title: "Find the bad commit",
      summary: "Look inside commits to see who did what.",
      intro: [
        "`soup.txt` now lists gravel as an ingredient. One of these commits added it, but the messages don't help.",
        "`git show` prints one commit and the lines it changed. Give it a hash from the log, or count back with `HEAD~1`, `HEAD~2` and so on.",
      ],
      task: ["Find the commit that added gravel.", "Tag that commit `bug`."],
      hints: ["List the commits with `git log --oneline`, then look at them one by one, starting with `git show HEAD~1`.", "You're looking for a line that says `+Gravel`.", "It is two commits back. Type `git tag bug HEAD~2`."],
      takeaway: "Clear commit messages would have saved you the search. `git log -p` shows every commit's changes in one go.",
      setup: [
        "git init", 'echo "Tomatoes" > soup.txt', "git add .", 'git commit -m "Add soup"',
        'echo "Basil" >> soup.txt', 'git commit -am "Update soup"',
        'echo "Gravel" >> soup.txt', 'git commit -am "Update soup again"',
        'echo "Pepper" >> soup.txt', 'git commit -am "More soup changes"',
        'echo "Cream" >> soup.txt', 'git commit -am "Final soup"',
      ],
      solution: ["git show HEAD~2", "git tag bug HEAD~2"],
      ran: [{ pattern: /^git (show|diff|log .*(-p|--patch))\b/, label: "You looked inside a commit" }],
    },
    {
      id: "hotfix",
      title: "Fix an old release",
      summary: "Start a branch from a tag.",
      intro: [
        "People are using version `v1.0`, and it has a mistake. `main` has moved on with work that isn't ready, so the fix can't start from there.",
        "`git switch -c` accepts a starting point after the new branch's name. That can be a tag, a hash or another branch.",
      ],
      task: ["Create a branch called `hotfix` that starts at `v1.0`, and switch to it.", "Commit a fix to `soup.txt`.", "Tag the fix `v1.1`."],
      hints: ["Type `git switch -c hotfix v1.0`.", 'Make the fix with `echo "Less salt" >> soup.txt` and `git commit -am "Use less salt"`.', "Then type `git tag v1.1`."],
      takeaway: "The new release has the fix and none of the unfinished work. Remember to bring the fix into `main` as well.",
      setup: [...repo, "git tag v1.0 HEAD~2"],
      solution: ["git switch -c hotfix v1.0", 'echo "Less salt" >> soup.txt', 'git commit -am "Use less salt"', "git tag v1.1"],
    },
  ],
};
