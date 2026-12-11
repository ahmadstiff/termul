import { BlockfrostProvider, BrowserWallet, type BuiltTx, KoiosProvider, type TxWallet } from "@meshsdk/core";
import { addressFromBech32, type SettingsDeployment, settingsRefFor, TermulContract } from "termul-off-chain";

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
      throw new Error(`Set VITE_BLOCKFROST_PROJECT_ID to a ${NETWORK} project id (see .env.example)`);
    }
    return new BlockfrostProvider(projectId);
  }
  if (choice === "proxy") {
    // A same-origin rewrite (vercel.json at deploy) forwards /chain to a Blockfrost-compatible API, keeping its key off the page.
    return new BlockfrostProvider("/chain");
  }
  if (choice === "koios") {
    // Mesh sends no Authorization header without a token; the public tier works.
    return new KoiosProvider(NETWORK, key("VITE_KOIOS_API_KEY") || (undefined as unknown as string));
  }
  if (choice !== "demeter") throw new Error("VITE_PROVIDER must be demeter, blockfrost, koios or proxy");
  const apiKey = key("VITE_DEMETER_API_KEY");
  if (!apiKey) throw new Error("Set VITE_DEMETER_API_KEY in frontend/.env.local (see .env.example)");
  // Demeter's Blockfrost-compatible API takes the key in the hostname.
  return new BlockfrostProvider(`https://${apiKey}.cardano-${NETWORK}.blockfrost-m1.dmtr.host/api/v0`);
}

/** The connected wallet, its payment key hash and the contract bound to it. */
export type Session = {
  walletId: string;
  address: string;
  /** Null for an address whose payment part is a script. */
  keyHash: string | null;
  contract: TermulContract;
};

function requireDeployment(): Deployment {
  if (deployment === null) throw new Error(`Not deployed yet: deployments/${NETWORK}.json is missing`);
  return deployment;
}

function contractWith(wallet: TxWallet): TermulContract {
  const deployed = requireDeployment();
  const contract = new TermulContract({
    provider: providerFromEnv(import.meta.env),
    network: NETWORK,
    wallet,
    settings: settingsRefFor(deployed.settings_deployment, NETWORK_ID),
  });
  if (contract.script.address !== deployed.grant_address) {
    throw new Error(
      "The bundled grant script does not match deployments/preprod.json: rebuild on-chain and off-chain, or redeploy.",
    );
  }
  return contract;
}

// Reads need no wallet. Any transaction built through this stub fails on its
// first wallet call, before anything is signed.
const noWallet: TxWallet = {
  getChangeAddress: () => Promise.reject(new Error("Connect a wallet first")),
};

let readOnly: TermulContract | null = null;

/** A contract for reading grants without a wallet; it cannot build transactions. */
export function readContract(): TermulContract {
  readOnly ??= contractWith(noWallet);
  return readOnly;
}

/** Enable a CIP-30 wallet and bind the Termul contract to it. */
export async function connect(walletId: string): Promise<Session> {
  const provider = providerFromEnv(import.meta.env);
  // Mesh answers a failed UTxO query with an empty list, so a bad key would
  // look like "no grants". Protocol parameters fail loudly: probe them.
  try {
    await provider.fetchProtocolParameters();
  } catch (e) {
    throw new Error(`The provider did not answer; check your key in frontend/.env.local. ${errorMessage(e)}`);
  }
  const wallet = await BrowserWallet.enable(walletId);
  if ((await wallet.getNetworkId()) !== NETWORK_ID) throw new Error(`Switch the wallet to ${NETWORK} (testnet)`);
  const address = await wallet.getChangeAddress();
  const { payment } = addressFromBech32(address, NETWORK_ID);
  return {
    walletId,
    address,
    keyHash: payment.type === "key" ? payment.hash : null,
    contract: contractWith(wallet),
  };
}

export function errorMessage(e: unknown): string {
  return e instanceof Error ? e.message : String(e);
}

/** The wallet said no: Mesh tags it SIGN_DECLINED; a raw CIP-30 error says so in words. */
export function isSignDeclined(e: unknown): boolean {
  const code = (e as { code?: unknown } | null)?.code;
  return code === "SIGN_DECLINED" || /declin|cancel/i.test(errorMessage(e));
}

export type TxStep = "build" | "sign" | "submit" | "confirm";

/**
 * Build, sign with the connected wallet, submit, then poll `confirmed` until
 * the chain shows the change. Reports each step; returns the tx hash.
 */
export async function runTx(
  build: () => Promise<BuiltTx>,
  confirmed: (txHash: string) => Promise<boolean>,
  onStep: (step: TxStep, txHash?: string) => void,
): Promise<string> {
  onStep("build");
  const built = await build();
  onStep("sign");
  await built.sign();
  onStep("submit");
  await built.submit();
  onStep("confirm", built.txHash);
  await waitUntil(() => confirmed(built.txHash));
  return built.txHash;
}

const POLL_MS = 5_000;
const POLL_TIMEOUT_MS = 5 * 60_000;

async function waitUntil(check: () => Promise<boolean>): Promise<void> {
  const until = Date.now() + POLL_TIMEOUT_MS;
  while (Date.now() < until) {
    await new Promise((r) => setTimeout(r, POLL_MS));
    // A failed read is not a failed transaction: keep polling.
    if (await check().catch(() => false)) return;
  }
  throw new Error("Submitted, but not seen on chain after 5 minutes. Refresh later.");
}
