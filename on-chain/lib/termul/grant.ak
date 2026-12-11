//// Termul validation logic (spec/termul.md). Pure predicates, so tests in
//// lib/ can call them directly; validators/grant.ak is a thin wrapper.
////
//// CONTRACT: the signatures below are fixed. Tests (lib/termul/*.test.ak)
//// and the validator wrapper depend on them.

use cardano/assets.{AssetName, PolicyId}
use cardano/transaction.{OutputReference, Transaction}
use termul/types.{GrantDatum, MintRedeemer, SpendRedeemer}

/// Asset name of the grant token created from `seed`:
/// blake2b_256(cbor.serialise(seed)).
pub fn grant_token_name(seed: OutputReference) -> AssetName {
  todo @"grant_token_name"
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
  todo @"validate_mint"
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
  todo @"validate_spend"
}
