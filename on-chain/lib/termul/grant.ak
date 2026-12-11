//// Termul validation logic (spec/termul.md). Pure predicates, so tests in
//// lib/ can call them directly; validators/grant.ak is a thin wrapper.
////
//// CONTRACT: the signatures below are fixed. Tests (lib/termul/*.test.ak)
//// and the validator wrapper depend on them.

use aiken/cbor
use aiken/collection/dict
use aiken/collection/list
use aiken/crypto.{blake2b_256}
use aiken/interval.{Finite, Interval}
use cardano/address.{Credential, Script}
use cardano/assets.{AssetName, Assets, PolicyId}
use cardano/transaction.{InlineDatum, Output, OutputReference, Transaction}
use contracts_library/authorization.{is_authorized}
use protocol_settings
use termul/types.{
  Approve, Approved, Asset, Claim, Clawback, Close, Create, Finish, GrantDatum,
  Milestone, MilestoneStatus, MintRedeemer, Paid, Pending, Reclaimed,
  SpendRedeemer, max_milestones,
}

/// Asset name of the grant token created from `seed`:
/// blake2b_256(cbor.serialise(seed)).
pub fn grant_token_name(seed: OutputReference) -> AssetName {
  blake2b_256(cbor.serialise(seed))
}

/// Minting policy rules (spec: Minting rules). `own_policy` is the grant
/// script hash, which is also its spending payment credential.
pub fn validate_mint(
  settings_policy: PolicyId,
  settings_token_name: AssetName,
  redeemer: MintRedeemer,
  own_policy: PolicyId,
  tx: Transaction,
) -> Bool {
  // Exactly one asset name moves under this policy, whatever the redeemer.
  expect [Pair(name, qty)] = assets.tokens(tx.mint, own_policy) |> dict.to_pairs
  when redeemer is {
    Create { seed, out_ix } -> {
      expect Some(_) = transaction.find_input(tx.inputs, seed)
      expect Some(out) = list.at(tx.outputs, out_ix)
      expect InlineDatum(raw) = out.datum
      expect datum: GrantDatum = raw
      let total = funded_sum(
        datum.milestones,
        upper_bound(tx.validity_range),
        0,
        0,
      )
      and {
        // No new grants while paused (invariant 7).
        !protocol_settings.read(tx, settings_policy, settings_token_name).pause_protocol,
        qty == 1,
        name == grant_token_name(seed),
        // A grant funded in its own token could never pay out.
        datum.asset.policy_id != own_policy,
        out.address.payment_credential == Script(own_policy),
        assets.quantity_of(out.value, own_policy, name) == 1,
        holding(out.value, datum.asset) >= total,
      }
    }
    // Finish (spend) checks the rest.
    Close -> qty == -1
  }
}

/// Spending rules (spec: Spending rules). `own_ref` is the spent grant input.
pub fn validate_spend(
  settings_policy: PolicyId,
  settings_token_name: AssetName,
  datum: GrantDatum,
  redeemer: SpendRedeemer,
  own_ref: OutputReference,
  tx: Transaction,
) -> Bool {
  expect Some(own_input) = transaction.find_input(tx.inputs, own_ref)
  let own = own_input.output
  // 1. Own input carries exactly one grant token of own policy.
  expect Script(own_policy) = own.address.payment_credential
  expect [Pair(token_name, 1)] = assets.tokens(own.value, own_policy)
    |> dict.to_pairs
  // 2. Protocol is not paused.
  expect
    !protocol_settings.read(tx, settings_policy, settings_token_name).pause_protocol
  when redeemer is {
    Approve { ix, out_ix } -> {
      let (m_deadline, _, cont) = step(
        datum,
        ix,
        Pending,
        Approved,
        own,
        own_policy,
        token_name,
        out_ix,
        tx,
      )
      and {
        authorized(datum.reviewer, tx),
        upper_bound(tx.validity_range) <= m_deadline,
        cont.value == own.value,
      }
    }
    Claim { ix, out_ix, pay_ix } -> {
      let (_, m_amount, cont) = step(
        datum,
        ix,
        Approved,
        Paid,
        own,
        own_policy,
        token_name,
        out_ix,
        tx,
      )
      expect Some(pay) = list.at(tx.outputs, pay_ix)
      let tag: Data = own_ref
      and {
        pay.address == datum.recipient,
        holding(pay.value, datum.asset) >= m_amount,
        pay.datum == InlineDatum(tag),
        value_minus(own.value, cont.value, datum.asset, m_amount),
      }
    }
    Clawback { ix, out_ix } -> {
      let (m_deadline, m_amount, cont) = step(
        datum,
        ix,
        Pending,
        Reclaimed,
        own,
        own_policy,
        token_name,
        out_ix,
        tx,
      )
      and {
        authorized(datum.funder, tx),
        lower_bound(tx.validity_range) > m_deadline,
        value_minus(own.value, cont.value, datum.asset, m_amount),
      }
    }
    Finish -> and {
        list.all(
          datum.milestones,
          fn(m) { m.status == Paid || m.status == Reclaimed },
        ),
        authorized(datum.funder, tx),
        assets.quantity_of(tx.mint, own_policy, token_name) == -1,
      }
  }
}

// ---------------------------------------------------------------- helpers ---

/// Rules 3-5 plus the status transition `from -> to` of milestone `ix`.
/// Returns the milestone's deadline and amount and the continuing output.
fn step(
  datum: GrantDatum,
  ix: Int,
  from: MilestoneStatus,
  to: MilestoneStatus,
  own: Output,
  own_policy: PolicyId,
  token_name: AssetName,
  out_ix: Int,
  tx: Transaction,
) -> (Int, Int, Output) {
  expect Some(cont) = list.at(tx.outputs, out_ix)
  let (deadline, amount, milestones) = set_status(
    datum.milestones,
    ix,
    from,
    to,
  )
  let expected: Data = GrantDatum { ..datum, milestones }
  expect cont.address == own.address
  expect assets.quantity_of(cont.value, own_policy, token_name) == 1
  expect cont.datum == InlineDatum(expected)
  (deadline, amount, cont)
}

/// Replace the status of milestone `ix`, which must currently be `from`.
/// A negative or out-of-range `ix` runs off the list and fails.
fn set_status(
  ms: List<Milestone>,
  ix: Int,
  from: MilestoneStatus,
  to: MilestoneStatus,
) -> (Int, Int, List<Milestone>) {
  expect [m, ..rest] = ms
  if ix == 0 {
    expect m.status == from
    (m.deadline, m.amount, [Milestone { ..m, status: to }, ..rest])
  } else {
    let (d, a, rest) = set_status(rest, ix - 1, from, to)
    (d, a, [m, ..rest])
  }
}

/// Well-formed milestones at Create; returns the sum of amounts. 1..max
/// entries, amounts > 0, all Pending, deadlines strictly increasing and the
/// first one later than `prev` (the validity upper bound).
fn funded_sum(ms: List<Milestone>, prev: Int, count: Int, sum: Int) -> Int {
  when ms is {
    [] -> {
      expect count > 0
      sum
    }
    [m, ..rest] -> {
      expect and {
          count < max_milestones,
          m.amount > 0,
          m.status == Pending,
          m.deadline > prev,
        }
      funded_sum(rest, m.deadline, count + 1, sum + m.amount)
    }
  }
}

/// Continuing value is the input value minus `amount` of `asset`: every other
/// asset unchanged; lovelace may drop by at most `amount` when `asset` is
/// lovelace, otherwise lovelace is unchanged.
fn value_minus(input: Assets, cont: Assets, asset: Asset, amount: Int) -> Bool {
  let expected: Data = assets.add(
    input,
    asset.policy_id,
    asset.asset_name,
    -amount,
  )
  if asset.policy_id == assets.ada_policy_id {
    assets.match(cont, expected, >=)
  } else {
    assets.match(cont, expected, ==)
  }
}

fn holding(value: Assets, asset: Asset) -> Int {
  assets.quantity_of(value, asset.policy_id, asset.asset_name)
}

fn authorized(who: Credential, tx: Transaction) -> Bool {
  is_authorized(who, tx.extra_signatories, tx.withdrawals)
}

fn upper_bound(range: Interval) -> Int {
  expect Finite(t) = range.upper_bound.bound_type
  t
}

fn lower_bound(range: Interval) -> Int {
  expect Finite(t) = range.lower_bound.bound_type
  t
}
