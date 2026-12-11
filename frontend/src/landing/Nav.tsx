import { Menu } from "lucide-react";
import { motion, useMotionValueEvent, useScroll } from "motion/react";
import { useState } from "react";

import { Dialog, DialogClose, DialogContent, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { cn } from "@/lib/utils";

import { APP_URL, GITHUB } from "./links";
import { ICON_BUTTON, PRIMARY_BUTTON, Wordmark } from "./ui";

export const SECTION_LINKS = [
  { href: "#how", label: "How it works" },
  { href: "#docs", label: "Docs" },
  { href: "#security", label: "Security" },
  { href: GITHUB, label: "GitHub" },
];

const LINK =
  "rounded-control px-3 py-2 text-muted-foreground transition-colors duration-150 ease-standard hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2";

export function Nav() {
  const { scrollY } = useScroll();
  const [solid, setSolid] = useState(false);
  // The hero fills the first screen; past it the bar needs its own surface to stay readable.
  useMotionValueEvent(scrollY, "change", (y) => setSolid(y > window.innerHeight - 64));

  return (
    <header className="fixed inset-x-0 top-0 z-40">
      <motion.div
        aria-hidden="true"
        className="absolute inset-0 border-b border-hairline bg-background"
        initial={false}
        animate={{ opacity: solid ? 1 : 0 }}
        transition={{ duration: 0.18, ease: "easeOut" }}
      />
      <nav aria-label="Main" className="relative mx-auto flex h-16 w-full max-w-6xl items-center gap-6 px-5 md:px-8">
        <Wordmark />
        <div className="hidden flex-1 items-center gap-1 md:flex">
          {SECTION_LINKS.map((link) => (
            <a key={link.href} href={link.href} className={LINK}>
              {link.label}
            </a>
          ))}
        </div>
        <div className="ml-auto flex items-center gap-2">
          <a href={APP_URL} className={cn("h-9 px-4 text-sm", PRIMARY_BUTTON)}>
            Open app
          </a>
          <MobileMenu />
        </div>
      </nav>
    </header>
  );
}

function MobileMenu() {
  return (
    <Dialog>
      <DialogTrigger className={cn(ICON_BUTTON, "size-9 md:hidden")} aria-label="Open menu">
        <Menu size={18} strokeWidth={1.5} />
      </DialogTrigger>
      <DialogContent className="top-4 max-w-[calc(100%-2rem)] translate-y-0 rounded-panel border border-hairline bg-card p-4 ring-0">
        <DialogTitle className="px-3 pt-1 pb-2 text-sm font-normal text-muted-foreground">Menu</DialogTitle>
        <ul className="grid gap-1">
          {SECTION_LINKS.map((link) => (
            <li key={link.href}>
              <DialogClose asChild>
                <a href={link.href} className={cn(LINK, "block text-base text-foreground hover:bg-raised")}>
                  {link.label}
                </a>
              </DialogClose>
            </li>
          ))}
        </ul>
      </DialogContent>
    </Dialog>
  );
}
