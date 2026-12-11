# Termul: milestone grant escrow

> Source of truth for the Termul protocol. Validators and transactions are
> reviewed against this document. If code and spec disagree, one is wrong:
> fix it in the same change.
>
> Name: the protocol, the project, the repository and the team are all called
> **Termul**. Earlier notes called the idea "Termin"; that name is retired.

## Overview

A **funder** locks a grant once, split into milestones. Each milestone has a
fixed amount and a deadline. A **reviewer** approves a milestone before its
deadline. Once approved, the milestone's amount goes to the **recipient**. If
the deadline passes with no approval, the funder takes that milestone's
amount back (clawback).

The funder fixes the amounts, deadlines, recipient and reviewer when the grant
is created. Nobody can change them later. Each action moves exactly one
milestone forward.

Composition with the
[contracts-library](https://github.com/input-output-hk/contracts-library)
(beta):

- **Authorization** (`contracts_library/authorization.is_authorized`). The
  funder and the reviewer are each a `Credential`. A key credential is
  satisfied by a signature. A script credential is satisfied by that script
  running as a withdraw-0. The reviewer can be one key, a smart wallet with an
  M-of-N policy, or a DAO, and Termul needs no change for any of them.
- **Settings**. A Settings instance holds `pause_protocol: Bool`. While it is
  `True`, no grant action passes. This is the circuit breaker for a bug found
  after deployment.

## Actors

| Actor     | Role |
|-----------|------|
| Funder    | Creates the grant and locks the funds. Claws back expired milestones and closes the grant. |
| Reviewer  | Approves a milestone before its deadline. A `Credential`: one key, a smart wallet (M-of-N) or a DAO. |
| Recipient | Receives the payout of approved milestones. Holds no signing duty. |
| Anyone    | Submits a `Claim` for an approved milestone. The payout goes only to the recipient. |
| Admin     | Owns the Settings instance and proposes/applies `pause_protocol`. |

## Assets

- **Grant token**: one token per grant, minted by `grant` (as a minting
  policy) when the grant is created, and burned when it closes. Its policy id
  is the `grant` script hash. Its asset name is
  `blake2b_256(cbor(seed))`, where `seed` is an `OutputReference` the
  creation transaction spends, so each grant has a unique name. The token
  marks the one genuine state UTxO of its grant.
- **Grant funds**: one asset per grant, fixed in the datum (`asset`).
  Lovelace (`Asset { policy_id: "", asset_name: "" }`) or any native asset, such as a stablecoin. Locked
  next to the grant token, plus the min-ADA the UTxO needs.

## Validators

### `grant` (one script: minting policy and spending validator)

Parameters:
- `settings_policy: PolicyId`: policy id of the Settings NFT.
- `settings_token_name: AssetName`: asset name of the Settings NFT.

One script hash serves both roles. The minting policy only lets a grant token
come into existence at this script's address with a well-formed datum. The
spending validator then trusts a datum only when the input carries that
grant's token.

Types (code: `on-chain/lib/termul/types.ak`, which fixes the Plutus Data
encoding; constructor order matters):

```aiken
type MilestoneStatus {
  Pending
  Approved
  Paid
  Reclaimed
}

type Milestone {
  amount: Int,          // in units of `asset`, > 0
  deadline: Int,        // POSIX ms
  status: MilestoneStatus,
}

type Asset {
  policy_id: PolicyId,  // "" with asset_name "" = lovelace
  asset_name: AssetName,
}

type GrantDatum {
  funder: Credential,
  reviewer: Credential,
  recipient: Address,
  asset: Asset,
  milestones: List<Milestone>,
}

type MintRedeemer {
  Create { seed: OutputReference, out_ix: Int }
  Close
}

type SpendRedeemer {
  Approve { ix: Int, out_ix: Int }
  Claim { ix: Int, out_ix: Int, pay_ix: Int }
  Clawback { ix: Int, out_ix: Int }
  Finish
}
```

`ix` selects the milestone. `out_ix` selects the continuing output and
`pay_ix` the payout output. The validator looks outputs up by index. It never
assumes how many inputs, outputs or signers the transaction has.

#### Minting rules

| Redeemer | Must hold |
|----------|-----------|
| `Create` | The Settings reference input says `pause_protocol: False` (same check as spending rule 2). `seed` is among the inputs. Exactly `+1` token named `blake2b_256(cbor(seed))` is minted under this policy, and nothing else under it. Output `out_ix` is at this script's payment credential and holds that token. Its inline `GrantDatum` is well formed (below). It holds at least the sum of all milestone `amount`s in `asset`. |
| `Close`  | Exactly `-1` of one grant token is burned under this policy, and nothing else under it. The spend of that grant's UTxO (redeemer `Finish`) checks the rest. |

A well-formed datum at creation:
- `milestones` has 1 to 20 entries (`MAX_MILESTONES = 20`), keeping the datum
  and execution cost bounded.
- Every `amount > 0`. Every `status = Pending`.
- `asset.policy_id` is not this script's policy: a grant funded in its own
  token could never pay out.
- Deadlines are strictly increasing, and the first one is later than the
  transaction's validity upper bound.

#### Spending rules

These hold for every spend redeemer:
1. The spent input holds exactly one grant token under this policy. Without
   one, the spend fails. This blocks a fake datum sent to the script address.
2. A reference input holds the Settings NFT (`settings_policy`,
   `settings_token_name`) with inline `SettingsDatum` whose `current` is
   `ProtocolSettings { pause_protocol: False }`.

These hold for `Approve`, `Claim` and `Clawback`:
3. Output `out_ix` is the continuing output. Its address equals the spent
   input's address, payment and staking credential both.
4. It carries the same grant token.
5. Its inline datum equals the input datum except `milestones[ix].status`.

| Redeemer   | From → To            | Must hold besides 1–5 |
|------------|----------------------|------------------------|
| `Approve`  | `Pending → Approved` | `reviewer` is authorized. The validity upper bound is `<= milestones[ix].deadline`. The continuing output's value equals the input's value. |
| `Claim`    | `Approved → Paid`    | Output `pay_ix` goes to `recipient`, holds at least `amount` of `asset`, and has inline datum equal to the spent input's `OutputReference` (payout tag). The continuing output holds the input's value minus `amount` of `asset`. Anyone may submit it. |
| `Clawback` | `Pending → Reclaimed`| `funder` is authorized. The validity lower bound is `> milestones[ix].deadline`. The continuing output holds the input's value minus `amount` of `asset`. |
| `Finish`   | grant → closed       | Every milestone is `Paid` or `Reclaimed`. `funder` is authorized. The transaction burns this input's grant token (`Close`). No continuing output. |

"Minus `amount` of `asset`" is exact: the continuing output keeps every other
asset of the input unchanged, and its lovelace drops by at most `amount` when
`asset` is lovelace. It never drops below the input's lovelace minus
`amount`, so a transaction cannot take extra ADA.

Validity bounds must be finite where a rule reads them. An open bound fails.

### Settings (contracts-library)

Same instance and rules as in [`giftcard.md`](giftcard.md#settings-contracts-library):
`settings_typed` from `@contracts-library/meshjs`, value
`ProtocolSettings { pause_protocol: Bool }`, changes applied after
`apply_delay`. Termul only reads it as a reference input.

## Transactions

### Create

| | |
|---|---|
| Inputs  | The funder's `seed` UTxO, plus funding UTxOs. |
| Reference inputs | Settings UTxO. |
| Mint    | `+1` grant token, redeemer `Create { seed, out_ix }`. |
| Validity | Finite upper bound, earlier than the first deadline. |
| Outputs | `out_ix`: grant token + funds (sum of amounts in `asset`) + min-ADA, at the `grant` address, inline `GrantDatum`. |

For a lovelace grant the validator only requires the sum of amounts. The
off-chain code also locks the output's min-ADA on top, so the UTxO stays
valid after the last milestone leaves; the funder gets that buffer back at
Close.

### Approve

| | |
|---|---|
| Inputs  | The grant UTxO, redeemer `Approve { ix, out_ix }`. |
| Reference inputs | Settings UTxO. |
| Signers / withdrawals | Whatever satisfies `reviewer`: a key signature, or a withdraw-0 of the reviewer script (smart wallet, DAO). |
| Validity | Upper bound `<= deadline`. |
| Outputs | `out_ix`: same address and value, status `Approved`. |

### Claim

| | |
|---|---|
| Inputs  | The grant UTxO, redeemer `Claim { ix, out_ix, pay_ix }`. |
| Reference inputs | Settings UTxO. |
| Outputs | `pay_ix`: `amount` of `asset` to `recipient`, inline datum = grant input's `OutputReference`. `out_ix`: the rest, status `Paid`. |

### Clawback

| | |
|---|---|
| Inputs  | The grant UTxO, redeemer `Clawback { ix, out_ix }`. |
| Reference inputs | Settings UTxO. |
| Signers / withdrawals | Whatever satisfies `funder`. |
| Validity | Lower bound `> deadline`. |
| Outputs | `out_ix`: the rest, status `Reclaimed`. The reclaimed amount goes wherever the funder sends it. |

### Close

| | |
|---|---|
| Inputs  | The grant UTxO, redeemer `Finish`. |
| Reference inputs | Settings UTxO. |
| Mint    | `-1` grant token, redeemer `Close`. |
| Signers / withdrawals | Whatever satisfies `funder`. |
| Outputs | Remaining min-ADA wherever the funder sends it. |

## State machine

```
Pending ──Approve (reviewer, before deadline)──▶ Approved ──Claim (anyone)──▶ Paid
   │
   └──Clawback (funder, after deadline)──▶ Reclaimed

All milestones Paid or Reclaimed ──Finish + Close (funder)──▶ grant closed, token burned
```

Each transition runs once. `Paid` and `Reclaimed` are final. An `Approved`
milestone stays claimable after its deadline: the funder cannot claw back
work the reviewer already accepted.

## Invariants

1. **Solvency.** The grant UTxO always holds at least the sum of `amount` over
   milestones still `Pending` or `Approved`, in `asset`.
2. **Pay at most once.** Each milestone leaves the grant at most once, as a
   `Claim` or a `Clawback`, never both. Status changes are one-way.
3. **Fixed terms.** `funder`, `reviewer`, `recipient`, `asset`, every
   `amount` and every `deadline` stay as created. Only one milestone's status
   changes per action.
4. **Right party.** Only the reviewer approves. Only the funder claws back and
   closes. Claimed funds reach only `recipient`.
5. **Deadline.** Approval happens no later than the deadline. Clawback
   happens only after it. The two windows do not overlap.
6. **Genuine state.** The validator trusts a datum only when its UTxO carries
   a grant token, and that token comes only from a `Create` that checked the
   datum.
7. **Pause.** While `pause_protocol` is `True`, no grant action passes. The
   `grant` parameters fix which Settings instance counts. No datum or
   redeemer can change it.
8. **Composability.** The validator does not limit the number of inputs,
   outputs, signers, or other scripts in the transaction.

## Threat model

Each threat has an adversarial test named after it in `on-chain/` (and an
end-to-end case in `off-chain/` where it needs real transactions).

| # | Threat | Attack | Defence |
|---|--------|--------|---------|
| T1 | Double satisfaction | Spend two grants with the same recipient and amount in one tx, with one payout output | Payout tag: output `pay_ix` must carry the spent input's `OutputReference` as its inline datum, so one output satisfies one grant |
| T2 | Double claim | Claim the same milestone twice | `Claim` needs `Approved` and writes `Paid` |
| T3 | Early clawback | Funder takes funds back before the deadline | Validity lower bound `> deadline` |
| T4 | Late approval | Reviewer approves after the deadline, racing a clawback | Validity upper bound `<= deadline` |
| T5 | Clawback of approved work | Funder reclaims a milestone the reviewer approved | `Clawback` needs `Pending` |
| T6 | Fake datum | Send funds with a crafted datum to the script address, then spend it | Spend requires the grant token, minted only by a `Create` that checked the datum |
| T7 | Term tampering | Approve while changing `amount`, `recipient` or another field | Continuing datum must equal the input datum except one status |
| T8 | Value leak | Continuing output keeps less than input minus amount, or drops other assets | Exact value check on the continuing output |
| T9 | Token theft | Move the grant token to another address or a wallet | Continuing output must sit at the same address and keep the token. Burn only through `Finish` |
| T10 | Staking hijack | Continuing output keeps the payment credential and swaps the staking credential | Full address equality |
| T11 | Missing continuing output | Spend the grant with no continuing output | `out_ix` must resolve to a valid continuing output for every action except `Finish` |
| T12 | Settings spoof | Reference a fake Settings UTxO that says "not paused" | Settings NFT policy and name are validator parameters |
| T13 | Datum bloat | Create a grant with thousands of milestones, so later actions run out of budget | `MAX_MILESTONES = 20`, checked at `Create` |
| T14 | Open validity range | Submit with no upper or lower bound to dodge deadline checks | Rules that read a bound require it to be finite |
| T15 | Premature close | Funder closes while milestones are still `Pending` or `Approved` | `Finish` requires all milestones final |
| T16 | Underfunded grant | Create a grant whose locked funds are less than its milestones | `Create` checks locked `asset` >= sum of amounts |
| T17 | Self-referential asset | Fund a grant in its own grant token, locking it forever | `Create` requires `asset.policy_id` to differ from the grant policy |

## Trust assumptions

- The reviewer judges the work honestly. Termul enforces *who* approves and
  *when*, not whether the work is good. An M-of-N smart wallet or a DAO as the
  reviewer spreads that trust.
- The Settings admin can pause every grant. A pause freezes funds, it does not
  move them. Pick an `apply_delay` long enough for grant parties to notice a
  proposed pause.
- Node time comes from the transaction's validity range, which the ledger
  bounds to the current slot. Deadlines are accurate to the slot length.

## Known limits

- One `Close` per transaction: the minting policy expects exactly one grant
  token name to move, so closing several grants takes several transactions.
- Validity bounds are compared by value; whether a bound is inclusive is
  ignored. Both readings keep the approve and clawback windows apart.

## Out of scope

- Partial payout of a milestone.
- Editing milestones after creation (create a new grant instead).
- Disputes and arbitration.
- Vesting of a milestone after approval. A recipient who wants it can lock
  the payout in the library's linear vesting contract.

## Implementation

- Validators: `on-chain/` (Aiken), `grant` validator.
- Transactions: `off-chain/` (MeshJS).
- Compiled validators: `blueprint/plutus.json` (CIP-57 blueprint).
