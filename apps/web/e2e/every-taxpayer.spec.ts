import { expect, test } from "@playwright/test";
import { PEOPLE, signIn } from "./helpers";

test("a company return: NTN, business profit, minimum tax on turnover and withholding", async ({ page }) => {
  test.setTimeout(120_000);
  await signIn(page, PEOPLE.accountant);
  await page.goto("/returns/new");
  await page.getByLabel("Who is filing").selectOption("company");
  await page.getByLabel("Company's name").fill(`Indus Test Co ${Date.now()}`);
  await page.getByLabel("NTN").fill("1234567-8");
  await page.getByRole("button", { name: "Start return" }).click();
  await expect(page).toHaveURL(/\/returns\/[0-9a-f-]{36}$/);
  await expect(page.getByText("NTN 1234567-8 · Company")).toBeVisible();
  await expect(page.getByLabel("Salary in rupees")).toHaveCount(0);

  await page.getByLabel("Taxable business profit in rupees").fill("50,000,000");
  await page.getByLabel("Turnover in rupees").fill("2,000,000,000");
  await page.getByLabel("Where the tax was taken").first().selectOption("153");
  await page.getByLabel("Tax on the certificate, rupees").first().fill("5,000,000");
  await page.getByLabel("Tax shown in IRIS, rupees").first().fill("5,000,000");
  await page.getByRole("button", { name: "Save and work out" }).click();
  await expect(page.getByText("Saved. The tax is worked out again.")).toBeVisible();

  const result = page.getByRole("region", { name: "Result" });
  // 29% of 5 crore is 1.45 crore; 1.25% of 200 crore turnover is 2.5 crore, so minimum tax applies.
  await expect(result.getByText("Rs 20,000,000").first()).toBeVisible();
  await expect(result.getByText("Minimum tax: 1.25% of turnover (section 113)")).toBeVisible();
  await expect(page.getByText("Alternative corporate tax (section 113C)", { exact: false })).toBeVisible();
  await page.getByRole("button", { name: "Send for review" }).click();
  await expect(page.getByText("Sent for review.")).toBeVisible();
});

test("an individual with salary, rent, dividends and a share sale", async ({ page }) => {
  test.setTimeout(120_000);
  await signIn(page, PEOPLE.accountant);
  await page.goto("/returns/new");
  await page.getByLabel("Taxpayer's name").fill(`Many Heads ${Date.now()}`);
  await page.getByLabel("CNIC").fill("35202-7654321-3");
  await page.getByRole("button", { name: "Start return" }).click();
  await expect(page).toHaveURL(/\/returns\/[0-9a-f-]{36}$/);

  await page.getByLabel("Salary in rupees").fill("2,000,000");
  await page.getByText("Rent", { exact: true }).click();
  await page.getByLabel("Rent received in rupees").fill("600,000");
  await page.getByText("Savings and shares", { exact: true }).click();
  await page.getByLabel("Dividends in rupees", { exact: true }).fill("100,000");
  await page.getByText("Capital gains", { exact: true }).click();
  await page.getByRole("button", { name: "Add a sale" }).click();
  await page.getByLabel("Capital gain 1: date bought").fill("2024-08-01");
  await page.getByLabel("Capital gain 1: date sold").fill("2025-10-01");
  await page.getByLabel("Capital gain 1: gain in rupees").fill("500,000");
  await page.getByRole("button", { name: "Save and work out" }).click();
  await expect(page.getByText("Saved. The tax is worked out again.")).toBeVisible();

  const result = page.getByRole("region", { name: "Result" });
  // Salary is 77% of 26 lakh, so salaried slabs: 208,000; dividends 15,000; shares bought after 1 July 2024, 15%: 75,000.
  await expect(result.getByText("Tax on income (salaried slabs)")).toBeVisible();
  await expect(result.getByText("Rs 208,000")).toBeVisible();
  await expect(result.getByText("Rs 298,000").first()).toBeVisible();
  await page.reload();
  await expect(page.getByLabel("Capital gain 1: gain in rupees")).toHaveValue("500,000");
  await expect(page.getByLabel("Rent received in rupees")).toHaveValue("600,000");
});

test("only a partner sets the AI key, and nothing that is not a key is saved", async ({ browser }) => {
  const partner = await (await browser.newContext()).newPage();
  await signIn(partner, PEOPLE.partner);
  await partner.goto("/settings");
  const ai = partner.getByRole("form", { name: "AI key" });
  await expect(ai).toBeVisible();
  await ai.getByLabel("API key").fill("too-short");
  await ai.getByRole("button", { name: "Check and save" }).click();
  await expect(partner.getByText("Paste the whole API key.")).toBeVisible();

  const accountant = await (await browser.newContext()).newPage();
  await signIn(accountant, PEOPLE.accountant);
  await accountant.goto("/settings");
  await expect(accountant.getByText("A partner sets or changes the key.")).toBeVisible();
  await expect(accountant.getByRole("form", { name: "AI key" })).toHaveCount(0);
});
