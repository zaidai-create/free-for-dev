const rupees = new Intl.NumberFormat("en-PK", { maximumFractionDigits: 0 });
const rupeesWithPaisa = new Intl.NumberFormat("en-PK", {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

/** Money is stored as whole paisa. Shows "Rs 1,250", with decimals only when paisa remain. */
export function formatPaisa(paisa: number): string {
  if (!Number.isSafeInteger(paisa)) throw new RangeError("paisa must be a safe integer");
  const sign = paisa < 0 ? "-" : "";
  const abs = Math.abs(paisa);
  const whole = Math.trunc(abs / 100);
  const rest = abs % 100;
  if (rest === 0) return `${sign}Rs ${rupees.format(whole)}`;
  return `${sign}Rs ${rupeesWithPaisa.format(whole + rest / 100)}`;
}

const dateParts = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Asia/Karachi",
  day: "2-digit",
  month: "2-digit",
  year: "numeric",
});
const timeParts = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Asia/Karachi",
  hour: "2-digit",
  minute: "2-digit",
  hour12: false,
});
const monthYear = new Intl.DateTimeFormat("en-GB", {
  timeZone: "UTC",
  month: "long",
  year: "numeric",
});

/** DD/MM/YYYY in Pakistan time. */
export function formatDate(value: string | Date): string {
  return dateParts.format(typeof value === "string" ? new Date(value) : value);
}

/** DD/MM/YYYY, HH:MM in Pakistan time. */
export function formatDateTime(value: string | Date): string {
  const date = typeof value === "string" ? new Date(value) : value;
  return `${dateParts.format(date)}, ${timeParts.format(date)}`;
}

/** A calendar date like "2026-10-01" as "October 2026". Calendar dates have no time zone. */
export function formatPeriod(isoDate: string): string {
  return monthYear.format(new Date(`${isoDate}T00:00:00Z`));
}

export function formatPercent(fraction: number): string {
  return `${Math.round(fraction * 100)}%`;
}

/** Whole rupees typed by a person ("250,000") to paisa. Returns null if it is not an amount. */
export function rupeesToPaisa(input: string): number | null {
  const cleaned = input.replaceAll(",", "").trim();
  if (!/^\d{1,13}$/.test(cleaned)) return null;
  return Number(cleaned) * 100;
}

const isoDay = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Karachi", year: "numeric", month: "2-digit", day: "2-digit" });

/** Today's date in Pakistan as YYYY-MM-DD. */
export function todayInPakistan(now: Date = new Date()): string {
  return isoDay.format(now);
}

/** Whole days from one YYYY-MM-DD date to another (negative when `to` is earlier). */
export function daysBetween(from: string, to: string): number {
  return Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000);
}
