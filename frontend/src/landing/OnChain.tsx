import { ArrowUpRight } from "lucide-react";

import { deployment, NETWORK, scanAddress, scanPolicy, scanTransaction } from "./links";
import { CopyButton, ICON_BUTTON, Section } from "./ui";

const ENTRIES = [
  { label: "Grant script address", value: deployment.grant_address, href: scanAddress(deployment.grant_address) },
  { label: "Grant policy id", value: deployment.grant_script_hash, href: scanPolicy(deployment.grant_script_hash) },
  { label: "Settings policy", value: deployment.settings_policy, href: scanPolicy(deployment.settings_policy) },
  {
    label: "Reference script UTxO",
    value: deployment.reference_script_utxo,
    href: scanTransaction(deployment.reference_script_utxo),
  },
];

// README, "Execution budget": lovelace grant, two milestones, Settings as reference input.
const BUDGET = [
  { action: "Create", purpose: "mint", mem: "454,068", memPct: "2.75%", cpu: "156,459,578", cpuPct: "1.56%" },
  { action: "Approve", purpose: "spend", mem: "347,868", memPct: "2.11%", cpu: "124,569,921", cpuPct: "1.25%" },
  { action: "Claim", purpose: "spend", mem: "496,583", memPct: "3.01%", cpu: "176,476,361", cpuPct: "1.76%" },
  { action: "Clawback", purpose: "spend", mem: "432,476", memPct: "2.62%", cpu: "154,694,278", cpuPct: "1.55%" },
  { action: "Finish", purpose: "spend", mem: "281,638", memPct: "1.71%", cpu: "100,178,084", cpuPct: "1.00%" },
  { action: "Close", purpose: "mint", mem: "137,170", memPct: "0.83%", cpu: "45,884,453", cpuPct: "0.46%" },
];

const deployedOn = new Date(deployment.deployed_at).toLocaleDateString("en-GB", {
  day: "numeric",
  month: "long",
  year: "numeric",
  timeZone: "UTC",
});

export function OnChain() {
  return (
    <Section
      id="on-chain"
      title="Live on preprod"
      lead={`The grant validator went live on ${NETWORK} on ${deployedOn}. Every value below links to Cardanoscan.`}
    >
      <dl className="divide-y divide-hairline rounded-panel border border-hairline bg-card">
        {ENTRIES.map((e) => (
          <div key={e.label} className="grid gap-1 px-5 py-4 md:grid-cols-[14rem_1fr_auto] md:items-center md:gap-6 md:px-6">
            <dt className="text-sm text-muted-foreground">{e.label}</dt>
            <dd className="min-w-0 font-mono text-[13px] break-all">{e.value}</dd>
            <dd className="-ml-2 flex gap-1 md:ml-0">
              <CopyButton value={e.value} label={e.label} />
              <a href={e.href} className={ICON_BUTTON} aria-label={`${e.label} on Cardanoscan`}>
                <ArrowUpRight size={16} strokeWidth={1.5} />
              </a>
            </dd>
          </div>
        ))}
      </dl>

      <div className="mt-16">
        <h3 className="text-xl font-medium">Execution budget</h3>
        <p className="mt-2 max-w-2xl leading-6 text-muted-foreground">
          Measured with Aiken from the happy path tests, a lovelace grant with two milestones. Percentages are of the
          mainnet per transaction limit.
        </p>
        <div className="mt-6 overflow-x-auto">
          <table className="w-full min-w-[34rem] text-left text-sm">
            <thead className="text-subtle">
              <tr className="border-b border-hairline">
                <th className="py-3 pr-4 font-normal">Action</th>
                <th className="py-3 pr-4 font-normal">Purpose</th>
                <th className="py-3 pr-4 text-right font-normal">Memory</th>
                <th className="py-3 text-right font-normal">CPU steps</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-hairline">
              {BUDGET.map((row) => (
                <tr key={row.action}>
                  <td className="py-3 pr-4">{row.action}</td>
                  <td className="py-3 pr-4 text-muted-foreground">{row.purpose}</td>
                  <td className="py-3 pr-4 text-right font-mono text-[13px]">
                    {row.mem} <span className="text-subtle">{row.memPct}</span>
                  </td>
                  <td className="py-3 text-right font-mono text-[13px]">
                    {row.cpu} <span className="text-subtle">{row.cpuPct}</span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </Section>
  );
}
