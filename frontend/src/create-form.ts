import {
  addressFromBech32,
  checkMilestones,
  type GrantAsset,
  type GrantCredential,
  LOVELACE,
  type TermulContract,
} from "termul-off-chain";

// The create form's raw input and its translation into TermulContract.create
// arguments. Pure: it throws an Error with a user-facing message on bad input.

export type MilestoneRow = {
  /** ADA (up to 6 decimals) for an ADA grant, whole units for a token. */
  amount: string;
  /** An <input type="datetime-local"> value, in the browser's time zone. */
  deadline: string;
};

export type CreateFormInput = {
  recipient: string;
  /** Any address: its payment credential becomes the reviewer. */
  reviewer: string;
  assetKind: "ada" | "token";
  policyId: string;
  /** Hex. */
  assetName: string;
  milestones: MilestoneRow[];
};

export type CreateArgs = Parameters<TermulContract["create"]>;

/** "1.5" -> 1500000n lovelace. */
export function parseAda(text: string): bigint {
  const match = /^(\d+)(?:\.(\d{1,6}))?$/.exec(text.trim());
  if (match === null) throw new Error(`"${text}" is not an ADA amount (up to 6 decimals)`);
  return BigInt(match[1]!) * 1_000_000n + BigInt((match[2] ?? "").padEnd(6, "0"));
}

function parseUnits(text: string): bigint {
  if (!/^\d+$/.test(text.trim())) throw new Error(`"${text}" is not a whole number of token units`);
  return BigInt(text.trim());
}

function parseDeadline(value: string, row: number): number {
  const ms = new Date(value).getTime();
  if (!value || Number.isNaN(ms)) throw new Error(`Milestone ${row}: pick a deadline`);
  return ms;
}

function parseAsset(input: CreateFormInput): GrantAsset {
  if (input.assetKind === "ada") return LOVELACE;
  const policyId = input.policyId.trim().toLowerCase();
  const assetName = input.assetName.trim().toLowerCase();
  if (!/^[0-9a-f]{56}$/.test(policyId)) throw new Error("Policy id must be 56 hex characters");
  if (!/^([0-9a-f]{2}){0,32}$/.test(assetName)) throw new Error("Asset name must be hex, at most 32 bytes");
  return { policyId, assetName };
}

function credentialOf(address: string, networkId: number, role: string): GrantCredential {
  try {
    return addressFromBech32(address.trim(), networkId).payment;
  } catch (e) {
    throw new Error(`${role}: ${e instanceof Error ? e.message : String(e)}`);
  }
}

/** The create() arguments for the form, with the connected wallet as funder. */
export function toCreateArgs(input: CreateFormInput, walletAddress: string, networkId: number): CreateArgs {
  const funder = credentialOf(walletAddress, networkId, "Wallet");
  if (funder.type !== "key") throw new Error("The wallet's address has no payment key");
  const reviewer = credentialOf(input.reviewer, networkId, "Reviewer");
  const recipient = input.recipient.trim();
  credentialOf(recipient, networkId, "Recipient");
  const asset = parseAsset(input);
  const parseAmount = input.assetKind === "ada" ? parseAda : parseUnits;
  const milestones = input.milestones.map((row, i) => ({
    amount: parseAmount(row.amount),
    deadline: parseDeadline(row.deadline, i),
  }));
  checkMilestones(milestones);
  return [funder, reviewer, recipient, asset, milestones];
}
