//// Termul on-chain types. Shared contract between on-chain, tests and
//// off-chain: the shapes and constructor order here fix the Plutus Data
//// encoding. Change them only together with spec/termul.md.

use cardano/address.{Address, Credential}
use cardano/assets.{AssetName, PolicyId}
use cardano/transaction.{OutputReference}

/// Upper bound on milestones per grant (spec T13).
pub const max_milestones = 20

/// Constr 0..3, in this order.
pub type MilestoneStatus {
  Pending
  Approved
  Paid
  Reclaimed
}

/// Constr 0 [amount, deadline, status]. `deadline` is POSIX ms.
pub type Milestone {
  amount: Int,
  deadline: Int,
  status: MilestoneStatus,
}

/// The fund asset. Lovelace is `Asset { policy_id: "", asset_name: "" }`.
/// Constr 0 [policy_id, asset_name].
pub type Asset {
  policy_id: PolicyId,
  asset_name: AssetName,
}

/// Inline datum of a grant UTxO.
/// Constr 0 [funder, reviewer, recipient, asset, milestones].
pub type GrantDatum {
  funder: Credential,
  reviewer: Credential,
  recipient: Address,
  asset: Asset,
  milestones: List<Milestone>,
}

/// Minting redeemer. Create = Constr 0 [seed, out_ix], Close = Constr 1 [].
pub type MintRedeemer {
  Create { seed: OutputReference, out_ix: Int }
  Close
}

/// Spending redeemer.
/// Approve = Constr 0 [ix, out_ix], Claim = Constr 1 [ix, out_ix, pay_ix],
/// Clawback = Constr 2 [ix, out_ix], Finish = Constr 3 [].
pub type SpendRedeemer {
  Approve { ix: Int, out_ix: Int }
  Claim { ix: Int, out_ix: Int, pay_ix: Int }
  Clawback { ix: Int, out_ix: Int }
  Finish
}
