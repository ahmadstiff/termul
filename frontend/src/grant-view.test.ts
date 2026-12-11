import { describe, expect, it } from "vitest";
import type { GrantDatum, Milestone, MilestoneStatus } from "termul-off-chain";

import { canApprove, canClaim, canClawback, canClose, formatAda } from "@/grant-view";

const deadline = 1_000_000;
const milestone = (status: MilestoneStatus): Milestone => ({ amount: 5n, deadline, status });
const grant = (...statuses: MilestoneStatus[]) => ({ milestones: statuses.map(milestone) }) as GrantDatum;

describe("action enablement", () => {
  it("approves a Pending milestone only before its deadline", () => {
    expect(canApprove(milestone("Pending"), deadline - 1)).toBe(true);
    expect(canApprove(milestone("Pending"), deadline)).toBe(false);
    expect(canApprove(milestone("Approved"), deadline - 1)).toBe(false);
  });

  it("claws back a Pending milestone only after its deadline", () => {
    expect(canClawback(milestone("Pending"), deadline + 1)).toBe(true);
    expect(canClawback(milestone("Pending"), deadline)).toBe(false);
    expect(canClawback(milestone("Approved"), deadline + 1)).toBe(false);
  });

  it("claims an Approved milestone, even after its deadline", () => {
    expect(canClaim(milestone("Approved"))).toBe(true);
    for (const s of ["Pending", "Paid", "Reclaimed"] as const) expect(canClaim(milestone(s))).toBe(false);
  });

  it("closes only when every milestone is Paid or Reclaimed", () => {
    expect(canClose(grant("Paid", "Reclaimed"))).toBe(true);
    expect(canClose(grant("Paid", "Approved"))).toBe(false);
    expect(canClose(grant("Pending"))).toBe(false);
  });
});

describe("formatAda", () => {
  it("drops trailing zeros", () => {
    expect(formatAda(1_500_000n)).toBe("1.5");
    expect(formatAda(2_000_000n)).toBe("2");
    expect(formatAda(1n)).toBe("0.000001");
  });
});
