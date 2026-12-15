import { describe, expect, it } from "vitest";
import {
  formatCurrency,
  formatEnergy,
  formatEnergyWithKj,
  formatWeight,
  kcalToKj,
  kgToLb,
  kjToKcal,
  lbToKg,
  round,
} from "@/lib/domain/units";

describe("energy", () => {
  it("converts kcal and kJ with 4.184 kJ per kcal", () => {
    expect(kcalToKj(100)).toBeCloseTo(418.4, 6);
    expect(kjToKcal(418.4)).toBeCloseTo(100, 6);
  });
  it("formats with Australian grouping", () => {
    expect(formatEnergy(2150)).toBe("2,150 kcal");
    expect(formatEnergy(2150, "kj")).toBe("8,996 kJ");
    expect(formatEnergyWithKj(2150)).toBe("2,150 kcal (8,996 kJ)");
  });
});

describe("weight", () => {
  it("round-trips kg and lb", () => {
    expect(lbToKg(kgToLb(82.4))).toBeCloseTo(82.4, 9);
    expect(formatWeight(82.45)).toBe("82.5 kg");
    expect(formatWeight(100, "lb")).toBe("220.5 lb");
  });
});

describe("rounding and currency", () => {
  it("rounds halves up at the given precision", () => {
    expect(round(1.005, 2)).toBe(1.01);
    expect(round(2.5)).toBe(3);
  });
  it("formats Australian dollars", () => {
    expect(formatCurrency(12.5)).toBe("$12.50");
  });
});
