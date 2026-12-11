//// Happy-path tests for the grant validator, one per action, for a lovelace
//// grant and a native-asset grant.

use aiken/interval
use cardano/address.{Address, Inline, Script, VerificationKey}
use cardano/assets.{Assets, add, from_asset, from_lovelace}
use cardano/transaction.{
  InlineDatum, Input, NoDatum, Output, OutputReference, Transaction, placeholder,
}
use helpers.{test_settings_policy, test_settings_token_name, with_settings}
use termul/grant.{grant_token_name, validate_mint, validate_spend}
use termul/types.{
  Approve, Approved, Asset, Claim, Clawback, Close, Create, Finish, GrantDatum,
  Milestone, MilestoneStatus, Paid, Pending, Reclaimed,
}

// ------------------------------------------------------------- fixtures ---

const own_policy = #"aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa"

const funder_key = #"f0f0f0f0f0f0f0f0f0f0f0f0f0f0f0f0f0f0f0f0f0f0f0f0f0f0f0f0"

const reviewer_key = #"e0e0e0e0e0e0e0e0e0e0e0e0e0e0e0e0e0e0e0e0e0e0e0e0e0e0e0e0"

const recipient_key =
  #"c0c0c0c0c0c0c0c0c0c0c0c0c0c0c0c0c0c0c0c0c0c0c0c0c0c0c0c0"

const usdm_policy = #"bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb"

const lovelace = Asset { policy_id: "", asset_name: "" }

const usdm = Asset { policy_id: usdm_policy, asset_name: "USDM" }

const min_ada = 2_000_000

fn seed() -> OutputReference {
  OutputReference { transaction_id: #"5eed", output_index: 0 }
}

fn grant_ref() -> OutputReference {
  OutputReference { transaction_id: #"9a9a", output_index: 1 }
}

fn token() -> ByteArray {
  grant_token_name(seed())
}

/// Grant address, with a staking credential so full-address equality matters.
fn grant_address() -> Address {
  Address {
    payment_credential: Script(own_policy),
    stake_credential: Some(Inline(VerificationKey(funder_key))),
  }
}

fn recipient() -> Address {
  address.from_verification_key(recipient_key)
}

/// Two milestones: 100 due at t=1000, 200 due at t=2000.
fn grant_datum(asset: Asset, s0: MilestoneStatus, s1: MilestoneStatus) {
  GrantDatum {
    funder: VerificationKey(funder_key),
    reviewer: VerificationKey(reviewer_key),
    recipient: recipient(),
    asset,
    milestones: [
      Milestone { amount: 100, deadline: 1000, status: s0 },
      Milestone { amount: 200, deadline: 2000, status: s1 },
    ],
  }
}

/// `amount` of `asset` plus min-ADA and the grant token.
fn grant_value(asset: Asset, amount: Int) -> Assets {
  from_lovelace(min_ada)
    |> add(asset.policy_id, asset.asset_name, amount)
    |> add(own_policy, token(), 1)
}

fn grant_output(datum: GrantDatum, value: Assets) -> Output {
  let raw: Data = datum
  Output {
    address: grant_address(),
    value,
    datum: InlineDatum(raw),
    reference_script: None,
  }
}

fn wallet_input(ref: OutputReference) -> Input {
  Input {
    output_reference: ref,
    output: Output {
      address: address.from_verification_key(funder_key),
      value: from_lovelace(10_000_000) |> add(usdm_policy, "USDM", 1_000),
      datum: NoDatum,
      reference_script: None,
    },
  }
}

fn payout(asset: Asset, amount: Int) -> Output {
  let tag: Data = grant_ref()
  Output {
    address: recipient(),
    value: from_lovelace(min_ada)
      |> add(asset.policy_id, asset.asset_name, amount),
    datum: InlineDatum(tag),
    reference_script: None,
  }
}

/// A spend of the grant UTxO (`datum`, `value`) with the Settings reference
/// input, an unrelated wallet input and a change output around it.
fn spend_tx(
  datum: GrantDatum,
  value: Assets,
  outputs: List<Output>,
  signer: ByteArray,
  range: interval.Interval,
) -> Transaction {
  Transaction {
    ..placeholder,
    inputs: [
      wallet_input(seed()),
      Input {
        output_reference: grant_ref(),
        output: grant_output(datum, value),
      },
    ],
    outputs,
    extra_signatories: [signer],
    validity_range: range,
  }
    |> with_settings(False)
}

fn spend(datum: GrantDatum, redeemer, tx: Transaction) -> Bool {
  validate_spend(
    test_settings_policy,
    test_settings_token_name,
    datum,
    redeemer,
    grant_ref(),
    tx,
  )
}

// -------------------------------------------------------------- actions ---

fn create(asset: Asset) -> Bool {
  let tx = Transaction {
    ..placeholder,
    inputs: [wallet_input(seed())],
    outputs: [
      payout(asset, 0),
      grant_output(
        grant_datum(asset, Pending, Pending),
        grant_value(asset, 300),
      ),
    ],
    mint: from_asset(own_policy, token(), 1),
    validity_range: interval.between(0, 500),
  }
    |> with_settings(False)
  validate_mint(
    test_settings_policy,
    test_settings_token_name,
    Create { seed: seed(), out_ix: 1 },
    own_policy,
    tx,
  )
}

fn approve(asset: Asset) -> Bool {
  let value = grant_value(asset, 300)
  let tx = spend_tx(
    grant_datum(asset, Pending, Pending),
    value,
    [grant_output(grant_datum(asset, Approved, Pending), value)],
    reviewer_key,
    interval.between(500, 1000),
  )
  spend(grant_datum(asset, Pending, Pending), Approve { ix: 0, out_ix: 0 }, tx)
}

fn claim(asset: Asset) -> Bool {
  let tx = spend_tx(
    grant_datum(asset, Approved, Pending),
    grant_value(asset, 300),
    [
      grant_output(grant_datum(asset, Paid, Pending), grant_value(asset, 200)),
      payout(asset, 100),
    ],
    // Anyone may submit a claim.
    recipient_key,
    interval.everything,
  )
  spend(
    grant_datum(asset, Approved, Pending),
    Claim { ix: 0, out_ix: 0, pay_ix: 1 },
    tx,
  )
}

fn clawback(asset: Asset) -> Bool {
  let tx = spend_tx(
    grant_datum(asset, Paid, Pending),
    grant_value(asset, 200),
    [grant_output(grant_datum(asset, Paid, Reclaimed), grant_value(asset, 0))],
    funder_key,
    interval.between(2001, 3000),
  )
  spend(grant_datum(asset, Paid, Pending), Clawback { ix: 1, out_ix: 0 }, tx)
}

fn close_tx(asset: Asset) -> Transaction {
  Transaction {
    ..spend_tx(
      grant_datum(asset, Paid, Reclaimed),
      grant_value(asset, 0),
      [],
      funder_key,
      interval.everything,
    ),
    mint: from_asset(own_policy, token(), -1),
  }
}

fn finish(asset: Asset) -> Bool {
  spend(grant_datum(asset, Paid, Reclaimed), Finish, close_tx(asset))
}

fn close(asset: Asset) -> Bool {
  validate_mint(
    test_settings_policy,
    test_settings_token_name,
    Close,
    own_policy,
    close_tx(asset),
  )
}

// ---------------------------------------------------------------- tests ---

test create_lovelace() {
  create(lovelace)
}

test create_native() {
  create(usdm)
}

test approve_lovelace() {
  approve(lovelace)
}

test approve_native() {
  approve(usdm)
}

test claim_lovelace() {
  claim(lovelace)
}

test claim_native() {
  claim(usdm)
}

test clawback_lovelace() {
  clawback(lovelace)
}

test clawback_native() {
  clawback(usdm)
}

test finish_lovelace() {
  finish(lovelace)
}

test finish_native() {
  finish(usdm)
}

test close_lovelace() {
  close(lovelace)
}

test close_native() {
  close(usdm)
}
