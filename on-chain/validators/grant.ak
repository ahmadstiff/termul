use cardano/assets.{AssetName, PolicyId}
use cardano/transaction.{OutputReference, Transaction}
use termul/grant as logic
use termul/types.{GrantDatum, MintRedeemer, SpendRedeemer}

// Termul grant escrow (spec/termul.md). One script, two roles: the minting
// policy of grant tokens and the spending validator of grant UTxOs. The logic
// lives in lib/termul/grant.ak.
// Blueprint titles: "grant.grant.mint", "grant.grant.spend".

validator grant(settings_policy: PolicyId, settings_token_name: AssetName) {
  mint(redeemer: MintRedeemer, policy_id: PolicyId, tx: Transaction) {
    logic.validate_mint(
      settings_policy,
      settings_token_name,
      redeemer,
      policy_id,
      tx,
    )
  }

  spend(
    datum: Option<GrantDatum>,
    redeemer: SpendRedeemer,
    own_ref: OutputReference,
    tx: Transaction,
  ) {
    expect Some(datum) = datum
    logic.validate_spend(
      settings_policy,
      settings_token_name,
      datum,
      redeemer,
      own_ref,
      tx,
    )
  }

  else(_) {
    fail
  }
}
