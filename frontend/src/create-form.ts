import {
  addressFromBech32,
  checkMilestones,
  type GrantAsset,
  type GrantCredential,
  LOVELACE,
  MAX_MILESTONES,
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

// Inline validation: one message per field, keyed by field name
// ("recipient", "m0.amount", ...). Empty means the form can be submitted.

export type FormErrors = Partial<Record<string, string>>;

const messageOf = (f: () => unknown): string | undefined => {
  try {
    f();
    return undefined;
  } catch (e) {
    return e instanceof Error ? e.message : String(e);
  }
};

const addressError = (text: string, networkId: number) =>
  text.trim() === "" ? "Required" : messageOf(() => addressFromBech32(text.trim(), networkId));

export function validateForm(input: CreateFormInput, networkId: number, now: number): FormErrors {
  const errors: FormErrors = {
    recipient: addressError(input.recipient, networkId),
    reviewer: addressError(input.reviewer, networkId),
  };
  if (input.assetKind === "token") {
    errors.policyId = messageOf(() => parseAsset({ ...input, assetName: "" }));
    errors.assetName = messageOf(() => parseAsset({ ...input, policyId: "0".repeat(56) }));
  }
  const parseAmount = input.assetKind === "ada" ? parseAda : parseUnits;
  let previous: number | null = null;
  input.milestones.forEach((row, i) => {
    errors[`m${i}.amount`] =
      row.amount.trim() === ""
        ? "Required"
        : messageOf(() => {
            if (parseAmount(row.amount) <= 0n) throw new Error("Must be more than 0");
          });
    const ms = new Date(row.deadline).getTime();
    if (!row.deadline || Number.isNaN(ms)) errors[`m${i}.deadline`] = "Pick a deadline";
    else if (ms <= now) errors[`m${i}.deadline`] = "Must be in the future";
    else if (previous !== null && ms <= previous) errors[`m${i}.deadline`] = `Must be after milestone ${i}`;
    if (!Number.isNaN(ms)) previous = ms;
  });
  if (input.milestones.length < 1 || input.milestones.length > MAX_MILESTONES) {
    errors.milestones = `A grant has 1 to ${MAX_MILESTONES} milestones`;
  }
  return Object.fromEntries(Object.entries(errors).filter(([, v]) => v !== undefined));
}

/** The live summary: sum of the amounts that parse, row count, latest valid deadline. */
export function formSummary(input: CreateFormInput): {
  total: bigint;
  count: number;
  lastDeadline: number | null;
} {
  const parseAmount = input.assetKind === "ada" ? parseAda : parseUnits;
  let total = 0n;
  let lastDeadline: number | null = null;
  for (const row of input.milestones) {
    try {
      total += parseAmount(row.amount);
    } catch {
      // Not a number yet: left out of the total.
    }
    const ms = new Date(row.deadline).getTime();
    if (row.deadline && !Number.isNaN(ms)) lastDeadline = Math.max(lastDeadline ?? ms, ms);
  }
  return { total, count: input.milestones.length, lastDeadline };
}
