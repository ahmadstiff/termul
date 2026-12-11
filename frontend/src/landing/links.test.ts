import { describe, expect, it } from "vitest";

import { scanTransaction, stepAt } from "./links";

describe("stepAt", () => {
  it("splits progress evenly and clamps both ends", () => {
    expect(stepAt(-0.2, 4)).toBe(0);
    expect(stepAt(0, 4)).toBe(0);
    expect(stepAt(0.24, 4)).toBe(0);
    expect(stepAt(0.25, 4)).toBe(1);
    expect(stepAt(0.99, 4)).toBe(3);
    expect(stepAt(1, 4)).toBe(3);
    expect(stepAt(1.3, 4)).toBe(3);
  });
});

describe("scanTransaction", () => {
  it("drops the output index of a UTxO reference", () => {
    expect(scanTransaction("abc#0")).toBe("https://preprod.cardanoscan.io/transaction/abc");
    expect(scanTransaction("abc")).toBe("https://preprod.cardanoscan.io/transaction/abc");
  });
});
