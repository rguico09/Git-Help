import { defineConfig, devices } from "@playwright/test";

const PORT = 4173;

/** Tests run against the exported site, so build first: npm run test:e2e does both. */
export default defineConfig({
  testDir: "e2e",
  fullyParallel: true,
  workers: 4,
  reporter: "list",
  use: { baseURL: `http://127.0.0.1:${PORT}`, trace: "retain-on-failure" },
  webServer: { command: "node scripts/serve.mjs", port: PORT, env: { PORT: String(PORT) }, reuseExistingServer: true },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
});
