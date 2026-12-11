import { Check, Copy, ExternalLink } from "lucide-react";
import { animate, motion, useReducedMotion } from "motion/react";
import { type ReactNode, useEffect, useRef, useState } from "react";
import type { Milestone, MilestoneStatus } from "termul-off-chain";

import { ADA_USD, formatUsd } from "@/grant-view";
import { cn } from "@/lib/utils";

// Small shared pieces of the app's views.

export const EASE = [0.22, 1, 0.36, 1] as const;

/** Rows enter once, 40ms apart (capped so long lists do not wait). */
export const rowEntrance = (i: number) => ({
  initial: { opacity: 0, y: 8 },
  animate: { opacity: 1, y: 0 },
  transition: { duration: 0.24, ease: EASE, delay: Math.min(i, 6) * 0.04 },
});

export const CARDANOSCAN = "https://preprod.cardanoscan.io";

export function CopyButton({ value, label }: { value: string; label: string }) {
  const [copied, setCopied] = useState(false);
  async function copy() {
    await navigator.clipboard.writeText(value);
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  }
  return (
    <button
      type="button"
      onClick={copy}
      aria-label={copied ? `${label} copied` : `Copy ${label}`}
      title={copied ? "Copied" : `Copy ${label}`}
      className="inline-flex size-7 shrink-0 items-center justify-center rounded-control text-subtle outline-none transition-colors duration-150 hover:bg-raised hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
    >
      {copied ? <Check size={16} strokeWidth={1.5} className="text-positive" /> : <Copy size={16} strokeWidth={1.5} />}
    </button>
  );
}

export function ExternalA({ href, children }: { href: string; children: ReactNode }) {
  return (
    <a
      href={href}
      target="_blank"
      rel="noreferrer"
      className="inline-flex items-center gap-1 rounded-sm text-muted-foreground underline-offset-4 outline-none transition-colors duration-150 hover:text-foreground hover:underline focus-visible:ring-2 focus-visible:ring-ring"
    >
      {children}
      <ExternalLink size={16} strokeWidth={1.5} aria-hidden />
    </a>
  );
}

/** The tx hash, mono, with copy and a Cardanoscan link. */
export function TxHash({ hash }: { hash: string }) {
  return (
    <span className="flex items-center gap-1">
      <span className="font-mono text-[13px] text-foreground">{hash.slice(0, 10)}&hellip;{hash.slice(-6)}</span>
      <CopyButton value={hash} label="transaction hash" />
      <ExternalA href={`${CARDANOSCAN}/transaction/${hash}`}>Cardanoscan</ExternalA>
    </span>
  );
}

/** A bigint that tweens to its new value when it changes (not on first render). */
export function Tween({ value, format }: { value: bigint; format: (v: bigint) => string }) {
  const reduce = useReducedMotion();
  const [shown, setShown] = useState(value);
  const from = useRef(value);
  useEffect(() => {
    const start = from.current;
    from.current = value;
    if (reduce || start === value) {
      setShown(value);
      return;
    }
    const controls = animate(Number(start), Number(value), {
      duration: 0.6,
      ease: EASE,
      onUpdate: (v) => setShown(BigInt(Math.round(v))),
      onComplete: () => setShown(value),
    });
    return () => controls.stop();
  }, [value, reduce]);
  return <>{format(shown)}</>;
}

const SEGMENT: Record<MilestoneStatus, string> = {
  Paid: "bg-foreground/50",
  Approved: "bg-primary",
  Pending: "bg-foreground/12",
  Reclaimed: "bg-[repeating-linear-gradient(135deg,var(--subtle)_0_1.5px,transparent_1.5px_4px)] opacity-70",
};

/** One segment per milestone, as wide as its share of the total. */
export function MilestoneBar({ milestones, className }: { milestones: Milestone[]; className?: string }) {
  const total = milestones.reduce((s, m) => s + m.amount, 0n);
  const count = (status: MilestoneStatus) => milestones.filter((m) => m.status === status).length;
  const label = `${milestones.length} milestones: ${count("Paid")} paid, ${count("Approved")} approved, ${count("Pending")} pending, ${count("Reclaimed")} reclaimed`;
  return (
    <div role="img" aria-label={label} className={cn("flex h-1.5 w-full gap-0.5", className)}>
      {milestones.map((m, i) => (
        <motion.span
          key={i}
          initial={{ scaleX: 0 }}
          animate={{ scaleX: 1 }}
          transition={{ duration: 0.5, ease: EASE, delay: i * 0.03 }}
          style={{ flexGrow: total > 0n ? Math.max(Number((m.amount * 1000n) / total), 1) : 1, flexBasis: 0 }}
          className={cn("h-full min-w-1 origin-left rounded-full", SEGMENT[m.status])}
        />
      ))}
    </div>
  );
}

/** Toggle buttons in one pill: the list filter and the asset kind. */
export function Segmented<T extends string>({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: T;
  options: { value: T; label: ReactNode }[];
  onChange: (v: T) => void;
}) {
  return (
    <div role="group" aria-label={label} className="inline-flex w-fit rounded-control bg-deepest p-1 ring-1 ring-hairline">
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          aria-pressed={o.value === value}
          onClick={() => onChange(o.value)}
          className={cn(
            "inline-flex h-8 items-center gap-2 rounded-[6px] px-3 text-[13px] font-medium outline-none transition-colors duration-150 focus-visible:ring-2 focus-visible:ring-ring",
            o.value === value ? "bg-raised text-foreground" : "text-muted-foreground hover:text-foreground",
          )}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function Notice({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="rounded-card border border-hairline bg-card px-6 py-10 text-center">
      <p className="text-base font-medium">{title}</p>
      {children && <div className="mt-2 flex flex-col items-center gap-4 text-muted-foreground">{children}</div>}
    </div>
  );
}

/** The USD figure under an ADA amount, at the fixed ADA_USD rate. */
export function Usd({ lovelace, className }: { lovelace: bigint; className?: string }) {
  return (
    <span
      title={`At a fixed $${ADA_USD} per ADA, not a live price`}
      className={cn(className ?? "block", "font-sans text-[13px] tabular-nums text-subtle")}
    >
      {formatUsd(lovelace)}
    </span>
  );
}

export const UsdNote = () => (
  <p className="text-[13px] text-subtle">USD figures use a fixed ${ADA_USD} per ADA for reference, not a live price.</p>
);
