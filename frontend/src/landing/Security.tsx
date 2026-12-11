import { ArrowUpRight } from "lucide-react";

import { githubFile } from "./links";
import { NumberTween, Reveal, Section, TEXT_LINK } from "./ui";

const GUARANTEES = [
  { name: "Solvency", text: "The grant always holds at least the sum of every milestone still pending or approved." },
  { name: "Pay at most once", text: "Each milestone leaves the grant once, as a claim or a clawback, never both." },
  { name: "Fixed terms", text: "Funder, reviewer, recipient, asset, amounts and deadlines stay exactly as created." },
  { name: "Right party", text: "Only the reviewer approves, only the funder claws back and closes, and claims pay only the recipient." },
  { name: "Deadline", text: "Approval happens no later than the deadline and clawback only after it. The windows never overlap." },
  { name: "Genuine state", text: "The validator trusts a datum only next to a grant token, and that token is minted only by a checked create." },
];

const EVIDENCE = [
  { value: 302, label: "Aiken checks passing", detail: "Unit, attack and property tests" },
  { value: 17, label: "Threats modelled", detail: "T1 to T17, each with an adversarial test" },
  { value: 4417, label: "Bytes of script", detail: "One Plutus V3 validator, parameters applied" },
  { value: 20, label: "Milestones at most", detail: "Keeps every action within budget" },
];

const LIMITS = [
  "Runs on preprod only. It is a hackathon build, not meant for mainnet funds.",
  "Not audited.",
  "Uses IOG's contracts-library, a pre-release beta that is not audited either.",
  "The Settings admin can pause every grant. A pause freezes funds, it does not move them.",
];

export function Security() {
  return (
    <Section
      id="security"
      title="What the validator guarantees"
      lead="These invariants come straight from the specification. Each one is enforced on chain and covered by tests that try to break it."
    >
      <ol className="grid gap-x-16 md:grid-cols-2">
        {GUARANTEES.map((g, i) => (
          <li key={g.name} className="flex gap-4 border-t border-hairline py-5">
            <span className="w-5 shrink-0 font-mono text-[13px] leading-6 text-subtle">{i + 1}</span>
            <p className="leading-6">
              <span className="font-medium">{g.name}.</span> <span className="text-muted-foreground">{g.text}</span>
            </p>
          </li>
        ))}
      </ol>

      <Reveal className="mt-16 grid grid-cols-2 gap-px overflow-hidden rounded-panel border border-hairline bg-hairline md:grid-cols-4">
        {EVIDENCE.map((e) => (
          <div key={e.label} className="bg-card p-5 md:p-6">
            <div className="text-[32px] leading-none md:text-[40px]">
              <NumberTween value={e.value} />
            </div>
            <div className="mt-3 font-medium">{e.label}</div>
            <div className="mt-1 text-[13px] leading-5 text-muted-foreground">{e.detail}</div>
          </div>
        ))}
      </Reveal>

      <div className="mt-16 grid gap-8 md:grid-cols-[1fr_1.2fr] md:gap-16">
        <div>
          <h3 className="text-xl font-medium">The honest limits</h3>
          <p className="mt-3 leading-6 text-muted-foreground">
            The full threat to test map, trust assumptions and how to report an issue are in SECURITY.md.
          </p>
          <a href={githubFile("SECURITY.md")} className={`mt-4 inline-flex items-center gap-1 ${TEXT_LINK}`}>
            Read SECURITY.md
            <ArrowUpRight size={16} strokeWidth={1.5} aria-hidden="true" />
          </a>
        </div>
        <ul className="grid gap-3">
          {LIMITS.map((limit) => (
            <li key={limit} className="flex gap-3 leading-6">
              <span aria-hidden="true" className="mt-2.5 size-1.5 shrink-0 rounded-full bg-subtle" />
              {limit}
            </li>
          ))}
        </ul>
      </div>
    </Section>
  );
}
