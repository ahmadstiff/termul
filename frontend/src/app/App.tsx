import { BookOpen, LayoutList, Mountain, Plus } from "lucide-react";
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
import PillNav, { type PillNavItem } from "@/components/PillNav";
import { Toaster } from "@/components/ui/sonner";

const NAV: PillNavItem[] = [
  { label: "Grants", href: routes.list, icon: <LayoutList strokeWidth={1.5} /> },
  { label: "Create grant", href: routes.create, icon: <Plus strokeWidth={1.5} /> },
  { label: "Docs", href: "/#docs", icon: <BookOpen strokeWidth={1.5} /> },
];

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
      <header className="sticky top-0 z-40 bg-background">
        <div className="mx-auto grid h-16 max-w-[1200px] grid-cols-[auto_minmax(0,1fr)_auto] items-center md:grid-cols-[1fr_minmax(0,2fr)_1fr] gap-3 px-4 md:px-8">
          <a
            href="/"
            className="flex items-center gap-2 justify-self-start rounded-sm text-[17px] font-semibold outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <Mountain size={18} strokeWidth={1.5} className="text-primary" />
            Termul
          </a>
          <div className="flex min-w-0 justify-center max-md:justify-end">
            <PillNav
              items={NAV}
              activeHref={route.view === "create" ? routes.create : routes.list}
              size="sm"
              itemStyle="plain"
              hoverEffect="glide"
              indicator="pill"
              barColor="rgba(38, 36, 33, 0.72)"
              textColor="#efe9de"
              highlightColor="#efe9de"
              ariaLabel="App"
              className="data-[collapsed]:justify-end"
            />
          </div>
          <div className="flex items-center gap-3 justify-self-end">
            <span className="hidden font-mono text-[13px] text-subtle sm:inline">{NETWORK}</span>
            <WalletControl wallet={wallet} onConnect={openWallet} />
          </div>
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
