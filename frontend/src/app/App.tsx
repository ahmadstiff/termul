import { AnimatePresence, MotionConfig, motion } from "motion/react";
import { useEffect, useState } from "react";

import { deployment, NETWORK } from "@/chain";
import { CreateGrant } from "@/app/CreateGrant";
import { GrantDetail } from "@/app/GrantDetail";
import { GrantsList } from "@/app/GrantsList";
import { EASE, Notice } from "@/app/parts";
import { type Route, routes, useRoute } from "@/app/route";
import { useWallet } from "@/app/wallet";
import { WalletControl, WalletDialog } from "@/app/WalletControl";
import { Toaster } from "@/components/ui/sonner";

const routeKey = (r: Route) => (r.view === "grant" ? `grant/${r.id}` : r.view);

export function App() {
  const route = useRoute();
  const wallet = useWallet();
  const [walletOpen, setWalletOpen] = useState(false);
  const openWallet = () => setWalletOpen(true);
  const key = routeKey(route);

  useEffect(() => {
    window.scrollTo(0, 0);
  }, [key]);

  return (
    <MotionConfig reducedMotion="user">
      <header className="sticky top-0 z-40 border-b border-hairline bg-background">
        <div className="mx-auto flex h-14 max-w-[1200px] items-center gap-4 px-4 md:px-8">
          <a href="/" className="rounded-sm text-[17px] font-semibold outline-none focus-visible:ring-2 focus-visible:ring-ring">
            Termul
          </a>
          <a
            href={routes.list}
            className="hidden rounded-sm text-sm text-muted-foreground outline-none transition-colors duration-150 hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring sm:block"
          >
            Grants
          </a>
          <span className="ml-auto font-mono text-[13px] text-subtle">{NETWORK}</span>
          <WalletControl wallet={wallet} onConnect={openWallet} />
        </div>
      </header>
      <main className="mx-auto max-w-[1200px] px-4 py-8 md:px-8 md:py-10">
        {deployment === null ? (
          <Notice title="Not deployed yet">
            <p>
              <code className="font-mono">deployments/{NETWORK}.json</code> is missing. Run{" "}
              <code className="font-mono">just -f off-chain/Justfile deploy-{NETWORK}</code>, then reload.
            </p>
          </Notice>
        ) : (
          <AnimatePresence mode="wait" initial={false}>
            <motion.div
              key={key}
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.18, ease: EASE }}
            >
              {route.view === "list" && <GrantsList session={wallet.session} />}
              {route.view === "grant" && (
                <GrantDetail id={route.id} session={wallet.session} onConnect={openWallet} />
              )}
              {route.view === "create" && <CreateGrant session={wallet.session} onConnect={openWallet} />}
            </motion.div>
          </AnimatePresence>
        )}
      </main>
      <WalletDialog open={walletOpen} onOpenChange={setWalletOpen} connect={wallet.connect} />
      <Toaster position="bottom-right" />
    </MotionConfig>
  );
}
