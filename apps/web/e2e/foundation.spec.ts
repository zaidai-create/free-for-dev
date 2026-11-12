import { expect, test } from "@playwright/test";
import { clientNames, PEOPLE, signIn, signOut } from "./helpers";

test.describe.configure({ mode: "serial" });

test("a signed-out visitor is sent to sign in, from any page", async ({ page }) => {
  for (const path of ["/", "/clients", "/approvals", "/activity", "/settings"]) {
    await page.goto(path);
    await expect(page).toHaveURL(/\/login$/);
  }
});

test("a wrong password is refused without saying whether the account exists", async ({ page }) => {
  await page.goto("/login");
  await page.getByLabel("Email").fill(PEOPLE.partner);
  await page.getByLabel("Password").fill("not-the-password");
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.locator("p[role=alert]")).toHaveText("That email and password do not match an account.");
  await expect(page).toHaveURL(/\/login$/);
});

test("the partner sees the whole firm", async ({ page }) => {
  await signIn(page, PEOPLE.partner);
  const figures = page.locator("dl").first();
  await expect(figures.getByText("Clients").locator("..")).toContainText("4");
  await expect(page.getByText("No ledger is connected yet")).toBeVisible();
  await expect(page.getByRole("row", { name: /Bookkeeping/ }).first()).toBeVisible();

  expect(await clientNames(page)).toEqual([
    "Faisalabad Yarn Mills",
    "Indus Textile Traders",
    "Lahore Spice Foods",
    "Margalla IT Solutions",
  ]);
  await expect(page.getByRole("link", { name: "New client" })).toBeVisible();
});

test("an accountant sees only assigned clients and cannot reach another client's page", async ({
  page,
  browser,
}) => {
  // Find the id of a client the accountant is NOT assigned to, as the partner.
  const partnerContext = await browser.newContext();
  const partnerPage = await partnerContext.newPage();
  await signIn(partnerPage, PEOPLE.partner);
  await partnerPage.goto("/clients");
  const otherClientUrl = await partnerPage
    .getByRole("link", { name: "Margalla IT Solutions", exact: true })
    .getAttribute("href");
  await partnerContext.close();
  expect(otherClientUrl).toMatch(/^\/clients\/[0-9a-f-]{36}$/);

  await signIn(page, PEOPLE.accountant);
  expect(await clientNames(page)).toEqual(["Indus Textile Traders", "Lahore Spice Foods"]);
  await expect(page.getByRole("link", { name: "New client" })).toHaveCount(0);

  await page.goto(otherClientUrl!);
  await expect(page.getByRole("heading", { name: "Page not found" })).toBeVisible();
  await expect(page.getByText("Margalla")).toHaveCount(0);

  await page.goto("/clients/new");
  await expect(page.getByText("Only a partner can add clients")).toBeVisible();
});

test("an accountant can see pending approvals but has no way to decide them", async ({ page }) => {
  await signIn(page, PEOPLE.accountant);
  await page.goto("/approvals");
  await expect(page.getByText("K-Electric bill for October, Rs 86,420")).toBeVisible();
  await expect(page.getByText("Office rent for November")).toHaveCount(0); // another client's
  await expect(page.getByRole("button", { name: /^Approve/ })).toHaveCount(0);
  await expect(page.getByText("Waiting for the reviewer").first()).toBeVisible();
});

test("the reviewer must give a reason to reject, and can approve", async ({ page }) => {
  await signIn(page, PEOPLE.reviewer);
  await page.goto("/approvals");

  const electricity = "K-Electric bill for October, Rs 86,420";
  const cloth = "Purchase of grey cloth from Gul Ahmed Fabrics, Rs 1,180,000";
  const waiting = page.locator("section", { hasText: "Waiting for a decision" });
  const decided = page.locator("section", { hasText: "Recently decided" });

  await page.getByRole("button", { name: `Approve: ${electricity}` }).click();
  await expect(decided.getByText(electricity)).toBeVisible();
  await expect(waiting.getByText(electricity)).toHaveCount(0);
  await expect(decided.locator("li", { hasText: electricity })).toContainText("Approved");
  await expect(decided.locator("li", { hasText: electricity })).toContainText("Sana Malik");

  await page.getByRole("button", { name: `Reject: ${cloth}` }).click();
  await page.getByLabel("Reason for rejecting").fill("Invoice shows 1,108,000, not 1,180,000. Re-read the total.");
  await page.getByRole("button", { name: "Confirm reject" }).click();
  await expect(decided.locator("li", { hasText: cloth })).toContainText("Rejected");
  await expect(decided.locator("li", { hasText: cloth })).toContainText("Re-read the total");
});

test("decisions are in the activity log with the reviewer's name", async ({ page }) => {
  await signIn(page, PEOPLE.partner);
  await page.goto("/activity");
  const row = page.getByRole("row", { name: /Changed approval/ }).first();
  await expect(row).toContainText("Sana Malik");
  await expect(row).toContainText("Indus Textile Traders");
});

test("the partner can add a client, and a duplicate name is refused", async ({ page }) => {
  const name = `Sialkot Sports Goods ${Date.now()}`;
  await signIn(page, PEOPLE.partner);
  await page.goto("/clients/new");
  await page.getByLabel("Client name").fill(name);
  await page.getByLabel("Business").fill("Sports goods export, Sialkot");
  await page.getByLabel("Service plan").selectOption("bookkeeping_tax");
  await page.getByLabel("Always review entries from (Rs)").fill("150,000");
  await page.getByRole("button", { name: "Add client" }).click();

  await expect(page.getByRole("heading", { level: 1, name })).toBeVisible();
  await expect(page.getByText("Rs 150,000")).toBeVisible();
  await expect(page.getByText("Onboarding")).toBeVisible();
  await expect(page.getByText("Nobody is assigned yet")).toBeVisible();

  await page.goto("/clients/new");
  await page.getByLabel("Client name").fill(name.toUpperCase());
  await page.getByRole("button", { name: "Add client" }).click();
  await expect(page.locator("p[role=alert]")).toHaveText("A client with this name already exists.");
});

test("a client's own user sees only their company and none of the firm's working papers", async ({
  page,
}) => {
  await signIn(page, PEOPLE.clientUser);
  expect(await clientNames(page)).toEqual(["Indus Textile Traders"]);
  await page.goto("/approvals");
  await expect(page.getByText("Nothing is waiting for review")).toBeVisible();
  await expect(page.getByText("No decisions have been recorded yet.")).toBeVisible();
  await page.goto("/activity");
  await expect(page.getByText("No activity you can see yet")).toBeVisible();
  await page.goto("/settings");
  await expect(page.locator("tbody tr")).toHaveCount(1); // only their own account
});

test("signing out ends the session", async ({ page }) => {
  await signIn(page, PEOPLE.partner);
  await signOut(page);
  await page.goto("/clients");
  await expect(page).toHaveURL(/\/login$/);
});

test("planned sections say they are not built, and unknown pages are not found", async ({ page }) => {
  await signIn(page, PEOPLE.partner);
  await page.goto("/reconciliation");
  await expect(page.getByText("Not built yet: this arrives in Stage 4")).toBeVisible();
  await page.goto("/does-not-exist");
  await expect(page.getByRole("heading", { name: "Page not found" })).toBeVisible();
});
