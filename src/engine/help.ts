export interface CommandDoc {
  name: string;
  summary: string;
  examples: [command: string, does: string][];
}
export interface CommandGroup {
  title: string;
  commands: CommandDoc[];
}

export const reference: CommandGroup[] = [
  {
    title: "Record your work",
    commands: [
      { name: "git init", summary: "Turn the current folder into a repository.", examples: [["git init", "Start tracking this folder"]] },
      { name: "git status", summary: "See what has changed and what is staged.", examples: [["git status", "Full report"], ["git status -s", "One line per file"]] },
      { name: "git add", summary: "Put changes into staging, ready to commit.", examples: [["git add notes.txt", "Stage one file"], ["git add .", "Stage everything"]] },
      { name: "git commit", summary: "Save what is staged as a new commit.", examples: [['git commit -m "Add notes"', "Commit with a message"], ['git commit -am "Update"', "Stage tracked files and commit"], ["git commit --amend --no-edit", "Replace the last commit, keeping its message"]] },
      { name: "git rm", summary: "Delete a file and stage the removal.", examples: [["git rm old.txt", "Delete and stage"], ["git rm --cached old.txt", "Stop tracking but keep the file"]] },
    ],
  },
  {
    title: "Look around",
    commands: [
      { name: "git log", summary: "List commits, newest first.", examples: [["git log --oneline", "One line per commit"], ["git log --oneline --graph --all", "Every branch, drawn as a graph"], ["git log main..feature", "Commits on feature that main lacks"]] },
      { name: "git show", summary: "Show one commit and its changes.", examples: [["git show HEAD~1", "The commit before the latest"]] },
      { name: "git diff", summary: "Compare versions of your files.", examples: [["git diff", "Working directory against staging"], ["git diff --staged", "Staging against the last commit"], ["git diff main feature", "Two branches"]] },
      { name: "git reflog", summary: "List everywhere HEAD has been, including commits you thought you lost.", examples: [["git reflog", "Show the list"], ["git reset --hard HEAD@{1}", "Go back to the previous place"]] },
    ],
  },
  {
    title: "Branch and combine",
    commands: [
      { name: "git branch", summary: "List, create, rename or delete branches.", examples: [["git branch", "List branches"], ["git branch feature", "Create one"], ["git branch -d feature", "Delete it once merged"], ["git branch -f feature HEAD~2", "Move a branch to another commit"]] },
      { name: "git switch", summary: "Move to another branch.", examples: [["git switch main", "Go to main"], ["git switch -c feature", "Create a branch and go to it"], ["git switch --detach v1.0", "Look at a commit without a branch"]] },
      { name: "git checkout", summary: "The older command that covers both switch and restore.", examples: [["git checkout main", "Same as git switch main"], ["git checkout -b feature", "Same as git switch -c feature"]] },
      { name: "git merge", summary: "Bring another branch's commits into this one.", examples: [["git merge feature", "Merge feature into the current branch"], ["git merge --no-ff feature", "Always make a merge commit"], ["git merge --abort", "Cancel a conflicted merge"]] },
      { name: "git rebase", summary: "Replay your commits on top of another branch.", examples: [["git rebase main", "Move this branch onto main"], ["git rebase -i HEAD~3", "Reorder, squash or drop the last 3"], ["git rebase --continue", "Carry on after a conflict"]] },
      { name: "git cherry-pick", summary: "Copy one commit onto the current branch.", examples: [["git cherry-pick feature~1", "Copy the second-last commit of feature"]] },
      { name: "git tag", summary: "Give a commit a permanent name.", examples: [["git tag v1.0", "Tag the current commit"], ["git tag", "List tags"], ["git tag -d v1.0", "Delete one"]] },
    ],
  },
  {
    title: "Undo and set aside",
    commands: [
      { name: "git restore", summary: "Discard edits, or take a file out of staging.", examples: [["git restore notes.txt", "Throw away unstaged edits"], ["git restore --staged notes.txt", "Unstage, keeping the edits"]] },
      { name: "git reset", summary: "Move the current branch to another commit.", examples: [["git reset --soft HEAD~1", "Undo a commit, keep it staged"], ["git reset HEAD~1", "Undo a commit, keep the files"], ["git reset --hard HEAD~1", "Undo a commit and discard its changes"]] },
      { name: "git revert", summary: "Make a new commit that undoes an old one.", examples: [["git revert HEAD", "Undo the latest commit safely"]] },
      { name: "git stash", summary: "Set unfinished changes aside for later.", examples: [["git stash", "Set changes aside"], ["git stash list", "See what is saved"], ["git stash pop", "Bring them back"]] },
    ],
  },
  {
    title: "Work with a remote",
    commands: [
      { name: "git clone", summary: "Copy a remote repository.", examples: [["git clone https://example.com/demo.git", "Clone the practice project"]] },
      { name: "git remote", summary: "Manage the connection to a remote.", examples: [["git remote -v", "Show it"], ["git remote add origin https://example.com/demo.git", "Connect one"]] },
      { name: "git fetch", summary: "Download new commits without changing your branches.", examples: [["git fetch", "Get the latest"], ["git fetch --prune", "Also forget branches deleted there"]] },
      { name: "git pull", summary: "Fetch, then update the current branch.", examples: [["git pull", "Fetch and fast-forward"], ["git pull --no-rebase", "Fetch and merge"], ["git pull --rebase", "Fetch and replay your commits on top"]] },
      { name: "git push", summary: "Send your commits to the remote.", examples: [["git push -u origin feature", "Publish a branch and link it"], ["git push", "Send new commits"], ["git push --force-with-lease", "Overwrite, unless someone else pushed"]] },
    ],
  },
  {
    title: "Practice helpers",
    commands: [
      { name: "echo", summary: "Write a line of text to a file.", examples: [['echo "hello" > notes.txt', "Create or replace a file"], ['echo "more" >> notes.txt', "Add a line to the end"]] },
      { name: "edit", summary: "Open a file in the page's editor.", examples: [["edit notes.txt", "Edit it"]] },
      { name: "ls, cat, touch, rm", summary: "List, read, create and delete practice files.", examples: [["cat notes.txt", "Read a file"]] },
      { name: "teammate commit", summary: "Pretend a colleague pushed to the remote.", examples: [["teammate commit", "Add a commit there"], ['teammate commit -b feature -f plan.txt -t "Step 1"', "Choose branch, file and text"]] },
      { name: "undo, reset, hint, levels, clear", summary: "Take back a command, start over, get a hint, open the level map, or clear the terminal.", examples: [["undo", "Take back the last change"]] },
    ],
  },
];

export function helpText(): string {
  return reference
    .map((g) => `${g.title}\n${g.commands.map((c) => `  ${c.name.padEnd(18)} ${c.summary}`).join("\n")}`)
    .join("\n\n");
}
