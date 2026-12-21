import { API, expect, test } from "./fixtures.js";

const v1 = `${API}/api/v1`;

test("the carpenter downloads the production PDF of a paid order", async ({ page, request }) => {
  const post = async (url, token, data) => (await request.post(url, { data, headers: token ? { Authorization: `Bearer ${token}` } : {} })).json();
  const customer = await post(`${v1}/auth/register`, null, { name: "דנה", email: `pdf${Date.now()}@example.com`, phone: "050-0000000", password: "secret-pass" });
  const admin = await post(`${v1}/auth/login`, null, { email: "admin@example.com", password: "admin-pass-123" });
  const design = await post(`${v1}/configurations`, customer.token, { category: "wardrobe" });
  const order = await post(`${v1}/configurations/${design.id}/submit`, customer.token);
  const approved = await post(`${v1}/admin/orders/${order.id}/review`, admin.token, { notes: "" });
  await request.post(`${API}/api/v1/payments/sandbox/${approved.payment.url.split("/").pop()}/complete`, { form: { outcome: "succeeded" }, maxRedirects: 0 });

  await page.addInitScript(([t, u]) => { localStorage.setItem("token", t); localStorage.setItem("user", u); }, [admin.token, JSON.stringify(admin.user)]);
  await page.goto(`/admin.html?order=${order.id}`);
  const button = page.getByRole("button", { name: "הורדת מפרט PDF" });

  // The e2e backend has no storage: the carpenter gets a clear message and can try again.
  await button.click();
  await expect(page.getByText("שמירת מסמכים עוד לא הוגדרה בשרת").first()).toBeVisible();
  await expect(button).toBeEnabled();

  await page.route("**/admin/orders/*/pdf", (route) => route.request().method() === "POST"
    ? route.fulfill({ contentType: "application/pdf", body: "%PDF-1.4", headers: { "Access-Control-Allow-Origin": "*" } }) : route.continue());
  const [download] = await Promise.all([page.waitForEvent("download"), button.click()]);
  expect(download.suggestedFilename()).toBe(`order-${order.id}-v1.pdf`);
});
