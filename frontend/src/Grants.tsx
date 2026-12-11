import type { BuiltTx } from "@meshsdk/core";
import { useCallback, useEffect, useState } from "react";
import type { Grant, TermulContract } from "termul-off-chain";

import { errorMessage, type Session, signAndSubmit } from "@/chain";
import {
  canApprove,
  canClaim,
  canClawback,
  canClose,
  formatAddress,
  formatAmount,
  formatAsset,
  formatCredential,
  formatDeadline,
} from "@/grant-view";

export function Grants({ session }: { session: Session }) {
  const [grants, setGrants] = useState<Grant[] | null>(null);
  const [error, setError] = useState("");

  const refresh = useCallback(async () => {
    setError("");
    try {
      setGrants(await session.contract.listGrants());
    } catch (e) {
      setError(errorMessage(e));
    }
  }, [session]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  return (
    <section id="grants">
      <h2>
        Grants <button onClick={refresh}>Refresh</button>
      </h2>
      {error && <p className="error">{error}</p>}
      {grants === null && !error && <p>Loading…</p>}
      {grants?.length === 0 && <p>No grants yet.</p>}
      {grants?.map((g) => (
        <GrantCard key={g.id} grant={g} contract={session.contract} networkId={session.networkId} />
      ))}
    </section>
  );
}

type CardProps = { grant: Grant; contract: TermulContract; networkId: number };

function GrantCard({ grant, contract, networkId }: CardProps) {
  const { datum, utxo } = grant;
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{ txHash: string } | { error: string } | null>(null);
  const now = Date.now();

  async function run(build: () => Promise<BuiltTx>) {
    setBusy(true);
    setResult(null);
    try {
      setResult({ txHash: await signAndSubmit(await build()) });
    } catch (e) {
      setResult({ error: errorMessage(e) });
    } finally {
      setBusy(false);
    }
  }

  return (
    <article className="grant">
      <h3>
        Grant <code>{grant.id}</code>
      </h3>
      <dl>
        <dt>Funder</dt>
        <dd><code>{formatCredential(datum.funder)}</code></dd>
        <dt>Reviewer</dt>
        <dd><code>{formatCredential(datum.reviewer)}</code></dd>
        <dt>Recipient</dt>
        <dd><code>{formatAddress(datum.recipient, networkId)}</code></dd>
        <dt>Asset</dt>
        <dd><code>{formatAsset(datum.asset)}</code></dd>
      </dl>
      <table>
        <thead>
          <tr>
            <th>#</th>
            <th>Amount</th>
            <th>Deadline</th>
            <th>Status</th>
            <th>Actions</th>
          </tr>
        </thead>
        <tbody>
          {datum.milestones.map((m, ix) => (
            <tr key={ix}>
              <td>{ix}</td>
              <td>{formatAmount(datum.asset, m.amount)}</td>
              <td>{formatDeadline(m.deadline)}</td>
              <td>{m.status}</td>
              <td>
                <button disabled={busy || !canApprove(m, now)} onClick={() => run(() => contract.approve(utxo, ix))}>
                  Approve
                </button>
                <button disabled={busy || !canClaim(m)} onClick={() => run(() => contract.claim(utxo, ix))}>
                  Claim
                </button>
                <button
                  disabled={busy || !canClawback(m, now)}
                  onClick={() => run(() => contract.clawback(utxo, ix))}
                >
                  Clawback
                </button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <p>
        <button disabled={busy || !canClose(datum)} onClick={() => run(() => contract.close(utxo))}>
          Close grant
        </button>
      </p>
      {busy && <p>Waiting for the wallet…</p>}
      {result && "txHash" in result && (
        <p>
          Submitted: <code>{result.txHash}</code>. Refresh once it is on chain.
        </p>
      )}
      {result && "error" in result && <p className="error">{result.error}</p>}
    </article>
  );
}
