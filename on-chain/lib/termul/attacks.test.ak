//// Adversarial tests for Termul, one or more per threat T1-T17 of
//// spec/termul.md, plus baselines and boundary cases.
////
//// Each attack takes a valid baseline from termul/fixtures, applies one
//// mutation and must be rejected. Attacks are `fail` tests: Aiken counts a
//// `fail` test as passing when the body returns False *or* errors, so they
//// hold whether the validator rejects with `False` or with `expect`/`fail`.
//// The baseline tests (no `fail`) prove the unmutated fixtures pass, so an
//// attack cannot pass just because its fixture was broken.

use aiken/collection/list
use aiken/fuzz
use aiken/interval
use cardano/address.{VerificationKey}
use cardano/assets.{add, from_asset, from_lovelace}
use cardano/transaction.{
  InlineDatum, Input, NoDatum, Output, OutputReference, Transaction,
}
use helpers.{mock_settings_input, test_settings_token_name}
use termul/fixtures as f
use termul/types.{
  Approve, Approved, Asset, Claim, Clawback, Close, Create, Finish, GrantDatum,
  Milestone, Paid, Pending, max_milestones,
}

// ----------------------------------------------------------------- helpers

fn create_redeemer() {
  Create { seed: f.seed(), out_ix: 0 }
}

fn approve0() {
  Approve { ix: 0, out_ix: 0 }
}

fn claim0() {
  Claim { ix: 0, out_ix: 0, pay_ix: 1 }
}

fn clawback0() {
  Clawback { ix: 0, out_ix: 0 }
}

/// Approve milestone 0 of the baseline grant, with a mutation on the tx.
fn approve_with(mutate: fn(Transaction) -> Transaction) -> Bool {
  let d = f.base(f.lovelace)
  f.run_spend(d, approve0(), mutate(f.approve(d, 0)))
}

fn claim_with(mutate: fn(Transaction) -> Transaction) -> Bool {
  let d = f.approved0(f.lovelace)
  f.run_spend(d, claim0(), mutate(f.claim(d, 0)))
}

fn clawback_with(mutate: fn(Transaction) -> Transaction) -> Bool {
  let d = f.base(f.lovelace)
  f.run_spend(d, clawback0(), mutate(f.clawback(d, 0)))
}

/// Replace the inline datum of the continuing output (index 0).
fn with_cont_datum(tx: Transaction, d: GrantDatum) -> Transaction {
  f.map_output(tx, 0, fn(o) { Output { ..o, datum: InlineDatum(d) } })
}

/// Add `q` (may be negative) of one asset to output `ix`.
fn shift_output(
  tx: Transaction,
  ix: Int,
  policy: ByteArray,
  name: ByteArray,
  q: Int,
) -> Transaction {
  f.map_output(
    tx,
    ix,
    fn(o) { Output { ..o, value: add(o.value, policy, name, q) } },
  )
}

fn create_amounts(amounts: List<Int>) -> Bool {
  let d = f.base(f.lovelace) |> f.with_milestones(f.milestones_of(amounts))
  f.run_mint(create_redeemer(), f.create(d))
}

fn create_milestones(milestones: List<Milestone>) -> Bool {
  let d = f.base(f.lovelace) |> f.with_milestones(milestones)
  f.run_mint(create_redeemer(), f.create(d))
}

// --------------------------------------------------------------- baselines

test baseline_create() {
  f.run_mint(create_redeemer(), f.create(f.base(f.lovelace)))
}

test baseline_create_stablecoin() {
  f.run_mint(create_redeemer(), f.create(f.base(f.stablecoin)))
}

test baseline_approve() {
  approve_with(fn(tx) { tx })
}

test baseline_claim() {
  claim_with(fn(tx) { tx })
}

test baseline_claim_stablecoin() {
  let d = f.approved0(f.stablecoin)
  f.run_spend(d, claim0(), f.claim(d, 0))
}

test baseline_claim_after_deadline() {
  // Approved work stays claimable after its deadline.
  claim_with(
    fn(tx) { f.with_validity(tx, interval.between(f.d1 + 1, f.d3 + 1)) },
  )
}

test baseline_clawback() {
  clawback_with(fn(tx) { tx })
}

test baseline_clawback_last_milestone() {
  let d = f.base(f.lovelace)
  f.run_spend(d, Clawback { ix: 2, out_ix: 0 }, f.clawback(d, 2))
}

test baseline_close() {
  let d = f.finished(f.lovelace)
  let tx = f.close(d)
  f.run_mint(Close, tx) && f.run_spend(d, Finish, tx)
}

test baseline_approve_composes_with_unrelated_io() {
  // Invariant 8: other inputs/outputs around the grant do not matter.
  let d = f.base(f.lovelace)
  let tx = f.approve(d, 0)
  let other = Input {
    output_reference: OutputReference { ..f.grant_ref(), output_index: 7 },
    output: f.wallet_output(f.attacker_pkh, from_lovelace(5_000_000)),
  }
  let tx = Transaction {
    ..tx,
    inputs: [other, ..tx.inputs],
    outputs: [other.output, ..tx.outputs],
  }
  f.run_spend(d, Approve { ix: 0, out_ix: 1 }, tx)
}

test approve_exactly_at_deadline_passes() {
  approve_with(fn(tx) { f.with_validity(tx, interval.between(1_000, f.d1)) })
}

test create_max_milestones_passes() {
  create_amounts(list.repeat(1_000_000, max_milestones))
}

// ---------------------------------------------------------- T1 double satisfaction

/// Two grants with the same recipient and amount, both claiming milestone 0,
/// and one payout output tagged with grant 1's OutputReference.
fn t01_tx() -> (GrantDatum, OutputReference, Transaction) {
  let d = f.approved0(f.lovelace)
  let seed2 = OutputReference {
    transaction_id: #"7777777777777777777777777777777777777777777777777777777777777777",
    output_index: 0,
  }
  let ref2 = OutputReference { ..f.grant_ref(), output_index: 1 }
  let swap_token = fn(v) {
    v
      |> add(f.grant_hash, f.grant_token(), -1)
      |> add(f.grant_hash, f.token_of(seed2), 1)
  }
  let tx = f.claim(d, 0)
  expect [in1] = tx.inputs
  expect [cont1, payout] = tx.outputs
  let in2 = Input {
    output_reference: ref2,
    output: Output { ..in1.output, value: swap_token(in1.output.value) },
  }
  let cont2 = Output { ..cont1, value: swap_token(cont1.value) }
  (
    d,
    ref2,
    Transaction { ..tx, inputs: [in1, in2], outputs: [cont1, cont2, payout] },
  )
}

test t01_control_first_grant_passes() {
  let (d, _, tx) = t01_tx()
  f.run_spend(d, Claim { ix: 0, out_ix: 0, pay_ix: 2 }, tx)
}

test t01_double_satisfaction_two_grants_one_payout() fail {
  let (d, ref2, tx) = t01_tx()
  f.run_spend_at(ref2, d, Claim { ix: 0, out_ix: 1, pay_ix: 2 }, tx)
}

test t01_double_satisfaction_untagged_payout() fail {
  claim_with(
    fn(tx) { f.map_output(tx, 1, fn(o) { Output { ..o, datum: NoDatum } }) },
  )
}

// --------------------------------------------------------------- T2 double claim

test t02_double_claim_paid_milestone() fail {
  let d = f.base(f.lovelace) |> f.set_status(0, Paid)
  f.run_spend(d, claim0(), f.claim(d, 0))
}

test t02_claim_unapproved_milestone() fail {
  let d = f.base(f.lovelace)
  f.run_spend(d, claim0(), f.claim(d, 0))
}

// ------------------------------------------------------------- T3 early clawback

test t03_early_clawback() fail {
  clawback_with(
    fn(tx) { f.with_validity(tx, interval.between(f.d1 - 5_000, f.d1 - 1)) },
  )
}

test clawback_exactly_at_deadline_fails() fail {
  clawback_with(
    fn(tx) { f.with_validity(tx, interval.between(f.d1, f.d1 + 5_000)) },
  )
}

// ------------------------------------------------------------- T4 late approval

test t04_late_approval() fail {
  approve_with(
    fn(tx) { f.with_validity(tx, interval.between(f.d1 + 1, f.d1 + 5_000)) },
  )
}

test t04_late_approval_range_straddles_deadline() fail {
  approve_with(
    fn(tx) { f.with_validity(tx, interval.between(1_000, f.d1 + 1)) },
  )
}

// ---------------------------------------------------- T5 clawback of approved work

test t05_clawback_of_approved_work() fail {
  let d = f.approved0(f.lovelace)
  f.run_spend(d, clawback0(), f.clawback(d, 0))
}

// ------------------------------------------------------------------ T6 fake datum

fn without_grant_token(
  tx: Transaction,
  replace_policy: ByteArray,
) -> Transaction {
  let swap = fn(o: Output) {
    Output {
      ..o,
      value: o.value
        |> add(f.grant_hash, f.grant_token(), -1)
        |> add(replace_policy, f.grant_token(), 1),
    }
  }
  Transaction {
    ..f.map_output(tx, 0, swap),
    inputs: list.map(tx.inputs, fn(i) { Input { ..i, output: swap(i.output) } }),
  }
}

test t06_fake_datum_without_grant_token() fail {
  // Same datum and value, but the "token" is an attacker-minted look-alike.
  approve_with(fn(tx) { without_grant_token(tx, f.attacker_pkh) })
}

test t06_fake_datum_no_token_at_all() fail {
  let d = f.approved0(f.lovelace)
  let strip = fn(o: Output) {
    Output { ..o, value: add(o.value, f.grant_hash, f.grant_token(), -1) }
  }
  let tx = f.claim(d, 0)
  let tx = Transaction {
    ..f.map_output(tx, 0, strip),
    inputs: list.map(
      tx.inputs,
      fn(i) { Input { ..i, output: strip(i.output) } },
    ),
  }
  f.run_spend(d, claim0(), tx)
}

test t06_create_token_sent_to_wallet() fail {
  // The minting policy must not let a token appear outside the script.
  let d = f.base(f.lovelace)
  let tx = f.create(d)
    |> f.map_output(
        0,
        fn(o) { Output { ..o, address: f.wallet(f.attacker_pkh) } },
      )
  f.run_mint(create_redeemer(), tx)
}

// -------------------------------------------------------------- T7 term tampering

fn tamper_approve(change: fn(GrantDatum) -> GrantDatum) -> Bool {
  let d = f.base(f.lovelace)
  let approved = f.set_status(d, 0, Approved)
  f.run_spend(d, approve0(), with_cont_datum(f.approve(d, 0), change(approved)))
}

test t07_term_tampering_amount() fail {
  tamper_approve(
    fn(d) {
      f.with_milestones(
        d,
        list.indexed_map(
          d.milestones,
          fn(i, m) {
            if i == 2 {
              Milestone { ..m, amount: 1 }
            } else {
              m
            }
          },
        ),
      )
    },
  )
}

test t07_term_tampering_deadline() fail {
  tamper_approve(
    fn(d) {
      f.with_milestones(
        d,
        list.map(
          d.milestones,
          fn(m) { Milestone { ..m, deadline: m.deadline + 1 } },
        ),
      )
    },
  )
}

test t07_term_tampering_recipient() fail {
  tamper_approve(
    fn(d) { GrantDatum { ..d, recipient: f.wallet(f.attacker_pkh) } },
  )
}

test t07_term_tampering_reviewer() fail {
  tamper_approve(
    fn(d) { GrantDatum { ..d, reviewer: VerificationKey(f.attacker_pkh) } },
  )
}

test t07_term_tampering_funder() fail {
  tamper_approve(
    fn(d) { GrantDatum { ..d, funder: VerificationKey(f.attacker_pkh) } },
  )
}

test t07_term_tampering_asset() fail {
  tamper_approve(fn(d) { GrantDatum { ..d, asset: f.stablecoin } })
}

test t07_term_tampering_two_statuses() fail {
  tamper_approve(fn(d) { f.set_status(d, 1, Approved) })
}

test t07_term_tampering_wrong_status() fail {
  // Approve must write Approved, not jump straight to Paid.
  tamper_approve(fn(d) { f.set_status(d, 0, Paid) })
}

// ----------------------------------------------------------------- T8 value leak

test t08_value_leak_approve() fail {
  approve_with(fn(tx) { shift_output(tx, 0, "", "", -1) })
}

test t08_value_leak_claim_short_asset() fail {
  let d = f.approved0(f.stablecoin)
  let tx = shift_output(f.claim(d, 0), 0, f.stable_policy, "USDM", -1)
  f.run_spend(d, claim0(), tx)
}

test t08_value_leak_drops_other_asset() fail {
  // Stablecoin grant: the continuing output keeps the right USDM but drops
  // the min-ADA (an asset other than `asset`).
  let d = f.approved0(f.stablecoin)
  let tx = shift_output(f.claim(d, 0), 0, "", "", -1_000_000)
  f.run_spend(d, claim0(), tx)
}

test t08_value_leak_clawback_stablecoin() fail {
  let d = f.base(f.stablecoin)
  let tx = shift_output(f.clawback(d, 0), 0, f.stable_policy, "USDM", -1)
  f.run_spend(d, clawback0(), tx)
}

test extra_lovelace_taken_rejected() fail {
  // Lovelace grant: clawback takes amount + 1 lovelace.
  clawback_with(fn(tx) { shift_output(tx, 0, "", "", -1) })
}

test extra_lovelace_taken_on_claim_rejected() fail {
  claim_with(fn(tx) { shift_output(tx, 0, "", "", -1) })
}

// ---------------------------------------------------------------- T9 token theft

test t09_token_moved_to_wallet() fail {
  approve_with(
    fn(tx) {
      f.map_output(
        tx,
        0,
        fn(o) { Output { ..o, address: f.wallet(f.attacker_pkh) } },
      )
    },
  )
}

test t09_token_dropped_from_continuing() fail {
  approve_with(
    fn(tx) {
      let tx = shift_output(tx, 0, f.grant_hash, f.grant_token(), -1)
      Transaction {
        ..tx,
        outputs: list.push(
          tx.outputs,
          f.wallet_output(
            f.attacker_pkh,
            from_asset(f.grant_hash, f.grant_token(), 1),
          ),
        ),
      }
    },
  )
}

test t09_token_burned_without_finish() fail {
  claim_with(
    fn(tx) {
      Transaction {
        ..shift_output(tx, 0, f.grant_hash, f.grant_token(), -1),
        mint: from_asset(f.grant_hash, f.grant_token(), -1),
      }
    },
  )
}

// ------------------------------------------------------------- T10 staking hijack

test t10_staking_hijack() fail {
  approve_with(
    fn(tx) {
      f.map_output(
        tx,
        0,
        fn(o) {
          Output {
            ..o,
            address: address.from_script(f.grant_hash)
              |> address.with_delegation_key(f.attacker_pkh),
          }
        },
      )
    },
  )
}

test staking_credential_swap_rejected() fail {
  // Claim variant: staking credential swapped to a script the attacker owns.
  claim_with(
    fn(tx) {
      f.map_output(
        tx,
        0,
        fn(o) {
          Output {
            ..o,
            address: address.from_script(f.grant_hash)
              |> address.with_delegation_script(f.attacker_pkh),
          }
        },
      )
    },
  )
}

test t10_staking_credential_removed() fail {
  clawback_with(
    fn(tx) {
      f.map_output(
        tx,
        0,
        fn(o) { Output { ..o, address: address.from_script(f.grant_hash) } },
      )
    },
  )
}

// --------------------------------------------------- T11 missing continuing output

test t11_missing_continuing_output_approve() fail {
  approve_with(fn(tx) { Transaction { ..tx, outputs: [] } })
}

test t11_missing_continuing_output_clawback() fail {
  // Only the funder's payout remains; out_ix 0 now points at it.
  clawback_with(
    fn(tx) {
      expect [_, payout] = tx.outputs
      Transaction { ..tx, outputs: [payout] }
    },
  )
}

test t11_out_ix_out_of_range_claim() fail {
  let d = f.approved0(f.lovelace)
  f.run_spend(d, Claim { ix: 0, out_ix: 5, pay_ix: 1 }, f.claim(d, 0))
}

test t11_milestone_ix_out_of_range() fail {
  let d = f.base(f.lovelace)
  f.run_spend(d, Approve { ix: 3, out_ix: 0 }, f.approve(d, 0))
}

// -------------------------------------------------------------- T12 settings spoof

fn fake_settings() -> Input {
  let genuine = mock_settings_input(False)
  Input {
    ..genuine,
    output: Output {
      ..genuine.output,
      value: from_lovelace(2_000_000)
        |> add(f.attacker_pkh, test_settings_token_name, 1),
    },
  }
}

test t12_settings_spoof() fail {
  approve_with(
    fn(tx) { Transaction { ..tx, reference_inputs: [fake_settings()] } },
  )
}

test t12_settings_spoof_next_to_paused_genuine() fail {
  approve_with(
    fn(tx) {
      Transaction {
        ..tx,
        reference_inputs: [fake_settings(), mock_settings_input(True)],
      }
    },
  )
}

test t12_settings_missing() fail {
  claim_with(fn(tx) { Transaction { ..tx, reference_inputs: [] } })
}

// ---------------------------------------------------------------- T13 datum bloat

test t13_datum_bloat_max_milestones_plus_one_at_create() fail {
  create_amounts(list.repeat(1_000_000, max_milestones + 1))
}

test t13_datum_bloat_hundred_milestones() fail {
  create_amounts(list.repeat(1_000_000, 100))
}

test create_empty_milestones_rejected() fail {
  create_amounts([])
}

// ---------------------------------------------------------- T14 open validity range

test t14_open_upper_bound_approve() fail {
  approve_with(fn(tx) { f.with_validity(tx, interval.after(1_000)) })
}

test t14_open_lower_bound_clawback() fail {
  clawback_with(fn(tx) { f.with_validity(tx, interval.before(f.d1 + 5_000)) })
}

test t14_open_range_clawback() fail {
  clawback_with(fn(tx) { f.with_validity(tx, interval.everything) })
}

test t14_open_upper_bound_create() fail {
  let d = f.base(f.lovelace)
  f.run_mint(
    create_redeemer(),
    f.create(d) |> f.with_validity(interval.after(1_000)),
  )
}

// ------------------------------------------------------------- T15 premature close

test t15_premature_close_pending() fail {
  let d = f.finished(f.lovelace) |> f.set_status(1, Pending)
  f.run_spend(d, Finish, f.close(d))
}

test t15_premature_close_approved() fail {
  let d = f.finished(f.lovelace) |> f.set_status(2, Approved)
  f.run_spend(d, Finish, f.close(d))
}

test t15_finish_without_burn() fail {
  let d = f.finished(f.lovelace)
  let tx = f.close(d)
  f.run_spend(
    d,
    Finish,
    Transaction {
      ..tx,
      mint: assets.zero,
      outputs: [f.wallet_output(f.funder_pkh, f.grant_value(d))],
    },
  )
}

// ------------------------------------------------------------ T16 underfunded grant

test t16_underfunded_grant() fail {
  // Lovelace grant: min-ADA counts toward `asset`, so leave sum - 1 in total.
  let d = f.base(f.lovelace)
  f.run_mint(
    create_redeemer(),
    shift_output(f.create(d), 0, "", "", -f.min_ada - 1),
  )
}

test t16_underfunded_grant_wrong_asset() fail {
  // Stablecoin grant funded with the right quantity of lovelace instead.
  let d = f.base(f.stablecoin)
  let sum = f.locked(d)
  let tx = f.create(d)
    |> shift_output(0, f.stable_policy, "USDM", -sum)
    |> shift_output(0, "", "", sum)
  f.run_mint(create_redeemer(), tx)
}

// ----------------------------------------------------------------------- pause

// Spec gap: the Minting rules table lists no Settings check for Create, but
// invariant 7 says no grant action passes while paused. Safest reading:
// Create is blocked too (no new deposits into a paused protocol).
test pause_blocks_create() fail {
  f.run_mint(create_redeemer(), f.create(f.base(f.lovelace)) |> f.paused)
}

test pause_blocks_approve() fail {
  approve_with(f.paused)
}

test pause_blocks_claim() fail {
  claim_with(f.paused)
}

test pause_blocks_clawback() fail {
  clawback_with(f.paused)
}

test pause_blocks_finish() fail {
  let d = f.finished(f.lovelace)
  f.run_spend(d, Finish, f.close(d) |> f.paused)
}

// ------------------------------------------------------------------ right party

test approve_signed_by_funder_rejected() fail {
  approve_with(fn(tx) { f.with_signers(tx, [f.funder_pkh]) })
}

test clawback_signed_by_reviewer_rejected() fail {
  clawback_with(fn(tx) { f.with_signers(tx, [f.reviewer_pkh]) })
}

test finish_signed_by_reviewer_rejected() fail {
  let d = f.finished(f.lovelace)
  f.run_spend(d, Finish, f.close(d) |> f.with_signers([f.reviewer_pkh]))
}

test claim_payout_to_attacker_rejected() fail {
  claim_with(
    fn(tx) {
      f.map_output(
        tx,
        1,
        fn(o) { Output { ..o, address: f.wallet(f.attacker_pkh) } },
      )
    },
  )
}

test claim_payout_short_rejected() fail {
  let d = f.approved0(f.stablecoin)
  let tx = shift_output(f.claim(d, 0), 1, f.stable_policy, "USDM", -1)
  f.run_spend(d, claim0(), tx)
}

// --------------------------------------------------------------- create rules

test create_unsorted_deadlines_rejected() fail {
  create_milestones(
    [
      Milestone { amount: 10, deadline: f.d2, status: Pending },
      Milestone { amount: 10, deadline: f.d1, status: Pending },
      Milestone { amount: 10, deadline: f.d3, status: Pending },
    ],
  )
}

test create_equal_deadlines_rejected() fail {
  create_milestones(
    [
      Milestone { amount: 10, deadline: f.d1, status: Pending },
      Milestone { amount: 10, deadline: f.d1, status: Pending },
    ],
  )
}

test create_first_deadline_not_after_upper_bound_rejected() fail {
  let d = f.base(f.lovelace)
  f.run_mint(
    create_redeemer(),
    f.create(d) |> f.with_validity(interval.between(1_000, f.d1)),
  )
}

test create_zero_amount_rejected() fail {
  create_amounts([0, 20, 30])
}

test create_non_pending_status_rejected() fail {
  let d = f.approved0(f.lovelace)
  f.run_mint(create_redeemer(), f.create(d))
}

test create_without_seed_rejected() fail {
  let d = f.base(f.lovelace)
  let tx = f.create(d)
  let tx = Transaction {
    ..tx,
    inputs: list.map(
      tx.inputs,
      fn(i) {
        Input {
          ..i,
          output_reference: OutputReference {
            ..i.output_reference,
            output_index: 1,
          },
        }
      },
    ),
  }
  f.run_mint(create_redeemer(), tx)
}

test create_mints_two_tokens_rejected() fail {
  let d = f.base(f.lovelace)
  let tx = f.create(d)
  f.run_mint(
    create_redeemer(),
    Transaction { ..tx, mint: from_asset(f.grant_hash, f.grant_token(), 2) }
      |> shift_output(0, f.grant_hash, f.grant_token(), 1),
  )
}

test create_wrong_token_name_rejected() fail {
  let d = f.base(f.lovelace)
  let tx = f.create(d)
  f.run_mint(
    create_redeemer(),
    Transaction { ..tx, mint: from_asset(f.grant_hash, "fake", 1) }
      |> shift_output(0, f.grant_hash, f.grant_token(), -1)
      |> shift_output(0, f.grant_hash, "fake", 1),
  )
}

// ------------------------------------------------------- property tests (solvency)

fn amounts_and_shortfall() -> Fuzzer<(List<Int>, Int)> {
  fuzz.and_then(
    fuzz.list_between(fuzz.int_between(1, 1_000_000_000_000), 1, max_milestones),
    fn(amounts) {
      let sum = list.foldl(amounts, 0, fn(a, acc) { a + acc })
      fuzz.map(fuzz.int_between(1, sum), fn(short) { (amounts, short) })
    },
  )
}

/// Solvency at Create: any grant funded with less than the sum of its
/// milestones, by any shortfall, is rejected.
test prop_solvency_create_underfunded_rejected(
  x via amounts_and_shortfall(),
) fail {
  let (amounts, short) = x
  let d = f.base(f.stablecoin) |> f.with_milestones(f.milestones_of(amounts))
  let tx = shift_output(f.create(d), 0, f.stable_policy, "USDM", -short)
  f.run_mint(create_redeemer(), tx)
}

/// Solvency on Claim: whichever milestone is claimed, a continuing output
/// that keeps less than input - amount (by any leak) is rejected.
test prop_solvency_claim_leak_rejected(
  x via fuzz.both(fuzz.int_between(0, 2), fuzz.int_between(1, 10_000_000)),
) fail {
  let (ix, leak) = x
  let d = f.base(f.stablecoin)
    |> f.set_status(0, Approved)
    |> f.set_status(1, Approved)
    |> f.set_status(2, Approved)
  let tx = shift_output(f.claim(d, ix), 0, f.stable_policy, "USDM", -leak)
  f.run_spend(d, Claim { ix, out_ix: 0, pay_ix: 1 }, tx)
}

// ------------------------------------------------------------------------- T17

test t17_self_referential_asset() fail {
  // Grant funded in its own grant token: could never pay out. One milestone of
  // 1 unit, and the output holds exactly one token, so funding and the token
  // count both pass: only the self-reference check rejects it.
  let own_token = Asset { policy_id: f.grant_hash, asset_name: f.grant_token() }
  let d = GrantDatum { ..f.base(f.lovelace), asset: own_token }
    |> f.with_milestones(
        [Milestone { amount: 1, deadline: f.d1, status: Pending }],
      )
  let tx = f.create(d) |> shift_output(0, f.grant_hash, f.grant_token(), -1)
  f.run_mint(create_redeemer(), tx)
}
