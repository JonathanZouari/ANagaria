// E2E and accessibility tests. Starts the backend (temporary SQLite DB) and the static frontend.
import { defineConfig } from "@playwright/test";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

const db = `sqlite:///${join(tmpdir(), `nagaria-e2e-${process.pid}.db`).replaceAll("\\", "/")}`;
const py = `"${resolve(process.platform === "win32" ? "../backend/.venv/Scripts/python.exe" : "../backend/.venv/bin/python")}"`;
// Optional: run the API from another checkout (a clean copy), for example E2E_BACKEND_DIR=../ANagaria-team/backend.
const backendDir = process.env.E2E_BACKEND_DIR || "../backend";

export default defineConfig({
  testDir: "./tests",
  timeout: 60_000,
  fullyParallel: false,
  workers: 1,
  reporter: [["list"], ["html", { open: "never" }], ["json", { outputFile: "test-results/results.json" }]],
  use: { baseURL: "http://localhost:5183", channel: process.env.PW_CHANNEL || "chrome", locale: "he-IL", trace: "retain-on-failure" },
  webServer: [
    // Dedicated ports and a throwaway DB: tests must never touch a developer's running servers or data.
    { command: `${py} -m uvicorn app.main:app --port 8010`, cwd: backendDir, url: "http://localhost:8010/docs",
      env: { DATABASE_URL: db, CORS_ORIGINS: "http://localhost:5183", FRONTEND_URL: "http://localhost:5183", PUBLIC_API_URL: "http://localhost:8010" },
      reuseExistingServer: false, timeout: 60_000 },
    { command: `${py} -m http.server 5183`, cwd: "../frontend", url: "http://localhost:5183/index.html", reuseExistingServer: false },
  ],
});
