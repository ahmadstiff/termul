import { existsSync } from "node:fs";

import { config as loadDotenv } from "dotenv";
import { type BuiltTx, deserializeAddress, MeshWallet, serializeData, YaciProvider } from "@meshsdk/core";
import { describe, expect, it } from "vitest";

import { bundledBlueprint } from "./blueprint.generated.js";
import { resolveNetwork, waitForTx, waitUntil } from "./node.js";
import { chainTime, launchSettings, ProtocolSettings } from "./settings.js";
import {
  addressFromBech32,
  decodeGrantDatumCbor,
  encodeOutRef,
  LOVELACE,
  TermulContract,
} from "./termul.js";

// End-to-end Termul flow on a local Yaci devnet: create a two-milestone grant,
// approve and claim the first, claw back the second after its deadline, then
// close the grant. Runs only when INDEXER_URL is set and the blueprint has the
// grant validator; otherwise skips, like contract.integration.test.ts.

for (const path of ["../.env", ".env.local", ".env"]) {
  if (existsSync(path)) loadDotenv({ path, override: false });
}

const indexerUrl = (process.env.INDEXER_URL ?? "").trim();
const adminUrl = (process.env.YACI_ADMIN_URL ?? "http://localhost:10000").trim();
const hasGrant = bundledBlueprint?.validators.some((v) => v.title === "grant.grant.spend") ?? false;
const canRun = indexerUrl !== "" && hasGrant;

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function signAndSubmit(built: BuiltTx): Promise<string> {
  await built.sign();
  await built.submit();
  return built.txHash;
}

async function brewWallet(provider: YaciProvider): Promise<MeshWallet> {
  const brewed = MeshWallet.brew();
  const words = Array.isArray(brewed) ? brewed : String(brewed).split(" ");
  const wallet = new MeshWallet({
    networkId: 0,
    fetcher: provider,
    submitter: provider,
    key: { type: "mnemonic", words },
  });
  await wallet.init();
  return wallet;
}

(canRun ? describe : describe.skip)("Termul grant on a Yaci devnet", () => {
  it("create -> approve -> claim, clawback after deadline, close", async () => {
    const provider = new YaciProvider(indexerUrl, adminUrl);
    const funder = await brewWallet(provider); // also the reviewer
    const recipientWallet = await brewWallet(provider);
    const address = await funder.getChangeAddress();
    const recipient = await recipientWallet.getChangeAddress();

    await provider.addressTopup(address, "10"); // collateral
    await provider.addressTopup(address, "10000");
    for (let i = 0; (await provider.fetchAddressUTxOs(address)).length < 2; i++) {
      if (i > 60) throw new Error("faucet did not fund the wallet");
      await wait(1000);
    }

    const network = await resolveNetwork(
      {
        network: "preview",
        networkId: 0,
        provider: { kind: "yaci", url: indexerUrl, adminUrl },
        mnemonic: [],
      },
      provider,
    );
    const launch = await launchSettings({ provider, wallet: funder, network, applyDelay: 0 });
    await waitForTx(provider, await signAndSubmit(launch.built), address);
    const settings = new ProtocolSettings({ provider, wallet: funder, network, deployment: launch.deployment });

    const contract = new TermulContract({ provider, network, wallet: funder, settings: settings.ref });
    const key = { type: "key" as const, hash: deserializeAddress(address).pubKeyHash };

    const now = await chainTime(provider);
    const d0 = now + 120_000;
    const d1 = now + 150_000;
    const create = await contract.create(key, key, recipient, LOVELACE, [
      { amount: 5_000_000n, deadline: d0 },
      { amount: 7_000_000n, deadline: d1 },
    ]);
    await waitForTx(provider, await signAndSubmit(create.built), address);

    const grants = await contract.listGrants();
    expect(grants.map((g) => g.id)).toContain(create.grantId);
    const current = async () => (await contract.findGrant(create.grantId))!;

    // Approve milestone 0 before its deadline, then claim it to the recipient.
    await waitForTx(provider, await signAndSubmit(await contract.approve((await current()).utxo, 0)), address);
    expect((await current()).datum.milestones[0]!.status).toBe("Approved");

    const grantBeforeClaim = (await current()).utxo;
    const claimTx = await signAndSubmit(await contract.claim(grantBeforeClaim, 0));
    await waitForTx(provider, claimTx, address);
    expect((await current()).datum.milestones[0]!.status).toBe("Paid");
    const payout = (await provider.fetchUTxOs(claimTx)).find((u) => u.output.address === recipient);
    expect(payout?.output.amount.find((a) => a.unit === "lovelace")?.quantity).toBe("5000000");
    // Payout tag: the payout's inline datum is the spent grant input's OutputReference.
    expect(payout?.output.plutusData).toBe(
      serializeData(encodeOutRef(grantBeforeClaim.input) as object, "JSON"),
    );

    // Milestone 1 cannot be clawed back early; after its deadline it can.
    await expect(contract.clawback((await current()).utxo, 1)).rejects.toThrow();
    await waitUntil(provider, d1 + 2_000);
    await waitForTx(provider, await signAndSubmit(await contract.clawback((await current()).utxo, 1)), address);
    const final = await current();
    expect(final.datum.milestones.map((m) => m.status)).toEqual(["Paid", "Reclaimed"]);
    expect(decodeGrantDatumCbor(final.utxo.output.plutusData!).recipient).toEqual(
      addressFromBech32(recipient, 0),
    );

    // Close: burn the token, the grant is gone.
    await waitForTx(provider, await signAndSubmit(await contract.close(final.utxo)), address);
    expect(await contract.findGrant(create.grantId)).toBeUndefined();
  }, 900_000);
});
