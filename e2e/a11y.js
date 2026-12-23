import AxeBuilder from "@axe-core/playwright";
import { expect } from "@playwright/test";

export const TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"];

/** Runs axe on the page and fails with a readable list of violations. */
export async function expectAccessible(page, { exclude = [] } = {}) {
  let builder = new AxeBuilder({ page }).withTags(TAGS);
  for (const sel of exclude) builder = builder.exclude(sel);
  const { violations } = await builder.analyze();
  const list = violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`);
  expect(list, "axe violations").toEqual([]);
}
