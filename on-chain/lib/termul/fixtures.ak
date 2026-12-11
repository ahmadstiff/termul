//// Test fixtures for Termul (spec/termul.md): one valid baseline transaction
//// per action, plus the small helpers the attack tests use to mutate them.
//// Every baseline carries the Settings UTxO (pause_protocol = False) as a
//// reference input, built with helpers.mock_settings_input.

use aiken/cbor
use aiken/collection/list
use aiken/crypto.{blake2b_256}
use aiken/interval.{Interval}
use cardano/address.{Address, VerificationKey}
use cardano/assets.{AssetName, Assets, add, from_asset, from_lovelace}
use cardano/transaction.{
  InlineDatum, Input, NoDatum, Output, OutputReference, Transaction, placeholder,
}
use helpers.{
  mock_settings_input, test_settings_policy, test_settings_token_name,
}
use termul/grant as logic
use termul/types.{
  Approved, Asset, GrantDatum, Milestone, MilestoneStatus, MintRedeemer, Paid,
  Pending, Reclaimed, SpendRedeemer,
}

// ---------------------------------------------------------------- identities

/// Hash of the `grant` script: its minting policy id and payment credential.
pub const grant_hash =
  #"aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa"

pub const funder_pkh =
  #"f0f0f0f0f0f0f0f0f0f0f0f0f0f0f0f0f0f0f0f0f0f0f0f0f0f0f0f0"

pub const reviewer_pkh =
  #"e0e0e0e0e0e0e0e0e0e0e0e0e0e0e0e0e0e0e0e0e0e0e0e0e0e0e0e0"

pub const recipient_pkh =
  #"d0d0d0d0d0d0d0d0d0d0d0d0d0d0d0d0d0d0d0d0d0d0d0d0d0d0d0d0"

/// Staking key of the grant address (the funder's choice at Create).
pub const stake_pkh =
  #"c0c0c0c0c0c0c0c0c0c0c0c0c0c0c0c0c0c0c0c0c0c0c0c0c0c0c0c0"

pub const attacker_pkh =
  #"bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb"

pub const stable_policy =
  #"55555555555555555555555555555555555555555555555555555555"

pub const lovelace = Asset { policy_id: "", asset_name: "" }

pub const stablecoin = Asset { policy_id: stable_policy, asset_name: "USDM" }

pub const min_ada = 2_000_000

/// Milestone deadlines (POSIX ms) of the baseline grant.
pub const d1 = 10_000

pub const d2 = 20_000

pub const d3 = 30_000

pub fn seed() -> OutputReference {
  OutputReference {
    transaction_id: #"5e5e5e5e5e5e5e5e5e5e5e5e5e5e5e5e5e5e5e5e5e5e5e5e5e5e5e5e5e5e5e5e",
    output_index: 0,
  }
}

/// The grant UTxO being spent in the spend baselines.
pub fn grant_ref() -> OutputReference {
  OutputReference {
    transaction_id: #"9a9a9a9a9a9a9a9a9a9a9a9a9a9a9a9a9a9a9a9a9a9a9a9a9a9a9a9a9a9a9a9a",
    output_index: 0,
  }
}

/// Spec: asset name = blake2b_256(cbor(seed)). Computed here, not through
/// logic.grant_token_name, so fixtures do not depend on the code under test.
pub fn token_of(seed: OutputReference) -> AssetName {
  blake2b_256(cbor.serialise(seed))
}

pub fn grant_token() -> AssetName {
  token_of(seed())
}

pub fn grant_address() -> Address {
  address.from_script(grant_hash) |> address.with_delegation_key(stake_pkh)
}

pub fn wallet(pkh: ByteArray) -> Address {
  address.from_verification_key(pkh)
}

// -------------------------------------------------------------------- datums

pub fn milestones_of(amounts: List<Int>) -> List<Milestone> {
  list.indexed_map(
    amounts,
    fn(i, amount) {
      Milestone { amount, deadline: d1 * ( i + 1 ), status: Pending }
    },
  )
}

/// A fresh grant: three Pending milestones (10, 20, 30 units of `asset`,
/// deadlines d1 < d2 < d3), key funder, key reviewer.
pub fn base(asset: Asset) -> GrantDatum {
  GrantDatum {
    funder: VerificationKey(funder_pkh),
    reviewer: VerificationKey(reviewer_pkh),
    recipient: wallet(recipient_pkh),
    asset,
    milestones: milestones_of([10_000_000, 20_000_000, 30_000_000]),
  }
}

pub fn with_milestones(d: GrantDatum, milestones: List<Milestone>) -> GrantDatum {
  GrantDatum { ..d, milestones }
}

pub fn set_status(d: GrantDatum, ix: Int, status: MilestoneStatus) -> GrantDatum {
  with_milestones(
    d,
    list.indexed_map(
      d.milestones,
      fn(i, m) {
        if i == ix {
          Milestone { ..m, status }
        } else {
          m
        }
      },
    ),
  )
}

/// Milestone 0 approved, ready to claim.
pub fn approved0(asset: Asset) -> GrantDatum {
  set_status(base(asset), 0, Approved)
}

/// Every milestone final, ready to close.
pub fn finished(asset: Asset) -> GrantDatum {
  base(asset)
    |> set_status(0, Paid)
    |> set_status(1, Reclaimed)
    |> set_status(2, Paid)
}

pub fn amount_at(d: GrantDatum, ix: Int) -> Int {
  expect Some(m) = list.at(d.milestones, ix)
  m.amount
}

pub fn deadline_at(d: GrantDatum, ix: Int) -> Int {
  expect Some(m) = list.at(d.milestones, ix)
  m.deadline
}

/// Sum of amounts still owed (Pending or Approved): the solvency floor.
pub fn locked(d: GrantDatum) -> Int {
  list.foldl(
    d.milestones,
    0,
    fn(m, acc) {
      when m.status is {
        Pending | Approved -> acc + m.amount
        _ -> acc
      }
    },
  )
}

// -------------------------------------------------------------------- values

pub fn add_asset(v: Assets, asset: Asset, q: Int) -> Assets {
  add(v, asset.policy_id, asset.asset_name, q)
}

/// Assets of a genuine grant UTxO: min-ADA + grant token + what is still owed.
pub fn grant_value(d: GrantDatum) -> Assets {
  from_lovelace(min_ada)
    |> add(grant_hash, grant_token(), 1)
    |> add_asset(d.asset, locked(d))
}

pub fn grant_output(d: GrantDatum) -> Output {
  Output {
    address: grant_address(),
    value: grant_value(d),
    datum: InlineDatum(d),
    reference_script: None,
  }
}

pub fn grant_input(d: GrantDatum) -> Input {
  Input { output_reference: grant_ref(), output: grant_output(d) }
}

pub fn wallet_output(pkh: ByteArray, value: Assets) -> Output {
  Output { address: wallet(pkh), value, datum: NoDatum, reference_script: None }
}

// ---------------------------------------------------------------- baselines

fn base_tx() -> Transaction {
  Transaction { ..placeholder, reference_inputs: [mock_settings_input(False)] }
}

/// Create `d` (all Pending) from the funder's seed UTxO.
/// Redeemer: Create { seed: seed(), out_ix: 0 }.
pub fn create(d: GrantDatum) -> Transaction {
  Transaction {
    ..base_tx(),
    inputs: [
      Input {
        output_reference: seed(),
        output: wallet_output(
          funder_pkh,
          from_lovelace(100_000_000_000) |> add_asset(d.asset, locked(d)),
        ),
      },
    ],
    mint: from_asset(grant_hash, grant_token(), 1),
    outputs: [grant_output(d)],
    validity_range: interval.between(1_000, 5_000),
  }
}

/// Approve milestone `ix` of `d`, signed by the reviewer, before d1.
/// Redeemer: Approve { ix, out_ix: 0 }.
pub fn approve(d: GrantDatum, ix: Int) -> Transaction {
  Transaction {
    ..base_tx(),
    inputs: [grant_input(d)],
    outputs: [grant_output(set_status(d, ix, Approved))],
    extra_signatories: [reviewer_pkh],
    validity_range: interval.between(1_000, 5_000),
  }
}

/// Claim approved milestone `ix` of `d`, no signer.
/// Redeemer: Claim { ix, out_ix: 0, pay_ix: 1 }.
pub fn claim(d: GrantDatum, ix: Int) -> Transaction {
  let amount = amount_at(d, ix)
  Transaction {
    ..base_tx(),
    inputs: [grant_input(d)],
    outputs: [
      Output {
        ..grant_output(set_status(d, ix, Paid)),
        value: grant_value(d) |> add_asset(d.asset, -amount),
      },
      Output {
        address: d.recipient,
        value: from_lovelace(min_ada) |> add_asset(d.asset, amount),
        datum: InlineDatum(grant_ref()),
        reference_script: None,
      },
    ],
  }
}

/// Claw back pending milestone `ix` of `d`, signed by the funder, after its
/// deadline. Redeemer: Clawback { ix, out_ix: 0 }.
pub fn clawback(d: GrantDatum, ix: Int) -> Transaction {
  let amount = amount_at(d, ix)
  let deadline = deadline_at(d, ix)
  Transaction {
    ..base_tx(),
    inputs: [grant_input(d)],
    outputs: [
      Output {
        ..grant_output(set_status(d, ix, Reclaimed)),
        value: grant_value(d) |> add_asset(d.asset, -amount),
      },
      wallet_output(funder_pkh, from_lovelace(0) |> add_asset(d.asset, amount)),
    ],
    extra_signatories: [funder_pkh],
    validity_range: interval.between(deadline + 1, deadline + 5_000),
  }
}

/// Close `d` (all final): Finish on the spend, Close on the mint, funder
/// signs, min-ADA back to the funder.
pub fn close(d: GrantDatum) -> Transaction {
  Transaction {
    ..base_tx(),
    inputs: [grant_input(d)],
    mint: from_asset(grant_hash, grant_token(), -1),
    outputs: [
      wallet_output(
        funder_pkh,
        grant_value(d) |> add(grant_hash, grant_token(), -1),
      ),
    ],
    extra_signatories: [funder_pkh],
  }
}

// ------------------------------------------------------------------ mutators

pub fn map_output(
  tx: Transaction,
  ix: Int,
  f: fn(Output) -> Output,
) -> Transaction {
  Transaction {
    ..tx,
    outputs: list.indexed_map(
      tx.outputs,
      fn(i, o) {
        if i == ix {
          f(o)
        } else {
          o
        }
      },
    ),
  }
}

pub fn with_validity(tx: Transaction, validity_range: Interval) -> Transaction {
  Transaction { ..tx, validity_range }
}

pub fn with_signers(tx: Transaction, signers: List<ByteArray>) -> Transaction {
  Transaction { ..tx, extra_signatories: signers }
}

pub fn paused(tx: Transaction) -> Transaction {
  Transaction { ..tx, reference_inputs: [mock_settings_input(True)] }
}

// ------------------------------------------------------------------- runners

pub fn run_mint(redeemer: MintRedeemer, tx: Transaction) -> Bool {
  logic.validate_mint(
    test_settings_policy,
    test_settings_token_name,
    redeemer,
    grant_hash,
    tx,
  )
}

pub fn run_spend(
  d: GrantDatum,
  redeemer: SpendRedeemer,
  tx: Transaction,
) -> Bool {
  run_spend_at(grant_ref(), d, redeemer, tx)
}

pub fn run_spend_at(
  own_ref: OutputReference,
  d: GrantDatum,
  redeemer: SpendRedeemer,
  tx: Transaction,
) -> Bool {
  logic.validate_spend(
    test_settings_policy,
    test_settings_token_name,
    d,
    redeemer,
    own_ref,
    tx,
  )
}
