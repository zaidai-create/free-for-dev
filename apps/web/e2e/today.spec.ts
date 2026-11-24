import { expect, test } from "@playwright/test";
import { PEOPLE, signIn } from "./helpers";

test("signing in opens Today with the month-end list", async ({ page }) => {
  await signIn(page, PEOPLE.partner);
  await expect(page).toHaveURL(/\/today$/);
  await expect(page.getByRole("heading", { name: /^Month-end:/ })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Waiting for your approval" })).toBeVisible();
});

test("an accountant cannot close a month, only send it", async ({ page }) => {
  await signIn(page, PEOPLE.accountant);
  await expect(page.getByRole("button", { name: "Close month" })).toHaveCount(0);
});

test("a client user sees only their own company on Today", async ({ page }) => {
  await signIn(page, PEOPLE.clientUser);
  const main = page.locator("main");
  await expect(main.getByText("Lahore Spice Foods")).toHaveCount(0);
  await expect(main.getByText("Margalla IT Solutions")).toHaveCount(0);
});

test("the cash forecast shows 13 weeks and the rules it used", async ({ page }) => {
  await signIn(page, PEOPLE.partner);
  await page.goto("/forecast");
  await expect(page.getByRole("heading", { level: 1, name: "Cash Forecast" })).toBeVisible();
  await expect(page.getByText("Cash and bank today")).toBeVisible();
  await expect(page.locator("tbody tr")).toHaveCount(13);
  await expect(page.getByRole("heading", { name: "How this is worked out" })).toBeVisible();
});

test("the password can be shown and hidden", async ({ page }) => {
  await page.goto("/login");
  const field = page.getByLabel("Password", { exact: true });
  await field.fill("abc");
  await page.getByRole("button", { name: "Show password" }).click();
  await expect(field).toHaveAttribute("type", "text");
  await page.getByRole("button", { name: "Hide password" }).click();
  await expect(field).toHaveAttribute("type", "password");
});
