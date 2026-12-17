import { defineConfig } from "@playwright/test";
import { tmpdir } from "node:os";
import { join } from "node:path";

export default defineConfig({
  testDir: "./tests",
  workers: 1,
  expect: { timeout: 7000 },

  timeout: 30000,
  use: {
    actionTimeout: 5000,
    baseURL: "http://127.0.0.1:8764",
    channel: process.env.CHROME_CHANNEL,
    viewport: { width: 1360, height: 840 },
  },
  webServer: {
    command: "cd .. && .venv/bin/python -m uvicorn src.api:app --port 8764",
    env: {
      COTLETICO_DB: join(tmpdir(), "cotletico-test-" + process.pid + ".sqlite"),
    },
    url: "http://127.0.0.1:8764/api/games",
  },
});
