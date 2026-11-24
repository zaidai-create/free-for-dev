/**
 * 13-week cash forecast, worked out from the books with fixed, written-down rules.
 *
 * Money is whole paisa throughout; every split and percentage rounds down to whole paisa, so
 * the totals are exact and repeatable. Nothing here is guessed by AI: change the rules below and
 * the forecast changes in the same, visible way.
 */

export type OpenItem = { counterparty: string; dueDate: string; outstanding: number };

export type ForecastInput = {
  /** First day of week 1, as YYYY-MM-DD (Pakistan date). */
  today: string;
  /** Cash and bank balance from posted entries today. */
  openingCash: number;
  receivables: OpenItem[];
  payables: OpenItem[];
  /** Average monthly regular costs paid straight from the bank (salaries, rent, bank charges). */
  monthlyRegularCosts: number;
};

export type Scenario = "base" | "best" | "worst";
export const SCENARIOS: Scenario[] = ["base", "best", "worst"];

export type Week = {
  index: number;
  start: string;
  end: string;
  inflow: Record<Scenario, number>;
  outflow: Record<Scenario, number>;
  closing: Record<Scenario, number>;
};

export type Forecast = {
  weeks: Week[];
  lowest: Record<Scenario, { amount: number; week: number }>;
  totals: Record<Scenario, { inflow: number; outflow: number }>;
  /** Overdue receivables more than 90 days late, left out of the base and worst cases. */
  doubtful: number;
};

export const WEEKS = 13;
const DAY = 86_400_000;

/** Reads week i of a 13-slot array; the index always comes from weekOf or a 0..12 loop. */
function slot<T>(list: T[], i: number): T {
  const v = list[i];
  if (v === undefined) throw new RangeError(`week ${i} is outside the forecast`);
  return v;
}

/** Splits and percentages round down to whole rupees, so no odd paisa appear in the weeks. */
const wholeRupees = (paisa: number) => Math.floor(paisa / 100) * 100;

const toDay = (iso: string) => Date.parse(`${iso}T00:00:00Z`) / DAY;
const toIso = (day: number) => new Date(day * DAY).toISOString().slice(0, 10);

/** Week index 0..12 for a day offset from today, or null if after the 13 weeks. */
function weekOf(offsetDays: number): number | null {
  const w = Math.floor(Math.max(0, offsetDays) / 7);
  return w < WEEKS ? w : null;
}

/** When a receivable is expected to arrive in each scenario (week index or null = not counted). */
export function receivableWeek(daysUntilDue: number, scenario: Scenario): number | null {
  if (daysUntilDue >= 0) return weekOf(daysUntilDue + (scenario === "worst" ? 14 : 0));
  const late = -daysUntilDue;
  if (scenario === "best") return 0;
  if (late > 90) return null;
  if (scenario === "base") return late <= 30 ? 0 : 3;
  return late <= 30 ? 2 : 5;
}

export function buildForecast(input: ForecastInput): Forecast {
  for (const n of [input.openingCash, input.monthlyRegularCosts]) {
    if (!Number.isSafeInteger(n)) throw new RangeError("amounts must be whole paisa");
  }
  const start = toDay(input.today);
  const zero = () => ({ base: 0, best: 0, worst: 0 });
  const inflow = Array.from({ length: WEEKS }, zero);
  const outflow = Array.from({ length: WEEKS }, zero);
  let doubtful = 0;

  for (const r of input.receivables) {
    if (!Number.isSafeInteger(r.outstanding) || r.outstanding <= 0) continue;
    const days = toDay(r.dueDate) - start;
    if (days < -90) doubtful += r.outstanding;
    for (const s of SCENARIOS) {
      const w = receivableWeek(days, s);
      if (w === null) continue;
      // In the worst case only four fifths of what is owed arrives.
      slot(inflow, w)[s] += s === "worst" ? wholeRupees((r.outstanding * 4) / 5) : r.outstanding;
    }
  }

  for (const p of input.payables) {
    if (!Number.isSafeInteger(p.outstanding) || p.outstanding <= 0) continue;
    const w = weekOf(toDay(p.dueDate) - start); // overdue bills are paid in week 1
    if (w === null) continue;
    for (const s of SCENARIOS) slot(outflow, w)[s] += p.outstanding;
  }

  // Regular costs spread evenly: a month is 52/12 weeks. The worst case adds a tenth.
  const weekly = wholeRupees((input.monthlyRegularCosts * 12) / 52);
  for (let w = 0; w < WEEKS; w++) {
    const out = slot(outflow, w);
    out.base += weekly;
    out.best += weekly;
    out.worst += weekly + wholeRupees(weekly / 10);
  }

  const weeks: Week[] = [];
  const balance = { base: input.openingCash, best: input.openingCash, worst: input.openingCash };
  const lowest = {
    base: { amount: input.openingCash, week: 0 },
    best: { amount: input.openingCash, week: 0 },
    worst: { amount: input.openingCash, week: 0 },
  };
  const totals = { base: { inflow: 0, outflow: 0 }, best: { inflow: 0, outflow: 0 }, worst: { inflow: 0, outflow: 0 } };
  for (let w = 0; w < WEEKS; w++) {
    const inW = slot(inflow, w), outW = slot(outflow, w);
    for (const s of SCENARIOS) {
      balance[s] += inW[s] - outW[s];
      totals[s].inflow += inW[s];
      totals[s].outflow += outW[s];
      if (balance[s] < lowest[s].amount) lowest[s] = { amount: balance[s], week: w + 1 };
    }
    weeks.push({
      index: w + 1,
      start: toIso(start + w * 7),
      end: toIso(start + w * 7 + 6),
      inflow: inW,
      outflow: outW,
      closing: { ...balance },
    });
  }
  return { weeks, lowest, totals, doubtful };
}

/** The last week of a forecast. */
export function lastWeek(f: Forecast): Week {
  return slot(f.weeks, f.weeks.length - 1);
}
