// Noa's welcome page (noa.html): the welcome text, the pictures with Hebrew descriptions, and the showroom video in a dialog
// that opens and closes by keyboard, with the video's text for screen readers.
const { test, expect, axeViolations } = require("./fixtures");

test("נועה מקבלת את הפנים, והסרטון נפתח ונסגר במקלדת", async ({ page }) => {
  await page.goto("/noa.html");
  await expect(page.getByRole("heading", { name: "ברוכים הבאים לנגריה! אני נועה." })).toBeVisible();
  await expect(page.getByRole("img", { name: /נועה, אישה בחולצת סאטן/ })).toBeVisible();
  await expect(page.getByRole("link", { name: "מתחילים לעצב עם נועה" })).toHaveAttribute("href", /designer\.html/);

  const open = page.getByRole("button", { name: /צפו בסרטון/ });
  await open.focus();
  await page.keyboard.press("Enter");
  const dialog = page.getByRole("dialog", { name: "נועה מקבלת את פניכם בנגריה" });
  await expect(dialog).toBeVisible();
  await expect(dialog.locator("video")).toHaveAttribute("src", "video/noa-showroom.mp4");
  await expect(dialog.getByText("ברוכים הבאים לנגרייה! אני נועה.")).toBeAttached();
  expect(await axeViolations(page)).toEqual([]);

  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
  await expect(open).toBeFocused();
});

test("בטלפון נטען סרטון קל יותר", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto("/noa.html");
  await page.getByRole("button", { name: /צפו בסרטון/ }).click();
  await expect(page.getByRole("dialog").locator("video")).toHaveAttribute("src", "video/noa-showroom-phone.mp4");
});
