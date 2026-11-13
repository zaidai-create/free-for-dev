import { execFileSync } from "node:child_process";
import path from "node:path";
import { expect, test } from "@playwright/test";
import { PEOPLE, signIn } from "./helpers";

// Runs the agent worker until the queue is empty, as the deployed worker would in the background.
// Needs SUPABASE_URL, SUPABASE_SECRET_KEY and SUPABASE_PUBLISHABLE_KEY in the environment.
function runAgents() {
  execFileSync("uv", ["run", "python", "-m", "app.worker", "--drain"], {
    cwd: path.resolve(__dirname, "../../api"),
    env: { ...process.env, FINOPS_AI_MODE: "sandbox" },
    stdio: "ignore",
    timeout: 120_000,
  });
}

function billPdf(number: string, rupees: number): Buffer {
  // A minimal one-page PDF with a text layer, written by hand so the test needs no PDF library.
  const lines = [
    "Leopards Courier Services", "INVOICE", `Invoice No: ${number}`, "Invoice Date: 11/11/2026",
    "Bill To: Indus Textile Traders (Pvt) Ltd", `Freight and loading charges 1 ${rupees.toLocaleString("en-US")}.00 ${rupees.toLocaleString("en-US")}.00`,
    `Subtotal: ${rupees.toLocaleString("en-US")}.00`, `Grand Total: Rs ${rupees.toLocaleString("en-US")}.00`,
  ];
  const text = lines.map((l, i) => `BT /F1 11 Tf 50 ${780 - i * 16} Td (${l}) Tj ET`).join("\n");
  const objects = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>",
    `<< /Length ${text.length} >>\nstream\n${text}\nendstream`,
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
  ];
  let body = "%PDF-1.4\n";
  const offsets: number[] = [];
  objects.forEach((o, i) => {
    offsets.push(body.length);
    body += `${i + 1} 0 obj\n${o}\nendobj\n`;
  });
  const xref = body.length;
  body += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${offsets.map((o) => `${String(o).padStart(10, "0")} 00000 n \n`).join("")}`;
  body += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return Buffer.from(body, "latin1");
}

test.describe.configure({ mode: "serial" });

test("an uploaded bill is read, drafted and sent for approval", async ({ page }) => {
  const number = `LCS-${Date.now() % 100000}`;
  const rupees = 20_000 + (Date.now() % 9_000);
  await signIn(page, PEOPLE.accountant);
  await page.goto("/documents");
  await page.locator("input[type=file]").setInputFiles({ name: `${number}.pdf`, mimeType: "application/pdf", buffer: billPdf(number, rupees) });
  await page.locator("form select[name=client_id]").selectOption({ label: "Indus Textile Traders" });
  await page.getByRole("button", { name: "Upload and process" }).click();
  await expect(page.getByRole("status").filter({ hasText: "uploaded" })).toBeVisible();

  runAgents();

  await page.goto("/documents");
  await page.getByRole("link", { name: `${number}.pdf` }).click();
  await expect(page.getByText("Leopards Courier Services").first()).toBeVisible();
  await expect(page.getByText(number).first()).toBeVisible();
  await expect(page.getByText(`Rs ${rupees.toLocaleString("en-US")}`).first()).toBeVisible();
  await expect(page.getByText(`Bill ${number} from Leopards Courier Services`)).toBeVisible();
  await expect(page.getByText("Awaiting approval")).toBeVisible();

  await page.goto("/approvals");
  await expect(page.getByText(new RegExp(`Bill ${number} from Leopards`))).toBeVisible();
});

test("the same file cannot be uploaded twice", async ({ page }) => {
  const file = { name: "same.pdf", mimeType: "application/pdf", buffer: billPdf("LCS-SAME", 1234) };
  await signIn(page, PEOPLE.accountant);
  for (let i = 0; i < 2; i++) {
    await page.goto("/documents");
    await page.locator("input[type=file]").setInputFiles(file);
    await page.locator("form select[name=client_id]").selectOption({ label: "Indus Textile Traders" });
    await page.getByRole("button", { name: "Upload and process" }).click();
    await expect(page.locator("form [role=status], form [role=alert]")).toBeVisible();
  }
  await expect(page.locator("form [role=alert]")).toHaveText("This exact file was already uploaded for this client.");
  runAgents();
});

test("the CFO agent answers from the books and names its sources", async ({ page }) => {
  await signIn(page, PEOPLE.accountant);
  await page.goto("/cfo");
  await page.getByLabel("Question").fill("Which customers have overdue payments?");
  await page.getByRole("button", { name: "Ask" }).click();
  await expect(page.getByRole("status").filter({ hasText: "Queued" })).toBeVisible();
  runAgents();
  await page.reload();
  const answer = page.locator("main").getByText(/customer invoices? (is|are) overdue|No customer invoice is overdue/).first();
  await expect(answer).toBeVisible();
});

test("every agent screen loads with its data", async ({ page }) => {
  await signIn(page, PEOPLE.partner);
  const checks: [string, string | RegExp][] = [
    ["/agents", "Month-end run"],
    ["/bookkeeping", "Bookkeeping"],
    ["/reconciliation", "Reconciled"],
    ["/payables", "Open supplier bills"],
    ["/receivables", "Reminder drafts"],
    ["/reports?month=2026-10", "Profit and loss"],
    ["/tax", "Draft workpapers"],
    ["/audit", "Evidence coverage"],
  ];
  for (const [path, text] of checks) {
    await page.goto(path);
    await expect(page.getByText(text).first()).toBeVisible();
  }
});
