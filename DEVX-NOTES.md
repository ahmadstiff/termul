# DevX notes

Friction we hit while building Termul with
[cardano-init](https://github.com/input-output-hk/cardano-init) and the
[contracts-library](https://github.com/input-output-hk/contracts-library),
each with a suggestion. Versions: Aiken v1.1.24,
`contracts-library-aiken` v0.1.0, `@contracts-library/meshjs` 0.2.0,
`@meshsdk/core` 2.0.1.

## cardano-init scaffold

**Network defaults to preview.** The scaffold (first commit, `98dcb2e`)
writes `CARDANO_NETWORK=preview` to `.env`. This hackathon requires preprod,
so the first change was that line plus the provider setup.
*Suggestion:* a `--network` flag on `cardano-init`, written to `.env` and the
README.

**Outdated Demeter URL.** The scaffold's `off-chain/src/node.ts` built
`https://KEY.cardano-NETWORK.blockfrost-m1.demeter.run/api/v0`. Demeter's
current docs give `https://{key}.{network}.blockfrost-m1.dmtr.host/api/v0`
with `{network}` = `cardano-preprod` etc.
([Demeter Blockfrost docs](https://demeter.run/docs/blockfrost)). The key is
the Blockfrost port's own API key, copied from the port's page; our Demeter
project API key (`dmtr_apikey1…`) was rejected, the port key
(`blockfrost1…`) worked. *Suggestion:* use the `dmtr.host` URL and name the
variable after the port key, e.g. `DEMETER_BLOCKFROST_PORT_KEY`.

**npm only.** The scaffold's off-chain Justfile calls `npm` and `npx`. We
switched the off-chain component to bun (`bun install`, `bun run`, `bunx`)
with no other change; `pre*` scripts in `package.json` still run under
`bun run`. *Suggestion:* detect the package manager from the lockfile, or
accept a flag.

**Mismatched contracts-library versions.** The scaffold pins
`contracts-library-aiken` v0.1.0 in `on-chain/aiken.toml` and
`@contracts-library/meshjs` 0.2.0 in `off-chain/package.json`. The library
README says "each npm release targets the Aiken library at the same version"
([README](https://github.com/input-output-hk/contracts-library#readme)), and a
v0.2.0 tag of the Aiken library exists. Termul only uses `is_authorized` and
reads the Settings datum, and its tests pass with this pair. *Suggestion:*
pin both at the same version.

## Tool installation

**`aikup` leaves `aiken` off `PATH`.** `aikup` (installed from npm, as in
the [installation docs](https://aiken-lang.org/installation-instructions))
puts the compiler in `~/.aiken/bin`, which was not on `PATH`, and the docs do
not mention it. We added `export PATH="$HOME/.aiken/bin:$PATH"` to the shell
profile by hand. *Suggestion:* have `aikup` print that line, or offer to add
it.

**`yaci-devkit --version` starts yaci-cli.** The npm `yaci-devkit` wrapper
handles every call the same way: it kills the process named in
`~/.yaci-cli/yaci-cli.pid` (a running devnet), then spawns `yaci-cli` with the
arguments and writes its PID. So checking the version can stop a running
devnet. *Suggestion:* answer `--version` and `--help` in the wrapper without
touching the PID file.

## Providers

**Koios cannot run pause/unpause.** `chainTime` in
[`off-chain/src/settings.ts`](off-chain/src/settings.ts) reads Blockfrost's
`blocks/latest`. Koios has no such endpoint (`GET
https://api.koios.rest/api/v1/blocks/latest` returns 404; it has `/tip`), so
`pause` and `unpause` need Demeter or Blockfrost.
*Suggestion:* fall back to Koios `/tip` (its `block_time`) when the
provider is Koios. Until then the limit is noted next to `PROVIDER=koios` in
[`off-chain/.env.example`](off-chain/.env.example).

## Testing

**vitest races the devnet faucet.** vitest runs test files in parallel by
default (`fileParallelism: true`,
[vitest docs](https://github.com/vitest-dev/vitest/blob/v2.1.9/docs/config/index.md#fileparallelism)). Our
two integration files topped up wallets from the Yaci faucet at the same time
and one failed with "Topup failed". Fixed with `--no-file-parallelism` in
[`off-chain/package.json`](off-chain/package.json). *Suggestion:* ship the
template with that flag, since every integration file shares one devnet.

**An Aiken `fail` test passes for any rejection.** Our T17 attack (grant
funded in its own token) first passed because the fixture was underfunded,
not because of the self-reference check. *Suggestion:* mutation-check attack
tests: remove the guard, and the test must then fail. A test runner option
that expects a specific trace or error would also help.

**`aiken check -m happy` runs nothing.** The docs show `-m` matching a module
by name ([Aiken tests](https://aiken-lang.org/language-tour/tests)), but a
module file named `happy.test.ak` (module `termul/happy.test`) cannot be
selected by that name: the dot is read as the module/test separator. What
works is `aiken check -m "happy.{..}"`. *Suggestion:* accept the full module
name, or avoid dots in test module names in the template.

## Aiken

**Module and validator with the same name clash.** A lib module
`termul/grant` and a validator named `grant` fail with
`aiken::check::duplicate::name` ("two top-level objects referred to as
'grant'") once the validator file imports the module. Fix: `use termul/grant
as logic` ([`on-chain/validators/grant.ak`](on-chain/validators/grant.ak)).
*Suggestion:* scope validator names apart from imported module names, or
suggest the alias in the error's help text.

## contracts-library

**Settings is not in the blueprint.** The Settings validator ships
precompiled only in `@contracts-library/meshjs`, not in
`blueprint/plutus.json`. A non-Mesh off-chain tool would have to compile it
from `contracts-library-aiken` itself. *Suggestion:* publish the compiled
Settings validators as a CIP-57 blueprint too.

**`settings_typed` needs a single-field constructor.** The value must encode
as `Constr(0, [_])`, so several settings have to be wrapped in one field
([`on-chain/lib/protocol_settings.ak`](on-chain/lib/protocol_settings.ak)).
*Suggestion:* state this in the Settings docs with an example.

**Positive: pluggable authorization.**
`contracts_library/authorization.is_authorized` takes a `Credential`, so the
reviewer can be one key, an M-of-N smart wallet or a DAO (withdraw-0), with no
change to Termul's validator.
