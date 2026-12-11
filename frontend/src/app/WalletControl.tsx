import { BrowserWallet } from "@meshsdk/core";
import { ChevronDown, Copy, LogOut } from "lucide-react";
import { useMemo, useState } from "react";
import { toast } from "sonner";

import { errorMessage, NETWORK } from "@/chain";
import { ExternalA } from "@/app/parts";
import type { WalletState } from "@/app/wallet";
import { shortHash } from "@/grant-view";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

/** The top bar's wallet button: connect, or the short address with its menu. */
export function WalletControl({ wallet, onConnect }: { wallet: WalletState; onConnect: () => void }) {
  const { session } = wallet;
  if (session === null) {
    return (
      <Button variant="secondary" size="lg" className="rounded-control px-3.5" onClick={onConnect}>
        Connect wallet
      </Button>
    );
  }
  async function copy() {
    await navigator.clipboard.writeText(session!.address);
    toast("Address copied", { duration: 2500 });
  }
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="secondary" size="lg" className="rounded-control px-3 font-mono text-[13px]">
          {shortHash(session.address, 10, 6)}
          <ChevronDown strokeWidth={1.5} className="text-subtle" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-52">
        <DropdownMenuItem onSelect={copy}>
          <Copy strokeWidth={1.5} />
          Copy address
        </DropdownMenuItem>
        <DropdownMenuItem onSelect={wallet.disconnect}>
          <LogOut strokeWidth={1.5} />
          Disconnect
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

export function WalletDialog({
  open,
  onOpenChange,
  connect,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  connect: WalletState["connect"];
}) {
  // Wallet extensions inject themselves after load: read the list each time the dialog opens.
  const wallets = useMemo(() => (open ? BrowserWallet.getInstalledWallets() : []), [open]);
  const [pending, setPending] = useState<string | null>(null);
  const [error, setError] = useState("");

  async function pick(id: string) {
    setPending(id);
    setError("");
    try {
      await connect(id);
      onOpenChange(false);
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setPending(null);
    }
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        if (!o) setError("");
        onOpenChange(o);
      }}
    >
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Connect a wallet</DialogTitle>
          <DialogDescription>Termul runs on the Cardano {NETWORK} testnet.</DialogDescription>
        </DialogHeader>
        {wallets.length === 0 ? (
          <div className="grid gap-3 rounded-card bg-deepest p-4 text-muted-foreground ring-1 ring-hairline">
            <p className="text-foreground">No Cardano wallet found in this browser</p>
            <p>
              Install a CIP-30 wallet such as Eternl or Lace, switch it to the {NETWORK} network, then reload
              this page.
            </p>
            <div className="flex gap-4">
              <ExternalA href="https://eternl.io">Eternl</ExternalA>
              <ExternalA href="https://www.lace.io">Lace</ExternalA>
            </div>
          </div>
        ) : (
          <ul className="grid gap-2">
            {wallets.map((w) => (
              <li key={w.id}>
                <button
                  type="button"
                  disabled={pending !== null}
                  onClick={() => pick(w.id)}
                  className="flex h-14 w-full items-center gap-3 rounded-card bg-deepest px-4 text-left outline-none ring-1 ring-hairline transition-colors duration-150 hover:bg-raised focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-60"
                >
                  <img src={w.icon} alt="" className="size-6 rounded-[6px]" />
                  <span className="font-medium capitalize">{w.name}</span>
                  {pending === w.id && <span className="ml-auto text-[13px] text-subtle">Check your wallet</span>}
                </button>
              </li>
            ))}
          </ul>
        )}
        <div aria-live="polite" className="empty:-mt-5">
          {error && (
            <p className="rounded-control bg-destructive/10 px-3 py-2 text-[13px] break-words text-destructive">
              {error}
            </p>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
