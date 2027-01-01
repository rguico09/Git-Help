import { expect, test, type Page } from "@playwright/test";

const run = async (page: Page, ...commands: string[]) => {
  const input = page.getByLabel("Type a command");
  for (const c of commands) {
    await input.fill(c);
    await input.press("Enter");
  }
};
const map = (page: Page) => page.getByRole("region", { name: "Your repository" });

test.beforeEach(({ page }) => {
  page.on("pageerror", (e) => {
    throw e;
  });
});

test("completes a level, keeps progress after a reload, and moves on", async ({ page }) => {
  await page.goto("/learn/staging/");
  await expect(page.getByTestId("checks").getByLabel("Not done yet")).toHaveCount(1);
  await run(page, "git add soup.txt");
  await expect(page.getByRole("heading", { name: "Level complete" })).toBeVisible();
  await expect(page.locator('[data-area="index"]').getByText("soup.txt")).toBeVisible();
  await page.goto("/learn/");
  await expect(page.getByTestId("progress")).toHaveText("1 of 49 levels complete");
  await page.reload();
  await expect(page.getByTestId("progress")).toHaveText("1 of 49 levels complete");
  await page.goto("/learn/first-commit/");
  await run(page, 'git commit -m "a"', "touch bread.txt", "git add .", 'git commit -m "b"');
  await page.getByRole("link", { name: /^Next/ }).click();
  await expect(page.getByRole("heading", { name: "Read the history" })).toBeVisible();
  await page.goto("/learn/");
  await expect(page.getByTestId("progress")).toHaveText("2 of 49 levels complete");
});

test("resolves a merge conflict in the editor", async ({ page }) => {
  await page.goto("/learn/merge-conflict/");
  await run(page, "git merge party");
  await expect(page.getByTestId("explanation")).toContainText("same lines");
  await page.getByRole("button", { name: /soup.txt.*conflict/ }).click();
  await expect(page.getByLabel("Contents of soup.txt")).toBeFocused();
  await expect(page.getByLabel("Contents of soup.txt")).toHaveValue(/<<<<<<< HEAD/);
  await page.getByRole("button", { name: "Keep incoming" }).click();
  await expect(page.getByLabel("Contents of soup.txt")).toHaveValue("Serves 20\n");
  await page.getByRole("button", { name: "Save file" }).click();
  await run(page, "git add soup.txt", "git commit");
  await expect(page.getByRole("heading", { name: "Level complete" })).toBeVisible();
});

test("runs an interactive rebase from the panel", async ({ page }) => {
  await page.goto("/learn/interactive-rebase/");
  await run(page, "git rebase -i HEAD~3");
  const start = page.getByRole("button", { name: "Start rebase" });
  await page.getByLabel("Action for Add cake").selectOption("squash");
  await expect(start).toBeDisabled();
  await page.getByLabel("Action for Add cake").selectOption("pick");
  await page.getByLabel("Action for Fix cake typo").selectOption("squash");
  await page.getByLabel("Action for Debug notes").selectOption("drop");
  await start.click();
  await expect(page.getByRole("heading", { name: "Level complete" })).toBeVisible();
});

test("pushes to the simulated remote", async ({ page }) => {
  await page.goto("/learn/diverged/");
  const remote = page.getByRole("region", { name: "Remote" });
  await expect(remote.locator("[data-commit]")).toHaveCount(3);
  await run(page, "git push");
  await expect(page.locator("[data-status=error]")).toContainText("rejected");
  await run(page, "git pull --rebase", "git push");
  await expect(remote.locator("[data-commit]")).toHaveCount(4);
  await expect(page.getByRole("heading", { name: "Level complete" })).toBeVisible();
});

test("sandbox: undo, history, completion and reset", async ({ page }) => {
  await page.goto("/sandbox/");
  const input = page.getByLabel("Type a command");
  await expect(map(page).locator("[data-commit]")).toHaveCount(4);
  await run(page, "git merge dessert");
  await expect(map(page).locator("[data-commit]")).toHaveCount(5);
  await run(page, "undo");
  await expect(map(page).locator("[data-commit]")).toHaveCount(4);
  await input.press("ArrowUp");
  await input.press("ArrowUp");
  await expect(input).toHaveValue("git merge dessert");
  await input.fill("git swi");
  await input.press("Tab");
  await expect(input).toHaveValue("git switch ");
  await run(page, "git reset --hard HEAD~1");
  await expect(map(page).locator("[data-lost]")).toHaveCount(1);
  await run(page, "reset");
  await expect(map(page).locator("[data-lost]")).toHaveCount(0);
  await page.getByLabel("Start from").selectOption("empty");
  await expect(page.getByText("This folder isn't a repository yet.")).toBeVisible();
});

test("hostile input stays text and makes no requests", async ({ page }) => {
  await page.goto("/sandbox/");
  await page.waitForLoadState("networkidle");
  const requests: string[] = [];
  page.on("request", (r) => requests.push(r.url()));
  page.on("dialog", () => {
    throw new Error("a script ran");
  });
  const markup = "<img src=x onerror=alert(1)>";
  await run(page, "rm -rf /", "$(curl http://example.com)", "git status; ls", `echo "${markup}" > x.html`, "git add .", `git commit -m "${markup}"`, "cat x.html", "git log", "git clone https://example.com/x.git", "git fetch");
  await expect(page.getByRole("log")).toContainText(markup);
  await expect(page.locator("main img")).toHaveCount(0);
  expect(requests).toEqual([]);
});

test("works on a phone without sideways scrolling", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 720 });
  for (const path of ["/", "/learn/", "/reference/", "/sandbox/", "/learn/staging/"]) {
    await page.goto(path);
    expect(await page.evaluate(() => document.documentElement.scrollWidth), path).toBeLessThanOrEqual(375);
  }
  await page.getByRole("button", { name: "Start typing" }).click();
  await run(page, "git add soup.txt");
  await page.getByRole("button", { name: /Level complete/ }).click();
  await expect(page.getByRole("link", { name: /^Next/ })).toBeVisible();
});

test("the home page demo plays through to the rebase", async ({ page }) => {
  await page.goto("/");
  for (let i = 0; i < 7; i++) await page.getByRole("button", { name: "Run" }).click();
  await expect(page.getByText(/1 commit was replayed/)).toBeVisible();
  await page.getByRole("button", { name: "Start again" }).click();
  await expect(page.locator("[data-commit]")).toHaveCount(4);
});

test("theme choice is remembered", async ({ page }) => {
  await page.emulateMedia({ colorScheme: "dark" });
  await page.goto("/");
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  await page.getByRole("button", { name: /light and dark/ }).click();
  await page.reload();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
});

test("clearing progress asks for confirmation first", async ({ page }) => {
  await page.goto("/learn/staging/");
  await run(page, "git add soup.txt");
  await expect(page.getByRole("heading", { name: "Level complete" })).toBeVisible();
  await page.goto("/learn/");
  const progress = page.getByTestId("progress");
  const dialog = page.getByRole("dialog", { name: "Clear your progress?" });
  await page.getByRole("button", { name: "Clear progress" }).click();
  await dialog.getByRole("button", { name: "Cancel" }).click();
  await expect(dialog).toBeHidden();
  await expect(progress).toHaveText("1 of 49 levels complete");
  await page.getByRole("button", { name: "Clear progress" }).click();
  await dialog.getByRole("button", { name: "Clear progress" }).click();
  await expect(dialog).toBeHidden();
  await expect(progress).toHaveText("0 of 49 levels complete");
});

test("rewords and reorders commits in the rebase panel", async ({ page }) => {
  await page.goto("/learn/reword-and-reorder/");
  await run(page, "git rebase -i HEAD~3");
  await page.getByRole("button", { name: "Move Bake tart longer up" }).click();
  await page.getByLabel("Action for Add caek").selectOption("reword");
  await page.getByLabel("New message for Add caek").fill("Add cake");
  await page.getByRole("button", { name: "Start rebase" }).click();
  await expect(page.getByRole("heading", { name: "Level complete" })).toBeVisible();
});

test("a challenge keeps its commands in the hints", async ({ page }) => {
  await page.goto("/learn/");
  await page.getByRole("link", { name: /Almost ready to share/ }).click();
  await expect(page.getByText(/doesn't tell you which commands/)).toBeVisible();
  await expect(page.getByText("git add bread.txt")).toBeHidden();
  await run(page, 'git commit --amend -m "Add soup recipe"', "git add bread.txt", 'git commit -m "Add bread recipe"');
  await expect(page.getByRole("heading", { name: "Level complete" })).toBeVisible();
});

test("shared links have a preview", async ({ page, request }) => {
  await page.goto("/learn/staging/");
  const meta = (name: string) => page.locator(`meta[property="${name}"]`).first().getAttribute("content");
  expect(await meta("og:title")).toContain("Choose what to save");
  expect(await meta("og:description")).toBe("Stage one file and leave another alone.");
  const image = new URL((await meta("og:image"))!);
  const response = await request.get(image.pathname + image.search);
  expect(response.ok()).toBe(true);
  expect(response.headers()["content-type"]).toContain("image/png");
});

test("a long terminal log never makes the page itself scroll", async ({ page }) => {
  await page.goto("/learn/staging/");
  await run(page, "help", "help", "help", "help");
  await expect(page.getByRole("log").locator("[data-status]")).toHaveCount(4);
  const spare = await page.evaluate(() => document.documentElement.scrollHeight - innerHeight);
  expect(spare).toBeLessThanOrEqual(0);
});

test("the header stays at the top while the page scrolls", async ({ page }) => {
  await page.goto("/reference/");
  await page.evaluate(() => scrollTo(0, 1500));
  await expect.poll(() => page.evaluate(() => scrollY)).toBeGreaterThan(1000);
  expect((await page.getByRole("banner").boundingBox())?.y).toBe(0);
  await page.getByRole("navigation", { name: "Sections" }).getByRole("link").last().click();
  await expect(page.getByRole("heading", { level: 2 }).last()).toBeInViewport();
});
