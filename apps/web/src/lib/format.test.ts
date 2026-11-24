import { describe, expect, it } from "vitest";
import {
  formatDate, formatDateTime, formatPaisa, formatPercent, formatPeriod, rupeesToPaisa,
} from "./format";

describe("formatPaisa", () => {
  it("shows whole rupees without decimals", () => {
    expect(formatPaisa(125_000)).toBe("Rs 1,250");
    expect(formatPaisa(25_000_000)).toBe("Rs 250,000");
    expect(formatPaisa(0)).toBe("Rs 0");
  });
  it("shows paisa only when there are some", () => {
    expect(formatPaisa(125_050)).toBe("Rs 1,250.50");
    expect(formatPaisa(5)).toBe("Rs 0.05");
  });
  it("keeps the sign on negative amounts", () => {
    expect(formatPaisa(-8_642_000)).toBe("-Rs 86,420");
    expect(formatPaisa(-150)).toBe("-Rs 1.50");
  });
  it("refuses fractions of a paisa instead of rounding silently", () => {
    expect(() => formatPaisa(10.5)).toThrow(RangeError);
    expect(() => formatPaisa(Number.NaN)).toThrow(RangeError);
  });
});

describe("dates", () => {
  it("uses DD/MM/YYYY in Pakistan time", () => {
    // 20:30 UTC on the 31st is already 01:30 on the 1st in Karachi.
    expect(formatDate("2026-10-31T20:30:00Z")).toBe("01/11/2026");
    expect(formatDateTime("2026-10-31T20:30:00Z")).toBe("01/11/2026, 01:30");
  });
  it("names a reporting period by its month", () => {
    expect(formatPeriod("2026-10-01")).toBe("October 2026");
    expect(formatPeriod("2026-01-01")).toBe("January 2026");
  });
});

describe("formatPercent", () => {
  it("rounds to a whole percent", () => {
    expect(formatPercent(0.94)).toBe("94%");
    expect(formatPercent(0.975)).toBe("98%");
  });
});

describe("rupeesToPaisa", () => {
  it("converts whole rupees, with or without commas", () => {
    expect(rupeesToPaisa("250000")).toBe(25_000_000);
    expect(rupeesToPaisa(" 2,50,000 ")).toBe(25_000_000);
    expect(rupeesToPaisa("0")).toBe(0);
  });
  it("rejects anything that is not a plain amount", () => {
    for (const bad of ["", "-5", "12.50", "abc", "1e9", "99999999999999"]) {
      expect(rupeesToPaisa(bad)).toBeNull();
    }
  });
});

describe("todayInPakistan and daysBetween", () => {
  it("uses the Pakistan date, which is ahead of UTC late in the evening", async () => {
    const { todayInPakistan } = await import("./format");
    expect(todayInPakistan(new Date("2026-11-24T20:30:00Z"))).toBe("2026-11-25");
  });
  it("counts whole days both ways", async () => {
    const { daysBetween } = await import("./format");
    expect(daysBetween("2026-11-24", "2026-12-01")).toBe(7);
    expect(daysBetween("2026-11-24", "2026-11-20")).toBe(-4);
  });
});
