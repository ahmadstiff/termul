import { Mountain } from "lucide-react";
import {
  AnimatePresence,
  motion,
  type MotionValue,
  useMotionValueEvent,
  useReducedMotion,
  useScroll,
  useTransform,
} from "motion/react";
import { useRef, useState } from "react";

import { cn } from "@/lib/utils";

import { stepAt } from "./links";
import { EASE, Section } from "./ui";

const STATUSES = ["Pending", "Approved", "Paid", "Reclaimed"] as const;

const STEPS = [
  {
    title: "Lock",
    role: "Funder",
    action: "Create",
    redeemer: "Create { seed, out_ix }",
    status: "Pending",
    body: "The funder locks the whole grant in one transaction and fixes the amounts, deadlines, reviewer and recipient for good.",
    checks: [
      "1 to 20 milestones, every amount above zero, deadlines strictly increasing",
      "The locked funds cover the sum of all milestones",
      "One grant token is minted and stays with the grant",
    ],
  },
  {
    title: "Approve",
    role: "Reviewer",
    action: "Approve",
    redeemer: "Approve { ix, out_ix }",
    status: "Approved",
    body: "When the work for a milestone is done, the reviewer approves it before its deadline. No money moves yet.",
    checks: [
      "The reviewer credential is satisfied: a key signature or a script run as withdraw-0",
      "The transaction ends no later than the deadline",
      "The grant keeps its full value and only this milestone's status changes",
    ],
  },
  {
    title: "Claim",
    role: "Recipient",
    action: "Claim",
    redeemer: "Claim { ix, out_ix, pay_ix }",
    status: "Paid",
    body: "Anyone can submit the claim for an approved milestone. The payout goes to the recipient and nowhere else.",
    checks: [
      "The milestone is Approved, and becomes Paid",
      "The payout reaches the recipient, tagged with the grant input it came from",
      "The grant keeps exactly its value minus this milestone's amount",
    ],
  },
  {
    title: "Reclaim or close",
    role: "Funder",
    action: "Clawback, Close",
    redeemer: "Clawback { ix, out_ix }",
    status: "Reclaimed",
    body: "If a deadline passes with no approval, the funder takes that milestone back. Once every milestone is settled, the funder closes the grant.",
    checks: [
      "Clawback: the milestone is still Pending and the transaction starts after its deadline",
      "Close: every milestone is Paid or Reclaimed, and the grant token is burned",
      "Only the funder credential can do either",
    ],
  },
] as const;

type Step = (typeof STEPS)[number];

export function HowItWorks() {
  const ref = useRef<HTMLOListElement>(null);
  const { scrollYProgress } = useScroll({ target: ref, offset: ["start center", "end center"] });
  const [active, setActive] = useState(0);
  useMotionValueEvent(scrollYProgress, "change", (p) => setActive(stepAt(p, STEPS.length)));

  return (
    <Section
      id="how"
      title="Four steps, each checked on chain"
      lead="A grant is a route and each milestone a summit. Every action moves exactly one milestone forward, and the validator checks who may take it and when."
    >
      <div className="md:grid md:grid-cols-2 md:gap-16">
        <div className="hidden md:block">
          <div className="sticky top-28">
            <StepVisual step={STEPS[active] ?? STEPS[0]} index={active} progress={scrollYProgress} />
          </div>
        </div>
        <ol ref={ref} className="grid gap-12 md:gap-0">
          {STEPS.map((step, i) => (
            <li
              key={step.title}
              aria-current={i === active ? "step" : undefined}
              className={cn(
                "transition-opacity duration-200 ease-standard md:flex md:min-h-[60vh] md:flex-col md:justify-center",
                i !== active && "md:opacity-40",
              )}
            >
              <StepText step={step} index={i} />
            </li>
          ))}
        </ol>
      </div>
    </Section>
  );
}

function StepText({ step, index }: { step: Step; index: number }) {
  return (
    <div>
      <p className="text-sm text-subtle">
        Step {index + 1} · {step.role} · <span className="font-mono">{step.action}</span>
      </p>
      <h3 className="mt-2 text-2xl font-medium">{step.title}</h3>
      <p className="mt-3 max-w-md leading-6 text-muted-foreground">{step.body}</p>
      <p className="mt-6 text-sm text-subtle">The validator checks</p>
      <ul className="mt-2 grid max-w-md gap-2 border-l border-hairline pl-4">
        {step.checks.map((check) => (
          <li key={check} className="text-[15px] leading-6">
            {check}
          </li>
        ))}
      </ul>
    </div>
  );
}

function StepVisual({ step, index, progress }: { step: Step; index: number; progress: MotionValue<number> }) {
  const reduce = useReducedMotion();
  const routeScale = useTransform(progress, [0, 1], [0, 1]);

  return (
    <figure aria-hidden="true" className="m-0 rounded-panel border border-hairline bg-card p-8">
      <div className="flex items-baseline justify-between text-sm">
        <span className="text-muted-foreground">
          Step {index + 1} of {STEPS.length}
        </span>
        <span className="text-subtle">{step.role}</span>
      </div>

      <div className="relative mt-8 h-6">
        <div className="absolute inset-x-2 top-1/2 h-px bg-hairline" />
        <motion.div
          className="absolute inset-x-2 top-1/2 h-px origin-left bg-muted-foreground"
          style={{ scaleX: reduce ? (index + 1) / STEPS.length : routeScale }}
        />
        <div className="relative flex justify-between">
          {STEPS.map((s, i) => (
            <span key={s.title} className="flex size-6 items-center justify-center bg-card">
              <Mountain
                size={16}
                strokeWidth={1.5}
                className={cn(
                  "transition-colors duration-200",
                  i === index ? "text-primary" : i < index ? "text-foreground" : "text-subtle",
                )}
              />
            </span>
          ))}
        </div>
      </div>

      <div className="mt-10 grid grid-cols-2 gap-2">
        {STATUSES.map((status) => (
          <span
            key={status}
            className={cn(
              "rounded-control border px-3 py-2 text-sm transition-colors duration-200",
              status === step.status
                ? "border-primary text-foreground"
                : "border-hairline text-subtle",
            )}
          >
            {status}
          </span>
        ))}
      </div>

      <div className="mt-8 h-12 rounded-control bg-deepest px-4">
        <AnimatePresence mode="wait" initial={false}>
          <motion.code
            key={step.redeemer}
            className="flex h-full items-center font-mono text-[13px]"
            initial={reduce ? false : { opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={reduce ? undefined : { opacity: 0 }}
            transition={{ duration: 0.15, ease: EASE }}
          >
            {step.redeemer}
          </motion.code>
        </AnimatePresence>
      </div>
      <figcaption className="mt-3 text-[13px] text-subtle">Redeemer the validator receives</figcaption>
    </figure>
  );
}
