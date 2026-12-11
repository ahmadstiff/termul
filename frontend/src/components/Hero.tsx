import { Mountain } from "lucide-react";
import { motion, useReducedMotion, type Variants } from "motion/react";
import type { MouseEvent, ReactNode } from "react";

import { NETWORK } from "@/chain";
import Counter from "@/components/Counter";
import Topography from "@/components/Topography";
import { cn } from "@/lib/utils";

const EASE = [0.22, 1, 0.36, 1] as const;

const stagger: Variants = { shown: { transition: { staggerChildren: 0.05 } } };
const rise: Variants = {
  hidden: { opacity: 0, y: 8 },
  shown: { opacity: 1, y: 0, transition: { duration: 0.4, ease: EASE } },
};

const PRESS =
  "transition-[background-color,border-color,transform] duration-150 ease-standard active:scale-[0.98] focus-visible:outline-2 focus-visible:outline-offset-2";
const SECONDARY_BUTTON = cn("border border-hairline bg-raised text-foreground hover:bg-[#2e2b28]", PRESS);

/** Scroll to a section, or to the wallet area when it is not rendered yet (no wallet connected). */
export function scrollToSection(id: string) {
  const target = document.getElementById(id) ?? document.getElementById("app");
  const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  target?.scrollIntoView({ behavior: reduce ? "auto" : "smooth", block: "start" });
}

type HeroProps = { address: string | null; onConnect: () => void };

export function Hero({ address, onConnect }: HeroProps) {
  const reduce = useReducedMotion() ?? false;
  const initial = reduce ? false : "hidden";

  return (
    <div className="relative isolate">
      <section className="relative flex min-h-[100dvh] flex-col pb-56 md:pb-64">
        <Scene />
        <Nav address={address} onConnect={onConnect} />
        <motion.div
          className="mx-auto w-full max-w-6xl px-5 pt-16 md:px-8 md:pt-28"
          variants={stagger}
          initial={initial}
          animate="shown"
        >
          <motion.h1
            variants={rise}
            className="max-w-3xl text-[40px] leading-[1.04] font-medium tracking-[-0.03em] md:text-[64px]"
          >
            Grant money, paid per milestone
          </motion.h1>
          <motion.p variants={rise} className="mt-6 max-w-[36rem] text-lg leading-7 text-muted-foreground">
            Funders lock the grant once. Reviewers approve each milestone, recipients claim it, and late funds go back.
          </motion.p>
          <motion.div variants={rise} className="mt-10 flex flex-wrap gap-3">
            <button
              type="button"
              onClick={() => scrollToSection("create")}
              className={cn(
                "h-12 rounded-control bg-primary px-5 font-medium text-primary-foreground hover:bg-[#ff9a55]",
                PRESS,
              )}
            >
              Create a grant
            </button>
            <button
              type="button"
              onClick={() => scrollToSection("grants")}
              className={cn("h-12 rounded-control px-5 font-medium", SECONDARY_BUTTON)}
            >
              Browse grants
            </button>
          </motion.div>
        </motion.div>
      </section>
      <motion.div
        className="relative mx-auto -mt-40 w-full max-w-6xl px-5 md:-mt-48 md:px-8"
        initial={reduce ? false : { opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.5, ease: EASE, delay: 0.2 }}
      >
        <GrantPreview animate={!reduce} />
      </motion.div>
    </div>
  );
}

function Scene() {
  return (
    <div aria-hidden="true" className="absolute inset-0 -z-10 overflow-hidden">
      <div className="absolute inset-x-0 top-[34%] bottom-0">
        <Topography
          color="#ff8a3d"
          lineCount={32}
          lineWidth={1.2}
          elevation={1.35}
          foreground={0.2}
          tilt={32}
          speed={0.35}
          direction="forward"
          glow={0.8}
          depthOfField={0.4}
          fog={0.35}
          hoverEffect="lift"
          clickEffect="pulse"
          scale={1.2}
          detail={0.55}
        />
      </div>
      <div className="pointer-events-none absolute inset-x-0 top-0 h-[62%] bg-gradient-to-b from-background from-70% to-transparent" />
      <div className="pointer-events-none absolute inset-x-0 bottom-0 h-48 bg-gradient-to-t from-background to-transparent" />
    </div>
  );
}

function NavLink({ href, children }: { href: string; children: ReactNode }) {
  const external = href.startsWith("http");
  function onClick(e: MouseEvent<HTMLAnchorElement>) {
    if (external) return;
    e.preventDefault();
    scrollToSection(href.slice(1));
  }
  return (
    <a
      href={href}
      onClick={onClick}
      className="rounded-control px-3 py-2 text-muted-foreground transition-colors duration-150 ease-standard hover:text-foreground"
    >
      {children}
    </a>
  );
}

function Nav({ address, onConnect }: HeroProps) {
  return (
    <nav className="mx-auto flex h-16 w-full max-w-6xl items-center gap-6 px-5 md:px-8">
      <a href="/" className="flex items-center gap-2.5">
        <svg width="24" height="24" viewBox="0 0 28 28" aria-hidden="true">
          <rect x="1" y="1" width="26" height="26" rx="7" fill="#efe9de" />
          <path d="M8 10h12M14 10v10" stroke="#161513" strokeWidth="2.6" strokeLinecap="round" />
        </svg>
        <span className="text-lg font-semibold">termul</span>
      </a>
      <div className="hidden flex-1 items-center gap-1 md:flex">
        <NavLink href="#grants">Grants</NavLink>
        <NavLink href="#how">How it works</NavLink>
        <NavLink href="https://github.com/ahmadstiff/termul">GitHub</NavLink>
      </div>
      <div className="ml-auto flex items-center gap-4">
        <span className="font-mono text-[13px] text-subtle">{NETWORK}</span>
        <button
          type="button"
          onClick={onConnect}
          className={cn("h-10 rounded-control px-4 text-sm font-medium", SECONDARY_BUTTON)}
        >
          {address === null ? "Connect wallet" : <span className="font-mono">{shorten(address)}</span>}
        </button>
      </div>
    </nav>
  );
}

function shorten(address: string) {
  return `${address.slice(0, 9)}…${address.slice(-4)}`;
}

type Milestone = { name: string; status: string; amount: string; claimable?: boolean };

const MILESTONES: Milestone[] = [
  { name: "Milestone 1", status: "Paid", amount: "1,000 ₳" },
  { name: "Milestone 2", status: "Approved, claim by 20 Dec", amount: "2,000 ₳", claimable: true },
  { name: "Milestone 3", status: "Awaiting review", amount: "3,000 ₳" },
];

function GrantPreview({ animate }: { animate: boolean }) {
  return (
    <figure className="m-0">
      <figcaption className="sr-only">
        Sample grant: Cardano tooling grant, 6,000 ADA in three milestones. 1,000 ADA paid, 2,000 ADA approved and
        ready to claim, 3,000 ADA awaiting review.
      </figcaption>
      <div
        inert
        aria-hidden="true"
        className="grid gap-6 rounded-panel border border-hairline bg-card p-5 md:grid-cols-[auto_1fr] md:gap-10 md:p-8"
      >
        <div className="flex items-center justify-center">
          <MilestoneRing animate={animate} />
        </div>
        <div className="min-w-0">
          <div className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1">
            <div>
              <div className="text-lg font-medium">Cardano tooling grant</div>
              <div className="font-mono text-[13px] text-subtle">7f3a…c21e</div>
            </div>
            <div className="font-mono text-lg">6,000 ₳</div>
          </div>
          <ul className="mt-5 divide-y divide-hairline border-t border-hairline">
            {MILESTONES.map((m) => (
              <MilestoneRow key={m.name} milestone={m} />
            ))}
          </ul>
        </div>
      </div>
    </figure>
  );
}

function MilestoneRow({ milestone: m }: { milestone: Milestone }) {
  return (
    <li className="flex items-center gap-3 py-3.5">
      <Mountain size={16} strokeWidth={1.5} className={m.claimable ? "text-primary" : "text-subtle"} />
      <div className="min-w-0 flex-1">
        <div className="font-medium">{m.name}</div>
        <div className={cn("text-[13px]", m.claimable ? "text-primary" : "text-muted-foreground")}>{m.status}</div>
      </div>
      <span className="font-mono">{m.amount}</span>
      {m.claimable && (
        <span className="rounded-[8px] bg-primary px-3 py-1.5 text-[13px] font-medium text-primary-foreground">
          Claim
        </span>
      )}
    </li>
  );
}

const RING = { size: 192, radius: 84, stroke: 10, gapDegrees: 4 };

// Paid, then the claimable approved milestone, then pending: 1,000 / 2,000 / 3,000 of 6,000.
const SEGMENTS = [
  { from: 0, to: 1 / 6, className: "stroke-muted-foreground" },
  { from: 1 / 6, to: 3 / 6, className: "stroke-primary" },
  { from: 3 / 6, to: 1, className: "stroke-raised" },
];

function arcPath(from: number, to: number) {
  const { size, radius, gapDegrees } = RING;
  const center = size / 2;
  const toRadians = (fraction: number, offset: number) => ((fraction * 360 - 90 + offset) * Math.PI) / 180;
  const start = toRadians(from, gapDegrees / 2);
  const end = toRadians(to, -gapDegrees / 2);
  const point = (angle: number) => `${center + radius * Math.cos(angle)} ${center + radius * Math.sin(angle)}`;
  const largeArc = (to - from) * 360 - gapDegrees > 180 ? 1 : 0;
  return `M ${point(start)} A ${radius} ${radius} 0 ${largeArc} 1 ${point(end)}`;
}

function MilestoneRing({ animate }: { animate: boolean }) {
  const { size, stroke } = RING;
  return (
    <div className="relative" style={{ width: size, height: size }}>
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} fill="none">
        {SEGMENTS.map((segment, index) => (
          <motion.path
            key={segment.className}
            d={arcPath(segment.from, segment.to)}
            strokeWidth={stroke}
            className={segment.className}
            initial={animate ? { pathLength: 0 } : false}
            animate={{ pathLength: 1 }}
            transition={{ duration: 0.5, ease: EASE, delay: 0.4 + index * 0.15 }}
          />
        ))}
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center">
        <Counter value={1000} fontSize={32} fontWeight={500} bounce={0} motionBlur={false} className="font-mono" />
        <span className="mt-1 text-[13px] text-muted-foreground">of 6,000 ₳ released</span>
      </div>
    </div>
  );
}
