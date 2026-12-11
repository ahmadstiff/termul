import {
  applyParamsToScript,
  type Asset,
  type BuiltTx,
  deserializeAddress,
  deserializeDatum,
  guard,
  mint,
  minCoin,
  type NetworkInput,
  networkConfig,
  output,
  type RedeemerContext,
  referenceInput,
  resolveDataHash,
  resolveScriptHash,
  serializeAddressObj,
  serializePlutusScript,
  spend,
  TxBuilder,
  type TxWallet,
  type UTxO,
  validity,
} from "@meshsdk/core";

import {
  findSettingsUtxo,
  findValidator,
  type GiftCardProvider,
  LANGUAGE_VERSION,
  type SettingsRef,
} from "./contract.js";
import { bundledBlueprint } from "./blueprint.generated.js";
import { chainTime } from "./settings.js";

// Off-chain bindings for Termul, the milestone grant escrow (spec/termul.md).
// One `grant` script is both the minting policy of grant tokens and the
// spending validator of grant UTxOs; it is parameterised by the Settings NFT
// (policy id + token name), so the Settings instance fixes the script hash.
// Like ./contract.ts, this module has no Node-only dependencies.

// ---------------------------------------------------------------------------
// Types (on-chain/lib/termul/types.ak; constructor order fixes the encoding)
// ---------------------------------------------------------------------------

/** `Credential`: VerificationKey = Constr 0 [hash], Script = Constr 1 [hash]. */
export type GrantCredential = { type: "key" | "script"; hash: string };

/** `Address`: Constr 0 [payment, Option<StakeCredential>]. Inline stake only. */
export type PlutusAddress = { payment: GrantCredential; stake: GrantCredential | null };

/** `MilestoneStatus`: Constr 0..3 in this order. */
export const MILESTONE_STATUSES = ["Pending", "Approved", "Paid", "Reclaimed"] as const;
export type MilestoneStatus = (typeof MILESTONE_STATUSES)[number];

/** `Milestone`: Constr 0 [amount, deadline (POSIX ms), status]. */
export type Milestone = { amount: bigint; deadline: number; status: MilestoneStatus };

/** `Asset`: Constr 0 [policy_id, asset_name]; both "" for lovelace. */
export type GrantAsset = { policyId: string; assetName: string };

export const LOVELACE: GrantAsset = { policyId: "", assetName: "" };

/** `GrantDatum`: Constr 0 [funder, reviewer, recipient, asset, milestones]. */
export type GrantDatum = {
  funder: GrantCredential;
  reviewer: GrantCredential;
  recipient: PlutusAddress;
  asset: GrantAsset;
  milestones: Milestone[];
};

/** A transaction input: `OutputReference` = Constr 0 [tx id, index]. */
export type OutRef = { txHash: string; outputIndex: number };

export type MintRedeemer = { type: "Create"; seed: OutRef; outIx: number } | { type: "Close" };

export type SpendRedeemer =
  | { type: "Approve"; ix: number; outIx: number }
  | { type: "Claim"; ix: number; outIx: number; payIx: number }
  | { type: "Clawback"; ix: number; outIx: number }
  | { type: "Finish" };

/** Upper bound on milestones per grant (spec T13). */
export const MAX_MILESTONES = 20;

/** How long a grant transaction stays valid when no deadline cuts it shorter. */
export const GRANT_TX_TTL_MS = 180_000;

// ---------------------------------------------------------------------------
// Plutus Data (Mesh "JSON" form) encoders / decoders
// ---------------------------------------------------------------------------

/** Plutus data in Mesh's JSON form, as `deserializeDatum` returns it. */
export type PlutusJson =
  | { constructor: number | bigint; fields: PlutusJson[] }
  | { int: number | bigint }
  | { bytes: string }
  | { list: PlutusJson[] };

const con = (index: number, fields: PlutusJson[] = []): PlutusJson => ({
  constructor: index,
  fields,
});
const int = (n: number | bigint): PlutusJson => ({ int: BigInt(n) });
const bytes = (hex: string): PlutusJson => ({ bytes: hex });

function expectCon(d: PlutusJson, what: string, arity?: number): { index: number; fields: PlutusJson[] } {
  // Every JS object inherits `constructor`: check its type, not its presence.
  const c = d as { constructor?: unknown; fields?: PlutusJson[] };
  if ((typeof c.constructor !== "number" && typeof c.constructor !== "bigint") || !Array.isArray(c.fields)) {
    throw new Error(`${what}: expected a constructor`);
  }
  if (arity !== undefined && c.fields.length !== arity) {
    throw new Error(`${what}: expected ${arity} fields, got ${c.fields.length}`);
  }
  return { index: Number(c.constructor), fields: c.fields };
}

function expectInt(d: PlutusJson | undefined, what: string): bigint {
  if (d === undefined || !("int" in d)) throw new Error(`${what}: expected an integer`);
  return BigInt(d.int);
}

function expectBytes(d: PlutusJson | undefined, what: string): string {
  if (d === undefined || !("bytes" in d)) throw new Error(`${what}: expected bytes`);
  return d.bytes;
}

function expectNumber(d: PlutusJson | undefined, what: string): number {
  const n = expectInt(d, what);
  if (n > BigInt(Number.MAX_SAFE_INTEGER) || n < BigInt(Number.MIN_SAFE_INTEGER)) {
    throw new Error(`${what}: ${n} is out of range`);
  }
  return Number(n);
}

export function encodeCredential(c: GrantCredential): PlutusJson {
  return con(c.type === "key" ? 0 : 1, [bytes(c.hash)]);
}

export function decodeCredential(d: PlutusJson): GrantCredential {
  const { index, fields } = expectCon(d, "Credential", 1);
  if (index > 1) throw new Error(`Credential: bad constructor ${index}`);
  return { type: index === 0 ? "key" : "script", hash: expectBytes(fields[0], "Credential") };
}

export function encodeAddress(a: PlutusAddress): PlutusJson {
  // Option<StakeCredential>: Some = Constr 0 [Inline = Constr 0 [cred]], None = Constr 1 [].
  const stake = a.stake === null ? con(1) : con(0, [con(0, [encodeCredential(a.stake)])]);
  return con(0, [encodeCredential(a.payment), stake]);
}

export function decodeAddress(d: PlutusJson): PlutusAddress {
  const { index, fields } = expectCon(d, "Address", 2);
  if (index !== 0) throw new Error(`Address: bad constructor ${index}`);
  const payment = decodeCredential(fields[0]!);
  const opt = expectCon(fields[1]!, "Address stake");
  if (opt.index === 1) return { payment, stake: null };
  if (opt.index !== 0 || opt.fields.length !== 1) throw new Error("Address stake: bad Option");
  const stakeCred = expectCon(opt.fields[0]!, "StakeCredential");
  if (stakeCred.index !== 0 || stakeCred.fields.length !== 1) {
    throw new Error("Address: pointer stake credentials are not supported");
  }
  return { payment, stake: decodeCredential(stakeCred.fields[0]!) };
}

/** A bech32 address as an on-chain `Address`. Byron and pointer addresses are refused. */
export function addressFromBech32(bech32: string, networkId: number): PlutusAddress {
  const a = deserializeAddress(bech32);
  const payment: GrantCredential | null = a.pubKeyHash
    ? { type: "key", hash: a.pubKeyHash }
    : a.scriptHash
      ? { type: "script", hash: a.scriptHash }
      : null;
  if (payment === null) throw new Error(`Address ${bech32} has no payment credential`);
  const stake: GrantCredential | null = a.stakeCredentialHash
    ? { type: "key", hash: a.stakeCredentialHash }
    : a.stakeScriptCredentialHash
      ? { type: "script", hash: a.stakeScriptCredentialHash }
      : null;
  const result = { payment, stake };
  // Round trip: catches pointer addresses and a network mismatch.
  if (addressToBech32(result, networkId) !== bech32) {
    throw new Error(`Address ${bech32} is not a base/enterprise address on network ${networkId}`);
  }
  return result;
}

export function addressToBech32(a: PlutusAddress, networkId: number): string {
  return serializeAddressObj(encodeAddress(a) as never, networkId);
}

export function encodeMilestoneStatus(s: MilestoneStatus): PlutusJson {
  return con(MILESTONE_STATUSES.indexOf(s));
}

export function decodeMilestoneStatus(d: PlutusJson): MilestoneStatus {
  const { index } = expectCon(d, "MilestoneStatus", 0);
  const s = MILESTONE_STATUSES[index];
  if (s === undefined) throw new Error(`MilestoneStatus: bad constructor ${index}`);
  return s;
}

export function encodeMilestone(m: Milestone): PlutusJson {
  return con(0, [int(m.amount), int(m.deadline), encodeMilestoneStatus(m.status)]);
}

export function decodeMilestone(d: PlutusJson): Milestone {
  const { index, fields } = expectCon(d, "Milestone", 3);
  if (index !== 0) throw new Error(`Milestone: bad constructor ${index}`);
  return {
    amount: expectInt(fields[0], "Milestone.amount"),
    deadline: expectNumber(fields[1], "Milestone.deadline"),
    status: decodeMilestoneStatus(fields[2]!),
  };
}

export function encodeAsset(a: GrantAsset): PlutusJson {
  return con(0, [bytes(a.policyId), bytes(a.assetName)]);
}

export function decodeAsset(d: PlutusJson): GrantAsset {
  const { index, fields } = expectCon(d, "Asset", 2);
  if (index !== 0) throw new Error(`Asset: bad constructor ${index}`);
  return {
    policyId: expectBytes(fields[0], "Asset.policy_id"),
    assetName: expectBytes(fields[1], "Asset.asset_name"),
  };
}

export function encodeGrantDatum(g: GrantDatum): PlutusJson {
  return con(0, [
    encodeCredential(g.funder),
    encodeCredential(g.reviewer),
    encodeAddress(g.recipient),
    encodeAsset(g.asset),
    { list: g.milestones.map(encodeMilestone) },
  ]);
}

export function decodeGrantDatum(d: PlutusJson): GrantDatum {
  const { index, fields } = expectCon(d, "GrantDatum", 5);
  if (index !== 0) throw new Error(`GrantDatum: bad constructor ${index}`);
  const ms = fields[4]!;
  if (!("list" in ms)) throw new Error("GrantDatum.milestones: expected a list");
  return {
    funder: decodeCredential(fields[0]!),
    reviewer: decodeCredential(fields[1]!),
    recipient: decodeAddress(fields[2]!),
    asset: decodeAsset(fields[3]!),
    milestones: ms.list.map(decodeMilestone),
  };
}

/** Decode a grant UTxO's inline datum (CBOR hex). */
export function decodeGrantDatumCbor(cbor: string): GrantDatum {
  return decodeGrantDatum(deserializeDatum<PlutusJson>(cbor));
}

export function encodeOutRef(r: OutRef): PlutusJson {
  return con(0, [bytes(r.txHash), int(r.outputIndex)]);
}

export function encodeMintRedeemer(r: MintRedeemer): PlutusJson {
  return r.type === "Create" ? con(0, [encodeOutRef(r.seed), int(r.outIx)]) : con(1);
}

export function decodeMintRedeemer(d: PlutusJson): MintRedeemer {
  const { index, fields } = expectCon(d, "MintRedeemer");
  if (index === 1 && fields.length === 0) return { type: "Close" };
  if (index !== 0 || fields.length !== 2) throw new Error("MintRedeemer: bad shape");
  const seed = expectCon(fields[0]!, "OutputReference", 2);
  return {
    type: "Create",
    seed: {
      txHash: expectBytes(seed.fields[0], "OutputReference.transaction_id"),
      outputIndex: expectNumber(seed.fields[1], "OutputReference.output_index"),
    },
    outIx: expectNumber(fields[1], "Create.out_ix"),
  };
}

export function encodeSpendRedeemer(r: SpendRedeemer): PlutusJson {
  switch (r.type) {
    case "Approve":
      return con(0, [int(r.ix), int(r.outIx)]);
    case "Claim":
      return con(1, [int(r.ix), int(r.outIx), int(r.payIx)]);
    case "Clawback":
      return con(2, [int(r.ix), int(r.outIx)]);
    case "Finish":
      return con(3);
  }
}

export function decodeSpendRedeemer(d: PlutusJson): SpendRedeemer {
  const { index, fields } = expectCon(d, "SpendRedeemer");
  const n = (i: number, what: string) => expectNumber(fields[i], `SpendRedeemer.${what}`);
  const arity = [2, 3, 2, 0][index];
  if (arity === undefined || fields.length !== arity) throw new Error("SpendRedeemer: bad shape");
  switch (index) {
    case 0:
      return { type: "Approve", ix: n(0, "ix"), outIx: n(1, "out_ix") };
    case 1:
      return { type: "Claim", ix: n(0, "ix"), outIx: n(1, "out_ix"), payIx: n(2, "pay_ix") };
    case 2:
      return { type: "Clawback", ix: n(0, "ix"), outIx: n(1, "out_ix") };
    default:
      return { type: "Finish" };
  }
}

const asData = (content: PlutusJson) => ({ type: "JSON" as const, content });

// ---------------------------------------------------------------------------
// Pure helpers: token name, units, values, validity bounds, redeemers
// ---------------------------------------------------------------------------

/**
 * Asset name of the grant token created from `seed`:
 * blake2b_256(cbor(seed)). A datum hash is exactly blake2b_256 of the data's
 * CBOR, which Mesh writes in the Plutus encoding (indefinite-length lists).
 */
export function grantTokenName(seed: OutRef): string {
  return resolveDataHash(encodeOutRef(seed) as object, "JSON");
}

/** The Mesh unit of a grant asset: "lovelace" or policy id + asset name. */
export function assetUnit(a: GrantAsset): string {
  return a.policyId === "" && a.assetName === "" ? "lovelace" : a.policyId + a.assetName;
}

/** `amount` minus `qty` of `unit`, every other asset unchanged (spec "minus amount of asset"). */
export function subtractAsset(amount: Asset[], unit: string, qty: bigint): Asset[] {
  let found = false;
  const out: Asset[] = [];
  for (const a of amount) {
    if (a.unit !== unit) {
      out.push(a);
      continue;
    }
    found = true;
    const left = BigInt(a.quantity) - qty;
    if (left < 0n) throw new Error(`The grant holds less than ${qty} of ${unit}`);
    if (left > 0n || unit === "lovelace") out.push({ unit, quantity: left.toString() });
  }
  if (!found) throw new Error(`The grant holds no ${unit}`);
  return out;
}

/**
 * Upper validity bound for Create: within the TTL, and strictly before the
 * first deadline (the validator requires first deadline > upper bound).
 */
export function createUntil(now: number, firstDeadline: number, ttl = GRANT_TX_TTL_MS): number {
  const until = Math.min(now + ttl, firstDeadline - 1);
  if (until <= now) throw new Error("The first deadline must be in the future");
  return until;
}

/** Upper validity bound for Approve: <= the milestone's deadline. */
export function approveUntil(now: number, deadline: number, ttl = GRANT_TX_TTL_MS): number {
  const until = Math.min(now + ttl, deadline);
  if (until <= now) throw new Error("The milestone's deadline has passed; it can no longer be approved");
  return until;
}

/** Lower validity bound for Clawback: strictly after the milestone's deadline. */
export function clawbackFrom(now: number, deadline: number): number {
  const from = deadline + 1;
  if (from > now) throw new Error("The milestone's deadline has not passed yet");
  return from;
}

/** Check the milestones the validator accepts at Create (spec: well-formed datum). */
export function checkMilestones(milestones: { amount: bigint; deadline: number }[]): void {
  if (milestones.length < 1 || milestones.length > MAX_MILESTONES) {
    throw new Error(`A grant has 1 to ${MAX_MILESTONES} milestones`);
  }
  milestones.forEach((m, i) => {
    if (m.amount <= 0n) throw new Error(`Milestone ${i}: amount must be > 0`);
    if (!Number.isSafeInteger(m.deadline)) throw new Error(`Milestone ${i}: bad deadline`);
    if (i > 0 && m.deadline <= milestones[i - 1]!.deadline) {
      throw new Error("Deadlines must be strictly increasing");
    }
  });
}

/** Redeemer data functions: indices are read from the final transaction by label. */
export const GRANT_LABEL = "grant";
export const PAYOUT_LABEL = "payout";

export const createRedeemer = (seed: OutRef) => (tx: Pick<RedeemerContext, "output">) =>
  asData(encodeMintRedeemer({ type: "Create", seed, outIx: tx.output(GRANT_LABEL) }));

export const approveRedeemer = (ix: number) => (tx: Pick<RedeemerContext, "output">) =>
  asData(encodeSpendRedeemer({ type: "Approve", ix, outIx: tx.output(GRANT_LABEL) }));

export const claimRedeemer = (ix: number) => (tx: Pick<RedeemerContext, "output">) =>
  asData(
    encodeSpendRedeemer({
      type: "Claim",
      ix,
      outIx: tx.output(GRANT_LABEL),
      payIx: tx.output(PAYOUT_LABEL),
    }),
  );

export const clawbackRedeemer = (ix: number) => (tx: Pick<RedeemerContext, "output">) =>
  asData(encodeSpendRedeemer({ type: "Clawback", ix, outIx: tx.output(GRANT_LABEL) }));

/** The datum with one milestone's status changed (every other field kept). */
export function withStatus(d: GrantDatum, ix: number, status: MilestoneStatus): GrantDatum {
  return {
    ...d,
    milestones: d.milestones.map((m, i) => (i === ix ? { ...m, status } : m)),
  };
}

function milestoneAt(d: GrantDatum, ix: number, expected: MilestoneStatus): Milestone {
  const m = d.milestones[ix];
  if (!Number.isSafeInteger(ix) || m === undefined) throw new Error(`No milestone ${ix}`);
  if (m.status !== expected) throw new Error(`Milestone ${ix} is ${m.status}, not ${expected}`);
  return m;
}

/** The guard for a key credential. Script credentials need a withdraw-0, not supported here. */
function signerOf(c: GrantCredential, role: string) {
  if (c.type !== "key") {
    throw new Error(
      `The ${role} is a script credential; authorising it takes a withdraw-0 of that ` +
        "script, which this client does not build. Use a key credential.",
    );
  }
  return guard.pubKey({ keyHash: c.hash, label: role });
}

// ---------------------------------------------------------------------------
// Script
// ---------------------------------------------------------------------------

export type GrantScript = {
  /** Parameterised script (CBOR), the same for mint and spend. */
  code: string;
  /** Script hash: the grant token policy id. */
  policyId: string;
  /** The script address on `networkId`, with no stake part. */
  address: string;
};

/** The `grant` validator from the bundled blueprint, parameterised by the Settings NFT. */
export function grantScript(settings: SettingsRef, networkId: number): GrantScript {
  if (bundledBlueprint === null) {
    throw new Error("No blueprint bundled. Build on-chain first: just -f ../on-chain/Justfile build");
  }
  const compiled = findValidator(bundledBlueprint, "grant.spend");
  const code = applyParamsToScript(compiled, [settings.policyId, settings.tokenName]);
  return {
    code,
    policyId: resolveScriptHash(code, LANGUAGE_VERSION),
    address: serializePlutusScript({ code, version: LANGUAGE_VERSION }, undefined, networkId)
      .address,
  };
}

// ---------------------------------------------------------------------------
// Contract
// ---------------------------------------------------------------------------

export type GrantMilestoneInput = { amount: bigint; deadline: number };

/** A grant on chain: its current UTxO, decoded datum and id (grant token name). */
export type Grant = { id: string; utxo: UTxO; datum: GrantDatum };

export type TermulContractInput = {
  /** Reads chain state and submits; give the wallet the same provider object. */
  provider: GiftCardProvider;
  /** "preview", "preprod", "mainnet" or a devnet's `customNetwork(...)`. */
  network: NetworkInput;
  /** Pays fees, gets change, signs (as funder or reviewer when its key is one). */
  wallet: TxWallet;
  /** The Settings instance the grant script is bound to. */
  settings: SettingsRef;
};

export class TermulContract {
  readonly script: GrantScript;
  readonly networkId: number;
  private readonly provider: GiftCardProvider;
  private readonly wallet: TxWallet;
  private readonly settings: SettingsRef;
  private readonly builder: TxBuilder;

  constructor(input: TermulContractInput) {
    this.provider = input.provider;
    this.wallet = input.wallet;
    this.settings = input.settings;
    this.networkId = networkConfig(input.network).networkId;
    this.builder = new TxBuilder({ network: input.network, provider: input.provider });
    this.script = grantScript(input.settings, this.networkId);
  }

  private get plutus() {
    return { code: this.script.code, version: LANGUAGE_VERSION };
  }

  private async settingsInput() {
    const utxo = await findSettingsUtxo(this.provider, this.settings);
    if (utxo === undefined) {
      throw new Error(
        `Settings UTxO not found at ${this.settings.address}. Launch it first (\`just settings-init\`).`,
      );
    }
    return referenceInput({ utxo, label: "settings" });
  }

  /** The grant token name carried by a grant UTxO. */
  grantId(utxo: UTxO): string {
    const tokens = utxo.output.amount.filter(
      (a) => a.unit.startsWith(this.script.policyId) && a.unit !== "lovelace",
    );
    if (tokens.length !== 1 || tokens[0]!.quantity !== "1") {
      throw new Error("Not a grant UTxO: it must hold exactly one grant token");
    }
    return tokens[0]!.unit.slice(this.script.policyId.length);
  }

  private grantOutput(grantUtxo: UTxO, datum: GrantDatum, value: Asset[]) {
    return output({
      // Same address, payment and stake part (spec rule 3).
      address: grantUtxo.output.address,
      value,
      datum: { type: "inline", data: asData(encodeGrantDatum(datum)) },
      label: GRANT_LABEL,
    });
  }

  private spendGrant(grantUtxo: UTxO, data: Parameters<typeof spend.plutus>[0]["redeemer"]["data"]) {
    return spend.plutus({ utxo: grantUtxo, script: this.plutus, redeemer: { data }, label: GRANT_LABEL });
  }

  /**
   * Create a grant: mint its token and lock the sum of the milestone amounts
   * in `asset` (plus min-ADA) at the grant address. Recipient is a bech32
   * address. Returns the built, UNSIGNED transaction and the grant id.
   */
  create = async (
    funder: GrantCredential,
    reviewer: GrantCredential,
    recipient: string,
    asset: GrantAsset,
    milestones: GrantMilestoneInput[],
  ): Promise<{ built: BuiltTx; grantId: string }> => {
    checkMilestones(milestones);
    const now = await chainTime(this.provider);
    const until = createUntil(now, milestones[0]!.deadline);

    const { utxos } = await this.builder.readPayer(this.wallet);
    const seed = utxos[0];
    if (seed === undefined) throw new Error("No UTxOs found in wallet");
    const seedRef = { txHash: seed.txHash, outputIndex: seed.outputIndex };
    const grantId = grantTokenName(seedRef);
    const tokenUnit = this.script.policyId + grantId;

    const datum: GrantDatum = {
      funder,
      reviewer,
      recipient: addressFromBech32(recipient, this.networkId),
      asset,
      milestones: milestones.map((m) => ({ ...m, status: "Pending" })),
    };
    const total = milestones.reduce((s, m) => s + m.amount, 0n);
    const unit = assetUnit(asset);
    const datumOut = { type: "inline" as const, data: asData(encodeGrantDatum(datum)) };

    let value: Record<string, bigint>;
    if (unit === "lovelace") {
      // Keep min-ADA on top of the funds, so the grant UTxO stays valid after
      // every milestone has left it.
      const minAda = minCoin(
        output({ address: this.script.address, value: { [tokenUnit]: 1n }, datum: datumOut }),
        (await this.builder.chain()).params,
      );
      value = { lovelace: total + minAda, [tokenUnit]: 1n };
    } else {
      value = { [unit]: total, [tokenUnit]: 1n }; // lovelace left out: Mesh adds the minimum
    }

    const built = await this.builder.build(
      [
        spend.pubKey({ utxo: seed, label: "seed" }),
        mint.plutus({
          script: this.plutus,
          redeemer: { data: createRedeemer(seedRef) },
          assets: { [grantId]: 1n },
        }),
        output({ address: this.script.address, value, datum: datumOut, label: GRANT_LABEL }),
        validity({ until }),
        await this.settingsInput(),
      ],
      { payer: this.wallet },
    );
    return { built, grantId };
  };

  /** Reviewer approves milestone `ix` (Pending -> Approved), before its deadline. */
  approve = async (grantUtxo: UTxO, ix: number): Promise<BuiltTx> => {
    const datum = this.datumOf(grantUtxo);
    const m = milestoneAt(datum, ix, "Pending");
    const until = approveUntil(await chainTime(this.provider), m.deadline);
    return this.builder.build(
      [
        this.spendGrant(grantUtxo, approveRedeemer(ix)),
        this.grantOutput(grantUtxo, withStatus(datum, ix, "Approved"), grantUtxo.output.amount),
        signerOf(datum.reviewer, "reviewer"),
        validity({ until }),
        await this.settingsInput(),
      ],
      { payer: this.wallet },
    );
  };

  /** Anyone pays an approved milestone `ix` to the recipient (Approved -> Paid). */
  claim = async (grantUtxo: UTxO, ix: number): Promise<BuiltTx> => {
    const datum = this.datumOf(grantUtxo);
    const m = milestoneAt(datum, ix, "Approved");
    const unit = assetUnit(datum.asset);
    return this.builder.build(
      [
        this.spendGrant(grantUtxo, claimRedeemer(ix)),
        this.grantOutput(
          grantUtxo,
          withStatus(datum, ix, "Paid"),
          subtractAsset(grantUtxo.output.amount, unit, m.amount),
        ),
        output({
          address: addressToBech32(datum.recipient, this.networkId),
          value: { [unit]: m.amount },
          // Payout tag (spec T1): the spent grant input's OutputReference.
          datum: { type: "inline", data: asData(encodeOutRef(grantUtxo.input)) },
          label: PAYOUT_LABEL,
        }),
        await this.settingsInput(),
      ],
      { payer: this.wallet },
    );
  };

  /** Funder takes back an expired Pending milestone `ix` (Pending -> Reclaimed). */
  clawback = async (grantUtxo: UTxO, ix: number): Promise<BuiltTx> => {
    const datum = this.datumOf(grantUtxo);
    const m = milestoneAt(datum, ix, "Pending");
    const from = clawbackFrom(await chainTime(this.provider), m.deadline);
    return this.builder.build(
      [
        this.spendGrant(grantUtxo, clawbackRedeemer(ix)),
        this.grantOutput(
          grantUtxo,
          withStatus(datum, ix, "Reclaimed"),
          subtractAsset(grantUtxo.output.amount, assetUnit(datum.asset), m.amount),
        ),
        signerOf(datum.funder, "funder"),
        validity({ from }),
        await this.settingsInput(),
      ],
      { payer: this.wallet },
    );
  };

  /** Funder closes a grant whose milestones are all Paid or Reclaimed: burns its token. */
  close = async (grantUtxo: UTxO): Promise<BuiltTx> => {
    const datum = this.datumOf(grantUtxo);
    const open = datum.milestones.findIndex((m) => m.status === "Pending" || m.status === "Approved");
    if (open >= 0) throw new Error(`Milestone ${open} is still ${datum.milestones[open]!.status}`);
    return this.builder.build(
      [
        this.spendGrant(grantUtxo, asData(encodeSpendRedeemer({ type: "Finish" }))),
        mint.plutus({
          script: this.plutus,
          redeemer: { data: asData(encodeMintRedeemer({ type: "Close" })) },
          assets: { [this.grantId(grantUtxo)]: -1n },
        }),
        signerOf(datum.funder, "funder"),
        await this.settingsInput(),
      ],
      { payer: this.wallet },
    );
  };

  /** Every grant at the script address: UTxOs with one grant token and a valid datum. */
  listGrants = async (): Promise<Grant[]> => {
    const utxos = await this.provider.fetchAddressUTxOs(this.script.address);
    const grants: Grant[] = [];
    for (const utxo of utxos) {
      try {
        grants.push({ id: this.grantId(utxo), utxo, datum: this.datumOf(utxo) });
      } catch {
        // Not a genuine grant (no token or a junk datum): skip it.
      }
    }
    return grants;
  };

  /** The current UTxO of grant `id` (its token name), or undefined. */
  findGrant = async (id: string): Promise<Grant | undefined> => {
    const utxos = await this.provider.fetchAddressUTxOs(
      this.script.address,
      this.script.policyId + id,
    );
    const utxo = utxos.find((u) => u.output.plutusData !== undefined);
    return utxo && { id, utxo, datum: this.datumOf(utxo) };
  };

  private datumOf(utxo: UTxO): GrantDatum {
    if (utxo.output.plutusData === undefined) throw new Error("The grant UTxO has no inline datum");
    return decodeGrantDatumCbor(utxo.output.plutusData);
  }
}
