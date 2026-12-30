import type { Chapter } from "../types";

const repo = ["git init", 'echo "Tomatoes" > soup.txt', "git add .", 'git commit -m "Add soup recipe"'];
const work = (file: string, message: string) => [`echo "${message}" >> ${file}`, "git add .", `git commit -m "${message}"`];

export const undoing: Chapter = {
  id: "undoing",
  title: "Undoing",
  summary: "Take back edits, staging and commits.",
  levels: [
    {
      id: "restore",
      title: "Throw away an edit",
      summary: "Get a file back to how it was.",
      intro: [
        "Somebody ruined `soup.txt`. `git restore` puts a file back to its last staged or committed version.",
        "Be careful with this one. The edits were never saved in git, so it can't bring them back afterwards.",
      ],
      task: ["Restore `soup.txt`.", "Keep the edit in `bread.txt`."],
      hints: ["Name only the file you want to restore.", "Type `git restore soup.txt`."],
      takeaway: "`git restore .` does this for every file. Check `git status` first.",
      setup: [...repo, ...work("bread.txt", "Flour"), 'echo "Gravel" > soup.txt', 'echo "Yeast" >> bread.txt'],
      solution: ["git restore soup.txt"],
      match: { content: "exact" },
    },
    {
      id: "unstage",
      title: "Take a file out of staging",
      summary: "Unstage something without losing it.",
      intro: [
        "You ran `git add .` and it also picked up `secrets.txt`. That file shouldn't be in the next commit.",
        "`git restore --staged` moves a file out of staging. The file itself doesn't change.",
      ],
      task: ["Unstage `secrets.txt`.", "Commit the bread recipe, which is still staged."],
      hints: ["Type `git restore --staged secrets.txt`.", 'Then run `git commit -m "Add bread recipe"`.'],
      takeaway: "With `--staged` your edits are safe. Without it, they are overwritten.",
      setup: [...repo, 'echo "Flour" > bread.txt', 'echo "Password123" > secrets.txt', "git add ."],
      solution: ["git restore --staged secrets.txt", 'git commit -m "Add bread recipe"'],
    },
    {
      id: "reset",
      title: "Undo commits with reset",
      summary: "Move a branch back, in three ways.",
      intro: [
        "`git reset` moves the current branch to another commit. `HEAD~1` means one commit before the current one.",
        "The options decide what happens to the changes you undo. `--soft` keeps them staged. The default keeps them in your files but unstaged. `--hard` throws them away.",
        "The last commit here is rubbish. The one before it is good but was committed too early.",
      ],
      task: ["Remove the last commit and its changes completely.", "Undo the commit before it, but keep `bread.txt` staged."],
      hints: ["The first one needs `--hard`, the second needs `--soft`.", "Type `git reset --hard HEAD~1`, then `git reset --soft HEAD~1`."],
      takeaway: "Think of the three modes as how far the undo reaches: the branch, then staging, then your files.",
      setup: [...repo, ...work("bread.txt", "Flour"), ...work("rubbish.txt", "Asdf")],
      solution: ["git reset --hard HEAD~1", "git reset --soft HEAD~1"],
    },
    {
      id: "revert",
      title: "Undo safely with revert",
      summary: "Cancel an old commit without rewriting history.",
      intro: [
        "Reset removes commits from a branch. That's a problem if other people already have them.",
        "`git revert` makes a new commit that does the opposite of an old one. History only grows, so it's safe on shared branches. Here, the salt was a mistake, but the bread added after it was not.",
      ],
      task: ["Revert the commit called \"Add far too much salt\"."],
      hints: ["It is the commit before the latest one.", "Type `git revert HEAD~1`."],
      takeaway: "Use reset for commits only you have, and revert for commits you have shared.",
      setup: [...repo, 'echo "Salt x100" >> soup.txt', 'git commit -am "Add far too much salt"', ...work("bread.txt", "Flour")],
      solution: ["git revert HEAD~1"],
      match: { content: "exact" },
    },
    {
      id: "reflog",
      title: "Recover a lost commit",
      summary: "Use the reflog as a safety net.",
      intro: [
        "Someone ran `git reset --hard` one step too far, and the bread recipe has vanished. It isn't really gone. In the graph it's the faded commit that no branch leads to.",
        "`git reflog` lists every place HEAD has been. `HEAD@{1}` means where HEAD was one move ago.",
      ],
      task: ["Find the lost commit in the reflog.", "Move `main` back to it."],
      hints: ["Run `git reflog` and look for \"Add bread recipe\".", "Type `git reset --hard HEAD@{1}`, or use the commit's hash."],
      takeaway: "If you committed it, you can almost always get it back.",
      setup: [...repo, 'echo "Flour" > bread.txt', "git add .", 'git commit -m "Add bread recipe"', "git reset --hard HEAD~1"],
      solution: ["git reflog", "git reset --hard HEAD@{1}"],
      ran: [{ pattern: /^git reflog/, label: "You read the reflog" }],
    },
  ],
};
