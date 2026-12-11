import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

import {
  applyParamsToScript,
  type IFetcher,
  type NativeScript,
  output,
  resolveScriptHash,
  serializeNativeScript,
  serializePlutusScript,
  TxBuilder,
} from "@meshsdk/core";

import {
  type Blueprint,
  bundledBlueprint,
  findSettingsUtxo,
  findValidator,
  LANGUAGE_VERSION,
  type SettingsRef,
} from "./contract.js";
import {
  createWalletFromEnv,
  loadDeployment,
  loadEnv,
  resolveNetwork,
  saveDeployment,
  waitForTx,
} from "./node.js";
import { launchSettings, type SettingsDeployment, settingsRefFor } from "./settings.js";

// Deploys Termul to a public network (preprod for the hackathon):
//   1. a Settings instance (reuses settings.json, else launches one),
//   2. the `grant` script, parameterised by that Settings NFT, published as a
//      reference script UTxO,
//   3. the result in ../deployments/<network>.json.
// Idempotent: a step whose output is still on chain is skipped.
//
//   bunx tsx src/deploy.ts        (or: just deploy-preprod)

/** What deployments/<network>.json holds. */
export type GrantDeployment = {
  network: string;
  /** The grant script hash: both the grant token policy id and the address's payment credential. */
  grant_script_hash: string;
  grant_address: string;
  settings_policy: string;
  settings_token_name: string;
  /** "txhash#index" of the Settings UTxO when deployed; it moves on every pause/unpause. */
  settings_utxo: string;
  /** "txhash#index" of the UTxO carrying the grant script as a reference script. */
  reference_script_utxo: string;
  deployed_at: string;
  /** Re-derives the Settings instance (same as settings.json). */
  settings_deployment: SettingsDeployment;
};

/**
 * The reference script is parked at a native script that can never be
 * satisfied (`before` slot 0), so no wallet's coin selection can spend it and
 * nothing lands at the grant address without a grant token.
 */
export const REFERENCE_LOCK: NativeScript = { type: "before", slot: "0" };

export function referenceLockAddress(networkId: number): string {
  return serializeNativeScript(REFERENCE_LOCK, undefined, networkId).address;
}

/** The grant script (`grant.grant.mint` / `.spend`) with its Settings parameters applied. */
export function grantScript(
  blueprint: Blueprint,
  settings: Pick<SettingsRef, "policyId" | "tokenName">,
  networkId: number,
): { code: string; hash: string; address: string } {
  const mintCode = findValidator(blueprint, "grant.mint");
  if (findValidator(blueprint, "grant.spend") !== mintCode) {
    throw new Error("grant.grant.mint and grant.grant.spend must be one script");
  }
  // Params in blueprint order: settings_policy, settings_token_name (both ByteArray).
  const code = applyParamsToScript(mintCode, [settings.policyId, settings.tokenName]);
  const hash = resolveScriptHash(code, LANGUAGE_VERSION);
  // Enterprise address (no staking credential), as the spec's Create output.
  const { address } = serializePlutusScript(
    { code, version: LANGUAGE_VERSION },
    undefined,
    networkId,
  );
  return { code, hash, address };
}

export const deploymentPath = (network: string) =>
  resolve(dirname(fileURLToPath(import.meta.url)), "..", "..", "deployments", `${network}.json`);

const outRef = (u: { input: { txHash: string; outputIndex: number } }) =>
  `${u.input.txHash}#${u.input.outputIndex}`;

/** Whether "txhash#index" is still an unspent output carrying a reference script. */
async function hasRefScript(fetcher: IFetcher, ref: string): Promise<boolean> {
  const [txHash, index] = ref.split("#");
  try {
    const utxos = await fetcher.fetchUTxOs(txHash!, Number(index));
    return utxos.some((u) => u.output.scriptRef);
  } catch {
    return false;
  }
}

async function main(): Promise<void> {
  if (bundledBlueprint === null) {
    throw new Error("No blueprint bundled. Build on-chain first: just -f ../on-chain/Justfile build");
  }
  const loaded = loadEnv();
  if (!loaded.ok) {
    throw new Error(`Missing configuration: ${loaded.missing.join(", ")}. See .env.example.`);
  }
  const env = loaded.env;
  if (env.provider.kind === "yaci") {
    throw new Error("deploy targets a public network: blank INDEXER_URL in ../.env first.");
  }

  const { wallet, provider } = await createWalletFromEnv(env);
  const network = await resolveNetwork(env, provider);
  const address = await wallet.getChangeAddress();
  const outPath = deploymentPath(env.network);
  const previous: GrantDeployment | null = existsSync(outPath)
    ? JSON.parse(readFileSync(outPath, "utf-8"))
    : null;
  console.log(`Deploying to ${env.network} from ${address}`);

  // 1. Settings.
  let settings = previous?.settings_deployment ?? loadDeployment();
  let settingsUtxo = settings
    ? await findSettingsUtxo(provider, settingsRefFor(settings, env.networkId))
    : undefined;
  if (settingsUtxo) {
    console.log(`Settings: found ${outRef(settingsUtxo)}, skipping launch.`);
  } else {
    const launched = await launchSettings({ provider, wallet, network });
    await launched.built.sign();
    await launched.built.submit();
    await waitForTx(provider, launched.built.txHash, address);
    settings = launched.deployment;
    saveDeployment(settings);
    settingsUtxo = await findSettingsUtxo(provider, settingsRefFor(settings, env.networkId));
    if (!settingsUtxo) throw new Error("Settings launched but its UTxO is not indexed yet; re-run.");
    console.log(`Settings: launched ${outRef(settingsUtxo)} (saved to settings.json).`);
  }
  const settingsRef = settingsRefFor(settings!, env.networkId);

  // 2. Grant script as a reference script.
  const grant = grantScript(bundledBlueprint, settingsRef, env.networkId);
  let refUtxo =
    previous?.grant_script_hash === grant.hash ? previous.reference_script_utxo : undefined;
  if (refUtxo && (await hasRefScript(provider, refUtxo))) {
    console.log(`Reference script: found ${refUtxo}, skipping publish.`);
  } else {
    const lock = referenceLockAddress(env.networkId);
    const built = await new TxBuilder({ network, provider }).build(
      [output({ address: lock, value: {}, scriptRef: { code: grant.code, version: LANGUAGE_VERSION } })],
      { payer: wallet },
    );
    await built.sign();
    await built.submit();
    await waitForTx(provider, built.txHash, address);
    const published = (await provider.fetchUTxOs(built.txHash)).find((u) => u.output.address === lock);
    if (!published) throw new Error(`Reference script tx ${built.txHash} has no output at ${lock}`);
    refUtxo = outRef(published);
    console.log(`Reference script: published ${refUtxo}.`);
  }

  // 3. Record.
  const record: GrantDeployment = {
    network: env.network,
    grant_script_hash: grant.hash,
    grant_address: grant.address,
    settings_policy: settingsRef.policyId,
    settings_token_name: settingsRef.tokenName,
    settings_utxo: outRef(settingsUtxo),
    reference_script_utxo: refUtxo,
    deployed_at:
      previous?.reference_script_utxo === refUtxo ? previous.deployed_at : new Date().toISOString(),
    settings_deployment: settings!,
  };
  mkdirSync(dirname(outPath), { recursive: true });
  writeFileSync(outPath, `${JSON.stringify(record, null, 2)}\n`);
  console.log(`Wrote ${outPath}`);
  console.log(`  grant address: ${record.grant_address}`);
  console.log(`  policy id:     ${record.grant_script_hash}`);
}

// Run only as a script, not when imported (deploy.test.ts).
if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  main().catch((err) => {
    console.error(err instanceof Error ? err.message : err);
    process.exit(1);
  });
}
