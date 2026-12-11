import { BrowserWallet } from "@meshsdk/core";
import { useState } from "react";

import { connect, deployment, errorMessage, NETWORK, type Session } from "@/chain";
import { CreateGrant } from "@/CreateGrant";
import { Grants } from "@/Grants";

export function App() {
  return (
    <main className="legacy">
      <h1>Termul grants ({NETWORK})</h1>
      {deployment === null ? (
        <p className="error">
          Not deployed yet: <code>deployments/{NETWORK}.json</code> is missing. Run{" "}
          <code>just -f off-chain/Justfile deploy-{NETWORK}</code>, then reload.
        </p>
      ) : (
        <WalletGate />
      )}
    </main>
  );
}

function WalletGate() {
  const [session, setSession] = useState<Session | null>(null);
  const [error, setError] = useState("");
  const wallets = BrowserWallet.getInstalledWallets();

  async function onConnect(walletId: string) {
    setError("");
    try {
      setSession(await connect(walletId, deployment!));
    } catch (e) {
      setError(errorMessage(e));
    }
  }

  if (session !== null) {
    return (
      <>
        <p>
          Connected: <code>{session.address}</code> on {NETWORK} (network id {session.networkId})
        </p>
        <Grants session={session} />
        <CreateGrant session={session} />
      </>
    );
  }
  return (
    <section>
      {wallets.length === 0 && <p>No CIP-30 wallet found. Install one (Eternl, Lace, …) set to {NETWORK}.</p>}
      {wallets.map((w) => (
        <button key={w.id} onClick={() => onConnect(w.id)}>
          Connect {w.name}
        </button>
      ))}
      {error && <p className="error">{error}</p>}
    </section>
  );
}
