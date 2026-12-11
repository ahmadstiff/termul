import { Plus, RotateCw } from "lucide-react";
import { motion } from "motion/react";
import { useState } from "react";
import type { Grant } from "termul-off-chain";

import { readContract, type Session } from "@/chain";
import { MilestoneBar, Notice, rowEntrance, Segmented, Usd } from "@/app/parts";
import { routes } from "@/app/route";
import { useLoad } from "@/app/use-load";
import {
  ACTION_LABEL,
  filterGrants,
  formatAmount,
  formatDeadline,
  type GrantFilter,
  grantTotals,
  isLovelace,
  nextAction,
  nextDeadline,
  relativeTime,
  rolesOf,
  shortHash,
} from "@/grant-view";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { AdaMark } from "@/components/AdaMark";
import { cn } from "@/lib/utils";

const FILTERS: { value: GrantFilter; label: string }[] = [
  { value: "all", label: "All" },
  { value: "funder", label: "Funding" },
  { value: "reviewer", label: "Reviewing" },
  { value: "recipient", label: "Receiving" },
];

// Desktop columns: id, asset, total, milestones, next deadline, your action.
const COLUMNS = "md:grid md:grid-cols-[9rem_5rem_9rem_minmax(8rem,1fr)_8rem_10rem] md:items-center md:gap-6";

export function GrantsList({ session }: { session: Session | null }) {
  const { data, error, loading, reload } = useLoad(
    () => (session?.contract ?? readContract()).listGrants(),
    [session],
  );
  const [filter, setFilter] = useState<GrantFilter>("all");
  const grants = data && filterGrants(data, session ? filter : "all", session?.keyHash ?? null);

  return (
    <section aria-labelledby="grants-title">
      <div className="flex flex-wrap items-center gap-3">
        <h1 id="grants-title" className="text-2xl font-medium">
          Grants
        </h1>
        {data && <span className="font-mono text-sm text-subtle">{data.length}</span>}
        <div className="ml-auto flex items-center gap-2">
          <Button variant="ghost" size="icon-lg" aria-label="Refresh" onClick={reload} disabled={loading}>
            <RotateCw strokeWidth={1.5} className={cn(loading && "motion-safe:animate-spin")} />
          </Button>
          <Button asChild size="lg" className="rounded-control px-3.5">
            <a href={routes.create}>
              <Plus strokeWidth={1.5} />
              Create grant
            </a>
          </Button>
        </div>
      </div>

      {session && (
        <div className="mt-6">
          <Segmented label="Show grants" value={filter} options={FILTERS} onChange={setFilter} />
        </div>
      )}

      <div className="mt-6">
        {error && !data ? (
          <Notice title="Could not load grants">
            <p className="max-w-prose break-words">{error}</p>
            <Button variant="secondary" size="lg" className="rounded-control" onClick={reload}>
              Retry
            </Button>
          </Notice>
        ) : !grants ? (
          <RowsSkeleton />
        ) : grants.length === 0 ? (
          <Empty filtered={data!.length > 0} />
        ) : (
          <GrantRows grants={grants} keyHash={session?.keyHash ?? null} connected={session !== null} />
        )}
        {error && data && (
          <p className="mt-3 text-[13px] text-destructive" role="status">
            Refresh failed: {error}
          </p>
        )}
      </div>
    </section>
  );
}

function Empty({ filtered }: { filtered: boolean }) {
  if (filtered) return <Notice title="No grants match this filter" />;
  return (
    <Notice title="No grants yet">
      <p className="max-w-prose">
        A funder locks a grant once, split into milestones with amounts and deadlines. The reviewer approves each
        milestone and the recipient claims it.
      </p>
      <Button asChild variant="secondary" size="lg" className="rounded-control px-3.5">
        <a href={routes.create}>Create grant</a>
      </Button>
    </Notice>
  );
}

function ColumnHeads({ connected }: { connected: boolean }) {
  return (
    <div className={cn("hidden px-4 pb-2 text-[13px] text-subtle", COLUMNS)} aria-hidden>
      <span>Grant</span>
      <span>Asset</span>
      <span className="text-right">Total</span>
      <span>Milestones</span>
      <span>Next deadline</span>
      <span>{connected && "Your action"}</span>
    </div>
  );
}

function GrantRows({ grants, keyHash, connected }: { grants: Grant[]; keyHash: string | null; connected: boolean }) {
  const now = Date.now();
  return (
    <>
      <ColumnHeads connected={connected} />
      <ul className="grid gap-1">
        {grants.map((g, i) => {
          const { datum } = g;
          const deadline = nextDeadline(datum);
          const next = connected ? nextAction(datum, rolesOf(datum, keyHash), now) : null;
          return (
            <motion.li key={g.id} {...rowEntrance(i)}>
              <a
                href={routes.grant(g.id)}
                className={cn(
                  "grid grid-cols-2 gap-x-4 gap-y-3 rounded-card border border-hairline bg-card px-4 py-4 outline-none transition-colors duration-150 hover:bg-raised focus-visible:ring-2 focus-visible:ring-ring md:rounded-control md:border-transparent md:bg-transparent md:py-3",
                  COLUMNS,
                )}
              >
                <span className="font-mono text-[13px]">{shortHash(g.id)}</span>
                <span className="text-right text-sm text-muted-foreground md:text-left">
                  {isLovelace(datum.asset) ? (
                    <span className="inline-flex items-center gap-2">
                      <AdaMark />
                      ADA
                    </span>
                  ) : (
                    shortHash(datum.asset.policyId, 6, 4)
                  )}
                </span>
                <span className="font-mono text-sm md:text-right">
                  {formatAmount(datum.asset, grantTotals(datum).total)}
                  {isLovelace(datum.asset) && <Usd lovelace={grantTotals(datum).total} />}
                </span>
                <MilestoneBar milestones={datum.milestones} className="order-last col-span-2 md:order-none md:col-span-1" />
                <span className="text-right text-sm text-muted-foreground md:text-left">
                  {deadline === null ? (
                    "None open"
                  ) : (
                    <time dateTime={new Date(deadline).toISOString()} title={formatDeadline(deadline)}>
                      {relativeTime(deadline, now)}
                    </time>
                  )}
                </span>
                <span className={cn("col-span-2 text-sm md:col-span-1", !next && "hidden md:block")}>
                  {next && (
                    <span className="inline-flex items-center gap-2">
                      <span className="size-1.5 rounded-full bg-primary" aria-hidden />
                      {ACTION_LABEL[next.action]}
                      {next.ix !== null && <span className="text-muted-foreground">milestone {next.ix + 1}</span>}
                    </span>
                  )}
                </span>
              </a>
            </motion.li>
          );
        })}
      </ul>
    </>
  );
}

function RowsSkeleton() {
  return (
    <div aria-busy="true" aria-label="Loading grants">
      <ColumnHeads connected={false} />
      <ul className="grid gap-1">
        {[0, 1, 2, 3].map((i) => (
          <li
            key={i}
            className={cn("grid grid-cols-2 gap-x-4 gap-y-3 rounded-card border border-hairline bg-card px-4 py-4 md:border-transparent md:bg-transparent md:py-3", COLUMNS)}
          >
            <Skeleton className="h-4 w-28" />
            <Skeleton className="ml-auto h-4 w-10 md:ml-0" />
            <Skeleton className="h-4 w-20 md:ml-auto" />
            <Skeleton className="order-last col-span-2 h-1.5 md:order-none md:col-span-1" />
            <Skeleton className="ml-auto h-4 w-16 md:ml-0" />
            <Skeleton className="col-span-2 h-4 w-24 md:col-span-1" />
          </li>
        ))}
      </ul>
    </div>
  );
}
