import { deserializeDatum, serializeData } from "@meshsdk/core";
import { describe, expect, it } from "vitest";

import { bundledBlueprint } from "./blueprint.generated.js";
import { settingsRefFor } from "./settings.js";
import {
  addressFromBech32,
  addressToBech32,
  approveRedeemer,
  approveUntil,
  assetUnit,
  checkMilestones,
  claimRedeemer,
  clawbackFrom,
  clawbackRedeemer,
  createRedeemer,
  createUntil,
  decodeGrantDatum,
  decodeGrantDatumCbor,
  decodeMintRedeemer,
  decodeSpendRedeemer,
  encodeAsset,
  encodeCredential,
  encodeGrantDatum,
  encodeMilestoneStatus,
  encodeMintRedeemer,
  encodeOutRef,
  encodeSpendRedeemer,
  type GrantDatum,
  grantScript,
  grantTokenName,
  LOVELACE,
  type MintRedeemer,
  type PlutusJson,
  type SpendRedeemer,
  subtractAsset,
  withStatus,
} from "./termul.js";

const H28 = (b: string) => b.repeat(28);
const TX = "ab".repeat(32);

const datum: GrantDatum = {
  funder: { type: "key", hash: H28("01") },
  reviewer: { type: "script", hash: H28("02") },
  recipient: { payment: { type: "key", hash: H28("03") }, stake: { type: "script", hash: H28("04") } },
  asset: { policyId: H28("05"), assetName: "55534443" },
  milestones: [
    { amount: 10_000_000n, deadline: 1_700_000_000_000, status: "Pending" },
    { amount: 1n, deadline: 1_700_000_000_001, status: "Approved" },
    { amount: 2n, deadline: 1_700_000_000_002, status: "Paid" },
    { amount: 3n, deadline: 1_700_000_000_003, status: "Reclaimed" },
  ],
};

const cbor = (d: PlutusJson) => serializeData(d as object, "JSON");

// --- Structural check of Plutus JSON against the CIP-57 blueprint schema ---
type Schema = {
  $ref?: string;
  dataType?: string;
  anyOf?: Schema[];
  index?: number;
  fields?: Schema[];
  items?: Schema;
};
const defs = (bundledBlueprint?.definitions ?? {}) as Record<string, Schema>;
const resolve = (s: Schema): Schema =>
  s.$ref ? resolve(defs[s.$ref.replace("#/definitions/", "").replaceAll("~1", "/")]!) : s;

function conforms(d: PlutusJson, schemaRef: string): void {
  const go = (d: PlutusJson, s0: Schema, path: string): void => {
    const s = resolve(s0);
    const any = d as Record<string, unknown>;
    if (s.anyOf) {
      const c = Number(any.constructor);
      const alt = s.anyOf.find((a) => a.index === c);
      if (!alt) throw new Error(`${path}: constructor ${c} not in schema`);
      return go(d, alt, path);
    }
    switch (s.dataType) {
      case "constructor": {
        const fields = any.fields as PlutusJson[];
        expect(Number(any.constructor), path).toBe(s.index);
        expect(fields.length, path).toBe(s.fields!.length);
        fields.forEach((f, i) => go(f, s.fields![i]!, `${path}.${i}`));
        return;
      }
      case "bytes":
        expect(typeof any.bytes, path).toBe("string");
        return;
      case "integer":
        expect(typeof any.int, path).toBe("bigint");
        return;
      case "list":
        (any.list as PlutusJson[]).forEach((x, i) => go(x, s.items!, `${path}[${i}]`));
        return;
      default:
        throw new Error(`${path}: unhandled schema ${JSON.stringify(s)}`);
    }
  };
  go(d, { $ref: `#/definitions/${schemaRef}` }, schemaRef);
}

const hasGrant = bundledBlueprint?.validators.some((v) => v.title === "grant.grant.spend") ?? false;

describe.skipIf(!hasGrant)("encoding matches the blueprint schema", () => {
  it("GrantDatum", () => conforms(encodeGrantDatum(datum), "termul~1types~1GrantDatum"));
  it("every MintRedeemer", () => {
    conforms(
      encodeMintRedeemer({ type: "Create", seed: { txHash: TX, outputIndex: 3 }, outIx: 1 }),
      "termul~1types~1MintRedeemer",
    );
    conforms(encodeMintRedeemer({ type: "Close" }), "termul~1types~1MintRedeemer");
  });
  it("every SpendRedeemer", () => {
    for (const r of [
      { type: "Approve", ix: 0, outIx: 1 },
      { type: "Claim", ix: 2, outIx: 0, payIx: 1 },
      { type: "Clawback", ix: 1, outIx: 0 },
      { type: "Finish" },
    ] as SpendRedeemer[]) {
      conforms(encodeSpendRedeemer(r), "termul~1types~1SpendRedeemer");
    }
  });
  it("the blueprint types the grant datum and redeemers", () => {
    const spend = bundledBlueprint!.validators.find((v) => v.title === "grant.grant.spend")!;
    expect(JSON.stringify(spend.datum)).toContain("termul~1types~1GrantDatum");
    expect(JSON.stringify(spend.redeemer)).toContain("termul~1types~1SpendRedeemer");
  });
});

describe("exact CBOR", () => {
  it("statuses are Constr 0..3", () => {
    expect(cbor(encodeMilestoneStatus("Pending"))).toBe("d87980");
    expect(cbor(encodeMilestoneStatus("Approved"))).toBe("d87a80");
    expect(cbor(encodeMilestoneStatus("Paid"))).toBe("d87b80");
    expect(cbor(encodeMilestoneStatus("Reclaimed"))).toBe("d87c80");
  });
  it("redeemers", () => {
    expect(cbor(encodeSpendRedeemer({ type: "Approve", ix: 1, outIx: 0 }))).toBe("d8799f0100ff");
    expect(cbor(encodeSpendRedeemer({ type: "Claim", ix: 1, outIx: 0, payIx: 2 }))).toBe(
      "d87a9f010002ff",
    );
    expect(cbor(encodeSpendRedeemer({ type: "Clawback", ix: 2, outIx: 1 }))).toBe("d87b9f0201ff");
    expect(cbor(encodeSpendRedeemer({ type: "Finish" }))).toBe("d87c80");
    expect(cbor(encodeMintRedeemer({ type: "Close" }))).toBe("d87a80");
    expect(
      cbor(encodeMintRedeemer({ type: "Create", seed: { txHash: TX, outputIndex: 0 }, outIx: 1 })),
    ).toBe(`d8799fd8799f5820${TX}00ff01ff`);
  });
  it("credentials and lovelace asset", () => {
    expect(cbor(encodeCredential({ type: "key", hash: H28("aa") }))).toBe(`d8799f581c${H28("aa")}ff`);
    expect(cbor(encodeCredential({ type: "script", hash: H28("aa") }))).toBe(
      `d87a9f581c${H28("aa")}ff`,
    );
    expect(cbor(encodeAsset(LOVELACE))).toBe("d8799f4040ff");
  });
  it("grant token name hashes the Plutus CBOR of the seed", () => {
    // blake2b_256 over d8799f 5820 <tx id> <index> ff, as Aiken's cbor.serialise writes it.
    expect(cbor(encodeOutRef({ txHash: TX, outputIndex: 2 }))).toBe(`d8799f5820${TX}02ff`);
    const name = grantTokenName({ txHash: TX, outputIndex: 2 });
    expect(name).toMatch(/^[0-9a-f]{64}$/);
    expect(name).not.toBe(grantTokenName({ txHash: TX, outputIndex: 3 }));
  });
});

describe("round trips", () => {
  it("GrantDatum through CBOR", () => {
    expect(decodeGrantDatumCbor(cbor(encodeGrantDatum(datum)))).toEqual(datum);
    const noStake = { ...datum, recipient: { ...datum.recipient, stake: null }, asset: LOVELACE };
    expect(decodeGrantDatumCbor(cbor(encodeGrantDatum(noStake)))).toEqual(noStake);
  });
  it("redeemers through CBOR", () => {
    const back = (d: PlutusJson) => deserializeDatum<PlutusJson>(cbor(d));
    for (const r of [
      { type: "Create", seed: { txHash: TX, outputIndex: 7 }, outIx: 2 },
      { type: "Close" },
    ] as MintRedeemer[]) {
      expect(decodeMintRedeemer(back(encodeMintRedeemer(r)))).toEqual(r);
    }
    for (const r of [
      { type: "Approve", ix: 0, outIx: 1 },
      { type: "Claim", ix: 19, outIx: 0, payIx: 1 },
      { type: "Clawback", ix: 1, outIx: 0 },
      { type: "Finish" },
    ] as SpendRedeemer[]) {
      expect(decodeSpendRedeemer(back(encodeSpendRedeemer(r)))).toEqual(r);
    }
  });
  it("rejects malformed data", () => {
    expect(() => decodeGrantDatum({ constructor: 1, fields: [] })).toThrow();
    const bad = encodeGrantDatum(datum) as { fields: PlutusJson[] };
    bad.fields[4] = { list: [{ constructor: 0, fields: [{ int: 1n }, { int: 2n }, { constructor: 4, fields: [] }] }] };
    expect(() => decodeGrantDatum(bad as PlutusJson)).toThrow(/MilestoneStatus/);
  });
  it("bech32 addresses", () => {
    const a = datum.recipient;
    const bech = addressToBech32(a, 0);
    expect(bech).toMatch(/^addr_test1/);
    expect(addressFromBech32(bech, 0)).toEqual(a);
    expect(() => addressFromBech32(bech, 1)).toThrow();
  });
});

describe("indices come from output labels", () => {
  const tx = { output: (label: string) => ({ grant: 2, payout: 0 })[label]! };
  const data = (d: { content: PlutusJson }) => d.content;
  it("Create / Approve / Claim / Clawback", () => {
    const seed = { txHash: TX, outputIndex: 1 };
    expect(decodeMintRedeemer(data(createRedeemer(seed)(tx)))).toEqual({ type: "Create", seed, outIx: 2 });
    expect(decodeSpendRedeemer(data(approveRedeemer(3)(tx)))).toEqual({ type: "Approve", ix: 3, outIx: 2 });
    expect(decodeSpendRedeemer(data(claimRedeemer(1)(tx)))).toEqual({
      type: "Claim",
      ix: 1,
      outIx: 2,
      payIx: 0,
    });
    expect(decodeSpendRedeemer(data(clawbackRedeemer(0)(tx)))).toEqual({
      type: "Clawback",
      ix: 0,
      outIx: 2,
    });
  });
});

describe("validity bounds", () => {
  const now = 1_000_000;
  it("Create ends strictly before the first deadline", () => {
    expect(createUntil(now, now + 10_000_000)).toBe(now + 180_000);
    expect(createUntil(now, now + 1000)).toBe(now + 999);
    expect(() => createUntil(now, now + 1)).toThrow();
  });
  it("Approve ends at or before the deadline", () => {
    expect(approveUntil(now, now + 10_000_000)).toBe(now + 180_000);
    expect(approveUntil(now, now + 5000)).toBe(now + 5000);
    expect(() => approveUntil(now, now)).toThrow(/passed/);
  });
  it("Clawback starts strictly after the deadline", () => {
    expect(clawbackFrom(now, now - 10)).toBe(now - 9);
    expect(clawbackFrom(now, now - 1)).toBe(now);
    expect(() => clawbackFrom(now, now)).toThrow(/not passed/);
  });
});

describe("milestones and values", () => {
  it("checks milestones as Create does", () => {
    expect(() => checkMilestones([{ amount: 1n, deadline: 1 }])).not.toThrow();
    expect(() => checkMilestones([])).toThrow();
    expect(() => checkMilestones(Array.from({ length: 21 }, (_, i) => ({ amount: 1n, deadline: i })))).toThrow();
    expect(() => checkMilestones([{ amount: 0n, deadline: 1 }])).toThrow();
    expect(() => checkMilestones([{ amount: 1n, deadline: 2 }, { amount: 1n, deadline: 2 }])).toThrow();
  });
  it("subtracts exactly one asset", () => {
    const amount = [
      { unit: "lovelace", quantity: "5000000" },
      { unit: "pid.token", quantity: "1" },
      { unit: "pid.usd", quantity: "30" },
    ];
    expect(subtractAsset(amount, "pid.usd", 10n)).toEqual([
      { unit: "lovelace", quantity: "5000000" },
      { unit: "pid.token", quantity: "1" },
      { unit: "pid.usd", quantity: "20" },
    ]);
    expect(subtractAsset(amount, "pid.usd", 30n)).toHaveLength(2);
    expect(subtractAsset(amount, "lovelace", 3_000_000n)[0]).toEqual({ unit: "lovelace", quantity: "2000000" });
    expect(() => subtractAsset(amount, "pid.usd", 31n)).toThrow();
    expect(() => subtractAsset(amount, "pid.eur", 1n)).toThrow();
  });
  it("changes only one status", () => {
    const next = withStatus(datum, 0, "Approved");
    expect(next.milestones[0]!.status).toBe("Approved");
    expect({ ...next, milestones: next.milestones.slice(1) }).toEqual({
      ...datum,
      milestones: datum.milestones.slice(1),
    });
  });
  it("asset units", () => {
    expect(assetUnit(LOVELACE)).toBe("lovelace");
    expect(assetUnit(datum.asset)).toBe(H28("05") + "55534443");
  });
});

describe.skipIf(!hasGrant)("grant script", () => {
  const ref = (outputIndex: number) =>
    settingsRefFor(
      { seedUtxo: { txHash: "00".repeat(32), outputIndex }, authKeyHash: H28("00"), applyDelay: 0 },
      0,
    );
  it("is bound to the Settings instance", () => {
    const a = grantScript(ref(0), 0);
    expect(a.policyId).toMatch(/^[0-9a-f]{56}$/);
    expect(a.address).toMatch(/^addr_test1w/);
    expect(grantScript(ref(1), 0).policyId).not.toBe(a.policyId);
    expect(grantScript(ref(0), 1).address).toMatch(/^addr1w/);
  });
});
