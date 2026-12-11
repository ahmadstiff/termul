import { describe, expect, it } from "vitest";
import type { GrantDatum, Milestone, MilestoneStatus } from "termul-off-chain";

import {
  canApprove,
  canClaim,
  canClawback,
  canClose,
  filterGrants,
  formatAda,
  formatUsd,
  grantTotals,
  nextAction,
  nextDeadline,
  relativeTime,
  rolesOf,
  shortHash,
} from "@/grant-view";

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

describe("formatUsd", () => {
  it("converts lovelace at the fixed rate, rounded to cents", () => {
    expect(formatUsd(15_000_000n)).toBe("≈ $6.75");
    expect(formatUsd(6_000_000_000n)).toBe("≈ $2,700.00");
  });
});

const key = (byte: string) => ({ type: "key" as const, hash: byte.repeat(28) });
const parties = (milestones: Milestone[] = [milestone("Pending")]): GrantDatum => ({
  funder: key("aa"),
  reviewer: key("bb"),
  recipient: { payment: key("cc"), stake: null },
  asset: { policyId: "", assetName: "" },
  milestones,
});

describe("rolesOf", () => {
  it("matches the key hash against funder, reviewer and recipient", () => {
    expect([...rolesOf(parties(), "aa".repeat(28))]).toEqual(["funder"]);
    expect([...rolesOf(parties(), "bb".repeat(28))]).toEqual(["reviewer"]);
    expect([...rolesOf(parties(), "cc".repeat(28))]).toEqual(["recipient"]);
    expect(rolesOf(parties(), "dd".repeat(28)).size).toBe(0);
    expect(rolesOf(parties(), null).size).toBe(0);
  });

  it("holds several roles and ignores a script credential with the same hash", () => {
    const d = { ...parties(), reviewer: key("aa") };
    expect([...rolesOf(d, "aa".repeat(28))]).toEqual(["funder", "reviewer"]);
    const script = { ...parties(), funder: { type: "script" as const, hash: "aa".repeat(28) } };
    expect(rolesOf(script, "aa".repeat(28)).size).toBe(0);
  });
});

describe("filterGrants", () => {
  const grants = [{ datum: parties() }, { datum: { ...parties(), funder: key("dd") } }];
  it("keeps the grants where the wallet holds the role", () => {
    expect(filterGrants(grants, "all", null)).toHaveLength(2);
    expect(filterGrants(grants, "funder", "aa".repeat(28))).toEqual([grants[0]]);
    expect(filterGrants(grants, "reviewer", "bb".repeat(28))).toHaveLength(2);
    expect(filterGrants(grants, "recipient", null)).toHaveLength(0);
  });
});

describe("nextAction", () => {
  it("offers approve to the reviewer before the deadline, clawback to the funder after", () => {
    const d = parties();
    expect(nextAction(d, new Set(["reviewer"]), deadline - 1)).toEqual({ action: "approve", ix: 0 });
    expect(nextAction(d, new Set(["funder"]), deadline - 1)).toBeNull();
    expect(nextAction(d, new Set(["funder"]), deadline + 1)).toEqual({ action: "clawback", ix: 0 });
  });

  it("lets anyone claim, and the funder close once every milestone is settled", () => {
    expect(nextAction(parties([milestone("Paid"), milestone("Approved")]), new Set(), 0)).toEqual({
      action: "claim",
      ix: 1,
    });
    const settled = parties([milestone("Paid"), milestone("Reclaimed")]);
    expect(nextAction(settled, new Set(["funder"]), 0)).toEqual({ action: "close", ix: null });
    expect(nextAction(settled, new Set(["recipient"]), 0)).toBeNull();
  });
});

describe("grantTotals and nextDeadline", () => {
  it("splits the total into released and still locked", () => {
    const d = parties([milestone("Paid"), milestone("Approved"), milestone("Pending"), milestone("Reclaimed")]);
    expect(grantTotals(d)).toEqual({ total: 20n, released: 5n, remaining: 10n });
  });

  it("returns the earliest Pending deadline", () => {
    const d = parties([
      { amount: 1n, deadline: 5, status: "Approved" },
      { amount: 1n, deadline: 9, status: "Pending" },
      { amount: 1n, deadline: 7, status: "Pending" },
    ]);
    expect(nextDeadline(d)).toBe(7);
    expect(nextDeadline(parties([milestone("Paid")]))).toBeNull();
  });
});

describe("relativeTime", () => {
  const now = 1_700_000_000_000;
  const day = 86_400_000;
  it("says how far a time is, in the largest whole unit", () => {
    expect(relativeTime(now + 3 * day, now)).toBe("in 3 days");
    expect(relativeTime(now - 2 * day, now)).toBe("2 days ago");
    expect(relativeTime(now + 5 * 60_000, now)).toBe("in 5 minutes");
    expect(relativeTime(now + 2 * 3_600_000, now)).toBe("in 2 hours");
    expect(relativeTime(now + 10_000, now)).toBe("now");
  });
});

describe("shortHash", () => {
  it("keeps head and tail of a long string", () => {
    expect(shortHash("0123456789abcdef0123")).toBe("01234567\u2026ef0123");
    expect(shortHash("short")).toBe("short");
  });
});
