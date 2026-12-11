import { Check } from "lucide-react";
import { motion, useReducedMotion } from "motion/react";
import { useState } from "react";

import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";

import { EASE, Section } from "./ui";

const ROLES = [
  {
    name: "Funder",
    does: "Locks the grant once, with every amount, deadline, the reviewer and the recipient. Takes back milestones whose deadline passed without approval, then closes the grant.",
    guarantees: [
      "Money leaves only for approved milestones, and only to the recipient",
      "Nothing can be approved after its deadline, so the approve and clawback windows never overlap",
      "The min-ADA buffer locked with the grant comes back at close",
    ],
    actions: ["Create", "Clawback", "Close"],
  },
  {
    name: "Reviewer",
    does: "Approves each milestone before its deadline once the work is done. Termul enforces who approves and when, not whether the work is good.",
    guarantees: [
      "Only your credential can approve: one key, an M-of-N smart wallet or a DAO",
      "Approving moves no money: the grant keeps its full value until the claim",
      "No action can change a term, only the status of one milestone",
    ],
    actions: ["Approve"],
  },
  {
    name: "Recipient",
    does: "Does the work and receives each approved milestone. Holds no signing duty: anyone can submit the claim for you.",
    guarantees: [
      "The funds for every open milestone are locked from day one",
      "Approved work stays claimable after its deadline: the funder cannot take it back",
      "Each milestone pays at most once, and only to your address",
    ],
    actions: ["Claim"],
  },
];

export function Roles() {
  const [role, setRole] = useState(ROLES[0]!.name);
  const reduce = useReducedMotion();

  return (
    <Section
      title="Three roles, each with a guarantee"
      lead="Funder, reviewer and recipient are fixed when the grant is created. Each can do exactly one kind of thing, and the validator holds everyone to it."
    >
      <Tabs value={role} onValueChange={setRole} className="gap-10">
        <TabsList className="h-auto group-data-horizontal/tabs:h-auto gap-1 rounded-control border border-hairline bg-card p-1">
          {ROLES.map((r) => (
            <TabsTrigger
              key={r.name}
              value={r.name}
              className="relative h-9 rounded-[6px] border-0 px-4 text-[15px] text-muted-foreground data-active:bg-transparent data-active:text-foreground dark:data-active:border-transparent dark:data-active:bg-transparent"
            >
              {role === r.name && (
                <motion.span
                  layoutId="role-indicator"
                  className="absolute inset-0 rounded-[6px] bg-raised"
                  transition={reduce ? { duration: 0 } : { duration: 0.25, ease: EASE }}
                />
              )}
              <span className="relative">{r.name}</span>
            </TabsTrigger>
          ))}
        </TabsList>
        {ROLES.map((r) => (
          <TabsContent key={r.name} value={r.name} className="text-[15px]">
            <div className="grid gap-10 md:grid-cols-[1fr_1.2fr] md:gap-16">
              <div>
                <h3 className="text-sm text-subtle">What the {r.name.toLowerCase()} does</h3>
                <p className="mt-3 text-lg leading-7">{r.does}</p>
                <h3 className="mt-8 text-sm text-subtle">In the app</h3>
                <ul className="mt-3 flex flex-wrap gap-2">
                  {r.actions.map((action) => (
                    <li key={action} className="rounded-control border border-hairline px-3 py-1.5 font-mono text-[13px]">
                      {action}
                    </li>
                  ))}
                </ul>
              </div>
              <div>
                <h3 className="text-sm text-subtle">What the protocol guarantees</h3>
                <ul className="mt-3 divide-y divide-hairline border-y border-hairline">
                  {r.guarantees.map((g) => (
                    <li key={g} className="flex gap-3 py-4 leading-6">
                      <Check size={16} strokeWidth={1.5} className="mt-1 shrink-0 text-positive" aria-hidden="true" />
                      {g}
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          </TabsContent>
        ))}
      </Tabs>
    </Section>
  );
}
