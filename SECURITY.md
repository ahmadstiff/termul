# Security

## Scope

- The `grant` validator (one script: minting policy and spending validator):
  [`on-chain/validators/grant.ak`](on-chain/validators/grant.ak), with its
  logic in [`on-chain/lib/termul/grant.ak`](on-chain/lib/termul/grant.ak) and
  [`on-chain/lib/termul/types.ak`](on-chain/lib/termul/types.ak).
- Version: the commit you are reading (`git rev-parse HEAD`). The spec it is
  checked against is [`spec/termul.md`](spec/termul.md) at the same commit.
- Out of scope: the gift card example (`giftcard.ak`), the off-chain code
  (it builds transactions, the validator decides), and the contracts-library
  Settings validator, which ships precompiled in `@contracts-library/meshjs`.

The code is not audited. Use it on testnets only.

## Reporting an issue

Open an issue at <https://github.com/ahmadstiff/termul/issues>. If the bug lets
someone move or lock funds, do not post the details: open an issue titled
"security contact" and we reply with a private channel.

## Trust assumptions

From [spec/termul.md, Trust assumptions](spec/termul.md#trust-assumptions):

- The reviewer judges the work honestly. Termul enforces who approves and
  when, not whether the work is good. An M-of-N smart wallet or a DAO as the
  reviewer spreads that trust.
- The Settings admin can pause every grant. A pause freezes funds; it does
  not move them. Pick an `apply_delay` long enough for grant parties to
  notice a proposed pause.
- Time comes from the transaction's validity range, which the ledger bounds
  to the current slot. Deadlines are accurate to the slot length.

## Known limits and out of scope

See [Known limits](spec/termul.md#known-limits) and
[Out of scope](spec/termul.md#out-of-scope). In short: one `Close` per
transaction; validity bound inclusiveness is ignored (both readings keep the
approve and clawback windows apart); no partial payout, no editing after
creation, no disputes, no vesting after approval.

## Threats and tests

Threats are defined in [spec/termul.md, Threat model](spec/termul.md#threat-model).
Each test below is in
[`on-chain/lib/termul/attacks.test.ak`](on-chain/lib/termul/attacks.test.ak)
and is a `fail` test (it passes only if the validator rejects), except the
`prop_` property tests, which are also `fail` tests run over generated inputs.

| # | Threat | Defence | Tests |
|---|--------|---------|-------|
| T1 | Double satisfaction | Payout output carries the spent input's `OutputReference` as inline datum | `t01_double_satisfaction_two_grants_one_payout`, `t01_double_satisfaction_untagged_payout` (control: `t01_control_first_grant_passes`) |
| T2 | Double claim | `Claim` needs `Approved`, writes `Paid` | `t02_double_claim_paid_milestone`, `t02_claim_unapproved_milestone` |
| T3 | Early clawback | Lower bound `> deadline` | `t03_early_clawback`, `clawback_exactly_at_deadline_fails` |
| T4 | Late approval | Upper bound `<= deadline` | `t04_late_approval`, `t04_late_approval_range_straddles_deadline` (boundary: `approve_exactly_at_deadline_passes`) |
| T5 | Clawback of approved work | `Clawback` needs `Pending` | `t05_clawback_of_approved_work` |
| T6 | Fake datum | Spend requires the grant token; it is minted only by a `Create` that checked the datum and output | `t06_fake_datum_without_grant_token`, `t06_fake_datum_no_token_at_all`, `t06_create_token_sent_to_wallet` |
| T7 | Term tampering | Continuing datum equals input datum except one status | `t07_term_tampering_amount`, `_deadline`, `_recipient`, `_reviewer`, `_funder`, `_asset`, `_two_statuses`, `_wrong_status` |
| T8 | Value leak | Exact value check on the continuing output | `t08_value_leak_approve`, `t08_value_leak_claim_short_asset`, `t08_value_leak_drops_other_asset`, `t08_value_leak_clawback_stablecoin`, `extra_lovelace_taken_rejected`, `extra_lovelace_taken_on_claim_rejected`, `prop_solvency_claim_leak_rejected` |
| T9 | Token theft | Continuing output keeps the token at the same address; burn only via `Finish` | `t09_token_moved_to_wallet`, `t09_token_dropped_from_continuing`, `t09_token_burned_without_finish` |
| T10 | Staking hijack | Full address equality | `t10_staking_hijack`, `t10_staking_credential_removed`, `staking_credential_swap_rejected` |
| T11 | Missing continuing output | `out_ix` must resolve to a valid continuing output | `t11_missing_continuing_output_approve`, `t11_missing_continuing_output_clawback`, `t11_out_ix_out_of_range_claim`, `t11_milestone_ix_out_of_range` |
| T12 | Settings spoof | Settings NFT policy and name are validator parameters | `t12_settings_spoof`, `t12_settings_spoof_next_to_paused_genuine`, `t12_settings_missing` |
| T13 | Datum bloat | 1 to `MAX_MILESTONES = 20` milestones at `Create` | `t13_datum_bloat_max_milestones_plus_one_at_create`, `t13_datum_bloat_hundred_milestones`, `create_empty_milestones_rejected` (boundary: `create_max_milestones_passes`) |
| T14 | Open validity range | A rule that reads a bound requires it finite | `t14_open_upper_bound_approve`, `t14_open_lower_bound_clawback`, `t14_open_range_clawback`, `t14_open_upper_bound_create` |
| T15 | Premature close | `Finish` requires every milestone final and the token burned | `t15_premature_close_pending`, `t15_premature_close_approved`, `t15_finish_without_burn` |
| T16 | Underfunded grant | `Create` checks locked `asset` >= sum of amounts | `t16_underfunded_grant`, `t16_underfunded_grant_wrong_asset`, `prop_solvency_create_underfunded_rejected` |
| T17 | Self-referential asset | `asset.policy_id` differs from the grant policy | `t17_self_referential_asset` |

The same file also covers invariants that have no threat number:

- Pause (invariant 7): `pause_blocks_create`, `pause_blocks_approve`,
  `pause_blocks_claim`, `pause_blocks_clawback`, `pause_blocks_finish`.
- Right party (invariant 4): `approve_signed_by_funder_rejected`,
  `clawback_signed_by_reviewer_rejected`, `finish_signed_by_reviewer_rejected`,
  `claim_payout_to_attacker_rejected`, `claim_payout_short_rejected`.
- Create rules: `create_unsorted_deadlines_rejected`,
  `create_equal_deadlines_rejected`,
  `create_first_deadline_not_after_upper_bound_rejected`,
  `create_zero_amount_rejected`, `create_non_pending_status_rejected`,
  `create_without_seed_rejected`, `create_mints_two_tokens_rejected`,
  `create_wrong_token_name_rejected`.

Baseline tests (`baseline_*`) run each unmutated fixture and must pass, so an
attack cannot pass only because its fixture was already invalid. Aiken still
counts a `fail` test as passing for any rejection, so an attack test can pass
for the wrong reason (see [DEVX-NOTES.md](DEVX-NOTES.md)). Each attack applies
one mutation to a passing baseline to keep that risk small.

## Dependency: contracts-library (beta)

Termul uses `contracts_library/authorization.is_authorized` (funder and
reviewer checks) from `input-output-hk/contracts-library-aiken` **v0.1.0**
([`on-chain/aiken.toml`](on-chain/aiken.toml)), and a Settings instance
deployed with `@contracts-library/meshjs` **0.2.0**
([`off-chain/package.json`](off-chain/package.json)). The library is
pre-release and not audited: "Releases are previews until the contracts are
audited" ([contracts-library README](https://github.com/input-output-hk/contracts-library#readme)).
Behaviour and script hashes may change between v0.x releases.

## Running the checks

```bash
just test
```

This builds the blueprint, then runs the on-chain checks (`aiken check`:
happy paths, attacks, property tests), the off-chain unit tests (vitest), and
the devnet end-to-end tests: `devnet/scripts/devnet-test.sh` starts a
throwaway Yaci DevKit devnet and runs the off-chain integration tests against
it (create, approve, claim, clawback after the deadline, close). Without
`yaci-devkit` installed those tests skip. On-chain only:
`cd on-chain && aiken check`.
