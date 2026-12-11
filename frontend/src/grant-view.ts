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
  return new Date(ms).toLocaleString();
}

// Action enablement (spec/termul.md, state machine). The deadline splits the
// Pending window: approve strictly before it, clawback strictly after it.

export const canApprove = (m: Milestone, now: number) => m.status === "Pending" && now < m.deadline;

export const canClaim = (m: Milestone) => m.status === "Approved";

export const canClawback = (m: Milestone, now: number) => m.status === "Pending" && now > m.deadline;

export const canClose = (d: GrantDatum) =>
  d.milestones.every((m) => m.status === "Paid" || m.status === "Reclaimed");
