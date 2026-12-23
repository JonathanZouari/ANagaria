import { defineConfig } from "@playwright/test";
import os from "node:os";
import path from "node:path";

// Own ports and a throwaway database, so tests never touch the dev servers on 8000/5173.
export const API_PORT = 8100, WEB_PORT = 5273;
const db = path.join(os.tmpdir(), `nagaria-e2e-${Date.now()}.db`);
const py = process.env.PYTHON || (process.platform === "win32" ? ".venv/Scripts/python" : ".venv/bin/python");

export default defineConfig({
  testDir: ".",
  testMatch: /.*\.spec\.js/,
  fullyParallel: false,
  workers: 1,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? "list" : "line",
  // Locally use the installed Chrome; CI installs Playwright's Chromium.
  use: { baseURL: `http://localhost:${WEB_PORT}`, locale: "he-IL", trace: process.env.CI ? "retain-on-failure" : "off", channel: process.env.CI ? undefined : "chrome",
         launchOptions: { slowMo: Number(process.env.SLOWMO) || 0 } }, // watch a test: SLOWMO=600 npx playwright test auth --headed
  webServer: [
    {
      command: `${py} -m uvicorn app.main:app --port ${API_PORT}`,
      cwd: "../backend",
      url: `http://localhost:${API_PORT}/health`,
      reuseExistingServer: false,
      env: { ...process.env, DATABASE_URL: `sqlite:///${db}`, APP_ENV: "development", ADMIN_EMAIL: "admin@example.com",
             ADMIN_PASSWORD: "admin-pass-123", AI_RATE_PER_MINUTE: "1000", A11Y_REQUEST_RATE_PER_MINUTE: "1000", LOGIN_RATE_PER_MINUTE: "1000",
             CORS_ORIGINS: `http://localhost:${WEB_PORT}` },
    },
    { command: `python3 -m http.server ${WEB_PORT}`, cwd: "../frontend", url: `http://localhost:${WEB_PORT}/index.html`, reuseExistingServer: false },
  ],
});
