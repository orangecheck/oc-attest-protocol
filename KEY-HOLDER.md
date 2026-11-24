---
title: OrangeCheck — Key Holder Records (proposal)
status: Draft (proposal · not yet normative)
version: 1.0-draft-1
date: 2026-11-24
companion-to: SPEC.md
audience: engineers building ochk.io accounts, and every verifier of a signature by an ochk.io address
---

# OC Attest — Key Holder Records

> **Status: proposal.** Not normative. Nothing in SPEC.md changes: an address
> with no record here is plain Bitcoin, and every check SPEC.md describes
> applies to it as written.

## 0. Why this exists

An ochk.app account can start without a passkey. Then orangecheck makes the
account's identity key and holds it, until the person takes it over in their
own browser. A verifier that sees only a BIP-322 signature by the address
cannot tell which of the two made it.

This companion names who holds an address's identity key, in public records
that anyone can check with a Bitcoin node and a BIP-322 verifier, and orders
every change of holder by Bitcoin anchors. It also states the rule every
verifier applies: a signature by a key orangecheck held is never read as the
person's.

## 1. Words

- **Key holder.** Whoever holds an address's identity key: `orangecheck` or
  `user`. This document never says "custody". `FEDERATION-CUSTODY.md` uses
  that word for who holds funds, and the two are different questions about
  different keys.
- **Identity key.** The key behind an account's identity address, a mainnet
  P2WPKH address. No money is ever kept under it.
- **Issuer.** orangecheck's issuer address, a mainnet P2WPKH address that
  signs every record (§5).
- **Anchor.** The block height an OpenTimestamps proof of a record's id, or
  of a signed artifact, attests, as checked by the verifier against its own
  header chain.

Unlike `FEDERATION-CUSTODY.md` §2, nothing here adds a field to the
attestation envelope. The records stand beside attestations, signed and
published on their own.

## 2. Records

Each record is ASCII text: LF-separated lines, one final LF, no CR, each
field present once and in exactly the order shown, nothing padded. Its id is
the lowercase hex SHA-256 of that text. Signatures travel beside the text,
never inside it, so the id is the one the envelope has with its signatures
emptied.

### 2.1 Binding

```
oc-attest-key:binding:v1
did_oc: did:oc:<32 lowercase hex>
address: <lowercase mainnet P2WPKH>
nostr: <64 hex, x-only>
key_holder: orangecheck | user
issuer: <lowercase mainnet P2WPKH>
since_height: <decimal, no leading zero>
since_block: <64 hex, RPC byte order>
trust: orangecheck made this key and holds it. It signs nothing with it, so no signature by it before a takeover is the user's.
```

The `trust` line is present exactly when `key_holder` is `orangecheck`, and
its text is fixed. A binding says an address and Nostr key belong to a
did:oc, and who made the key. While `key_holder` is `orangecheck`, the address
is a reserved identity: the key exists and signs nothing.

### 2.2 Takeover

```
oc-attest-key:takeover:v1
did_oc: did:oc:<32 hex>
address: bc1q…
nostr: <64 hex>
binding: <the binding's id>
key_holder: user
issuer: bc1q…
since_height: <n>
since_block: <64 hex>
trust: orangecheck held this key until this record was anchored and says it deleted its copy. That cannot be proven.
```

The person holds the key from here on. The binding stays: an address that
orangecheck made keeps that history for good, and is never read as the
person's from the start. The takeover is made in the person's own browser,
and it is the first thing the key ever signs.

### 2.3 Retire

```
oc-attest-key:retire:v1
did_oc: did:oc:<32 hex>
address: bc1q…
binding: <the binding's id>
issuer: bc1q…
since_height: <n>
since_block: <64 hex>
reason: wallet_linked | merged | deleted | withdrawn
```

Ends a binding orangecheck made and nobody took over. Its key is never used.

### 2.4 Issuer

```
oc-attest-key:issuer:v1
old: bc1q…
new: bc1q…
since_height: <n>
since_block: <64 hex>
```

Hands the issuer role from `old` to `new`, which differ (§5).

### 2.5 Since

`since_height` and `since_block` name a block the record was made after: the
tip when it was made. It is a lower bound that nobody can backdate past.

## 3. Signatures

```json
{ "record": "<text>", "issuer_sig": "…", "address_sig": "…", "nostr_sig": "…", "ots": "…" }
```

- `issuer_sig`: BIP-322 simple, base64, by the record's `issuer`. On every
  binding, takeover and retire.
- `address_sig`: BIP-322 simple, base64, by the record's `address`; and
  `nostr_sig`: BIP-340, 128 hex, by the `nostr` key over the 32-byte id. On a
  `user` binding and a takeover only. A key orangecheck holds signs nothing,
  so a binding with `key_holder: orangecheck` and a retire carry neither.
- An issuer record carries `old_sig` and `new_sig` in their place, BIP-322
  simple by `old` and by `new`.
- `ots`: an OpenTimestamps proof of the id, base64. Optional on the wire; see
  §4.

An envelope with any other key, or a value that is not a string, is
malformed.

## 4. Anchors order every change

Who held a key when is read from Bitcoin anchors, never from a date anyone
signed. ochk.io stamps every record with OpenTimestamps as it publishes it.
You check the proof against your own header chain and use the height it
attests. An anchor at or below the record's own `since_height` cannot be,
and is refused (`bad_anchor`).

A takeover's anchor is the block by which the person held the key. Its
`since_height` is the block before which nobody could have made it.

## 5. The issuer

The issuer address is named here before the first record is published. Until
then this draft names none, and the vectors use a placeholder burn key.

You start from the address this document names, and follow every issuer
record that both `old` and `new` signed, back to the issuers before it and on
to any after it. Anything else published under the issuer tag is ignored. Two
records out of one address, or two into one, a record leading back to an
address already in the chain, a record whose `since_block` is not your
chain's block at `since_height`, or an anchor at or below its
`since_height`, refuse every issuer record you hold.

Each issuer's term starts at the `since_height` of the record that handed the
role to it (0 for the first). A term that ended counts only for records
anchored at or below the anchor of the record that ended it, or at or below
its `since_height` where that record has no anchor. orangecheck hands over
only once every record the old issuer made is anchored.

## 6. Verifying a record

Offline, stopping at the first failure:

1. the envelope's shape (`malformed`);
2. the text is a binding, takeover or retire in canonical form
   (`not_canonical`);
3. its `issuer` is in an issuer term you hold (`issuer_unknown`), and
   `issuer_sig` verifies for it (`issuer_sig_invalid`);
4. the anchor, if you have one, is above `since_height` (`bad_anchor`);
5. `since_height` is not below the start of the issuer's term
   (`issuer_not_yet`), and a term that ended has an anchor that puts the
   record inside it (`issuer_retired`);
6. a `user` binding or a takeover: `address_sig` is present and verifies for
   `address`, and `nostr_sig` verifies for `nostr` (`address_sig_missing`,
   `address_sig_invalid`, `nostr_sig_invalid`). Any other record that carries
   either is refused (`custodial_key_signed`);
7. your header chain has a block at `since_height` (`since_unverified`), and
   it is `since_block` (`since_not_on_chain`).

Failing at step 1, 2, 3 or 5 means no issuer you trust signed this text.

## 7. Who holds an address's key

Read every record published for the address (§9), then:

- **Ignore noise.** Anyone can publish under the address's tag. A copy that
  no issuer you trust signed is ignored.
- **Fail closed.** A record that a trusted issuer signed counts once any copy
  of it verifies. If no copy does, the address is refused, never read as
  having no record.
- **No record.** With no binding, the address is plain Bitcoin, but only when
  your read was complete: at least the read floor of the relays you asked
  answered in full, each paged to its end, and none was cut off. The floor is
  the number asked, less the write quorum of 2, plus one, and never fewer
  than one: four of five (the same floor as OC Pledge SPEC §11 item 15).
  Short of the floor, the address is refused. A binding the account itself
  names, as its did:oc record does, exists whether you found it or not.
- **One history.** Exactly one binding; at most one takeover and at most one
  retire. Each names the binding's id, matches its did:oc (a takeover its
  Nostr key too), and has a `since_height` not below the binding's. Only a
  binding with `key_holder: orangecheck` is taken over or retired. Anything
  else refuses the address.
- **Takeover against retire.** A retire counts against a takeover only when
  its anchor is at or below the takeover's `since_height`: it existed before
  the takeover could be made, and the address is refused. Otherwise the
  takeover stands and the retire has no effect.

The result keeps who made the key (`born`) beside who holds it now (`holder`:
`orangecheck`, `user` or `retired`). Holding no takeover is not proof that
none exists, so `holder: orangecheck` means "as far as these records show",
which only ever refuses more.

## 8. The rule every verifier applies

For a signature that already verifies for the address, with what you know of
when the signed artifact was made: `anchoredAt`, the height of its anchor (it
existed by then); `madeAfter`, a block whose hash it commits to (it was made
after); or `live`, an answer to a challenge you issued after resolving §7.

| Key holder | Evidence | Verdict |
|---|---|---|
| refused (§7) | any | refuse |
| no record | any | accept: plain Bitcoin |
| any | not a height, or `madeAfter ≥ anchoredAt` | refuse |
| retired | any | refuse |
| `orangecheck` | any, a live sign-in included | refuse |
| `user` from the start | any | accept |
| taken over | `anchoredAt ≤` the takeover's `since_height` | refuse: orangecheck held the key |
| taken over | `live`, or `madeAfter ≥` the takeover's anchor | accept |
| taken over | anything else | accept |

A signature anchored above the takeover's `since_height` but at or below the
takeover's own anchor is in an ambiguous window and is accepted, which adds
nothing beyond the named residual (§10). So is a signature with no anchor.

Every verb applies this rule to every signature by an address that has a
binding: Attest attestations, Lock and Chat device binds, Stamp stamps,
Agent delegations, Vote ballots, Pledge pledges, and ochk.io sign-in. Each
passes the evidence its artifact carries. ochk.io sign-in refuses an address
orangecheck holds until its takeover exists.

## 9. Publication

Kind 30078, the kind SPEC §6.1 already uses; no new kind.

| Tag | Value |
|---|---|
| `d` | `oc-attest-key:<address>:<id>`; an issuer record `oc-attest-key:issuer:<id>` |
| `t` | the address, so SPEC §6.2's address query returns the records |
| `t` | `oc-attest-key`; an issuer record `oc-attest-key-issuer` |

The event's content is the envelope (§3). The `d` tag carries the record's
own id, so no record replaces another, even under one publishing key.
Bindings, retires and issuer records go out under orangecheck's service Nostr
key; a takeover goes out under the person's own Nostr key. ochk.io publishes
every record to at least two of the relays verifiers ask.

## 10. Security

- **Published before shown.** ochk.io publishes and stamps an address's
  binding before the address is first shown to anyone. So no signature by
  the address can predate its record. Withholding a record only matters if
  orangecheck misbehaves, and the fail-closed reads of §7 bound even that:
  a did:oc that names its binding cannot lose it.
- **The trust is named.** The issuer is a named address (§5). The custodial
  binding says orangecheck holds the key and signs nothing with it. The
  takeover says orangecheck held the key until the takeover was anchored, and
  that its deletion cannot be proven.
- **The residual.** orangecheck could keep a copy of a key it made. Nothing
  here can show it did not. A signature after the takeover could be
  orangecheck's, and §8 accepts it anyway, because refusing it would refuse
  the person's too. This is why no money is ever kept under the identity key.
- **Noise.** Records anyone publishes under an address's tag are ignored
  unless a trusted issuer signed them (§7).
- **The issuer's key.** A record by a retired issuer counts only where its
  anchor puts it inside that issuer's term (§5), so a leaked old key cannot
  add records later.
- **Order.** Every ordering comes from anchors and block hashes, never from
  a signed date (§4).
- **Lock domain.** The account's own keys are locked under a passkey's PRF
  output. Its salt and additional data assume the lock runs on the key
  frame's own host (keys.ochk.app), not ochk.io: the output is bound to the
  RP ID the passkey was made under.
- **The Ed25519 test.** Swap the address for an Ed25519 key and the records
  lose their anchors to the chain, their since blocks and the BIP-322 identity
  every verb already checks. Bitcoin is load-bearing.

## 11. Test vectors

`keys/test-vectors/keys-v1.json` in
[`oc-packages`](https://github.com/orangecheck/oc-packages), with the
reference implementation in `keys/src/records.ts`: records (`kr01`–`kr14`),
issuer terms (`ki01`–`ki06`), key holder (`kh01`–`kh14`), signatures
(`ks01`–`ks07`) and publication tags (`kn01`). Among them: a bound address
whose record cannot be fetched is refused (`kh06`, `ks07`); an address with no
record is plain Bitcoin (`kh05`, `ks06`); a signature anchored before the
takeover is refused (`ks02`); a takeover with no binding before it is refused
(`kh07`). Every key in the file is a disclosed burn key.

## 12. Open questions

- The issuer address (§5).
- The matching rules in OC Stamp, OC Agent and OC Pledge, where a bond counts
  for its signer, are drafted separately.
