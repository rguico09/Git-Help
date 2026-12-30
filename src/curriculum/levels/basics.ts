import type { Chapter } from "../types";

const repo = ["git init", 'echo "Tomatoes" > soup.txt', "git add .", 'git commit -m "Add soup recipe"'];

export const basics: Chapter = {
  id: "basics",
  title: "Basics",
  summary: "Make a repository and save your first changes.",
  levels: [
    {
      id: "init-and-status",
      title: "Start a repository",
      summary: "Turn a folder into something git watches.",
      intro: [
        "Git keeps the history of a folder. That folder is called a repository, and `git init` creates one.",
        "`git status` tells you what git sees right now. It never changes anything, so run it whenever you feel unsure.",
      ],
      task: ["Create a repository in this folder.", "Ask git for its status."],
      hints: ["Both commands are in the text above.", "Type `git init`, press Enter, then type `git status`."],
      takeaway: "`git init` is needed once per project. `git status` is the command you'll use most.",
      setup: ['echo "Tomatoes" > soup.txt'],
      solution: ["git init", "git status"],
      ran: [{ pattern: /^git status/, label: "You checked the status" }],
    },
    {
      id: "staging",
      title: "Choose what to save",
      summary: "Stage one file and leave another alone.",
      intro: [
        "Saving in git takes two steps. First you put the changes you want into staging with `git add`. Then you commit them.",
        "Staging lets you save one finished thing while something else is still in progress. Here, the soup recipe is ready but the shopping list isn't.",
      ],
      task: ["Stage `soup.txt`.", "Leave `shopping.txt` where it is."],
      hints: ["`git add` takes a file name.", "Type `git add soup.txt`. If you staged too much, `undo` takes it back."],
      takeaway: "Only what is in staging goes into the next commit.",
      setup: ["git init", 'echo "Tomatoes" > soup.txt', 'echo "Milk?" > shopping.txt'],
      solution: ["git add soup.txt"],
    },
    {
      id: "first-commit",
      title: "Make your first commit",
      summary: "Save a snapshot with a message.",
      intro: [
        "A commit is a snapshot of everything in staging, with a message saying why you made it. In the graph, each commit is a station and your branch is the line through it.",
        'Write the message after `-m`, in quotes: `git commit -m "Add soup recipe"`.',
      ],
      task: ["Commit `soup.txt`, which is already staged.", "Create a file called `bread.txt`, stage it and commit it too."],
      hints: [
        'Start with `git commit -m "Add soup recipe"`.',
        'Create the file with `echo "Flour" > bread.txt`.',
        'Then run `git add bread.txt` and `git commit -m "Add bread recipe"`.',
      ],
      takeaway: "Edit, add, commit. That loop is most of everyday git.",
      setup: ["git init", 'echo "Tomatoes" > soup.txt', "git add ."],
      solution: ['git commit -m "Add soup recipe"', 'echo "Flour" > bread.txt', "git add bread.txt", 'git commit -m "Add bread recipe"'],
    },
    {
      id: "log-and-diff",
      title: "Read the history",
      summary: "See past commits and unsaved edits.",
      intro: [
        "`git log` lists commits, newest first. Add `--oneline` for a compact version.",
        "`git diff` shows edits you haven't staged. Lines starting with `+` were added and lines starting with `-` were removed. Somebody has been editing the soup recipe, so find out what changed before you save it.",
      ],
      task: ["List the commits.", "Look at the unstaged edit.", "Commit the edit."],
      hints: ["Try `git log --oneline`, then `git diff`.", 'Stage and commit with `git add soup.txt` and `git commit -m "Add basil"`.'],
      takeaway: "Reading the diff before you commit catches most mistakes.",
      setup: [...repo, 'echo "Flour" > bread.txt', "git add .", 'git commit -m "Add bread recipe"', 'echo "Basil" >> soup.txt'],
      solution: ["git log --oneline", "git diff", "git add soup.txt", 'git commit -m "Add basil"'],
      ran: [
        { pattern: /^git log/, label: "You listed the commits" },
        { pattern: /^git diff/, label: "You looked at the edit" },
      ],
    },
    {
      id: "amend",
      title: "Fix the last commit",
      summary: "Correct a message with a typo.",
      intro: [
        "The last commit message has a typo. `git commit --amend` replaces the latest commit with a corrected one.",
        "Watch the hash in the graph. Git can't edit a commit, so it makes a new one and moves the branch there. The old one fades.",
      ],
      task: ['Change the last message to exactly "Add bread recipe".'],
      hints: ['Give the new message with `-m`, as in a normal commit.', 'Type `git commit --amend -m "Add bread recipe"`.'],
      takeaway: "Amend commits you haven't shared yet. Once others have a commit, replacing it causes them trouble.",
      setup: [...repo, 'echo "Flour" > bread.txt', "git add .", 'git commit -m "Add braed recipe"'],
      solution: ['git commit --amend -m "Add bread recipe"'],
      match: { messages: true },
    },
  ],
};
