import { createClient } from "@supabase/supabase-js";
import { expect, test } from "@playwright/test";
import { PASSWORD, PEOPLE, signIn } from "./helpers";

// Each run posts its own small entry, the way an approval posts one, so reversing it never uses up
// the demo data. Needs SUPABASE_URL, SUPABASE_SECRET_KEY and SUPABASE_PUBLISHABLE_KEY.
const url = process.env.SUPABASE_URL ?? "";
const secret = process.env.SUPABASE_SECRET_KEY ?? "";
const publishable = process.env.SUPABASE_PUBLISHABLE_KEY ?? "";

const stamp = Date.now() % 100_000;
const memo = `Freight check ${stamp}`;
const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Karachi" }).format(new Date());
let clientId = "";
let entryId = "";
let freightId = "";

test.describe.configure({ mode: "serial" });

test.beforeAll(async () => {
  if (!url || !secret || !publishable) throw new Error("Set SUPABASE_URL, SUPABASE_SECRET_KEY and SUPABASE_PUBLISHABLE_KEY.");
  const admin = createClient(url, secret, { auth: { persistSession: false } });
  const { data: client } = await admin.from("clients").select("id").eq("name", "Indus Textile Traders").single();
  if (!client) throw new Error("Seed the demo data first.");
  clientId = client.id;
  const { data: accounts } = await admin.from("accounts").select("id, code").eq("client_id", clientId).in("code", ["1110", "5400"]);
  const bank = accounts?.find((a) => a.code === "1110")?.id;
  freightId = accounts?.find((a) => a.code === "5400")?.id ?? "";
  if (!bank || !freightId) throw new Error("The demo chart of accounts is missing Bank or Freight.");

  const paisa = (1_000 + stamp) * 100;
  const { data: entry, error } = await admin
    .from("journal_entries")
    .insert({ client_id: clientId, entry_date: today, memo, total_paisa: paisa })
    .select("id")
    .single();
  if (error || !entry) throw new Error(`Could not draft the test entry: ${error?.message}`);
  entryId = entry.id;
  await admin.from("journal_lines").insert([
    { entry_id: entryId, client_id: clientId, account_id: freightId, debit_paisa: paisa, credit_paisa: 0, line_no: 1 },
    { entry_id: entryId, client_id: clientId, account_id: bank, debit_paisa: 0, credit_paisa: paisa, line_no: 2 },
  ]);
  const { data: approval } = await admin
    .from("approvals")
    .insert({ client_id: clientId, subject_type: "journal_draft", subject_id: entryId, summary: memo, risk: "low" })
    .select("id")
    .single();
  if (!approval) throw new Error("Could not ask for approval of the test entry.");

  // The reviewer approves it, which posts it.
  const reviewer = createClient(url, publishable, { auth: { persistSession: false } });
  await reviewer.auth.signInWithPassword({ email: PEOPLE.reviewer, password: PASSWORD });
  const { error: decideError } = await reviewer.rpc("decide_approval", { p_approval_id: approval.id, p_decision: "approved" });
  if (decideError) throw new Error(`Could not post the test entry: ${decideError.message}`);
});

test("the trial balance balances and each account opens its ledger", async ({ page }) => {
  await signIn(page, PEOPLE.partner);
  await page.goto(`/ledger?client=${clientId}`);
  await expect(page.getByRole("heading", { level: 1, name: "Ledger" })).toBeVisible();
  await expect(page.getByRole("status").getByText("Balances")).toBeVisible();
  const table = page.getByRole("table", { name: /^Trial balance as at/ });
  await table.getByRole("link", { name: /5400 Freight and Cartage/ }).click();
  await expect(page.getByRole("table", { name: "General ledger: 5400 Freight and Cartage" })).toBeVisible();
  await expect(page.getByRole("link", { name: memo, exact: true })).toBeVisible();
  await expect(page.getByText("Opening balance")).toBeVisible();
});

test("an accountant cannot reverse a posted entry", async ({ page }) => {
  await signIn(page, PEOPLE.accountant);
  await page.goto(`/bookkeeping?entry=${entryId}`);
  await page.getByRole("button", { name: `Reverse: ${memo}` }).click();
  await page.getByLabel("Reason for reversing").fill("Testing who may reverse");
  await page.getByRole("button", { name: "Confirm reverse" }).click();
  await expect(page.getByRole("alert").filter({ hasText: "Only this client's reviewer or a partner" })).toBeVisible();
});

test("the reviewer reverses it with a reason, and the ledger still balances", async ({ page }) => {
  await signIn(page, PEOPLE.reviewer);
  await page.goto(`/bookkeeping?entry=${entryId}`);
  await page.getByRole("button", { name: `Reverse: ${memo}` }).click();
  await page.getByLabel("Reason for reversing").fill("Charged to the wrong client");
  await page.getByRole("button", { name: "Confirm reverse" }).click();
  await expect(page.getByRole("status").filter({ hasText: "Charged to the wrong client" })).toContainText("Reversed on");
  await expect(page.locator("summary").getByText("Reversed")).toBeVisible();
  await expect(page.getByRole("button", { name: `Reverse: ${memo}` })).toHaveCount(0);
  await page.getByRole("link", { name: "Open the reversal" }).click();
  await expect(page.getByText(`Reversal: ${memo}`)).toBeVisible();
  await expect(page.getByRole("link", { name: "Entry this reverses" })).toBeVisible();

  await page.goto(`/ledger?client=${clientId}&view=gl&account=${freightId}&from=${today}&to=${today}`);
  await expect(page.getByRole("link", { name: memo, exact: true })).toBeVisible();
  await expect(page.getByRole("link", { name: `Reversal: ${memo}` })).toBeVisible();

  await page.goto(`/ledger?client=${clientId}`);
  await expect(page.getByRole("status").getByText("Balances")).toBeVisible();
});

test("a client user is pointed to their reports, not the raw ledger", async ({ page }) => {
  await signIn(page, PEOPLE.clientUser);
  await page.goto("/ledger");
  await expect(page.getByText("The ledger is kept by your accountants")).toBeVisible();
  await expect(page.getByRole("table")).toHaveCount(0);
});
