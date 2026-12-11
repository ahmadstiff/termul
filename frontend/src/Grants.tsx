import { useCallback, useEffect, useState } from "react";
import type { Grant } from "termul-off-chain";

import { errorMessage, type Session } from "@/chain";
import { formatAddress, formatAmount, formatAsset, formatCredential, formatDeadline } from "@/grant-view";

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
    <section>
      <h2>
        Grants <button onClick={refresh}>Refresh</button>
      </h2>
      {error && <p className="error">{error}</p>}
      {grants === null && !error && <p>Loading…</p>}
      {grants?.length === 0 && <p>No grants yet.</p>}
      {grants?.map((g) => <GrantCard key={g.id} grant={g} networkId={session.networkId} />)}
    </section>
  );
}

function GrantCard({ grant, networkId }: { grant: Grant; networkId: number }) {
  const { datum } = grant;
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
          </tr>
        </thead>
        <tbody>
          {datum.milestones.map((m, ix) => (
            <tr key={ix}>
              <td>{ix}</td>
              <td>{formatAmount(datum.asset, m.amount)}</td>
              <td>{formatDeadline(m.deadline)}</td>
              <td>{m.status}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </article>
  );
}
