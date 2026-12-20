import { defineConfig } from "@playwright/test";
import os from "node:os";
import path from "node:path";

const db = path.join(os.tmpdir(), `nagaria-e2e-${process.pid}.db`);
const py = process.env.PYTHON || (process.platform === "win32" ? ".venv/Scripts/python" : ".venv/bin/python");

export default defineConfig({
  testDir: ".",
  testMatch: /.*\.spec\.js/,
  fullyParallel: false,
  workers: 1,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? "list" : "line",
  // Locally use the installed Chrome; CI installs Playwright's Chromium.
  use: { baseURL: "http://localhost:5173", locale: "he-IL", channel: process.env.CI ? undefined : "chrome" },
  webServer: [
    {
      command: `${py} -m uvicorn app.main:app --port 8000`,
      cwd: "../backend",
      url: "http://localhost:8000/health",
      reuseExistingServer: !process.env.CI,
      env: { ...process.env, DATABASE_URL: `sqlite:///${db}`, APP_ENV: "development", ADMIN_EMAIL: "admin@example.com",
             ADMIN_PASSWORD: "admin-pass-123", AI_RATE_PER_MINUTE: "1000" },
    },
    { command: "python3 -m http.server 5173", cwd: "../frontend", url: "http://localhost:5173/index.html", reuseExistingServer: !process.env.CI },
  ],
});
