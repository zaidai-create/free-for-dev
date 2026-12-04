import { expect, test } from "@playwright/test";
import { clientNames, PEOPLE, signIn, signOut } from "./helpers";

test.describe.configure({ mode: "serial" });

test("a signed-out visitor is sent to sign in, from any page", async ({ page }) => {
  for (const path of ["/", "/clients", "/approvals", "/documents", "/reports", "/settings"]) {
    await page.goto(path);
    await expect(page).toHaveURL(/\/login$/);
  }
});

test("a wrong password is refused without saying whether the account exists", async ({ page }) => {
  await page.goto("/login");
  await page.getByLabel("Email").fill(PEOPLE.partner);
  await page.getByLabel("Password", { exact: true }).fill("not-the-password");
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.locator("p[role=alert]")).toHaveText("That email and password do not match an account.");
});

test("the partner's overview shows live figures from the books", async ({ page }) => {
  await signIn(page, PEOPLE.partner);
  await page.goto("/");
  await expect(page.getByRole("link", { name: "Open Clients" })).toBeVisible();
  await expect(page.getByText("Revenue Overview")).toBeVisible();
  await expect(page.getByText(/Total revenue, [A-Z][a-z]+ \d{4} \(approved entries\)/)).toBeVisible();
  await expect(page.getByText("Collection Rate")).toBeVisible();
  for (const agent of ["Document Intelligence", "Bookkeeping", "Bank Reconciliation", "Audit Evidence"]) {
    await expect(page.getByRole("row", { name: new RegExp(agent) })).toBeVisible();
  }
  // Earlier runs may have added clients; the four demo companies must all be there.
  expect(await clientNames(page)).toEqual(
    expect.arrayContaining(["Faisalabad Yarn Mills", "Indus Textile Traders", "Lahore Spice Foods", "Margalla IT Solutions"]),
  );
});

test("an accountant sees only assigned clients and cannot reach another client's page", async ({ page, browser }) => {
  const partnerContext = await browser.newContext();
  const partnerPage = await partnerContext.newPage();
  await signIn(partnerPage, PEOPLE.partner);
  await partnerPage.goto("/clients");
  const otherClientUrl = await partnerPage.getByRole("link", { name: "Margalla IT Solutions", exact: true }).getAttribute("href");
  await partnerContext.close();

  await signIn(page, PEOPLE.accountant);
  expect(await clientNames(page)).toEqual(["Indus Textile Traders", "Lahore Spice Foods"]);
  await page.goto(otherClientUrl!);
  await expect(page.getByRole("heading", { name: "Page not found" })).toBeVisible();
  await page.goto("/bookkeeping?status=all");
  await expect(page.getByText("Margalla IT Solutions")).toHaveCount(0);
});

test("an accountant can see pending approvals but has no way to decide them", async ({ page }) => {
  await signIn(page, PEOPLE.accountant);
  await page.goto("/approvals");
  await expect(page.getByText("Waiting for the reviewer").first()).toBeVisible();
  await expect(page.getByRole("button", { name: /^Approve/ })).toHaveCount(0);
});

test("the reviewer approves an entry, which posts it, and rejects another with a reason", async ({ page }) => {
  await signIn(page, PEOPLE.reviewer);
  await page.goto("/approvals");
  const waiting = page.locator("section", { hasText: "Waiting for a decision" });
  const decided = page.locator("section", { hasText: "Recently decided" });

  const first = waiting.getByRole("button", { name: /^Approve: Bill / }).first();
  const label = (await first.getAttribute("aria-label"))!.replace(/^Approve: /, "");
  await first.click();
  await expect(decided.locator("li", { hasText: label }).first()).toContainText("Approved");

  await page.goto(`/bookkeeping?status=posted`);
  await expect(page.getByText(label.split(",")[0]!).first()).toBeVisible();

  await page.goto("/approvals");
  const second = waiting.getByRole("button", { name: /^Reject: / }).first();
  const rejected = (await second.getAttribute("aria-label"))!.replace(/^Reject: /, "");
  await second.click();
  await page.getByLabel("Reason for rejecting").fill("Wrong account. Re-check the supplier's invoice.");
  await page.getByRole("button", { name: "Confirm reject" }).click();
  await expect(decided.locator("li", { hasText: rejected }).first()).toContainText("Rejected");
});

test("a client's own user sees only their company and none of the firm's working papers", async ({ page }) => {
  await signIn(page, PEOPLE.clientUser);
  expect(await clientNames(page)).toEqual(["Indus Textile Traders"]);
  await page.goto("/approvals");
  await expect(page.getByText("Nothing is waiting for review")).toBeVisible();
  await page.goto("/bookkeeping?status=all");
  await expect(page.getByText("No entries here")).toBeVisible();
});

test("the partner can add a client, and a duplicate name is refused", async ({ page }) => {
  const name = `Sialkot Sports Goods ${Date.now()}`;
  await signIn(page, PEOPLE.partner);
  await page.goto("/clients/new");
  await page.getByLabel("Client name").fill(name);
  await page.getByLabel("Always review entries from (Rs)").fill("150,000");
  await page.getByRole("button", { name: "Add client" }).click();
  await expect(page.getByRole("heading", { level: 1, name })).toBeVisible();
  await page.goto("/clients/new");
  await page.getByLabel("Client name").fill(name.toUpperCase());
  await page.getByRole("button", { name: "Add client" }).click();
  await expect(page.locator("p[role=alert]")).toHaveText("A client with this name already exists.");
});

test("signing out ends the session", async ({ page }) => {
  await signIn(page, PEOPLE.partner);
  await signOut(page);
  await page.goto("/clients");
  await expect(page).toHaveURL(/\/login$/);
});

test("unknown pages are not found", async ({ page }) => {
  await signIn(page, PEOPLE.partner);
  await page.goto("/does-not-exist");
  await expect(page.getByRole("heading", { name: "Page not found" })).toBeVisible();
});
