import { deserializeAddress } from "@meshsdk/core";
import { describe, expect, it } from "vitest";

import { bundledBlueprint } from "./contract.js";
import { deploymentPath, grantScript, referenceLockAddress } from "./deploy.js";
import { demeterUrl, loadEnv } from "./node.js";
import { type SettingsDeployment, settingsRefFor } from "./settings.js";

// Offline: the parts of the preprod deploy that need no chain.
const SETTINGS: SettingsDeployment = {
  seedUtxo: { txHash: "00".repeat(32), outputIndex: 0 },
  authKeyHash: "00".repeat(28),
  applyDelay: 0,
};
const hasGrant = bundledBlueprint?.validators.some((v) => v.title === "grant.grant.mint") ?? false;

describe.skipIf(!hasGrant)("grant deploy", () => {
  const ref = settingsRefFor(SETTINGS, 0);

  it("applies the Settings params and derives the script address", () => {
    const grant = grantScript(bundledBlueprint!, ref, 0);
    expect(grant.hash).toMatch(/^[0-9a-f]{56}$/);
    expect(grant.address.startsWith("addr_test1w")).toBe(true); // enterprise script address
    expect(deserializeAddress(grant.address).scriptHash).toBe(grant.hash);
    expect(grantScript(bundledBlueprint!, ref, 1).address.startsWith("addr1w")).toBe(true);
  });

  it("binds the script to its Settings instance", () => {
    const other = settingsRefFor({ ...SETTINGS, applyDelay: 1 }, 0);
    expect(grantScript(bundledBlueprint!, other, 0).hash).not.toBe(
      grantScript(bundledBlueprint!, ref, 0).hash,
    );
  });
});

describe("deploy helpers", () => {
  it("parks the reference script at a native script address", () => {
    const lock = referenceLockAddress(0);
    expect(lock.startsWith("addr_test1w")).toBe(true);
    expect(deserializeAddress(lock).scriptHash).toMatch(/^[0-9a-f]{56}$/);
  });

  it("writes to <repo>/deployments/<network>.json", () => {
    expect(deploymentPath("preprod")).toMatch(/[/\\]deployments[/\\]preprod\.json$/);
    expect(deploymentPath("preprod")).not.toMatch(/off-chain[/\\]deployments/);
  });
});

describe("provider selection", () => {
  const run = (vars: Record<string, string>) => {
    const keys = ["INDEXER_URL", "PROVIDER", "DEMETER_API_KEY", "BLOCKFROST_PROJECT_ID", "KOIOS_API_KEY", "CARDANO_NETWORK", "MNEMONIC", "YACI_ADMIN_URL"];
    const saved = Object.fromEntries(keys.map((k) => [k, process.env[k]]));
    for (const k of keys) delete process.env[k];
    Object.assign(process.env, { CARDANO_NETWORK: "preprod", MNEMONIC: "a b c", ...vars });
    try {
      return loadEnv([]);
    } finally {
      for (const k of keys) {
        if (saved[k] === undefined) delete process.env[k];
        else process.env[k] = saved[k];
      }
    }
  };

  it("uses Demeter's dmtr.host URL by default", () => {
    expect(demeterUrl("preprod", "KEY")).toBe(
      "https://KEY.cardano-preprod.blockfrost-m1.dmtr.host/api/v0",
    );
    const r = run({ DEMETER_API_KEY: "KEY" });
    expect(r.ok && r.env.provider).toEqual({ kind: "blockfrost", url: demeterUrl("preprod", "KEY") });
    expect(run({}).ok).toBe(false);
  });

  it("supports Blockfrost and Koios", () => {
    const bf = run({ PROVIDER: "blockfrost", BLOCKFROST_PROJECT_ID: "preprodABC" });
    expect(bf.ok && bf.env.provider).toEqual({ kind: "blockfrost-project", projectId: "preprodABC" });
    expect(run({ PROVIDER: "blockfrost", BLOCKFROST_PROJECT_ID: "mainnetABC" }).ok).toBe(false);
    const k = run({ PROVIDER: "koios" });
    expect(k.ok && k.env.provider).toEqual({ kind: "koios", network: "preprod", token: undefined });
    expect(run({ PROVIDER: "nope" }).ok).toBe(false);
  });

  it("keeps the devnet first", () => {
    const r = run({ INDEXER_URL: "http://localhost:8080/api/v1/", PROVIDER: "koios" });
    expect(r.ok && r.env.provider.kind).toBe("yaci");
  });
});
