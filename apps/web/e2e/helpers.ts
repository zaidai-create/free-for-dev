import { expect, type Page } from "@playwright/test";

export const PASSWORD = process.env.SEED_PASSWORD ?? "";

export const PEOPLE = {
  partner: "ayesha.siddiqui@demo-firm.test",
  accountant: "bilal.ahmed@demo-firm.test",
  reviewer: "sana.malik@demo-firm.test",
  otherAccountant: "hamza.qureshi@demo-firm.test",
  clientUser: "imran.sheikh@indus-textile.test",
} as const;

export async function signIn(page: Page, email: string) {
  if (!PASSWORD) throw new Error("Set SEED_PASSWORD to the demo password used when seeding.");
  await page.goto("/login");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password", { exact: true }).fill(PASSWORD);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Today" })).toBeVisible();
}

export async function signOut(page: Page) {
  await page.getByRole("button", { name: "Sign out" }).click();
  await expect(page).toHaveURL(/\/login$/);
}

/** Client names in the Clients table, in order. */
export async function clientNames(page: Page): Promise<string[]> {
  await page.goto("/clients");
  await expect(page.getByRole("heading", { level: 1, name: "Clients" })).toBeVisible();
  return page.locator("tbody tr td:first-child a").allTextContents();
}
