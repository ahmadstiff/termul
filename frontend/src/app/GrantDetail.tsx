import { ArrowLeft, Mountain } from "lucide-react";
import { motion } from "motion/react";
import type { ReactNode } from "react";
import type { Grant, GrantCredential, Milestone } from "termul-off-chain";

import { NETWORK_ID, readContract, type Session } from "@/chain";
import { CARDANOSCAN, CopyButton, ExternalA, MilestoneBar, Notice, rowEntrance, Tween, Usd, UsdNote } from "@/app/parts";
import { go, routes } from "@/app/route";
import { useTx } from "@/app/tx";
import { useLoad } from "@/app/use-load";
import {
  type Action,
  ACTION_LABEL,
  ACTION_ROLE,
  canClose,
  formatAddress,
  formatAmount,
  formatAsset,
  formatDeadline,
  grantTotals,
  isLovelace,
  mayTake,
  milestoneAction,
  relativeTime,
  type Role,
  rolesOf,
  shortHash,
} from "@/grant-view";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { AdaMark } from "@/components/AdaMark";
import { cn } from "@/lib/utils";

const ONLY: Record<Role, string> = {
  funder: "Only the funder can do this",
  reviewer: "Only the reviewer can approve",
  recipient: "Only the recipient can do this",
};

type Props = { id: string; session: Session | null; onConnect: () => void };

export function GrantDetail({ id, session, onConnect }: Props) {
  const { data: grant, loaded, error, reload } = useLoad(
    () => (session?.contract ?? readContract()).findGrant(id),
    [id, session],
  );
  const tx = useTx();

  if (!loaded) {
    return error ? (
      <Notice title="Could not load this grant">
        <p className="max-w-prose break-words">{error}</p>
        <Button variant="secondary" size="lg" className="rounded-control" onClick={reload}>
          Retry
        </Button>
      </Notice>
    ) : (
      <DetailSkeleton />
    );
  }
  if (grant === undefined) {
    return (
      <Notice title="Grant not found">
        <p>No grant with this id is on chain. A closed grant no longer has a UTxO.</p>
        <BackLink />
      </Notice>
    );
  }

  const roles = rolesOf(grant.datum, session?.keyHash ?? null);

  async function act(action: Action, ix: number | null) {
    const contract = session!.contract;
    const utxo = grant!.utxo;
    const build = {
      approve: () => contract.approve(utxo, ix!),
      claim: () => contract.claim(utxo, ix!),
      clawback: () => contract.clawback(utxo, ix!),
      close: () => contract.close(utxo),
    }[action];
    // The grant UTxO moves with every action; Close burns it.
    const confirmed = async (txHash: string) => {
      const now = await contract.findGrant(id);
      return action === "close" ? now === undefined : now?.utxo.input.txHash === txHash;
    };
    const label = ix === null ? ACTION_LABEL[action] : `${ACTION_LABEL[action]} milestone ${ix + 1}`;
    if (await tx.run(label, build, confirmed)) {
      if (action === "close") go(routes.list);
      else reload();
    }
  }

  const actionButton = (action: Action, ix: number | null) => (
    <ActionButton
      action={action}
      session={session}
      allowed={mayTake(action, roles)}
      busy={tx.busy}
      onConnect={onConnect}
      onAct={() => act(action, ix)}
    />
  );

  return (
    <div className="grid gap-8">
      <Summary grant={grant} roles={roles} closeAction={canClose(grant.datum) ? actionButton("close", null) : null} />
      <section aria-labelledby="route-title">
        <h2 id="route-title" className="text-lg font-medium">
          Milestones
        </h2>
        <ol className="mt-4 grid">
          {grant.datum.milestones.map((m, ix) => (
            <MilestoneRow
              key={ix}
              ix={ix}
              milestone={m}
              last={ix === grant.datum.milestones.length - 1}
              asset={formatAmount(grant.datum.asset, m.amount)}
              usd={isLovelace(grant.datum.asset) ? m.amount : null}
              action={(a) => actionButton(a, ix)}
            />
          ))}
        </ol>
      </section>
    </div>
  );
}

function BackLink() {
  return (
    <a
      href={routes.list}
      className="inline-flex items-center gap-1.5 rounded-sm text-sm text-muted-foreground outline-none transition-colors duration-150 hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
    >
      <ArrowLeft size={16} strokeWidth={1.5} />
      All grants
    </a>
  );
}

function ActionButton({
  action,
  session,
  allowed,
  busy,
  onConnect,
  onAct,
}: {
  action: Action;
  session: Session | null;
  allowed: boolean;
  busy: boolean;
  onConnect: () => void;
  onAct: () => void;
}) {
  if (session === null) {
    return (
      <Button variant="secondary" size="lg" className="rounded-control" onClick={onConnect}>
        Connect wallet
      </Button>
    );
  }
  const role = ACTION_ROLE[action];
  return (
    <div className="flex flex-col items-start gap-1 sm:items-end">
      <Button size="lg" className="rounded-control px-3.5" variant={allowed ? "default" : "secondary"} disabled={busy || !allowed} onClick={onAct}>
        {ACTION_LABEL[action]}
      </Button>
      {!allowed && role !== null && <span className="text-[13px] text-subtle">{ONLY[role]}</span>}
    </div>
  );
}

function Summary({ grant, roles, closeAction }: { grant: Grant; roles: Set<Role>; closeAction: ReactNode }) {
  const { datum, utxo } = grant;
  const totals = grantTotals(datum);
  const amount = (v: bigint) => formatAmount(datum.asset, v);
  const ada = isLovelace(datum.asset);
  const recipient = formatAddress(datum.recipient, NETWORK_ID);
  return (
    <section aria-labelledby="grant-title" className="grid gap-6">
      <BackLink />
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <h1 id="grant-title" className="flex items-center gap-2 text-2xl font-medium">
          Grant <span className="font-mono text-lg text-muted-foreground">{shortHash(grant.id)}</span>
        </h1>
        <CopyButton value={grant.id} label="grant id" />
        <div className="ml-auto flex items-center gap-4">
          <ExternalA href={`${CARDANOSCAN}/transaction/${utxo.input.txHash}`}>Grant UTxO</ExternalA>
          {closeAction}
        </div>
      </div>

      <dl className="grid grid-cols-2 gap-px overflow-hidden rounded-card border border-hairline bg-hairline md:grid-cols-4">
        <Stat label="Asset">
          {isLovelace(datum.asset) ? (
            <span className="inline-flex items-center gap-2">
              <AdaMark />
              ADA
            </span>
          ) : (
            <span className="break-all">{formatAsset(datum.asset)}</span>
          )}
        </Stat>
        <Stat label="Total">
          <Tween value={totals.total} format={amount} />
          {ada && <Usd lovelace={totals.total} />}
        </Stat>
        <Stat label="Released">
          <Tween value={totals.released} format={amount} />
          {ada && <Usd lovelace={totals.released} />}
        </Stat>
        <Stat label="Remaining">
          <Tween value={totals.remaining} format={amount} />
          {ada && <Usd lovelace={totals.remaining} />}
        </Stat>
      </dl>

      <MilestoneBar milestones={datum.milestones} />
      {ada && <UsdNote />}

      <dl className="grid gap-3 rounded-card border border-hairline bg-card p-4 md:grid-cols-3 md:p-5">
        <Party label="Funder" credential={datum.funder} you={roles.has("funder")} />
        <Party label="Reviewer" credential={datum.reviewer} you={roles.has("reviewer")} />
        <div className="grid gap-1">
          <dt className="text-[13px] text-subtle">Recipient{roles.has("recipient") && <You />}</dt>
          <dd className="flex items-center gap-1 font-mono text-[13px]">
            {shortHash(recipient, 14, 8)}
            <CopyButton value={recipient} label="recipient address" />
          </dd>
        </div>
      </dl>
    </section>
  );
}

const You = () => <span className="ml-2 rounded-full bg-raised px-2 py-0.5 text-[12px] text-foreground">You</span>;

function Stat({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="grid content-start gap-1 bg-card p-4 md:p-5">
      <dt className="text-[13px] text-subtle">{label}</dt>
      <dd className="font-mono text-base">{children}</dd>
    </div>
  );
}

function Party({ label, credential, you }: { label: string; credential: GrantCredential; you: boolean }) {
  return (
    <div className="grid gap-1">
      <dt className="text-[13px] text-subtle">
        {label}
        {credential.type === "script" && <span className="ml-2 text-muted-foreground">script</span>}
        {you && <You />}
      </dt>
      <dd className="flex items-center gap-1 font-mono text-[13px]">
        {shortHash(credential.hash, 10, 8)}
        <CopyButton value={credential.hash} label={`${label.toLowerCase()} ${credential.type} hash`} />
      </dd>
    </div>
  );
}

const STATUS_TEXT: Record<Milestone["status"], string> = {
  Pending: "Pending",
  Approved: "Approved, ready to claim",
  Paid: "Paid to the recipient",
  Reclaimed: "Reclaimed by the funder",
};

function MilestoneRow({
  ix,
  milestone: m,
  last,
  asset,
  usd,
  action,
}: {
  ix: number;
  milestone: Milestone;
  last: boolean;
  asset: string;
  usd: bigint | null;
  action: (a: Action) => ReactNode;
}) {
  const now = Date.now();
  const next = milestoneAction(m, now);
  const late = m.status === "Pending" && now > m.deadline;
  const settled = m.status === "Paid" || m.status === "Reclaimed";
  return (
    <motion.li {...rowEntrance(ix)} className="grid grid-cols-[2rem_1fr] gap-x-3">
      <div className="flex flex-col items-center">
        <span
          className={cn(
            "flex size-8 items-center justify-center rounded-full border border-hairline bg-card",
            m.status === "Approved" ? "text-primary" : "text-subtle",
          )}
        >
          <Mountain size={16} strokeWidth={1.5} aria-hidden />
        </span>
        {!last && <span className="w-px flex-1 bg-hairline" aria-hidden />}
      </div>
      <div className={cn("flex flex-col gap-3 pb-6 sm:flex-row sm:items-start sm:justify-between", settled && "opacity-70")}>
        <div className="grid gap-1 pt-1">
          <p className="flex flex-wrap items-baseline gap-x-3">
            <span className="font-medium">Milestone {ix + 1}</span>
            <span className="font-mono text-sm">
              {asset}
              {usd !== null && <Usd lovelace={usd} className="ml-2 inline" />}
            </span>
          </p>
          <p className="text-sm text-muted-foreground">
            <time dateTime={new Date(m.deadline).toISOString()}>{formatDeadline(m.deadline)}</time>
            <span className="text-subtle"> · {relativeTime(m.deadline, now)}</span>
          </p>
          <p className={cn("text-[13px]", m.status === "Approved" ? "text-foreground" : "text-subtle")}>
            {late ? "Pending, past the deadline" : STATUS_TEXT[m.status]}
          </p>
        </div>
        {next && action(next)}
      </div>
    </motion.li>
  );
}

function DetailSkeleton() {
  return (
    <div aria-busy="true" aria-label="Loading grant" className="grid gap-6">
      <Skeleton className="h-4 w-24" />
      <Skeleton className="h-8 w-64" />
      <Skeleton className="h-24 w-full rounded-card" />
      <Skeleton className="h-1.5 w-full" />
      <Skeleton className="h-20 w-full rounded-card" />
      {[0, 1, 2].map((i) => (
        <div key={i} className="flex gap-3">
          <Skeleton className="size-8 rounded-full" />
          <div className="grid flex-1 gap-2">
            <Skeleton className="h-4 w-40" />
            <Skeleton className="h-4 w-56" />
          </div>
        </div>
      ))}
    </div>
  );
}
