import { describe, expect, it } from "vitest";
import { parseAmount, proposeFigures, readPaper } from "./fbr-papers";

// Text as it comes out of the sample PDFs in e2e/fixtures.
const SALARY = "Indus Textile Traders (Pvt) Ltd\nSalary Certificate for Tax Year 2026 (1 July 2025 to 30 June 2026)\nCertified that the following salary was paid to Mr. Kamran Ali, CNIC 35202-1234567-1, employee no. 1042, and\nincome tax was deducted under section 149 of the Income Tax Ordinance, 2001.\nBasic salary Rs. 1,600,000\nHouse rent allowance Rs. 640,000\nGross salary Rs. 2,500,000\nTaxable salary Rs. 2,500,000\nTotal income tax deducted u/s 149 Rs. 185,000\nHead of Finance, 15/07/2026";
const BANK = "Meezan Savings Branch 0123\nCertificate of Collection or Deduction of Income Tax\nAccount title: Kamran Ali Account no. 01230104567890 Period: 01-07-2025 to 30-06-2026\nGross profit paid on deposits PKR 100,000.00\nAmount of tax deducted under section 151 PKR 20,000.00\nNet profit credited PKR 80,000.00";
const LESCO = "LESCO\nCertificate of Collection or Deduction of Income Tax (Rule 42)\nReference no. 05 11235 1234500 Tax year 2026\nCertified that a sum of Rs. 18,400 on account of income tax has been collected from Kamran Ali under section 235\nof the Income Tax Ordinance, 2001 with electricity bills for the period July 2025 to June 2026.\nTotal electricity bills paid Rs. 245,000\nAmount of tax collected Rs. 18,400";
const WEALTH = "Wealth Statement (116(2)) - Tax Year 2025\nKamran Ali\nResidential plot, DHA Lahore Rs. 1,200,000\nNet assets current year Rs. 2,000,000\nNet assets previous year Rs. 1,400,000";

describe("parseAmount", () => {
  it("reads rupees in the ways Pakistani papers write them", () => {
    expect(parseAmount("Rs. 2,500,000")).toBe(250_000_000);
    expect(parseAmount("PKR 25,00,000")).toBe(250_000_000);
    expect(parseAmount("185000.50")).toBe(18_500_050);
    expect(parseAmount("twelve")).toBeNull();
  });
});

describe("readPaper", () => {
  it("reads the salary and the tax the employer deducted, not the CNIC, dates or section number", () => {
    const r = readPaper(SALARY);
    expect(r.kind).toBe("salary_certificate");
    expect(r.amounts).toEqual([
      expect.objectContaining({ field: "salary", paisa: 250_000_000 }),
      expect.objectContaining({ field: "credit", section: "149", paisa: 18_500_000 }),
    ]);
  });

  it("reads bank profit and the tax under 151, not the account number", () => {
    const r = readPaper(BANK);
    expect(r.kind).toBe("bank_profit_certificate");
    expect(r.amounts).toEqual([
      expect.objectContaining({ field: "bank_profit", paisa: 10_000_000 }),
      expect.objectContaining({ field: "credit", section: "151", paisa: 2_000_000 }),
    ]);
  });

  it("reads an FBR-format withholding certificate for electricity (235)", () => {
    const r = readPaper(LESCO);
    expect(r.kind).toBe("withholding_certificate");
    expect(r.amounts).toEqual([expect.objectContaining({ field: "credit", section: "235", paisa: 1_840_000 })]);
  });

  it("takes this year's net assets from last year's wealth statement", () => {
    const r = readPaper(WEALTH);
    expect(r.kind).toBe("last_year_wealth_statement");
    expect(r.amounts).toEqual([expect.objectContaining({ field: "wealth_opening", paisa: 200_000_000 })]);
  });

  it("gives no amount when a paper has no recognisable label", () => {
    const r = readPaper("Dear Sir, please find attached my documents. Regards, 0300 1234567");
    expect(r.kind).toBe("other");
    expect(r.amounts).toEqual([]);
  });

  it("does not take a tax year or a section number as the amount", () => {
    const r = readPaper("Certificate under section 236\nTax deducted u/s 236 for tax year 2026");
    expect(r.amounts).toEqual([]);
  });
});

describe("proposeFigures", () => {
  const empty = { salary: 0, bankProfit: 0, wealthOpening: null, credits: [] };
  const paper = (id: string, text: string) => ({ id, fileName: `${id}.pdf`, status: "read" as const, amounts: readPaper(text).amounts });

  it("fills an empty return from the papers and says where each figure came from", () => {
    const { figures, changes, usedIds } = proposeFigures(empty, [paper("salary", SALARY), paper("bank", BANK), paper("lesco", LESCO), paper("wealth", WEALTH)]);
    expect(figures.salary).toBe(250_000_000);
    expect(figures.bankProfit).toBe(10_000_000);
    expect(figures.wealthOpening).toBe(200_000_000);
    expect(figures.credits.map((c) => [c.section, c.perCertificate, c.perIris])).toEqual([
      ["149", 18_500_000, null],
      ["151", 2_000_000, null],
      ["235", 1_840_000, null],
    ]);
    expect(changes.find((c) => c.what === "Salary")?.sources).toEqual(["salary.pdf"]);
    expect(usedIds).toEqual(["salary", "bank", "lesco", "wealth"]);
  });

  it("adds up two employers and keeps the IRIS figure already checked", () => {
    const current = { ...empty, credits: [{ section: "149", label: "Salary (employer)", perCertificate: 0, perIris: 30_000_000 }] };
    const { figures } = proposeFigures(current, [paper("a", SALARY), paper("b", SALARY)]);
    expect(figures.salary).toBe(500_000_000);
    expect(figures.credits).toEqual([{ section: "149", label: "Salary (employer)", perCertificate: 37_000_000, perIris: 30_000_000 }]);
  });

  it("changes nothing for papers that could not be read, or figures that already match", () => {
    const unread = { id: "x", fileName: "photo.jpg", status: "not_read" as const, amounts: [] };
    const current = { ...empty, salary: 250_000_000, credits: [{ section: "149", label: "Salary (employer)", perCertificate: 18_500_000, perIris: null }] };
    const { changes, usedIds } = proposeFigures(current, [unread, paper("salary", SALARY)]);
    expect(changes).toEqual([]);
    expect(usedIds).toEqual(["salary"]);
  });
});
