/**
 * Reads the amounts a tax return needs from the text of the papers a taxpayer brings: the
 * employer's salary certificate, the bank's profit certificate, FBR-format withholding
 * certificates (electricity, phone, vehicle, property) and last year's wealth statement.
 *
 * Only text is read, by matching the labels these papers use. Nothing is guessed: a paper with no
 * recognisable label gives no amount, and every amount found is shown to a person, with the line
 * it came from, before it goes on the return.
 */

import { CREDIT_SECTIONS } from "./pk-tax";

export type PaperKind =
  | "salary_certificate"
  | "bank_profit_certificate"
  | "withholding_certificate"
  | "last_year_wealth_statement"
  | "bank_statement"
  | "other";

export type CreditSection = (typeof CREDIT_SECTIONS)[number]["section"];

export type FoundAmount =
  | { field: "salary" | "bank_profit" | "wealth_opening"; paisa: number; label: string }
  | { field: "credit"; section: CreditSection; paisa: number; label: string };

export type Reading = { kind: PaperKind; amounts: FoundAmount[]; summary: string };

export const PAPER_KINDS: Record<PaperKind, { title: string; gives: string }> = {
  salary_certificate: { title: "Salary certificate", gives: "Salary and the tax the employer deducted (149)" },
  bank_profit_certificate: { title: "Bank profit certificate", gives: "Bank profit and the tax the bank deducted (151)" },
  withholding_certificate: { title: "Withholding tax certificate", gives: "Tax paid on electricity, phone, vehicle or property" },
  last_year_wealth_statement: { title: "Last year's wealth statement", gives: "Net assets on 1 July" },
  bank_statement: { title: "Bank statement", gives: "Kept for the wealth statement and the reviewer" },
  other: { title: "Other paper", gives: "Kept with the return" },
};

const SECTIONS: CreditSection[] = CREDIT_SECTIONS.map((s) => s.section);

/** "Rs. 2,500,000.00" / "PKR 25,00,000" / "185000" -> paisa. Null for anything else. */
export function parseAmount(raw: string): number | null {
  const cleaned = raw.replace(/(?:rs\.?|pkr|rupees)/gi, "").replace(/[\s,]/g, "");
  if (!/^\d+(\.\d{1,2})?$/.test(cleaned)) return null;
  const [whole = "0", fraction = ""] = cleaned.split(".");
  const paisa = Number(whole) * 100 + Number(fraction.padEnd(2, "0"));
  return Number.isSafeInteger(paisa) ? paisa : null;
}

const AMOUNT = /(?:(?:rs\.?|pkr|rupees)\s*)?(\d{1,3}(?:,\d{2,3})+(?:\.\d{1,2})?|\d+(?:\.\d{1,2})?)/i;

/** Things that look like numbers but are not amounts: sections, dates, years, CNIC/NTN, account numbers. */
function stripNoise(window: string): string {
  return window
    .replace(/\b(?:u\/s|section|sec\.?|s\.)\s*\d+[a-z]?(?:\s*\(\s*\d+\s*\))*/gi, " ")
    .replace(/\b\d{1,2}[-/.]\d{1,2}[-/.]\d{2,4}\b/g, " ")
    .replace(/\b\d{1,2}(?:st|nd|rd|th)?\s+(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*,?\s+\d{4}\b/gi, " ")
    .replace(/\b(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\s+\d{1,2},?\s+\d{4}\b/gi, " ")
    .replace(/\b(?:tax\s*year|year|ty)\s*\d{4}\b/gi, " ")
    .replace(/\b\d{5}-\d{7}-\d\b/g, " ")
    .replace(/\b\d{7}-\d\b/g, " ")
    .replace(/\b\d{14,}\b/g, " ")
    .replace(/\b(?:19|20)\d{2}\s*-\s*(?:19|20)?\d{2}\b/g, " ")
    .replace(/\b(?:19|20)\d{2}\b(?![,\d])/g, " ");
}

/** The first amount written after one of the labels, on the same line or the next one. */
function amountAfter(text: string, labels: RegExp[]): { paisa: number; label: string } | null {
  for (const label of labels) {
    const re = new RegExp(label.source, "gi");
    for (let m = re.exec(text); m; m = re.exec(text)) {
      const after = text.slice(m.index + m[0].length, m.index + m[0].length + 140);
      const window = after.split("\n").slice(0, 2).join(" ");
      const hit = AMOUNT.exec(stripNoise(window));
      if (!hit?.[1]) continue;
      const paisa = parseAmount(hit[1]);
      if (paisa === null || paisa === 0) continue;
      const line = (m[0] + after.split("\n")[0]).replace(/\s+/g, " ").trim().slice(0, 90);
      return { paisa, label: line };
    }
  }
  return null;
}

function sectionIn(text: string): CreditSection | null {
  const m = /(?:u\/s|under\s+section|section|sec\.?)\s*(231B|236C|236K|149|151|235|236)\b/i.exec(text);
  if (!m?.[1]) return null;
  const s = m[1].toUpperCase();
  return (SECTIONS as string[]).includes(s) ? (s as CreditSection) : null;
}

const TAX_LABELS = [
  /amount\s+of\s+tax\s+(?:collected\s*\/\s*deducted|deducted\s*\/\s*collected|deducted|collected)/,
  /total\s+(?:income\s+)?tax\s+deducted/,
  /income\s+tax\s+deducted/,
  /tax\s+(?:deducted|collected|withheld)/,
  /withholding\s+tax/,
];

/** Works out what a paper is and reads the amounts it gives. */
export function readPaper(rawText: string, fileName = ""): Reading {
  const text = rawText.replace(/\r/g, "").replace(/[ \t]+/g, " ");
  const lower = `${text}\n${fileName}`.toLowerCase();

  if (/wealth\s+statement/.test(lower) && /net\s+assets/.test(lower)) {
    const net = amountAfter(text, [/net\s+assets\s+(?:current\s+year|as\s+on\s+30)[^\n\d]{0,20}/, /net\s+assets/]);
    return {
      kind: "last_year_wealth_statement",
      amounts: net ? [{ field: "wealth_opening", ...net }] : [],
      summary: net ? "Net assets read" : "No net assets figure found",
    };
  }

  const section = sectionIn(text);
  const salaryWords = /salary|remuneration|employer|employee/.test(lower);
  const profitWords = /profit|return\s+on\s+deposit|yield|markup\s+paid/.test(lower);

  if (section === "149" || (salaryWords && !profitWords && /certificate|statement/.test(lower))) {
    const salary = amountAfter(text, [
      /taxable\s+(?:salary|income)/,
      /total\s+taxable/,
      /gross\s+(?:salary|remuneration|taxable\s+salary)/,
      /total\s+(?:salary|remuneration)/,
      /annual\s+salary/,
      /salary\s+income/,
    ]);
    const tax = amountAfter(text, TAX_LABELS);
    const amounts: FoundAmount[] = [];
    if (salary) amounts.push({ field: "salary", ...salary });
    if (tax) amounts.push({ field: "credit", section: "149", ...tax });
    return { kind: "salary_certificate", amounts, summary: amounts.length ? "Salary certificate read" : "No salary figures found" };
  }

  if (section === "151" || (profitWords && /bank|deposit|saving|account/.test(lower))) {
    const profit = amountAfter(text, [
      /gross\s+(?:amount\s+of\s+)?profit/,
      /(?:amount\s+of\s+)?profit\s+(?:paid|credited|amount)/,
      /total\s+profit/,
      /profit\s+on\s+(?:debt|deposits?)/,
      /amount\s+paid/,
    ]);
    const tax = amountAfter(text, TAX_LABELS);
    const amounts: FoundAmount[] = [];
    if (profit) amounts.push({ field: "bank_profit", ...profit });
    if (tax) amounts.push({ field: "credit", section: "151", ...tax });
    return { kind: "bank_profit_certificate", amounts, summary: amounts.length ? "Bank profit certificate read" : "No profit figures found" };
  }

  if (section) {
    const tax = amountAfter(text, TAX_LABELS);
    return {
      kind: "withholding_certificate",
      amounts: tax ? [{ field: "credit", section, ...tax }] : [],
      summary: tax ? `Tax under section ${section} read` : "No tax amount found",
    };
  }

  if (/statement\s+of\s+account|account\s+statement|bank\s+statement|opening\s+balance/.test(lower)) {
    return { kind: "bank_statement", amounts: [], summary: "Bank statement kept" };
  }
  return { kind: "other", amounts: [], summary: "Kept with the return" };
}

export type ReturnFigures = {
  salary: number;
  bankProfit: number;
  wealthOpening: number | null;
  credits: { section: string; label: string; perCertificate: number; perIris: number | null }[];
};

export type PaperOnFile = { id: string; fileName: string; status: "read" | "not_read" | "used"; amounts: FoundAmount[] };

export type Change = { what: string; from: number | null; to: number; sources: string[] };

/**
 * What the return's figures would be with the amounts read from the papers. Several papers of the
 * same type add up (two employers, two banks). Lines the papers do not cover stay as they are, and
 * the IRIS column is never filled from a paper: it must be checked in IRIS itself.
 */
export function proposeFigures(current: ReturnFigures, papers: PaperOnFile[]): { figures: ReturnFigures; changes: Change[]; usedIds: string[] } {
  const usable = papers.filter((p) => p.status !== "not_read" && p.amounts.length > 0);
  const sum = (pick: (a: FoundAmount) => boolean) => {
    let total = 0;
    const sources: string[] = [];
    for (const p of usable) {
      const hits = p.amounts.filter(pick);
      if (hits.length === 0) continue;
      total += hits.reduce((s, a) => s + a.paisa, 0);
      sources.push(p.fileName);
    }
    return sources.length ? { total, sources } : null;
  };

  const figures: ReturnFigures = { ...current, credits: current.credits.map((c) => ({ ...c })) };
  const changes: Change[] = [];
  const salary = sum((a) => a.field === "salary");
  if (salary && salary.total !== current.salary) {
    figures.salary = salary.total;
    changes.push({ what: "Salary", from: current.salary, to: salary.total, sources: salary.sources });
  }
  const profit = sum((a) => a.field === "bank_profit");
  if (profit && profit.total !== current.bankProfit) {
    figures.bankProfit = profit.total;
    changes.push({ what: "Bank profit", from: current.bankProfit, to: profit.total, sources: profit.sources });
  }
  const opening = sum((a) => a.field === "wealth_opening");
  if (opening && opening.total !== current.wealthOpening) {
    figures.wealthOpening = opening.total;
    changes.push({ what: "Net assets on 1 July", from: current.wealthOpening, to: opening.total, sources: opening.sources });
  }
  for (const s of CREDIT_SECTIONS) {
    const found = sum((a) => a.field === "credit" && a.section === s.section);
    if (!found) continue;
    const existing = figures.credits.find((c) => c.section === s.section);
    if (existing && existing.perCertificate === found.total) continue;
    changes.push({ what: `Tax deducted: ${s.label} (${s.section})`, from: existing?.perCertificate ?? null, to: found.total, sources: found.sources });
    if (existing) existing.perCertificate = found.total;
    else figures.credits.push({ section: s.section, label: s.label, perCertificate: found.total, perIris: null });
  }
  const usedIds = usable.filter((p) => p.status === "read").map((p) => p.id);
  return { figures, changes, usedIds };
}
