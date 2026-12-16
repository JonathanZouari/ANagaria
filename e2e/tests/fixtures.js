// Every test talks to the dedicated test backend (port 8010), never to a developer's running server on 8000.
import { test as base, expect } from "@playwright/test";

export const API = "http://localhost:8010";
export const test = base.extend({
  page: async ({ page }, use) => {
    await page.route("**/js/env.js", (route) => route.fulfill({ contentType: "text/javascript", body: `window.APP_CONFIG = { apiUrl: "${API}" };` }));
    await use(page);
  },
});
export { expect };
