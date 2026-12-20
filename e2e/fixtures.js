// Every test page talks to the e2e backend: env.js is replaced with one that points at API_PORT.
import { test as base, expect } from "@playwright/test";
import { API_PORT } from "./playwright.config.js";

export const API = `http://localhost:${API_PORT}`;

export const test = base.extend({
  page: async ({ page }, use) => {
    await page.route("**/js/env.js", (route) => route.fulfill({
      contentType: "application/javascript", body: `window.APP_CONFIG = { apiUrl: "${API}" };` }));
    await use(page);
  },
});
export { expect };
