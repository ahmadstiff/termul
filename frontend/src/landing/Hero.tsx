import { Mountain } from "lucide-react";
import { motion, useReducedMotion, type Variants } from "motion/react";

import Counter from "@/components/Counter";
import Topography from "@/components/Topography";
import { AdaMark } from "@/components/AdaMark";
import { cn } from "@/lib/utils";

import { APP_URL } from "./links";
import { EASE, PRIMARY_BUTTON, SECONDARY_BUTTON } from "./ui";

const stagger: Variants = { shown: { transition: { staggerChildren: 0.05 } } };
const rise: Variants = {
  hidden: { opacity: 0, y: 8 },
  shown: { opacity: 1, y: 0, transition: { duration: 0.4, ease: EASE } },
};

export function Hero() {
  const reduce = useReducedMotion() ?? false;
  const initial = reduce ? false : "hidden";

  return (
    <div id="top" className="relative isolate">
      <section aria-labelledby="hero-title" className="relative flex min-h-[100dvh] flex-col pt-16 pb-56 md:pb-64">
        <Scene />
        <motion.div
          className="mx-auto w-full max-w-6xl px-5 pt-16 md:px-8 md:pt-28"
          variants={stagger}
          initial={initial}
          animate="shown"
        >
          <motion.h1
            id="hero-title"
            variants={rise}
            className="max-w-3xl text-[40px] leading-[1.04] font-medium tracking-[-0.03em] text-balance md:text-[64px]"
          >
            Grant money, <br className="hidden md:inline" />
            paid per milestone
          </motion.h1>
          <motion.p variants={rise} className="mt-6 max-w-[36rem] text-lg leading-7 text-muted-foreground">
            Funders lock the grant once. Reviewers approve each milestone, recipients claim it, and late funds go back.
          </motion.p>
          <motion.div variants={rise} className="mt-10 flex flex-wrap gap-3">
            <a href={APP_URL} className={cn("h-12 px-5", PRIMARY_BUTTON)}>
              Open app
            </a>
            <a href="#docs" className={cn("h-12 px-5", SECONDARY_BUTTON)}>
              Read the docs
            </a>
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
            <div className="flex items-center gap-2 font-mono text-lg">
              <AdaMark className="size-5" />
              6,000 ₳
            </div>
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
