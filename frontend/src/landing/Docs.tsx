import { ArrowUpRight } from "lucide-react";
import { motion, useReducedMotion } from "motion/react";
import { type ReactNode, useState } from "react";

import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";

import { APP_URL, githubFile } from "./links";
import { CodePanel, EASE, Section, TEXT_LINK } from "./ui";

const LOCAL = `# Build the validator, the blueprint and every component
just build

# On-chain checks, off-chain unit tests, devnet end to end
just test

# The browser UI on http://localhost:5173
just -f frontend/Justfile dev`;

const BUILD = `# CIP-57 blueprint, written by the on-chain build
just build
cat blueprint/plutus.json

# Every grant action from the command line
just -f off-chain/Justfile grant-list
bunx tsx off-chain/src/termul-cli.ts --help`;

const DOCS = [
  { path: "spec/termul.md", title: "Specification", text: "Actors, validator rules, transactions, invariants and the threat model" },
  { path: "SECURITY.md", title: "Security", text: "Scope, trust assumptions and the test for every threat" },
  { path: "DEVX-NOTES.md", title: "DevX notes", text: "Friction we hit with cardano-init and contracts-library, with suggestions" },
  { path: "README.md", title: "README", text: "Setup, deployment, execution budget and the repo layout" },
];

const TABS = ["Run it locally", "Use the app", "Build on it"] as const;

export function Docs() {
  const [tab, setTab] = useState<string>(TABS[0]);
  const reduce = useReducedMotion();

  return (
    <Section
      id="docs"
      title="Docs and quickstart"
      lead="Everything runs from one repository with just and bun. Pick where you want to start."
    >
      <Tabs value={tab} onValueChange={setTab} className="gap-8">
        <TabsList variant="line" className="h-auto group-data-horizontal/tabs:h-auto w-full justify-start gap-6 overflow-x-auto border-b border-hairline p-0">
          {TABS.map((name) => (
            <TabsTrigger
              key={name}
              value={name}
              className="relative h-11 flex-none rounded-none border-0 px-0 text-[15px] text-muted-foreground after:hidden data-active:text-foreground"
            >
              {name}
              {tab === name && (
                <motion.span
                  layoutId="docs-indicator"
                  className="absolute inset-x-0 bottom-0 h-0.5 bg-primary"
                  transition={reduce ? { duration: 0 } : { duration: 0.25, ease: EASE }}
                />
              )}
            </TabsTrigger>
          ))}
        </TabsList>

        <TabsContent value="Run it locally" className="text-[15px]">
          <Split
            text={
              <>
                Needs <span className="font-mono text-[13px]">just</span>, bun and Aiken. Copy{" "}
                <span className="font-mono text-[13px]">frontend/.env.example</span> to{" "}
                <span className="font-mono text-[13px]">.env.local</span> and add your own provider key first. The dev
                server builds the blueprint and the off-chain package when they are missing.
              </>
            }
          >
            <CodePanel code={LOCAL} label="local commands" />
          </Split>
        </TabsContent>

        <TabsContent value="Use the app" className="text-[15px]">
          <Split text="No install needed. You need a browser wallet on preprod and some test ADA.">
            <ol className="grid gap-px overflow-hidden rounded-card border border-hairline bg-hairline">
              <AppStep n={1}>Install a CIP-30 wallet and switch it to the preprod network</AppStep>
              <AppStep n={2}>
                Get test ADA from the{" "}
                <a className={TEXT_LINK} href="https://docs.cardano.org/cardano-testnets/tools/faucet">
                  Cardano testnet faucet
                </a>
              </AppStep>
              <AppStep n={3}>
                <a className={TEXT_LINK} href={APP_URL}>
                  Open the app
                </a>{" "}
                and connect the wallet
              </AppStep>
              <AppStep n={4}>Create a grant: you are the funder, pick a reviewer, a recipient and milestones</AppStep>
              <AppStep n={5}>Approve as the reviewer, claim for the recipient, claw back after a missed deadline, close when settled</AppStep>
            </ol>
          </Split>
        </TabsContent>

        <TabsContent value="Build on it" className="text-[15px]">
          <Split
            text={
              <>
                The validator is published as a CIP-57 blueprint at{" "}
                <span className="font-mono text-[13px]">blueprint/plutus.json</span>. In TypeScript,{" "}
                <span className="font-mono text-[13px]">TermulContract</span> from the off-chain package builds every
                grant transaction with MeshJS, and{" "}
                <span className="font-mono text-[13px]">off-chain/src/termul-cli.ts</span> drives it from a terminal.
              </>
            }
          >
            <CodePanel code={BUILD} label="build commands" />
          </Split>
        </TabsContent>
      </Tabs>

      <ul className="mt-16 grid gap-x-16 md:grid-cols-2">
        {DOCS.map((doc) => (
          <li key={doc.path} className="border-t border-hairline">
            <a
              href={githubFile(doc.path)}
              className="group flex items-start gap-4 rounded-control py-5 focus-visible:outline-2 focus-visible:outline-offset-2"
            >
              <div className="min-w-0 flex-1">
                <div className="flex items-baseline gap-3">
                  <span className="font-medium">{doc.title}</span>
                  <span className="truncate font-mono text-[13px] text-subtle">{doc.path}</span>
                </div>
                <p className="mt-1 leading-6 text-muted-foreground">{doc.text}</p>
              </div>
              <ArrowUpRight
                size={18}
                strokeWidth={1.5}
                aria-hidden="true"
                className="mt-0.5 text-subtle transition-colors duration-150 group-hover:text-foreground"
              />
            </a>
          </li>
        ))}
      </ul>
    </Section>
  );
}

function Split({ text, children }: { text: ReactNode; children: ReactNode }) {
  return (
    <div className="grid gap-6 md:grid-cols-[1fr_1.6fr] md:gap-16">
      <p className="leading-6 text-muted-foreground">{text}</p>
      <div className="min-w-0">{children}</div>
    </div>
  );
}

function AppStep({ n, children }: { n: number; children: ReactNode }) {
  return (
    <li className="flex gap-4 bg-card px-5 py-4 leading-6">
      <span className="w-4 shrink-0 font-mono text-[13px] leading-6 text-subtle">{n}</span>
      <span>{children}</span>
    </li>
  );
}
