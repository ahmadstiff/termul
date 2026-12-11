import { Plus, X } from "lucide-react";
import { type FormEvent, type ReactNode, useState } from "react";
import { MAX_MILESTONES } from "termul-off-chain";

import { errorMessage, NETWORK_ID, type Session } from "@/chain";
import { Segmented, Tween, Usd } from "@/app/parts";
import { go, routes } from "@/app/route";
import { useTx } from "@/app/tx";
import {
  type CreateFormInput,
  formSummary,
  type MilestoneRow,
  toCreateArgs,
  validateForm,
} from "@/create-form";
import { formatAda, formatDeadline, relativeTime } from "@/grant-view";
import { AdaMark } from "@/components/AdaMark";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { cn } from "@/lib/utils";

const emptyRow: MilestoneRow = { amount: "", deadline: "" };

const initialForm: CreateFormInput = {
  recipient: "",
  reviewer: "",
  assetKind: "ada",
  policyId: "",
  assetName: "",
  milestones: [emptyRow],
};

type Props = { session: Session | null; onConnect: () => void };

export function CreateGrant({ session, onConnect }: Props) {
  const [form, setForm] = useState(initialForm);
  const [touched, setTouched] = useState<Set<string>>(new Set());
  const [submitted, setSubmitted] = useState(false);
  const [formError, setFormError] = useState("");
  const tx = useTx();

  const now = Date.now();
  const errors = validateForm(form, NETWORK_ID, now);
  const errorFor = (field: string) => (submitted || touched.has(field) ? errors[field] : undefined);
  const blur = (field: string) => () => setTouched((t) => new Set(t).add(field));

  const set = (patch: Partial<CreateFormInput>) => setForm((f) => ({ ...f, ...patch }));
  const setRow = (ix: number, patch: Partial<MilestoneRow>) =>
    setForm((f) => ({ ...f, milestones: f.milestones.map((r, i) => (i === ix ? { ...r, ...patch } : r)) }));

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setSubmitted(true);
    setFormError("");
    if (Object.keys(errors).length > 0) return;
    if (session === null) return onConnect();
    let args;
    try {
      args = toCreateArgs(form, session.address, NETWORK_ID);
    } catch (err) {
      return setFormError(errorMessage(err));
    }
    let grantId = "";
    const ok = await tx.run(
      "Create grant",
      async () => {
        const created = await session.contract.create(...args);
        grantId = created.grantId;
        return created.built;
      },
      async () => (await session.contract.findGrant(grantId)) !== undefined,
    );
    if (ok) go(routes.grant(grantId));
  }

  const ada = form.assetKind === "ada";
  return (
    <section aria-labelledby="create-title">
      <a
        href={routes.list}
        className="rounded-sm text-sm text-muted-foreground outline-none transition-colors duration-150 hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
      >
        All grants
      </a>
      <h1 id="create-title" className="mt-4 text-2xl font-medium">
        Create grant
      </h1>
      <p className="mt-2 max-w-prose text-muted-foreground">
        Your wallet is the funder. Amounts, deadlines, recipient and reviewer are fixed once the grant is created.
      </p>

      <div className="mt-8 grid items-start gap-8 md:grid-cols-[minmax(0,1fr)_20rem] lg:grid-cols-[minmax(0,1fr)_22rem]">
        <form id="create-grant" noValidate onSubmit={onSubmit} className="grid gap-8">
          <fieldset className="grid gap-5">
            <legend className="mb-4 text-lg font-medium">Parties</legend>
            <Field id="recipient" label="Recipient address" hint="Receives each approved milestone" error={errorFor("recipient")}>
              <Input
                id="recipient"
                className="font-mono text-[13px]"
                placeholder="addr_test1..."
                autoComplete="off"
                spellCheck={false}
                value={form.recipient}
                onChange={(e) => set({ recipient: e.target.value })}
                onBlur={blur("recipient")}
                {...invalid("recipient", errorFor("recipient"))}
              />
            </Field>
            <Field
              id="reviewer"
              label="Reviewer address"
              hint="Its payment credential approves milestones before their deadlines"
              error={errorFor("reviewer")}
            >
              <Input
                id="reviewer"
                className="font-mono text-[13px]"
                placeholder="addr_test1..."
                autoComplete="off"
                spellCheck={false}
                value={form.reviewer}
                onChange={(e) => set({ reviewer: e.target.value })}
                onBlur={blur("reviewer")}
                {...invalid("reviewer", errorFor("reviewer"))}
              />
            </Field>
          </fieldset>

          <fieldset className="grid gap-5">
            <legend className="mb-4 text-lg font-medium">Asset</legend>
            <Segmented
              label="Asset"
              value={form.assetKind}
              options={[
                {
                  value: "ada",
                  label: (
                    <>
                      <AdaMark />
                      ADA
                    </>
                  ),
                },
                { value: "token", label: "Native token" },
              ]}
              onChange={(assetKind) => set({ assetKind })}
            />
            {!ada && (
              <div className="grid gap-5 sm:grid-cols-2">
                <Field id="policyId" label="Policy id" hint="56 hex characters" error={errorFor("policyId")}>
                  <Input
                    id="policyId"
                    className="font-mono text-[13px]"
                    autoComplete="off"
                    spellCheck={false}
                    value={form.policyId}
                    onChange={(e) => set({ policyId: e.target.value })}
                    onBlur={blur("policyId")}
                    {...invalid("policyId", errorFor("policyId"))}
                  />
                </Field>
                <Field id="assetName" label="Asset name" hint="Hex, may be empty" error={errorFor("assetName")}>
                  <Input
                    id="assetName"
                    className="font-mono text-[13px]"
                    autoComplete="off"
                    spellCheck={false}
                    value={form.assetName}
                    onChange={(e) => set({ assetName: e.target.value })}
                    onBlur={blur("assetName")}
                    {...invalid("assetName", errorFor("assetName"))}
                  />
                </Field>
              </div>
            )}
          </fieldset>

          <fieldset className="grid gap-4">
            <legend className="mb-1 text-lg font-medium">Milestones</legend>
            <p className="text-sm text-muted-foreground">
              Up to {MAX_MILESTONES}, deadlines increasing, in your local time. A milestone not approved by its
              deadline goes back to you.
            </p>
            <ol className="grid gap-3">
              {form.milestones.map((row, ix) => (
                <li key={ix} className="grid gap-4 rounded-card border border-hairline bg-card p-4">
                  <div className="flex items-center justify-between">
                    <span className="text-sm font-medium">Milestone {ix + 1}</span>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon-sm"
                      aria-label={`Remove milestone ${ix + 1}`}
                      disabled={form.milestones.length === 1}
                      onClick={() => set({ milestones: form.milestones.filter((_, i) => i !== ix) })}
                    >
                      <X strokeWidth={1.5} />
                    </Button>
                  </div>
                  <div className="grid gap-4 sm:grid-cols-2">
                    <Field id={`m${ix}.amount`} label={ada ? "Amount in ADA" : "Amount in token units"} error={errorFor(`m${ix}.amount`)}>
                      <Input
                        id={`m${ix}.amount`}
                        className="font-mono"
                        inputMode="decimal"
                        autoComplete="off"
                        value={row.amount}
                        onChange={(e) => setRow(ix, { amount: e.target.value })}
                        onBlur={blur(`m${ix}.amount`)}
                        {...invalid(`m${ix}.amount`, errorFor(`m${ix}.amount`))}
                      />
                    </Field>
                    <Field id={`m${ix}.deadline`} label="Deadline" error={errorFor(`m${ix}.deadline`)}>
                      <Input
                        id={`m${ix}.deadline`}
                        type="datetime-local"
                        className="font-mono"
                        value={row.deadline}
                        onChange={(e) => setRow(ix, { deadline: e.target.value })}
                        onBlur={blur(`m${ix}.deadline`)}
                        {...invalid(`m${ix}.deadline`, errorFor(`m${ix}.deadline`))}
                      />
                    </Field>
                  </div>
                </li>
              ))}
            </ol>
            <Button
              type="button"
              variant="secondary"
              size="lg"
              className="justify-self-start rounded-control"
              disabled={form.milestones.length >= MAX_MILESTONES}
              onClick={() => set({ milestones: [...form.milestones, emptyRow] })}
            >
              <Plus strokeWidth={1.5} />
              Add milestone
            </Button>
          </fieldset>
        </form>

        <FormSummary
          form={form}
          now={now}
          session={session}
          busy={tx.busy}
          formError={formError}
          hasErrors={submitted && Object.keys(errors).length > 0}
        />
      </div>
    </section>
  );
}

const invalid = (id: string, error: string | undefined) =>
  error ? { "aria-invalid": true, "aria-describedby": `${id}-msg` } : { "aria-describedby": `${id}-msg` };

function Field({
  id,
  label,
  hint,
  error,
  children,
}: {
  id: string;
  label: string;
  hint?: string;
  error?: string;
  children: ReactNode;
}) {
  return (
    <div className="grid gap-2">
      <Label htmlFor={id} className="text-sm font-medium">
        {label}
      </Label>
      {children}
      <p id={`${id}-msg`} className={cn("text-[13px] empty:hidden", error ? "text-destructive" : "text-subtle")}>
        {error ?? hint}
      </p>
    </div>
  );
}

function FormSummary({
  form,
  now,
  session,
  busy,
  formError,
  hasErrors,
}: {
  form: CreateFormInput;
  now: number;
  session: Session | null;
  busy: boolean;
  formError: string;
  hasErrors: boolean;
}) {
  const { total, count, lastDeadline } = formSummary(form);
  const ada = form.assetKind === "ada";
  const amount = (v: bigint) => (ada ? `${formatAda(v)} ADA` : `${v} units`);
  return (
    <aside aria-label="Summary" className="grid gap-5 rounded-panel border border-hairline bg-card p-5 md:sticky md:top-20">
      <div className="grid gap-1">
        <span className="text-[13px] text-subtle">Total</span>
        <span className="font-mono text-2xl">
          <Tween value={total} format={amount} />
        </span>
        {ada && <Usd lovelace={total} />}
      </div>
      <dl className="grid gap-3 text-sm">
        <div className="flex justify-between gap-4">
          <dt className="text-muted-foreground">Milestones</dt>
          <dd className="font-mono">
            {count} of {MAX_MILESTONES}
          </dd>
        </div>
        <div className="flex justify-between gap-4">
          <dt className="text-muted-foreground">Last deadline</dt>
          <dd className="text-right">
            {lastDeadline === null ? (
              <span className="text-subtle">Not set</span>
            ) : (
              <>
                {formatDeadline(lastDeadline)}
                <span className="block text-[13px] text-subtle">{relativeTime(lastDeadline, now)}</span>
              </>
            )}
          </dd>
        </div>
      </dl>
      <p className="border-t border-hairline pt-4 text-[13px] text-muted-foreground">
        You lock {amount(total)}
        {ada
          ? " plus the minimum ADA the grant UTxO needs, which comes back to you at close."
          : " plus the minimum ADA the grant UTxO needs."}{" "}
        The network fee is paid on top.
      </p>
      <div aria-live="polite" className="empty:hidden">
        {formError && <p className="text-[13px] break-words text-destructive">{formError}</p>}
        {hasErrors && !formError && <p className="text-[13px] text-destructive">Fix the highlighted fields</p>}
      </div>
      <Button type="submit" form="create-grant" size="lg" className="h-10 rounded-control" disabled={busy}>
        {session === null ? "Connect wallet to create" : "Create grant"}
      </Button>
    </aside>
  );
}
