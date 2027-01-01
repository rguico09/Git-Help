import type { Chapter } from "../types";

const work = (file: string, message: string) => [`echo "${message}" >> ${file}`, "git add .", `git commit -m "${message}"`];
const cloned = ["git clone https://example.com/cookbook.git"];
const mate = (file: string, message: string) => `teammate commit -f ${file} -m "${message}" -t "${message}"`;

export const remotes: Chapter = {
  id: "remotes",
  title: "Remotes",
  summary: "Share work and keep up with a team.",
  levels: [
    {
      id: "clone",
      title: "Clone a project",
      summary: "Get your own copy of a repository.",
      intro: [
        "A remote is a copy of the repository somewhere else, such as on GitHub. `git clone` downloads all of it, including the history.",
        "Everything is simulated here, so no real address is contacted. After cloning, the remote appears as a second map.",
      ],
      task: ["Clone `https://example.com/cookbook.git`.", "List the remotes your copy knows about."],
      hints: ["Type `git clone https://example.com/cookbook.git`.", "Then `git remote -v`."],
      takeaway: "`origin` is just the default nickname for the place you cloned from.",
      setup: [],
      solution: [...cloned, "git remote -v"],
      ran: [{ pattern: /^git remote/, label: "You listed the remotes" }],
    },
    {
      id: "fetch-and-pull",
      title: "Get new commits",
      summary: "Tell fetch and pull apart.",
      intro: [
        "A teammate has pushed two commits. `git fetch` downloads them and moves `origin/main`, which is your record of where the remote's `main` is. Your own `main` stays put.",
        "`git pull` does a fetch and then merges. Fetching first lets you look before anything changes.",
      ],
      task: ["Fetch, and watch `origin/main` move.", "Pull to bring your own `main` up to date."],
      hints: ["Type `git fetch`.", "Then type `git pull`."],
      takeaway: "Fetch is always safe. Pull is fetch plus merge.",
      setup: [...cloned, mate("curry.txt", "Add curry"), mate("rice.txt", "Add rice")],
      solution: ["git fetch", "git pull"],
      ran: [{ pattern: /^git fetch/, label: "You fetched first" }],
    },
    {
      id: "push",
      title: "Publish a branch",
      summary: "Send commits to the remote.",
      intro: [
        "Commits stay on your computer until you push them. The `dessert` branch exists only in your copy.",
        "The first time you push a branch, use `git push -u origin dessert`. The `-u` links the two branches, so after that a plain `git push` is enough.",
      ],
      task: ["Publish `dessert` to `origin`.", "Make one more commit in `cake.txt` and push again."],
      hints: ["Type `git push -u origin dessert`.", 'Then `echo "Icing" >> cake.txt`, `git commit -am "Add icing"` and `git push`.'],
      takeaway: "Forgot `-u`? Git's error message tells you the exact command to run.",
      setup: [...cloned, "git switch -c dessert", ...work("cake.txt", "Add cake")],
      solution: ["git push -u origin dessert", 'echo "Icing" >> cake.txt', 'git commit -am "Add icing"', "git push"],
    },
    {
      id: "diverged",
      title: "When a push is rejected",
      summary: "Combine your commits with a teammate's.",
      intro: [
        "You committed to `main`, but a teammate pushed first. Git rejects your push, because accepting it would drop their commit.",
        "You need their work before you can send yours. `git pull --rebase` fetches it and replays your commit on top.",
      ],
      task: ["Try to push, and read the message.", "Pull with a rebase.", "Push again."],
      hints: ["Start with `git push` to see the rejection.", "Then `git pull --rebase` and `git push`."],
      takeaway: "`git pull --no-rebase` works too, and makes a merge commit instead. Ask which one your team prefers.",
      setup: [...cloned, mate("curry.txt", "Add curry"), ...work("cake.txt", "Add cake")],
      solution: ["git pull --rebase", "git push"],
    },
    {
      id: "force-with-lease",
      title: "Push a rewritten commit",
      summary: "Replace what you published, carefully.",
      intro: [
        "You published `dessert`, then noticed a typo in the commit message. Amending makes a new commit, so your branch and the remote no longer match, and a plain `git push` is rejected.",
        "`git push --force-with-lease` replaces the remote branch with yours. It refuses if somebody else has pushed since you last fetched, which plain `--force` doesn't check.",
      ],
      task: ['Change the last message to exactly "Add cake".', "Replace the published branch with your corrected one."],
      hints: ['Start with `git commit --amend -m "Add cake"`.', "Then type `git push --force-with-lease`."],
      takeaway: "Only do this on a branch that is yours alone. Never rewrite a shared `main`.",
      setup: [...cloned, "git switch -c dessert", 'echo "Sugar" > cake.txt', "git add .", 'git commit -m "Add caek"', "git push -u origin dessert"],
      solution: ['git commit --amend -m "Add cake"', "git push --force-with-lease"],
      match: { messages: true },
    },
    {
      id: "delete-remote-branch",
      title: "Clean up the remote",
      summary: "Delete a branch everywhere.",
      intro: [
        "`dessert` has been merged and pushed, so nobody needs the branch any more. It exists in two places: your copy and the remote.",
        "Deleting your local branch doesn't touch the remote. For that, use `git push origin --delete` with the branch name.",
      ],
      task: ["Delete `dessert` on `origin`.", "Delete your local `dessert` too."],
      hints: ["Type `git push origin --delete dessert`.", "Then type `git branch -d dessert`."],
      takeaway: "When a teammate deletes a remote branch, `git fetch --prune` clears your leftover record of it.",
      setup: [...cloned, "git switch -c dessert", ...work("cake.txt", "Add cake"), "git push -u origin dessert", "git switch main", "git merge dessert", "git push"],
      solution: ["git push origin --delete dessert", "git branch -d dessert"],
    },
    {
      id: "feature-workflow",
      title: "A full day's work",
      summary: "Put everything together.",
      intro: [
        "Most teams work like this. Start a branch from an up-to-date `main`, commit, publish it, and merge it when it's ready.",
        "On a real team, the merge usually happens through a pull request on a site such as GitHub. Here you'll do that step yourself.",
      ],
      task: [
        "Bring `main` up to date.",
        "Create a branch called `drinks` and commit a new file called `tea.txt`.",
        "Publish `drinks` to `origin`.",
        "Merge it into `main` and push `main`.",
        "Delete your local `drinks` branch.",
      ],
      hints: [
        "Start with `git pull`, then `git switch -c drinks`.",
        'Commit with `echo "Tea" > tea.txt`, `git add .`, `git commit -m "Add tea"`. Publish with `git push -u origin drinks`.',
        "Then `git switch main`, `git merge drinks`, `git push` and `git branch -d drinks`.",
      ],
      takeaway: "That is the whole loop: update, branch, commit, publish, merge, tidy up.",
      setup: [...cloned, mate("curry.txt", "Add curry")],
      solution: ["git pull", "git switch -c drinks", ...work("tea.txt", "Add tea"), "git push -u origin drinks", "git switch main", "git merge drinks", "git push", "git branch -d drinks"],
    },
    {
      id: "challenge-remotes",
      challenge: true,
      title: "Committed to main by mistake",
      summary: "Move your work to a branch and catch up.",
      intro: [
        "Your team never commits straight to `main`, but you just did. Luckily, you haven't pushed it.",
        "A teammate has pushed to `main` in the meantime, and your work should build on theirs.",
      ],
      task: ["Put your tea commit on a branch called `tea`, on top of the teammate's latest work.", "Make your local `main` match the remote's `main` exactly.", "Publish `tea` so that a plain push works from now on, and finish on it."],
      hints: ["Download the teammate's work first. Then create `tea` where you are, and replay it on `origin/main`.", "You can move a branch you aren't on. `main` should point to the same commit as `origin/main`.", "Type `git fetch`, `git switch -c tea`, `git rebase origin/main`, `git branch -f main origin/main` and `git push -u origin tea`."],
      takeaway: "Branches are only labels, so a commit on the wrong one is quick to fix before you push.",
      setup: [...cloned, mate("curry.txt", "Add curry"), ...work("tea.txt", "Add tea")],
      solution: ["git fetch", "git switch -c tea", "git rebase origin/main", "git branch -f main origin/main", "git push -u origin tea"],
    },
  ],
};
