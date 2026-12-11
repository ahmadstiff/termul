import { BlockfrostProvider, BrowserWallet, type BuiltTx, KoiosProvider } from "@meshsdk/core";
import { type SettingsDeployment, settingsRefFor, TermulContract } from "termul-off-chain";

// The frontend runs against preprod only.
export const NETWORK = "preprod";
export const NETWORK_ID = 0;

/** The part of deployments/preprod.json (off-chain/src/deploy.ts) this page reads. */
export type Deployment = { grant_address: string; settings_deployment: SettingsDeployment };

// A glob, not an import: the build still works before `deploy-preprod` has written the file.
const deployments = import.meta.glob<Deployment>("../../deployments/preprod.json", {
  eager: true,
  import: "default",
});
export const deployment: Deployment | null = Object.values(deployments)[0] ?? null;

type Env = Partial<Record<string, string>>;

/** The provider picked by VITE_PROVIDER, mirroring off-chain/src/node.ts. */
export function providerFromEnv(env: Env): BlockfrostProvider | KoiosProvider {
  const key = (name: string) => (env[name] ?? "").trim();
  const choice = key("VITE_PROVIDER").toLowerCase() || "demeter";
  if (choice === "blockfrost") {
    const projectId = key("VITE_BLOCKFROST_PROJECT_ID");
    // Mesh picks the Blockfrost host from the project id's network prefix.
    if (!projectId.startsWith(NETWORK)) {
      throw new Error(`Set VITE_BLOCKFROST_PROJECT_ID to a ${NETWORK}… project id (see .env.example)`);
    }
    return new BlockfrostProvider(projectId);
  }
  if (choice === "koios") {
    // Mesh sends no Authorization header without a token; the public tier works.
    return new KoiosProvider(NETWORK, key("VITE_KOIOS_API_KEY") || (undefined as unknown as string));
  }
  if (choice !== "demeter") throw new Error("VITE_PROVIDER must be demeter, blockfrost or koios");
  const apiKey = key("VITE_DEMETER_API_KEY");
  if (!apiKey) throw new Error("Set VITE_DEMETER_API_KEY in frontend/.env.local (see .env.example)");
  // Demeter's Blockfrost-compatible API takes the key in the hostname.
  return new BlockfrostProvider(`https://${apiKey}.cardano-${NETWORK}.blockfrost-m1.dmtr.host/api/v0`);
}

export type Session = {
  wallet: BrowserWallet;
  address: string;
  networkId: number;
  contract: TermulContract;
};

/** Enable a CIP-30 wallet and bind the Termul contract to the preprod deployment. */
export async function connect(walletId: string, deployed: Deployment): Promise<Session> {
  const provider = providerFromEnv(import.meta.env);
  // Mesh answers a failed UTxO query with an empty list, so a bad key would
  // look like "no grants". Protocol parameters fail loudly: probe them.
  try {
    await provider.fetchProtocolParameters();
  } catch (e) {
    throw new Error(`The provider did not answer; check your key in frontend/.env.local. ${errorMessage(e)}`);
  }
  const wallet = await BrowserWallet.enable(walletId);
  const networkId = await wallet.getNetworkId();
  if (networkId !== NETWORK_ID) throw new Error(`Switch the wallet to ${NETWORK} (testnet)`);
  const contract = new TermulContract({
    provider,
    network: NETWORK,
    wallet,
    settings: settingsRefFor(deployed.settings_deployment, NETWORK_ID),
  });
  if (contract.script.address !== deployed.grant_address) {
    throw new Error(
      "The bundled grant script does not match deployments/preprod.json: rebuild on-chain and off-chain, or redeploy.",
    );
  }
  return { wallet, address: await wallet.getChangeAddress(), networkId, contract };
}

export function errorMessage(e: unknown): string {
  return e instanceof Error ? e.message : String(e);
}

/** Sign with the connected wallet (the build's payer) and submit; returns the tx hash. */
export async function signAndSubmit(built: BuiltTx): Promise<string> {
  await built.sign();
  await built.submit();
  return built.txHash;
}
