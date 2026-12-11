import { describe, expect, it } from "vitest";
import { addressToBech32, LOVELACE, MAX_MILESTONES } from "termul-off-chain";

import { type CreateFormInput, parseAda, toCreateArgs } from "@/create-form";

const key = (byte: string) => ({ type: "key" as const, hash: byte.repeat(28) });
const addr = (byte: string) => addressToBech32({ payment: key(byte), stake: null }, 0);
const wallet = addr("aa");

const form = (patch: Partial<CreateFormInput> = {}): CreateFormInput => ({
  recipient: addr("bb"),
  reviewer: addr("cc"),
  assetKind: "ada",
  policyId: "",
  assetName: "",
  milestones: [
    { amount: "1.5", deadline: "2030-01-01T10:00" },
    { amount: "2", deadline: "2030-02-01T10:00" },
  ],
  ...patch,
});

describe("toCreateArgs", () => {
  it("maps an ADA form to create() arguments, funder = wallet key", () => {
    expect(toCreateArgs(form(), wallet, 0)).toEqual([
      key("aa"),
      key("cc"),
      addr("bb"),
      LOVELACE,
      [
        { amount: 1_500_000n, deadline: new Date("2030-01-01T10:00").getTime() },
        { amount: 2_000_000n, deadline: new Date("2030-02-01T10:00").getTime() },
      ],
    ]);
  });

  it("takes token amounts as whole units and normalises hex", () => {
    const args = toCreateArgs(
      form({
        assetKind: "token",
        policyId: "AB".repeat(28),
        assetName: "5553444D",
        milestones: [{ amount: "100", deadline: "2030-01-01T10:00" }],
      }),
      wallet,
      0,
    );
    expect(args[3]).toEqual({ policyId: "ab".repeat(28), assetName: "5553444d" });
    expect(args[4][0]!.amount).toBe(100n);
  });

  it("rejects bad input with a readable message", () => {
    expect(() => toCreateArgs(form({ reviewer: "nope" }), wallet, 0)).toThrow(/Reviewer/);
    expect(() => toCreateArgs(form({ recipient: addr("bb").replace("addr_test", "addr") }), wallet, 0)).toThrow(
      /Recipient/,
    );
    expect(() => toCreateArgs(form({ assetKind: "token", policyId: "ab" }), wallet, 0)).toThrow(/Policy id/);
    expect(() =>
      toCreateArgs(form({ milestones: [{ amount: "1", deadline: "" }] }), wallet, 0),
    ).toThrow(/deadline/);
    const decreasing = form().milestones.reverse();
    expect(() => toCreateArgs(form({ milestones: decreasing }), wallet, 0)).toThrow(/increasing/);
    const tooMany = Array.from({ length: MAX_MILESTONES + 1 }, (_, i) => ({
      amount: "1",
      deadline: new Date(Date.UTC(2030, 0, 1 + i)).toISOString().slice(0, 16),
    }));
    expect(() => toCreateArgs(form({ milestones: tooMany }), wallet, 0)).toThrow(/milestones/);
  });
});

describe("parseAda", () => {
  it("converts ADA to lovelace", () => {
    expect(parseAda("1")).toBe(1_000_000n);
    expect(parseAda("0.000001")).toBe(1n);
    expect(() => parseAda("1.0000001")).toThrow();
    expect(() => parseAda("-1")).toThrow();
  });
});
