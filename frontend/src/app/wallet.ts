import { BrowserWallet } from "@meshsdk/core";
import { useEffect, useState } from "react";

import { connect, type Session } from "@/chain";

const LAST_WALLET = "termul.wallet";

function storage(action: (s: Storage) => string | null | void): string | null {
  try {
    return action(window.localStorage) ?? null;
  } catch {
    return null; // Storage blocked: the wallet is simply not remembered.
  }
}

/** The connected wallet; reconnects silently to the last one when it is still installed. */
export function useWallet() {
  const [session, setSession] = useState<Session | null>(null);

  useEffect(() => {
    const last = storage((s) => s.getItem(LAST_WALLET));
    if (last === null || !BrowserWallet.getInstalledWallets().some((w) => w.id === last)) return;
    let live = true;
    connect(last).then(
      (s) => live && setSession(s),
      () => storage((s) => s.removeItem(LAST_WALLET)),
    );
    return () => {
      live = false;
    };
  }, []);

  return {
    session,
    /** Throws with a user-facing message (wrong network, provider down, refused). */
    connect: async (walletId: string) => {
      const s = await connect(walletId);
      storage((st) => st.setItem(LAST_WALLET, walletId));
      setSession(s);
    },
    disconnect: () => {
      storage((s) => s.removeItem(LAST_WALLET));
      setSession(null);
    },
  };
}

export type WalletState = ReturnType<typeof useWallet>;
