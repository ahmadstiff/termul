import { ArrowUpRight } from "lucide-react";

import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/components/ui/accordion";
import { cn } from "@/lib/utils";

import { APP_URL, GITHUB, NETWORK } from "./links";
import { SECTION_LINKS } from "./Nav";
import { PRIMARY_BUTTON, Reveal, SECONDARY_BUTTON, Section, TEXT_LINK, Wordmark } from "./ui";

const REPO = [
  { dir: "on-chain/", text: "The grant validator in Aiken, with unit, attack and property tests" },
  { dir: "off-chain/", text: "Transaction building in TypeScript with MeshJS, plus a CLI" },
  { dir: "devnet/", text: "A throwaway Yaci DevKit chain for end to end tests" },
  { dir: "spec/", text: "The protocol specification the code is reviewed against" },
  { dir: "frontend/", text: "This page and the app, in Vite and React" },
];

const BUILT_WITH = [
  { name: "cardano-init", href: "https://github.com/input-output-hk/cardano-init" },
  { name: "Aiken", href: "https://aiken-lang.org" },
  { name: "MeshJS", href: "https://meshjs.dev" },
  { name: "Yaci DevKit", href: "https://devkit.yaci.xyz" },
  { name: "IOG contracts-library", href: "https://github.com/input-output-hk/contracts-library" },
];

export function OpenSource() {
  return (
    <Section
      id="github"
      title="Open source, end to end"
      lead="Validator, transactions, devnet, spec and UI live in one repository. Read it, run it, fork it."
    >
      <div className="grid gap-12 md:grid-cols-[1.4fr_1fr] md:gap-16">
        <ul className="divide-y divide-hairline border-y border-hairline">
          {REPO.map((r) => (
            <li key={r.dir} className="grid gap-1 py-4 sm:grid-cols-[8rem_1fr] sm:gap-6">
              <span className="font-mono text-[13px] leading-6">{r.dir}</span>
              <span className="leading-6 text-muted-foreground">{r.text}</span>
            </li>
          ))}
        </ul>
        <div>
          <h3 className="text-sm text-subtle">Built with</h3>
          <ul className="mt-3 flex flex-wrap gap-x-5 gap-y-2">
            {BUILT_WITH.map((b) => (
              <li key={b.name}>
                <a href={b.href} className={TEXT_LINK}>
                  {b.name}
                </a>
              </li>
            ))}
          </ul>
          <a href={GITHUB} className={cn("mt-8 h-11 px-5", SECONDARY_BUTTON)}>
            View on GitHub
            <ArrowUpRight size={16} strokeWidth={1.5} aria-hidden="true" />
          </a>
        </div>
      </div>
    </Section>
  );
}

const FAQ = [
  {
    q: "What if the reviewer never approves?",
    a: "Once a milestone's deadline passes without approval, the funder claws that milestone back. Money never waits on a reviewer who has gone quiet.",
  },
  {
    q: "Can the funder take the money back early?",
    a: "No. A clawback needs a transaction that starts after the deadline, and only works on a milestone that is still pending. Approved work stays claimable even after its deadline.",
  },
  {
    q: "Which assets can a grant hold?",
    a: "ADA or any native asset, such as a stablecoin. Each grant holds one asset, fixed when it is created. A grant cannot be funded in its own grant token.",
  },
  {
    q: "Can the reviewer be a multisig or a DAO?",
    a: "Yes. The reviewer is a credential: a key approves with a signature, a script approves by running as a withdraw-0. One key, an M-of-N smart wallet or a DAO all work with no change to Termul.",
  },
  {
    q: "Can the terms change after creation?",
    a: "No. Funder, reviewer, recipient, asset, every amount and every deadline stay as created. To change them, create a new grant.",
  },
  {
    q: "What happens when the protocol is paused?",
    a: "While the Settings flag pause_protocol is true, no grant action passes: no create, approve, claim, clawback or close. A pause freezes funds, it does not move them.",
  },
  {
    q: "Is it audited?",
    a: "No. Termul is a hackathon build deployed on preprod only. The contracts-library it builds on is a pre-release beta and is not audited either.",
  },
];

export function Faq() {
  return (
    <Section id="faq" title="Questions">
      <Accordion type="single" collapsible className="max-w-3xl border-y border-hairline">
        {FAQ.map((item) => (
          <AccordionItem key={item.q} value={item.q} className="border-hairline">
            <AccordionTrigger className="rounded-control py-5 text-base font-normal hover:no-underline focus-visible:ring-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring">
              {item.q}
            </AccordionTrigger>
            <AccordionContent className="max-w-2xl pb-5 text-[15px] leading-6 text-muted-foreground">{item.a}</AccordionContent>
          </AccordionItem>
        ))}
      </Accordion>
    </Section>
  );
}

export function FinalCta() {
  return (
    <section aria-labelledby="cta-title" className="border-t border-hairline py-24 md:py-32">
      <Reveal className="mx-auto flex w-full max-w-6xl flex-col items-start gap-8 px-5 md:flex-row md:items-center md:justify-between md:px-8">
        <h2 id="cta-title" className="max-w-xl text-[32px] leading-[1.1] font-medium tracking-[-0.02em] text-balance md:text-[40px]">
          Lock your first grant on {NETWORK}
        </h2>
        <a href={APP_URL} className={cn("h-12 px-6", PRIMARY_BUTTON)}>
          Open app
        </a>
      </Reveal>
    </section>
  );
}

export function Footer() {
  return (
    <footer className="border-t border-hairline">
      <div className="mx-auto flex w-full max-w-6xl flex-col gap-8 px-5 py-12 md:flex-row md:items-start md:justify-between md:px-8">
        <div>
          <Wordmark />
          <p className="mt-3 text-sm text-muted-foreground">Built for the Cardano DevX Hackathon</p>
          <p className="mt-1 text-sm text-subtle">
            Network <span className="font-mono text-[13px]">{NETWORK}</span>
          </p>
        </div>
        <nav aria-label="Footer">
          <ul className="flex flex-wrap gap-x-6 gap-y-2 text-sm">
            {SECTION_LINKS.map((link) => (
              <li key={link.href}>
                <a href={link.href} className="rounded-[4px] text-muted-foreground transition-colors duration-150 hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2">
                  {link.label}
                </a>
              </li>
            ))}
            <li>
              <a href={APP_URL} className="rounded-[4px] text-muted-foreground transition-colors duration-150 hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2">
                Open app
              </a>
            </li>
          </ul>
        </nav>
      </div>
    </footer>
  );
}
