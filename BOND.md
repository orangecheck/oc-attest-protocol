---
title: OC Attest — Bonds
status: Draft
version: 1.4.0-draft
last_updated: 2027-01-02
---

# Bonds **(normative)**

An attestation publishes an address and asks the world to read its balance. A
**bond** does the opposite. One unspent coin privately backs one subject: an
account, a key, an agent. The party that checks the bond learns which coin it
is. Everyone the subject later deals with learns only that a coin of at least
N sats, unspent for at least D days, stands behind them, plus a number that is
the same for the same coin at the same site and different everywhere else.

The coin stays in its holder's wallet. Nobody takes custody of it, and spending
it ends the bond.

Bonds are a draft, additive to OC Attest 2.0. Attestations, their ids and
their verification are unchanged.

## 1. Terminology

- **Coin.** One transaction output, named by its outpoint `<txid>:<vout>`,
  `txid` in the usual display (reversed) byte order, lowercase hex.
- **Holder.** Whoever controls the coin's address and can sign for it.
- **Subject.** What the coin backs. A string the holder chooses and signs, e.g.
  `did:oc:9f3c…`.
- **Registry.** A party that verifies bonds and remembers which coin backs which
  subject. orangecheck's auth host at `ochk.io` is one.
- **Audience.** A site or service that relies on a bond, identified by its
  origin (e.g. `https://example.com`).
- **Tip.** The chain tip a verifier evaluates against: height `H` and block
  hash.

## 2. Bond message

The holder signs exactly these eight lines, each ending in a single LF
(`0x0A`), the last one included. No other lines, no carriage returns, no
trailing spaces.

```
orangecheck-bond
address: <address>
outpoint: <txid>:<vout>
subject: <subject>
nonce: <32 lowercase hex>
issued_at: <YYYY-MM-DDTHH:MM:SSZ>
expires_at: <YYYY-MM-DDTHH:MM:SSZ>
ack: I back this subject with this coin. It stays in my wallet.
```

- `address` is the coin's address, mainnet `bc1…`/`1…`/`3…`, or testnet,
  signet or regtest equivalents. Only addresses that can sign one of §2's
  signatures can bond: P2WPKH, P2SH-P2WPKH and single-key P2TR by BIP-322
  simple or BIP-137, and P2PKH by BIP-137 (SPEC §4). Other types parse but
  never verify.
- `vout` is a decimal integer with no leading zeros.
- `subject` is 1 to 256 printable ASCII characters, no spaces.
- `issued_at` and `expires_at` bound the **signing window**, not the bond.
  Both are real UTC instants; a time that rolls over, such as `T24:00:00Z` or
  February 30, is malformed. A registry SHOULD issue windows of at most 10
  minutes. A verifier MUST reject a window longer than one hour
  (`bond_window_too_long`), so an old signature can't be replayed for years,
  and MUST reject a message outside its window.
- The header line `orangecheck-bond` differs from `orangecheck` (attestations)
  and `orangecheck-auth` (sign-in challenges), so no signature for one can be
  replayed as another.

**Bond id.** `bond_id = lowercase_hex(SHA-256(UTF-8 bytes of the message))`.
The id commits to every field (family invariant 4).

**Signature.** A signature by `address`, base64-encoded, checked exactly as for
attestations (SPEC §4): its bytes decide whether it is BIP-322 simple or a
legacy BIP-137 signature, and it covers the message or the message without its
final LF (SPEC §4.1).

## 3. Verification

To verify a bond at tip `H`, a verifier MUST:

1. Parse the message strictly per §2. Reject anything else as `bond_malformed`.
2. If it expects a particular subject, compare it byte for byte
   (`bond_subject_mismatch`).
3. At registration, reject a window longer than one hour
   (`bond_window_too_long`) and a message outside its window (`bond_expired`,
   `bond_not_yet_valid`). A later re-check (step 6) ignores the window.
4. Verify the signature for `address` over the message, or over the message
   without its final LF, and over no other text (SPEC §4.1, `sig_invalid`).
   Step 1 still parses the message with its final LF, and `bond_id` is still
   its hash. Then judge that signature for `address` under
   [KEY-HOLDER.md](./KEY-HOLDER.md) §8 as SPEC §7.1 step 4 judges an
   attestation's, with no evidence: a refusal is `sig_key_held`, and records
   that could not be read are `sig_key_unread`, which is not a refusal: the
   bond is not registered yet, and the verifier checks again later, while the
   message is still inside its window (step 3) (2.3.0). Step 6 judges it
   again at every re-check.
5. Look up the coin. The output MUST exist (`coin_not_found`), its
   scriptPubKey MUST be `address`'s (`coin_address_mismatch`), it MUST be
   confirmed at some height `h` (`coin_unconfirmed`), and it MUST be unspent
   at `H` (`coin_spent`). A verifier SHOULD require
   `confirmations = H − h + 1 ≥ 6` (`coin_too_recent`).
6. **Re-check.** A bond lasts as long as its coin is unspent and KEY-HOLDER
   §8 does not refuse its signature. Records published after registration
   can change §8's verdict on a signature with no anchor, and a bond's has
   none (KEY-HOLDER §10). A registry MUST re-check once its last check is
   older than its own bound (ochk.io: ten minutes): the coin as step 5 looks
   it up, and the signature as step 4 judges it, against the records as they
   stand at the re-check. A spent coin or a refused signature (`sig_key_held`)
   ends the bond, and a registry MUST NOT vouch for it again. Records that
   could not be read (`sig_key_unread`) are not a refusal: like a chain that
   can't be read, they leave the last check standing. A registry MAY vouch on
   that check, and MUST say in every claim when it was (§5).

The result is `{ bond_id, subject, address, outpoint, sats, confirmed_height:
h, tip: { height: H, hash } }`. The coin's **age** is
`confirmations = H − h + 1` blocks; in days, `floor(confirmations / 144)`.

A bond is one coin. Value spread over several coins does not add up. A holder
who wants a larger bond consolidates first, and the age then restarts. That
is deliberate: age is the expensive part to fake.

## 4. One coin, one subject

A registry MUST NOT let one coin back two subjects at once
(`coin_backs_another_account`), and in this version a subject has at most one
active bond in a registry.

Releasing a bond frees the coin for the same subject at once. It frees the coin
for a different subject only when every claim that carried it has expired: a
registry MUST refuse a coin released by another subject more recently than the
longest lifetime of the claims it issues (`coin_backed_another_recently`;
ochk.io: 30 days). Otherwise one coin could be released and re-bonded to
account after account, each leaving a live claim behind.

Two subjects that a registry has joined into one are one subject. When a
registry joins subject A into subject B, it MUST end A's bond and every session
it issued to A. Once nothing can sign in to A any more, it MAY let the coin that
backed A back B at once, with a new bond message that names B. It MUST NOT do so
when the coin backed any other subject within the wait, one joined into B
included, so a coin follows its holder this way at most once per wait.

A registry MAY refuse coins too small to meet any `sats_floor`
(`coin_too_small`): such a bond tells an audience nothing.

## 5. What an audience sees: the bond claim

A registry that vouches for a subject to an audience (in a sign-in token, an
API response, a header) carries **floors**, not amounts:

```json
"oc_bond": {
  "v": 1,
  "sats_floor": 100000,
  "days_floor": 30,
  "height": 921044,
  "checked_at": 1792200000,
  "nullifier": "5b1d…64 hex…"
}
```

- `sats_floor` is the largest of `1000, 10000, 100000, 1000000, 10000000`
  that the coin's value meets, or `0` if none.
- `days_floor` is the largest of `7, 30, 90, 365` that the coin's age in days
  meets, or `0` if none.
- `height` and `checked_at` (unix seconds) say when the registry last found
  the coin unspent and its signature not refused or unread (§3.6). An
  audience decides how fresh it needs that to be. A registry MAY round both
  down, so that two audiences can't match a holder by the moment of a check, and
  MUST NOT round either up (ochk.io: ten minutes and two blocks). An audience
  that refuses old checks should allow for it.
- `nullifier` is §6's value for this audience.

A registry SHOULD send the claim only to an audience that asked for it. To one
that did not ask, it MAY say so with `"bond_asked": false` beside the claims it
does send, and then it MUST say it for every subject, bonded or not: said only
for the bonded, it would tell the audience what it did not ask. When the
registry can't tell whether an audience asked, it SHOULD send neither. An audience
that starts to ask gets the claim from the next sign-in, not in a token it
already holds.

The claim never carries the address, the outpoint, the exact amount or the
exact age. It is the registry's statement, so its trust anchor is the
registry, named by the token's issuer (family invariant 8). A holder who wants
an audience to check for itself discloses the bond message and signature to
that audience, which then verifies §3 against its own node (family invariant
5). That disclosure reveals the coin to that audience. It can't recompute the
nullifier: only the registry holds that key (§6).

## 6. Nullifier

```
bond_nullifier = lowercase_hex(HMAC-SHA256(
    key  = nullifier_key,
    data = UTF-8("orangecheck-bond-nullifier\n" || audience || "\n" || outpoint)
))
```

- `nullifier_key` is a secret of at least 32 bytes that the registry holds and
  never publishes. It MUST NOT be derived from anything public.
- The key is what keeps the coin hidden. Outpoints are public, so an unkeyed
  hash could be inverted by hashing every unspent output that meets the
  claim's floors, a few minutes' work.
- The same coin at the same audience in the same registry always gives the
  same nullifier: across subjects, across releases and re-bonds. Different
  audiences get unrelated values, and so do different registries.
- A registry keeps its key for good. Rotating it gives every coin a new
  nullifier at every audience, which lifts every ban.
- An audience keeps one account per nullifier. That, not the floors alone, is
  what stops one coin from standing behind many accounts at one site.

**Slashing without custody.** An audience that bans a nullifier has banned the
coin. The holder can't get past the ban by making a new account or rebonding.
The only way is to move the coin. A moved coin is a new outpoint with a new
nullifier, but its age restarts at zero, so it falls back below every
`days_floor` until it ages again. Nothing is confiscated, and nobody holds
anything. The cost of abuse is time.

## 7. Why Bitcoin

Run the family's substitution test. Replace the coin with an Ed25519 key and
nothing is left. A key costs nothing, has no age and cannot be spent away.
Value, unspent age and a public spend that ends the bond only exist because
the coin is a Bitcoin output.

## 8. Privacy

| Party | Learns |
|---|---|
| Registry | address, outpoint, amount, age, subject |
| Audience (claim only) | floors, freshness, nullifier (keyed, so not the coin) |
| Audience (with disclosure) | the bond message: address and outpoint |
| Chain observers | nothing; the signature is never published |

- Use a coin that holds nothing else of yours. Its address, amount and history
  are what the registry learns.
- Audiences can't link one holder across sites through the bond. A registry's
  own account identifiers are outside this specification.

## 9. Security considerations

- **Rental.** A holder can bond their coin to someone else's subject. They
  can only do it for one subject at a time (§4). If that subject abuses an
  audience, the ban falls on the holder's coin there (§6).
- **Account farming.** Releasing and re-bonding one coin to account after
  account is what §4's wait refuses, and an audience that keeps one account
  per nullifier (§6) refuses it again at its own door. Joining accounts is no
  way round it: the subject the coin left is gone, and the coin follows its
  holder at most once per wait (§4). A claim already issued to that subject can
  be presented until it expires, with the same nullifier at the same audience.
- **Fresh coins.** A coin minted for the purpose has no age and meets no
  `days_floor`. Splitting one large coin into many small ones restarts every
  piece's age.
- **Reorgs.** Require confirmations (§3.5). A claim's `height` lets an
  audience discount very recent checks.
- **Stale claims.** A coin can be spent right after a check. `checked_at`
  bounds how stale a claim is; an audience that needs certainty asks for a
  disclosure and checks the coin itself.
- **Late key-holder records.** A record published after registration can
  refuse a bond's signature or leave it unread (KEY-HOLDER §10). Each re-check
  judges the signature again (§3.6), so a refusal ends the bond within the
  registry's bound, and records that can't be read leave `checked_at` at the
  last full check, as a chain that can't be read does.
- **Replay.** The header, the subject and the signing window bind a signature
  to one bond, and the window is at most an hour (§2). A registry SHOULD also
  remember nonces until they expire.
- **Registry honesty.** A registry could vouch for a coin it never checked.
  Disclosure (§5) lets any audience catch that. A future version adds a
  zero-knowledge method (§10) that removes the need to trust the registry
  without revealing the coin.

## 10. Future work (informative)

A `zk` method will let the holder prove "one taproot output in the set of
outputs worth at least N and older than D at tip H is mine". It uses curve-tree
membership proofs with a per-audience key image as the nullifier, so an
audience can verify a bond itself without learning the coin. The bond message,
floors and claim shape above are designed to carry it unchanged.

## 11. Test vectors

`conformance/vectors/tv24.json` to `tv28.json`: a bond message and its id
(tv24), signatures by a public test key (tv25), a wrong signer, an expired
window, a window over an hour and a rolled-over time (tv26), keyed nullifiers
for two audiences under a public test key (tv27), and the floor ladder
(tv28). `tv37`: tv25's P2WPKH bond signed without its final LF, which
verifies with tv25's bond id, and signatures over other texts, which do not.
