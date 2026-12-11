import {
  addressToBech32,
  type GrantAsset,
  type GrantCredential,
  type GrantDatum,
  type Milestone,
  type PlutusAddress,
} from "termul-off-chain";

// Pure view logic for grants: no wallet, no provider, no React.

const LOVELACE_PER_ADA = 1_000_000n;

export const isLovelace = (a: GrantAsset) => a.policyId === "" && a.assetName === "";

/** Lovelace as ADA, without trailing zeros: 1500000n -> "1.5". */
export function formatAda(lovelace: bigint): string {
  const whole = lovelace / LOVELACE_PER_ADA;
  const frac = (lovelace % LOVELACE_PER_ADA).toString().padStart(6, "0").replace(/0+$/, "");
  return frac ? `${whole}.${frac}` : `${whole}`;
}

export function formatAsset(a: GrantAsset): string {
  return isLovelace(a) ? "ADA" : `${a.policyId}.${a.assetName}`;
}

/** A fixed display rate, not a live price: ADA amounts show a rough USD figure beside them. */
export const ADA_USD = 0.45;

const usd = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" });

/** Lovelace as an approximate USD figure at ADA_USD: 15000000n -> "≈ $6.75". */
export function formatUsd(lovelace: bigint): string {
  return `≈ ${usd.format((Number(lovelace) / 1e6) * ADA_USD)}`;
}

/** An amount of the grant asset: ADA for lovelace, raw units otherwise. */
export function formatAmount(a: GrantAsset, amount: bigint): string {
  return isLovelace(a) ? `${formatAda(amount)} ADA` : amount.toString();
}

export function formatCredential(c: GrantCredential): string {
  return `${c.type} ${c.hash}`;
}

export function formatAddress(a: PlutusAddress, networkId: number): string {
  return addressToBech32(a, networkId);
}

export function formatDeadline(ms: number): string {
  return new Date(ms).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });
}

/** "a1b2c3d4…e5f6a7" for a long hash or address. */
export function shortHash(s: string, head = 8, tail = 6): string {
  return s.length <= head + tail + 1 ? s : `${s.slice(0, head)}\u2026${s.slice(-tail)}`;
}

const UNITS: [Intl.RelativeTimeFormatUnit, number][] = [
  ["year", 365 * 86_400_000],
  ["month", 30 * 86_400_000],
  ["day", 86_400_000],
  ["hour", 3_600_000],
  ["minute", 60_000],
];

const relative = new Intl.RelativeTimeFormat("en", { numeric: "always" });

/** "in 3 days", "2 days ago", "in 5 minutes"; under a minute: "now". */
export function relativeTime(ms: number, now: number): string {
  const diff = ms - now;
  for (const [unit, size] of UNITS) {
    if (Math.abs(diff) >= size) return relative.format(Math.round(diff / size), unit);
  }
  return "now";
}

// Action enablement (spec/termul.md, state machine). The deadline splits the
// Pending window: approve strictly before it, clawback strictly after it.

export const canApprove = (m: Milestone, now: number) => m.status === "Pending" && now < m.deadline;

export const canClaim = (m: Milestone) => m.status === "Approved";

export const canClawback = (m: Milestone, now: number) => m.status === "Pending" && now > m.deadline;

export const canClose = (d: GrantDatum) =>
  d.milestones.every((m) => m.status === "Paid" || m.status === "Reclaimed");

// Roles: which of the grant's parties a wallet's payment key hash is.

export type Role = "funder" | "reviewer" | "recipient";

const isKey = (c: GrantCredential, keyHash: string) => c.type === "key" && c.hash === keyHash;

export function rolesOf(d: GrantDatum, keyHash: string | null): Set<Role> {
  const roles = new Set<Role>();
  if (keyHash === null) return roles;
  if (isKey(d.funder, keyHash)) roles.add("funder");
  if (isKey(d.reviewer, keyHash)) roles.add("reviewer");
  if (isKey(d.recipient.payment, keyHash)) roles.add("recipient");
  return roles;
}

export type GrantFilter = "all" | Role;

export function filterGrants<T extends { datum: GrantDatum }>(
  grants: T[],
  filter: GrantFilter,
  keyHash: string | null,
): T[] {
  return filter === "all" ? grants : grants.filter((g) => rolesOf(g.datum, keyHash).has(filter));
}

// Actions: what applies to a milestone now, and who may take it.

export type Action = "approve" | "claim" | "clawback" | "close";

export const ACTION_LABEL: Record<Action, string> = {
  approve: "Approve",
  claim: "Claim",
  clawback: "Clawback",
  close: "Close grant",
};

/** The role an action needs; null: anyone (spec: Claim). */
export const ACTION_ROLE: Record<Action, Role | null> = {
  approve: "reviewer",
  claim: null,
  clawback: "funder",
  close: "funder",
};

export function milestoneAction(m: Milestone, now: number): Action | null {
  if (canApprove(m, now)) return "approve";
  if (canClaim(m)) return "claim";
  if (canClawback(m, now)) return "clawback";
  return null;
}

export const mayTake = (action: Action, roles: Set<Role>) => {
  const role = ACTION_ROLE[action];
  return role === null || roles.has(role);
};

/** The first action these roles can take on the grant now: a milestone's, else Close. */
export function nextAction(
  d: GrantDatum,
  roles: Set<Role>,
  now: number,
): { action: Action; ix: number | null } | null {
  for (const [ix, m] of d.milestones.entries()) {
    const action = milestoneAction(m, now);
    if (action !== null && mayTake(action, roles)) return { action, ix };
  }
  return canClose(d) && mayTake("close", roles) ? { action: "close", ix: null } : null;
}

/** The earliest deadline of a still Pending milestone, or null. */
export function nextDeadline(d: GrantDatum): number | null {
  const pending = d.milestones.filter((m) => m.status === "Pending").map((m) => m.deadline);
  return pending.length === 0 ? null : Math.min(...pending);
}

const sum = (ms: Milestone[]) => ms.reduce((s, m) => s + m.amount, 0n);

/** Total, paid out to the recipient, and still locked (Pending or Approved). */
export function grantTotals(d: GrantDatum): { total: bigint; released: bigint; remaining: bigint } {
  const { milestones } = d;
  return {
    total: sum(milestones),
    released: sum(milestones.filter((m) => m.status === "Paid")),
    remaining: sum(milestones.filter((m) => m.status === "Pending" || m.status === "Approved")),
  };
}
