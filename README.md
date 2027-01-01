# Git-Help

An interactive site for learning git. You type commands into a practice terminal, and a live map of the repository shows what each one did.

- **49 levels** in six chapters, from the first commit to working with a remote. Each chapter ends with a challenge that doesn't name the commands. Levels check the result, so any correct solution passes.
- **A sandbox** for trying things freely, with undo.
- **A command reference** with examples.

Everything is simulated in the browser. Typed commands never reach a shell, a server or your files, and progress is saved in the browser's local storage.

## Run it

Needs Node 20.9 or newer.

```bash
npm install
npm run dev        # http://localhost:3000
```

`npm run build` writes a static site to `out/`, which any static host can serve. `npm start` serves that folder locally. The site expects to live at the root of a domain. To host it under a path, such as a GitHub Pages project site, set `basePath` in `next.config.ts`.

Link previews need the site's full address. Vercel provides it during the build. On any other host, set `SITE_URL`, for example `SITE_URL=https://example.com npm run build`.

## Test it

```bash
npm run lint
npm run typecheck
npm test           # engine, levels and layout
npm run test:e2e   # builds, then tests the exported site in Chromium
```

The first end-to-end run needs `npx playwright install chromium`.

`src/engine/__tests__/parity.test.ts` runs the same commands in your installed git, inside temporary folders, and in the simulator. It compares branches, history, staging, files and conflicts after every step.

## How it's organised

| Folder | What it holds |
|---|---|
| `src/engine` | The git simulator. Plain TypeScript: `execute(state, input)` returns a new state, output and events. |
| `src/curriculum` | The levels, and the goal checking in `compare.ts`. |
| `src/components` | The map, terminal and lesson panels. |
| `src/store` | The practice session and saved progress. |

To add a level, add an entry to a file in `src/curriculum/levels`. Give it `setup` commands and one `solution`. The goal is worked out from those, and the tests check that the solution passes and the starting point doesn't.

To add a git command, write a handler in `src/engine/commands` and list it in `src/engine/execute.ts`. Commands that aren't on that list are refused.
