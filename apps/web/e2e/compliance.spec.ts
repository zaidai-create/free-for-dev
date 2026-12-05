import { createClient } from "@supabase/supabase-js";
import { expect, test } from "@playwright/test";
import { PEOPLE, signIn } from "./helpers";

// Needs SUPABASE_URL and SUPABASE_SECRET_KEY to look up the demo client's id.
const stamp = Date.now() % 100_000;
let indus = "";

test.describe.configure({ mode: "serial" });

test.beforeAll(async () => {
  const url = process.env.SUPABASE_URL ?? "";
  const secret = process.env.SUPABASE_SECRET_KEY ?? "";
  if (!url || !secret) throw new Error("Set SUPABASE_URL and SUPABASE_SECRET_KEY.");
  const admin = createClient(url, secret, { auth: { persistSession: false } });
  const { data } = await admin.from("clients").select("id").eq("name", "Indus Textile Traders").single();
  if (!data) throw new Error("Seed the demo data first.");
  indus = data.id;
});

test("an overdue deadline shows on Today and under Overdue", async ({ page }) => {
  await signIn(page, PEOPLE.partner);
  await expect(page.getByRole("link", { name: /deadlines? overdue/ })).toBeVisible();
  await page.goto(`/compliance?client=${indus}&show=overdue`);
  await expect(page.getByRole("heading", { level: 1, name: "Compliance Calendar" })).toBeVisible();
  await expect(page.getByText("Monthly sales tax return for October (demo date, confirm)")).toBeVisible();
  await expect(page.getByText(/days late/).first()).toBeVisible();
});

test("the accountant adds the standard due dates once, with their source", async ({ page }) => {
  await signIn(page, PEOPLE.accountant);
  await page.goto(`/compliance?client=${indus}`);
  // Indus has a sales tax number, so sales tax is ticked for it.
  await expect(page.getByRole("checkbox", { name: /Sales tax return/ })).toBeChecked();
  await page.getByLabel("For the next").selectOption("3");
  await page.getByRole("button", { name: "Add to calendar" }).click();
  await expect(page.getByRole("status").filter({ hasText: /Added \d+ deadlines?|already on the calendar/ })).toBeVisible();
  await expect(page.getByText(/^Sales tax return for November 2026$/)).toBeVisible();
  await expect(page.getByText("Source: FBR, Sales Tax Due Dates (fbr.gov.pk)").first()).toBeVisible();

  // The form resets after it is sent; the same months again add nothing.
  await page.getByLabel("For the next").selectOption("3");
  await page.getByRole("button", { name: "Add to calendar" }).click();
  await expect(page.getByRole("status").filter({ hasText: "All of these were already on the calendar." })).toBeVisible();
});

test("the accountant adds a deadline, marks it done with a note, and opens it again", async ({ page }) => {
  const title = `Reply to FBR notice ${stamp}`;
  await signIn(page, PEOPLE.accountant);
  await page.goto(`/compliance?client=${indus}`);
  await page.getByLabel("What is due").fill(title);
  await page.getByLabel("Due on").fill("2026-12-22");
  await page.getByRole("button", { name: "Add deadline" }).click();
  await expect(page.getByRole("status").filter({ hasText: `Added "${title}".` })).toBeVisible();

  await page.getByRole("button", { name: `Mark done: ${title}` }).click();
  await page.getByLabel("Note (optional)").first().fill("Replied on IRIS");
  await page.getByRole("button", { name: "Confirm done" }).click();
  await expect(page.getByRole("button", { name: `Mark done: ${title}` })).toHaveCount(0);

  await page.goto(`/compliance?client=${indus}&show=done`);
  const row = page.getByRole("listitem").filter({ hasText: title });
  await expect(row.getByText("Note: Replied on IRIS")).toBeVisible();
  await row.getByRole("button", { name: `Open again: ${title}` }).click();
  await expect(page.getByRole("listitem").filter({ hasText: title })).toHaveCount(0);
});

test("a client user sees its due dates but cannot change them", async ({ page }) => {
  await signIn(page, PEOPLE.clientUser);
  await page.goto("/compliance");
  await expect(page.getByText("Monthly sales tax return for October (demo date, confirm)")).toBeVisible();
  await expect(page.getByRole("button", { name: /^Mark done/ })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Add to calendar" })).toHaveCount(0);
});
