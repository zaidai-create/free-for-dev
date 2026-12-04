import { readFileSync } from "node:fs";
import path from "node:path";
import { expect, test } from "@playwright/test";
import { PEOPLE, signIn } from "./helpers";

const FIXTURES = path.join(__dirname, "fixtures");
const papers = ["salary-certificate-sample.pdf", "bank-profit-certificate-sample.pdf", "electricity-tax-certificate-sample.pdf", "wealth-statement-2025-sample.pdf"].map((f) => path.join(FIXTURES, f));

test("the taxpayer's papers fill the return in one click, and an approved return gives an IRIS fill plan", async ({ browser }) => {
  test.setTimeout(240_000);
  const as = async (who: string) => {
    const page = await (await browser.newContext()).newPage();
    await signIn(page, who);
    return page;
  };

  const accountant = await as(PEOPLE.accountant);
  await accountant.goto("/returns/new");
  await accountant.getByLabel("Taxpayer's name").fill(`Papers Test ${Date.now()}`);
  await accountant.getByLabel("CNIC").fill("35202-1234567-1");
  await accountant.getByRole("button", { name: "Start return" }).click();
  await expect(accountant).toHaveURL(/\/returns\/[0-9a-f-]{36}$/);
  const url = accountant.url();

  // All four papers go in at once and each is sorted and read.
  const card = accountant.getByRole("region", { name: "Taxpayer's papers" });
  await card.getByLabel("Taxpayer's papers").setInputFiles(papers);
  await card.getByRole("button", { name: "Add and read" }).click();
  await expect(card.getByText("4 of 4 added.")).toBeVisible({ timeout: 60_000 });
  await expect(card.getByText("salary-certificate-sample.pdf: Salary certificate, 2 figures found.")).toBeVisible();

  // One click puts the figures on the return.
  const found = accountant.getByRole("region", { name: "Figures found" });
  await expect(found.getByText("Financey found 6 figures in the papers")).toBeVisible();
  await found.getByRole("button", { name: "Use these 6 figures" }).click();
  await expect(accountant.getByText("Figures filled from the papers on", { exact: false })).toBeVisible({ timeout: 60_000 });
  await expect(card.getByText("Used", { exact: true })).toHaveCount(4);
  await accountant.reload();
  await expect(accountant.getByLabel("Salary in rupees")).toHaveValue("2,500,000");
  await expect(accountant.getByLabel("Bank profit in rupees")).toHaveValue("100,000");
  await expect(accountant.getByLabel("Net assets at the start, rupees")).toHaveValue("2,000,000");
  await expect(accountant.getByRole("region", { name: "Figures found" })).toHaveCount(0);
  // 2.5M salary: 185,000 + 20,000 bank profit tax; 185,000 + 20,000 + 18,400 deducted -> 18,400 refund.
  await expect(accountant.getByRole("region", { name: "Result" }).getByText("Rs 18,400").first()).toBeVisible();

  // Check the IRIS column, then the usual steps.
  for (const [i, v] of ["185000", "20000", "18400"].entries()) await accountant.getByLabel("Tax shown in IRIS, rupees").nth(i).fill(v);
  await accountant.getByRole("button", { name: "Save and work out" }).click();
  await expect(accountant.getByText("Saved. The tax is worked out again.")).toBeVisible();
  await accountant.getByRole("button", { name: "Send for review" }).click();
  await expect(accountant.getByText("Sent for review.")).toBeVisible();
  await expect(accountant.getByRole("button", { name: "Add and read" })).toHaveCount(0);

  const reviewer = await as(PEOPLE.reviewer);
  await reviewer.goto(url);
  await reviewer.getByRole("button", { name: "Approve" }).click();
  await expect(reviewer.getByText("Approved. Now ask the taxpayer to confirm.")).toBeVisible();
  await expect(reviewer.getByRole("region", { name: "Fill IRIS automatically" })).toHaveCount(0);

  const taxpayer = await as(PEOPLE.clientUser);
  await taxpayer.goto(url);
  await taxpayer.getByRole("button", { name: "Yes, these figures are right" }).click();
  await expect(taxpayer.getByText("Confirmed. The return is ready to file.")).toBeVisible();
  const plainResponse = await taxpayer.request.get(`${url}/iris-plan`);
  expect(plainResponse.status()).toBe(403);

  await reviewer.reload();
  const fill = reviewer.getByRole("region", { name: "Fill IRIS automatically" });
  await expect(fill).toBeVisible();
  const download = reviewer.waitForEvent("download");
  await fill.getByRole("link", { name: "Download fill plan" }).click();
  // Kept in the test output so the skill's check_plan.py can be run on a real plan.
  const planPath = test.info().outputPath("iris-plan.json");
  await (await download).saveAs(planPath);
  const plan = JSON.parse(readFileSync(planPath, "utf8"));
  expect(plan.format).toBe("financey-iris-fill-plan/1");
  expect(plan.taxpayer.cnic_masked).toBe("35202-•••••••-1");
  expect(JSON.stringify(plan)).not.toContain("1234567");
  expect(plan.income).toEqual([
    expect.objectContaining({ key: "salary", rupees: 2_500_000 }),
    expect.objectContaining({ key: "bank_profit", rupees: 100_000 }),
  ]);
  expect(plan.tax_deducted.map((l: { section: string; rupees: number }) => [l.section, l.rupees])).toEqual([["149", 185_000], ["151", 20_000], ["235", 18_400]]);
  expect(plan.expected).toEqual(expect.objectContaining({ total_tax: 205_000, already_deducted: 223_400, balance: -18_400 }));
  expect(plan.stop_before).toContain("Submit");
});
