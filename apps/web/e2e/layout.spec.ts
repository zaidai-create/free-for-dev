import { expect, test } from "@playwright/test";
import { PEOPLE, signIn } from "./helpers";

const PAGES = ["/", "/clients", "/approvals", "/activity", "/settings", "/documents", "/agents", "/bookkeeping", "/reconciliation", "/payables", "/receivables", "/reports?month=2026-10", "/cfo", "/tax", "/audit", "/today", "/forecast", "/returns", "/returns/new"];

test("no page scrolls sideways, and security headers are set", async ({ page }) => {
  const response = await page.goto("/login");
  const headers = response?.headers() ?? {};
  expect(headers["x-frame-options"]).toBe("DENY");
  expect(headers["x-content-type-options"]).toBe("nosniff");
  expect(headers["x-powered-by"]).toBeUndefined();
  expect(headers["strict-transport-security"]).toContain("max-age=");
  expect(headers["content-security-policy"]).toContain("frame-ancestors 'none'");

  await signIn(page, PEOPLE.partner);
  for (const path of PAGES) {
    const pageResponse = await page.goto(path);
    expect(pageResponse?.headers()["cache-control"]).toContain("no-store");
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(overflow, `${path} overflows by ${overflow}px`).toBeLessThanOrEqual(0);
  }
});

test("on a phone the menu opens on request and closes after choosing a page", async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== "mobile", "phone layout only");
  await signIn(page, PEOPLE.partner);
  const clients = page.getByRole("link", { name: /^Clients/ });
  await expect(clients).toBeHidden();
  await page.getByRole("button", { name: "Menu" }).click();
  await clients.click();
  await expect(page.getByRole("heading", { level: 1, name: "Clients" })).toBeVisible();
  await expect(clients).toBeHidden();
});
