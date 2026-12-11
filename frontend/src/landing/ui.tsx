import { Check, Copy } from "lucide-react";
import { animate, motion, useInView, useReducedMotion } from "motion/react";
import { type ReactNode, useEffect, useRef, useState } from "react";

import { cn } from "@/lib/utils";

export const EASE = [0.22, 1, 0.36, 1] as const;

const PRESS =
  "inline-flex items-center justify-center gap-2 font-medium transition-[background-color,border-color,color,transform] duration-150 ease-standard active:scale-[0.98] focus-visible:outline-2 focus-visible:outline-offset-2";
export const PRIMARY_BUTTON = cn("rounded-control bg-primary text-primary-foreground hover:bg-[#ff9a55]", PRESS);
export const SECONDARY_BUTTON = cn(
  "rounded-control border border-hairline bg-raised text-foreground hover:bg-[#2e2b28]",
  PRESS,
);
export const TEXT_LINK =
  "rounded-[4px] text-foreground underline decoration-hairline underline-offset-4 transition-colors duration-150 ease-standard hover:decoration-foreground focus-visible:outline-2 focus-visible:outline-offset-2";
export const ICON_BUTTON =
  "inline-flex size-8 shrink-0 items-center justify-center rounded-[8px] text-muted-foreground transition-colors duration-150 ease-standard hover:bg-raised hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2";

export function Wordmark() {
  return (
    <a href="#top" className="flex items-center gap-2.5 rounded-control focus-visible:outline-2 focus-visible:outline-offset-4">
      <svg width="24" height="24" viewBox="0 0 28 28" aria-hidden="true">
        <rect x="1" y="1" width="26" height="26" rx="7" fill="#efe9de" />
        <path d="M8 10h12M14 10v10" stroke="#161513" strokeWidth="2.6" strokeLinecap="round" />
      </svg>
      <span className="text-lg font-semibold">termul</span>
    </a>
  );
}

/** Fade and rise 8px once, the first time it scrolls into view. */
export function Reveal({ children, className, delay = 0 }: { children: ReactNode; className?: string; delay?: number }) {
  const reduce = useReducedMotion();
  return (
    <motion.div
      className={className}
      initial={reduce ? false : { opacity: 0, y: 8 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, margin: "0px 0px -80px 0px" }}
      transition={{ duration: 0.4, ease: EASE, delay }}
    >
      {children}
    </motion.div>
  );
}

type SectionProps = { id?: string; title: string; lead?: ReactNode; children: ReactNode; className?: string };

export function Section({ id, title, lead, children, className }: SectionProps) {
  const headingId = `${id ?? title.toLowerCase().replace(/\W+/g, "-")}-title`;
  return (
    <section id={id} aria-labelledby={headingId} className={cn("scroll-mt-16 py-24 md:py-32", className)}>
      <div className="mx-auto w-full max-w-6xl px-5 md:px-8">
        <Reveal className="max-w-2xl">
          <h2 id={headingId} className="text-[32px] leading-[1.1] font-medium tracking-[-0.02em] text-balance md:text-[40px]">
            {title}
          </h2>
          {lead && <p className="mt-4 text-lg leading-7 text-muted-foreground">{lead}</p>}
        </Reveal>
        <div className="mt-12 md:mt-16">{children}</div>
      </div>
    </section>
  );
}

export function CopyButton({ value, label }: { value: string; label: string }) {
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    if (!copied) return;
    const timer = setTimeout(() => setCopied(false), 1500);
    return () => clearTimeout(timer);
  }, [copied]);

  async function copy() {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
    } catch {
      // Clipboard blocked (insecure context or denied): the value stays selectable on the page.
    }
  }

  const Icon = copied ? Check : Copy;
  return (
    <button type="button" onClick={copy} aria-label={copied ? "Copied" : `Copy ${label}`} className={ICON_BUTTON}>
      <Icon size={16} strokeWidth={1.5} className={copied ? "text-positive" : undefined} />
      <span className="sr-only" aria-live="polite">
        {copied ? "Copied" : ""}
      </span>
    </button>
  );
}

export function CodePanel({ code, label }: { code: string; label: string }) {
  // Comment lines explain; only the commands go to the clipboard.
  const commands = code
    .split("\n")
    .filter((line) => line.trim() && !line.trimStart().startsWith("#"))
    .join("\n");
  return (
    <div className="relative rounded-card border border-hairline bg-deepest">
      <div className="absolute top-3 right-3">
        <CopyButton value={commands} label={label} />
      </div>
      <pre className="overflow-x-auto p-5 pr-14 font-mono text-[13px] leading-6">
        <code>
          {code.split("\n").map((line, i) => (
            <span key={i} className={cn("block", line.trimStart().startsWith("#") && "text-subtle")}>
              {line || " "}
            </span>
          ))}
        </code>
      </pre>
    </div>
  );
}

/** Counts up from zero the first time it scrolls into view. */
export function NumberTween({ value }: { value: number }) {
  const ref = useRef<HTMLSpanElement>(null);
  const inView = useInView(ref, { once: true, margin: "0px 0px -60px 0px" });
  const reduce = useReducedMotion();
  const format = (n: number) => Math.round(n).toLocaleString("en-US");

  useEffect(() => {
    if (!inView || reduce) return;
    const controls = animate(0, value, {
      duration: 1.2,
      ease: EASE,
      onUpdate: (latest) => {
        if (ref.current) ref.current.textContent = format(latest);
      },
    });
    return () => controls.stop();
  }, [inView, reduce, value]);

  return (
    <span className="font-mono tabular-nums">
      <span ref={ref} aria-hidden="true">
        {format(reduce ? value : 0)}
      </span>
      <span className="sr-only">{format(value)}</span>
    </span>
  );
}
