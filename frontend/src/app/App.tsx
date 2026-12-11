import { BrowserWallet } from "@meshsdk/core";
import { useState } from "react";

import { connect, deployment, errorMessage, NETWORK, type Session } from "@/chain";
import { CreateGrant } from "@/CreateGrant";
import { Grants } from "@/Grants";
import { Hero, scrollToSection } from "@/components/Hero";

type Wallet = ReturnType<typeof BrowserWallet.getInstalledWallets>[number];

export function App() {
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

  // One wallet: connect it straight away. Otherwise the picker below lists the choices.
  function onNavConnect() {
    const [only] = wallets;
    if (deployment !== null && wallets.length === 1 && only) void onConnect(only.id);
    else scrollToSection("app");
  }

  return (
    <>
      <Hero address={session?.address ?? null} onConnect={onNavConnect} />
      <main id="app" className="legacy">
        {deployment === null ? (
          <p className="error">
            Not deployed yet: <code>deployments/{NETWORK}.json</code> is missing. Run{" "}
            <code>just -f off-chain/Justfile deploy-{NETWORK}</code>, then reload.
          </p>
        ) : (
          <WalletGate session={session} wallets={wallets} error={error} onConnect={onConnect} />
        )}
      </main>
    </>
  );
}

function WalletGate({
  session,
  wallets,
  error,
  onConnect,
}: {
  session: Session | null;
  wallets: Wallet[];
  error: string;
  onConnect: (walletId: string) => void;
}) {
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
