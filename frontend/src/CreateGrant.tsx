import { type FormEvent, useState } from "react";
import { MAX_MILESTONES } from "termul-off-chain";

import { errorMessage, type Session, signAndSubmit } from "@/chain";
import { type CreateFormInput, type MilestoneRow, toCreateArgs } from "@/create-form";

const emptyRow: MilestoneRow = { amount: "", deadline: "" };

const initialForm: CreateFormInput = {
  recipient: "",
  reviewer: "",
  assetKind: "ada",
  policyId: "",
  assetName: "",
  milestones: [emptyRow],
};

export function CreateGrant({ session }: { session: Session }) {
  const [form, setForm] = useState(initialForm);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{ txHash: string; grantId: string } | { error: string } | null>(null);

  const set = (patch: Partial<CreateFormInput>) => setForm((f) => ({ ...f, ...patch }));
  const setRow = (ix: number, patch: Partial<MilestoneRow>) =>
    set({ milestones: form.milestones.map((r, i) => (i === ix ? { ...r, ...patch } : r)) });

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setResult(null);
    try {
      const { built, grantId } = await session.contract.create(
        ...toCreateArgs(form, session.address, session.networkId),
      );
      setResult({ txHash: await signAndSubmit(built), grantId });
    } catch (err) {
      setResult({ error: errorMessage(err) });
    } finally {
      setBusy(false);
    }
  }

  const ada = form.assetKind === "ada";
  return (
    <section id="create">
      <h2>Create grant</h2>
      <p>The connected wallet is the funder.</p>
      <form onSubmit={onSubmit}>
        <label>
          Recipient address
          <input required value={form.recipient} onChange={(e) => set({ recipient: e.target.value })} />
        </label>
        <label>
          Reviewer address (its payment credential approves)
          <input required value={form.reviewer} onChange={(e) => set({ reviewer: e.target.value })} />
        </label>
        <fieldset>
          <legend>Asset</legend>
          <label className="inline">
            <input type="radio" checked={ada} onChange={() => set({ assetKind: "ada" })} /> ADA
          </label>
          <label className="inline">
            <input type="radio" checked={!ada} onChange={() => set({ assetKind: "token" })} /> Native token
          </label>
          {!ada && (
            <>
              <label>
                Policy id (hex)
                <input required value={form.policyId} onChange={(e) => set({ policyId: e.target.value })} />
              </label>
              <label>
                Asset name (hex)
                <input value={form.assetName} onChange={(e) => set({ assetName: e.target.value })} />
              </label>
            </>
          )}
        </fieldset>
        <fieldset>
          <legend>
            Milestones (1 to {MAX_MILESTONES}, deadlines increasing, local time)
          </legend>
          {form.milestones.map((row, ix) => (
            <div key={ix} className="row">
              <span>#{ix}</span>
              <input
                required
                aria-label={`Milestone ${ix} amount`}
                placeholder={ada ? "Amount in ADA" : "Amount in token units"}
                value={row.amount}
                onChange={(e) => setRow(ix, { amount: e.target.value })}
              />
              <input
                required
                type="datetime-local"
                aria-label={`Milestone ${ix} deadline`}
                value={row.deadline}
                onChange={(e) => setRow(ix, { deadline: e.target.value })}
              />
              <button
                type="button"
                disabled={form.milestones.length === 1}
                onClick={() => set({ milestones: form.milestones.filter((_, i) => i !== ix) })}
              >
                Remove
              </button>
            </div>
          ))}
          <button
            type="button"
            disabled={form.milestones.length >= MAX_MILESTONES}
            onClick={() => set({ milestones: [...form.milestones, emptyRow] })}
          >
            Add milestone
          </button>
        </fieldset>
        <button type="submit" disabled={busy}>
          {busy ? "Waiting for the wallet…" : "Create grant"}
        </button>
      </form>
      {result && "txHash" in result && (
        <p>
          Submitted: <code>{result.txHash}</code> (grant <code>{result.grantId}</code>). Refresh the
          grants once it is on chain.
        </p>
      )}
      {result && "error" in result && <p className="error">{result.error}</p>}
    </section>
  );
}
