import { createClient } from "@supabase/supabase-js";
import { expect, test } from "@playwright/test";
import { PEOPLE, signIn } from "./helpers";

// October 2026 for Indus Textile Traders: sales Rs 4,385,550, salaries Rs 650,000 and rent
// Rs 175,750 are posted in the demo data. Needs SUPABASE_URL and SUPABASE_SECRET_KEY.
let indus = "";

test.describe.configure({ mode: "serial" });

test.beforeAll(async () => {
  const admin = createClient(process.env.SUPABASE_URL ?? "", process.env.SUPABASE_SECRET_KEY ?? "", { auth: { persistSession: false } });
  const { data } = await admin.from("clients").select("id").eq("name", "Indus Textile Traders").single();
  if (!data) throw new Error("Seed the demo data first.");
  indus = data.id;
});

test("the accountant sets a month's budget and sees it against the ledger", async ({ page }) => {
  await signIn(page, PEOPLE.accountant);
  await page.goto(`/budget?client=${indus}&month=2026-10&edit=1`);
  await page.getByLabel("4100 Sales, budget in rupees").fill("4,000,000");
  await page.getByLabel("5200 Salaries and Wages, budget in rupees").fill("650000");
  await page.getByLabel("5300 Rent, budget in rupees").fill("150000");
  await page.getByLabel("Apply to").selectOption({ label: "October 2026 only" });
  await page.getByRole("button", { name: "Save budget" }).click();
  await expect(page.getByRole("status").filter({ hasText: /Saved for 1 month|Nothing changed/ })).toBeVisible();

  await page.goto(`/budget?client=${indus}&month=2026-10`);
  const table = page.getByRole("table", { name: "Budget against actual, October 2026" });
  const sales = table.getByRole("row", { name: /4100 Sales/ });
  await expect(sales).toContainText("Rs 4,000,000");
  await expect(sales).toContainText("Rs 4,385,550");
  await expect(sales).toContainText("+Rs 385,550");
  await expect(sales).toContainText("Better");
  const rent = table.getByRole("row", { name: /5300 Rent/ });
  await expect(rent).toContainText("+Rs 25,750");
  await expect(rent).toContainText("Worse");
  await expect(table.getByRole("row", { name: /5200 Salaries/ })).toContainText("On budget");
  await expect(table.getByRole("row", { name: /Net profit/ })).toBeVisible();

  await page.getByRole("tab", { name: "Tax year to date" }).click();
  await expect(page.getByRole("table", { name: "Budget against actual, July 2026 to October 2026" })).toBeVisible();
});

test("an amount that is not whole rupees is refused", async ({ page }) => {
  await signIn(page, PEOPLE.accountant);
  await page.goto(`/budget?client=${indus}&month=2026-10&edit=1`);
  await page.getByLabel("5300 Rent, budget in rupees").fill("150000.50");
  await page.getByRole("button", { name: "Save budget" }).click();
  await expect(page.getByRole("alert").filter({ hasText: "is not an amount in whole rupees" })).toBeVisible();
});

test("a client user is pointed to the accountants", async ({ page }) => {
  await signIn(page, PEOPLE.clientUser);
  await page.goto("/budget");
  await expect(page.getByText("Budgets are kept by your accountants")).toBeVisible();
  await expect(page.getByRole("table")).toHaveCount(0);
});
