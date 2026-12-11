import { deserializeAddress, networkConfig } from "@meshsdk/core";

import {
  createWalletFromEnv,
  DEPLOYMENT_FILE,
  loadDeployment,
  loadEnv,
  resolveNetwork,
  topupOnDevnet,
  waitForTx,
} from "./node.js";
import { chainTime, settingsRefFor } from "./settings.js";
import {
  addressToBech32,
  assetUnit,
  type GrantAsset,
  type GrantCredential,
  LOVELACE,
  TermulContract,
} from "./termul.js";

// Termul grant commands (spec/termul.md). The wallet (MNEMONIC) pays fees and
// signs; it is the funder of grants it creates. Needs a Settings instance
// (settings.json, `just settings-init`) and the on-chain blueprint.

const HELP = `Termul grant commands

  grant-create <reviewer> <recipient> <asset> <amount@deadline>...
      Lock a grant funded by this wallet (the funder).
      reviewer   self | key:<hash> | script:<hash> | a bech32 address (its payment key)
      recipient  self | a bech32 address
      asset      lovelace | <policyId><assetNameHex> | <policyId>.<assetNameHex>
      milestone  <amount>@<deadline>, amount in units of asset; deadline is
                 POSIX ms, an ISO date, or +<minutes>m from now. 1 to 20,
                 deadlines strictly increasing.
  grant-list
      Every grant at the script address, with its milestones.
  grant-approve <grantId> <ix>     reviewer approves milestone ix (before its deadline)
  grant-claim <grantId> <ix>       pay approved milestone ix to the recipient (anyone)
  grant-clawback <grantId> <ix>    funder reclaims pending milestone ix (after its deadline)
  grant-close <grantId>            funder closes a grant whose milestones are all final

  grantId is the grant token's asset name (hex), shown by grant-create and grant-list.
`;

async function connect() {
  const env = loadEnv();
  if (!env.ok) throw new Error(`Missing configuration: ${env.missing.join(", ")}. See .env.example.`);
  const deployment = loadDeployment();
  if (deployment === null) {
    throw new Error(`No Settings instance (${DEPLOYMENT_FILE} missing). Run \`just settings-init\` first.`);
  }
  const { wallet, provider } = await createWalletFromEnv(env.env);
  const network = await resolveNetwork(env.env, provider);
  const networkId = networkConfig(network).networkId;
  const contract = new TermulContract({
    provider,
    network,
    wallet,
    settings: settingsRefFor(deployment, networkId),
  });
  const address = await wallet.getChangeAddress();
  return { contract, provider, address, networkId };
}

function walletKey(address: string): GrantCredential {
  const { pubKeyHash } = deserializeAddress(address);
  if (!pubKeyHash) throw new Error("The wallet's address has no payment key");
  return { type: "key", hash: pubKeyHash };
}

function parseCredential(arg: string, self: string): GrantCredential {
  if (arg === "self") return walletKey(self);
  const [kind, hash] = arg.split(":");
  if ((kind === "key" || kind === "script") && hash && /^[0-9a-f]{56}$/.test(hash)) {
    return { type: kind, hash };
  }
  const { pubKeyHash, scriptHash } = deserializeAddress(arg);
  if (pubKeyHash) return { type: "key", hash: pubKeyHash };
  if (scriptHash) return { type: "script", hash: scriptHash };
  throw new Error(`Bad credential "${arg}"`);
}

function parseAsset(arg: string): GrantAsset {
  if (arg === "lovelace") return LOVELACE;
  const unit = arg.replace(".", "");
  if (!/^[0-9a-f]{56}([0-9a-f]{2}){0,32}$/.test(unit)) throw new Error(`Bad asset "${arg}"`);
  return { policyId: unit.slice(0, 56), assetName: unit.slice(56) };
}

function parseMilestone(arg: string, now: number): { amount: bigint; deadline: number } {
  const [amount, when] = arg.split("@");
  if (!amount || !when || !/^\d+$/.test(amount)) throw new Error(`Bad milestone "${arg}" (want amount@deadline)`);
  let deadline: number;
  const rel = /^\+(\d+)m$/.exec(when);
  if (rel) deadline = now + Number(rel[1]) * 60_000;
  else if (/^\d+$/.test(when)) deadline = Number(when);
  else deadline = Date.parse(when);
  if (!Number.isSafeInteger(deadline)) throw new Error(`Bad deadline "${when}"`);
  return { amount: BigInt(amount), deadline };
}

async function need(contract: TermulContract, id: string) {
  const grant = await contract.findGrant(id);
  if (grant === undefined) throw new Error(`No grant ${id} at ${contract.script.address}`);
  return grant;
}

function parseIx(arg: string | undefined): number {
  const ix = Number(arg);
  if (!Number.isSafeInteger(ix) || ix < 0) throw new Error(`Bad milestone index "${arg}"`);
  return ix;
}

async function main(): Promise<void> {
  const [command, ...args] = process.argv.slice(2);
  if (command === undefined || command === "--help" || command === "-h" || args.includes("--help")) {
    console.log(HELP);
    return;
  }

  const usage = () => new Error(`Bad arguments for ${command}.\n\n${HELP}`);
  const { contract, provider, address, networkId } = await connect();
  const submit = async (built: { sign(): Promise<unknown>; submit(): Promise<unknown>; txHash: string }) => {
    await built.sign();
    await built.submit();
    await waitForTx(provider, built.txHash, address);
    console.log(`  tx: ${built.txHash}`);
  };

  switch (command) {
    case "grant-create": {
      const [reviewer, recipient, asset, ...ms] = args;
      if (!reviewer || !recipient || !asset || ms.length === 0) throw usage();
      if (await topupOnDevnet(provider, address, "10000")) console.log("Funded the wallet from the devnet faucet.");
      const now = await chainTime(provider);
      const { built, grantId } = await contract.create(
        walletKey(address),
        parseCredential(reviewer, address),
        recipient === "self" ? address : recipient,
        parseAsset(asset),
        ms.map((m) => parseMilestone(m, now)),
      );
      await submit(built);
      console.log(`Grant created. grantId: ${grantId}`);
      break;
    }
    case "grant-list": {
      const grants = await contract.listGrants();
      if (grants.length === 0) console.log(`No grants at ${contract.script.address}.`);
      for (const { id, utxo, datum } of grants) {
        console.log(`grant ${id}  (${utxo.input.txHash}#${utxo.input.outputIndex})`);
        console.log(`  funder    ${datum.funder.type}:${datum.funder.hash}`);
        console.log(`  reviewer  ${datum.reviewer.type}:${datum.reviewer.hash}`);
        console.log(`  recipient ${addressToBech32(datum.recipient, networkId)}`);
        console.log(`  asset     ${assetUnit(datum.asset)}`);
        datum.milestones.forEach((m, i) =>
          console.log(`  [${i}] ${m.amount} by ${new Date(m.deadline).toISOString()}  ${m.status}`),
        );
      }
      break;
    }
    case "grant-approve":
    case "grant-claim":
    case "grant-clawback": {
      if (!args[0]) throw usage();
      const { utxo } = await need(contract, args[0]);
      const ix = parseIx(args[1]);
      const action = { "grant-approve": contract.approve, "grant-claim": contract.claim, "grant-clawback": contract.clawback }[command];
      await submit(await action(utxo, ix));
      console.log(`Milestone ${ix}: ${command.slice("grant-".length)} done.`);
      break;
    }
    case "grant-close": {
      if (!args[0]) throw usage();
      await submit(await contract.close((await need(contract, args[0])).utxo));
      console.log("Grant closed; token burned.");
      break;
    }
    default:
      throw new Error(`Unknown command "${command}".\n\n${HELP}`);
  }
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
