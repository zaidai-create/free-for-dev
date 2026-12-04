import { expect, test } from "@playwright/test";
import { PEOPLE, signIn } from "./helpers";

test("a tax return goes from draft to filed, with the right people at each step", async ({ browser }) => {
  test.setTimeout(240_000);
  const name = `Test Taxpayer ${Date.now()}`;
  const as = async (who: string) => {
    const page = await (await browser.newContext()).newPage();
    await signIn(page, who);
    return page;
  };

  // The accountant starts a return; only the masked CNIC is shown.
  const accountant = await as(PEOPLE.accountant);
  await accountant.goto("/returns/new");
  await accountant.getByLabel("Taxpayer's name").fill(name);
  await accountant.getByLabel("CNIC").fill("35202-1234567-1");
  await accountant.getByRole("button", { name: "Start return" }).click();
  await expect(accountant).toHaveURL(/\/returns\/[0-9a-f-]{36}$/);
  const url = accountant.url();
  await expect(accountant.getByText("35202-•••••••-1", { exact: false })).toBeVisible();
  await expect(accountant.getByText("1234567")).toHaveCount(0);

  // A wrong amount is refused and what was typed stays.
  await accountant.getByLabel("Salary in rupees").fill("12.5");
  await accountant.getByRole("button", { name: "Save and work out" }).click();
  await expect(accountant.getByText("Salary: write whole rupees")).toBeVisible();
  await expect(accountant.getByLabel("Salary in rupees")).toHaveValue("12.5");

  // Rs 2,500,000 salary: Rs 185,000 tax. IRIS holds Rs 170,000 of the Rs 185,000 deducted.
  await accountant.getByLabel("Salary in rupees").fill("2,500,000");
  await accountant.getByLabel("Tax on the certificate, rupees").first().fill("185000");
  await accountant.getByLabel("Tax shown in IRIS, rupees").first().fill("170000");
  await accountant.getByRole("button", { name: "Save and work out" }).click();
  await expect(accountant.getByText("Saved. The tax is worked out again.")).toBeVisible();
  const result = accountant.getByRole("region", { name: "Result" });
  await expect(result.getByText("Rs 15,000").first()).toBeVisible();
  await expect(accountant.getByText("Certificate and FBR's record do not match")).toBeVisible();

  await accountant.getByRole("button", { name: "Send for review" }).click();
  await expect(accountant.getByText("Sent for review.")).toBeVisible();
  await expect(accountant.getByRole("button", { name: "Approve" })).toHaveCount(0);

  // Someone not on the client cannot open it.
  const outsider = await as(PEOPLE.otherAccountant);
  await outsider.goto(url);
  await expect(outsider.getByText(name)).toHaveCount(0);

  // The reviewer approves; the taxpayer confirms from their own login; the reviewer files.
  const reviewer = await as(PEOPLE.reviewer);
  await reviewer.goto(url);
  await reviewer.getByRole("button", { name: "Approve" }).click();
  await expect(reviewer.getByText("Approved. Now ask the taxpayer to confirm.")).toBeVisible();

  const taxpayer = await as(PEOPLE.clientUser);
  await taxpayer.goto(url);
  await expect(taxpayer.getByLabel("Salary in rupees")).toHaveCount(0);
  await expect(taxpayer.getByText("Filing in IRIS")).toHaveCount(0);
  await taxpayer.getByRole("button", { name: "Yes, these figures are right" }).click();
  await expect(taxpayer.getByText("Confirmed. The return is ready to file.")).toBeVisible();

  await reviewer.reload();
  await expect(reviewer.getByText("Filing in IRIS")).toBeVisible();
  await reviewer.getByLabel("IRIS reference").fill("E2E-0001");
  await reviewer.getByRole("button", { name: "Mark as filed" }).click();
  await expect(reviewer.getByText("Marked as filed.")).toBeVisible();
  await reviewer.reload();
  await expect(reviewer.getByRole("region", { name: "History" }).getByText("Marked as filed")).toBeVisible();
});
