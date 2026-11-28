---
title: OrangeCheck — Key Holder Records (proposal)
status: Draft (proposal · not yet normative)
version: 1.0-draft-12
date: 2026-11-28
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
every change of holder by Bitcoin anchors. Every binding carries a signature
by the key it binds, so orangecheck binds only a key it holds. It also states
the rule every verifier applies: a signature by a key orangecheck held is never
read as the person's.

The identity address is never funded (§1), so its weight starts at zero. A
wallet link (§2.6) lets the coins at another of the person's addresses count
for the identity, signed by both keys and checked offline.

## 1. Words

- **Key holder.** Whoever holds an address's identity key: `orangecheck` or
  `user`. This document never says "custody". `FEDERATION-CUSTODY.md` uses
  that word for who holds funds, and the two are different questions about
  different keys.
- **Identity key.** The key behind an account's identity address, a mainnet
  P2WPKH address.
- **The identity address is never funded.** Anyone can pay a mainnet
  address, and while orangecheck holds the key it can spend whatever lands
  there. Nothing pays the identity address, and nothing shows it as a place
  to receive money. Coins count for the identity only through a wallet.
- **Issuer.** orangecheck's issuer address, a mainnet P2WPKH address that
  signs every record (§5).
- **Anchor.** The block height an OpenTimestamps proof of a record's id, or
  of a signed artifact, attests, as checked by the verifier against its own
  header chain.
- **Wallet.** Another address of the person's whose coins count for the
  identity through a wallet link (§2.6). Not a bond: `BOND.md`'s bond backs
  an account privately; a wallet link is public.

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
trust: orangecheck made this key and holds it. The key signed this binding and signs nothing else, so no signature by it before a takeover is the user's.
```

The `trust` line is present exactly when `key_holder` is `orangecheck`, and
its text is fixed. A binding says an address and Nostr key belong to a
did:oc, and who made the key. While `key_holder` is `orangecheck`, the address
is a reserved identity: the key exists, and has signed this binding and
nothing else. Whoever holds the key, the `address` is never funded (§1).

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
and it is the first thing the key signs after its binding.

### 2.3 Retire

```
oc-attest-key:retire:v1
did_oc: did:oc:<32 hex>
address: bc1q…
binding: <the binding's id>
issuer: bc1q…
since_height: <n>
since_block: <64 hex>
reason: own_wallet | merged | deleted | withdrawn
```

Ends a binding orangecheck made and nobody took over. Its key is never used.
`own_wallet`: the account's own wallet address became its identity, so the
key orangecheck made is shredded. It is not a wallet link (§2.6).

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

`since_height` and `since_block` name a block the record was made after. It
is a lower bound that nobody can backdate past.

Whoever makes a record SHOULD name the block 6 below the tip when it is
made, not the tip itself. A reorg can remove a block near the tip, and a
record whose `since_block` is then not your chain's block at `since_height`
is refused for good (§6 step 7). A binding cannot be made again, since its
key signs only that binding (§3.1); a stranded takeover refuses the address
beside any later one (§7); a stranded issuer record refuses every issuer
read (§5). An issuer record SHOULD name its since block at the same depth as
the records the new issuer makes after it: one of those whose `since_height`
is below the issuer record's fails §6 step 5 and never counts. Whoever makes
a record MUST check it against §6 before publishing it. You do not check the
depth.

### 2.6 Wallet link

```
oc-attest-key:wallet-link:v1
did_oc: did:oc:<32 hex>
address: bc1q…
wallet: bc1q…
binding: <the address's binding id>
since_height: <n>
since_block: <64 hex>
ack: The coins at this wallet count for this identity until either key ends the link.
```

The coins at `wallet`, another mainnet P2WPKH address, count for the identity
`address`. Both keys sign it, and no issuer does. It is made in the person's
browser, where both keys are: at takeover with the first receive address of
the account's wallet key, or later with any address the person can sign for.
Only a person who holds the identity key can make one, so a custodial account
never links, and a did:oc alone links nothing. `wallet` is never `address`.
The `ack` line is fixed text a wallet shows before it signs.

### 2.7 Wallet unlink

```
oc-attest-key:wallet-unlink:v1
did_oc: did:oc:<32 hex>
address: bc1q…
wallet: bc1q…
link: <the wallet link's id>
since_height: <n>
since_block: <64 hex>
```

Ends a wallet link, signed by either of its two keys.

## 3. Signatures

```json
{ "record": "<text>", "issuer_sig": "…", "address_sig": "…", "nostr_sig": "…", "ots": "…" }
```

- `issuer_sig`: BIP-322 simple, base64, by the record's `issuer`. On every
  binding, takeover and retire.
- `address_sig`: BIP-322 simple, base64, by the record's `address`; and
  `nostr_sig`: BIP-340, 128 hex, by the `nostr` key over the 32-byte id. On
  every binding, of either key holder, and every takeover (§3.1). A retire
  carries neither.
- An issuer record carries `old_sig` and `new_sig` in their place, BIP-322
  simple by `old` and by `new`.
- `ots`: an OpenTimestamps proof of the id, base64. Optional on the wire; see
  §4.

A wallet link or unlink carries no issuer signature:

```json
{ "record": "<text>", "address_sig": "…", "wallet_sig": "…", "ots": "…" }
```

- `address_sig` and `wallet_sig`: BIP-322 simple, base64, by `address` and
  by `wallet`. A wallet link carries both. A wallet unlink carries either, or
  both: ending a link only ever refuses more, so either key may end it.

An envelope with any other key, or a value that is not a string, is
malformed.

### 3.1 Proof of possession

A binding's `address_sig` and `nostr_sig` show that whoever holds the key it
binds signed it. They limit an issuer to binding keys it holds. A binding
says whose an address is, and a custodial one refuses every signature by it
until a takeover (§8), so the address's own key has to agree, and §7 ignores
a binding that key did not sign.

A key orangecheck makes signs one thing before a takeover: its own binding,
once, at mint, before the key is sealed. The signed text begins
`oc-attest-key:binding:v1`, a header no other record and no verb's message
carries, so the signature passes for nothing else, and §8 refuses every
signature by the address while orangecheck holds its key.

### 3.2 Authorizing a change to the lock

After a takeover the account's secrets are locked under its passkeys, and
under its recovery phrase if the person made that copy (§10, Lock domain).
Every change to what can open the lock needs a fresh signature by the
identity address over this text, beside the account's signed-in session:

```
oc-keys:authorize:v1
did_oc: did:oc:<32 lowercase hex>
address: <lowercase mainnet P2WPKH>
operation: add_passkey | remove_passkey | phrase_copy
credential_id: <unpadded base64url> | -
nonce: <64 lowercase hex>
audience: ochk.io
```

The text has the form of §2: ASCII, LF-separated, one final LF, each field
present once and in exactly this order. It is never published and has no id.

- `operation`: `add_passkey` locks the secrets under a new passkey, which is
  also how a restore by phrase ends; `remove_passkey` drops a passkey and its
  locked copy; `phrase_copy` stores the copy locked under the phrase.
- `credential_id`: the raw credential id of the passkey added or removed,
  unpadded base64url; `-` for `phrase_copy`.
- `nonce`: ochk.io's challenge for this did:oc and operation, 32 random
  bytes. It is good for one check and SHOULD expire within 10 minutes.
- `audience`: always `ochk.io`, the one party that checks it.

A session alone is not enough: whoever held it could lock the secrets under a
passkey of their own, and keep a way in. ochk.io MUST rebuild the text from
its own values (the session's did:oc, the account's identity address, the
operation and credential asked for, and the nonce it issued) and require a
BIP-322 simple signature by `address` over exactly that text, its final LF
included. It MUST refuse unless §7 gives the address `holder: user` under a
binding of that did:oc, a partial read included: before a takeover
orangecheck holds the key, which signs nothing else (§3.1). It MUST refuse
when §7 refuses the address or leaves it unread, since a read that cannot say
who holds the key is never user-held. It MUST accept each nonce once, and
MUST NOT remove the last passkey that opens the lock.

The header is no record's, no verb's and no sign-in's, so the signature
passes for nothing else. It changes nothing in §8: by then the key is the
person's own.

## 4. Anchors order every change

Who held a key when is read from Bitcoin anchors, never from a date anyone
signed. ochk.io stamps every record with OpenTimestamps as it publishes it.
A verifier MUST check the OpenTimestamps proof of every record copy that
carries one against its own header chain, and use the height it attests: a
record of an issuer term that has ended counts by its anchor alone (§5). A
verifier that cannot check them reads no key holder, and says so; it never
reads the address as plain Bitcoin. An anchor at or below the record's own
`since_height` cannot be, and is refused (`bad_anchor`).

Copies of one record may carry different proofs. The earliest anchor among
the copies that verify is the record's anchor, whatever order they were read
in: a later proof of the same text shows nothing earlier.

A takeover's anchor is the block by which the person held the key. Its
`since_height` is the block before which nobody could have made it.

## 5. The issuer

The issuer address is named here before the first record is published. Until
then this draft names none, and the vectors use a placeholder burn key.

The address this document names is the first issuer. You start from it and
follow issuer records that both `old` and `new` signed forward only: out of
each issuer you reach, to the issuer it hands to. A record into an issuer is
never followed, so nothing gives the first issuer one before it. Anything else
published under the issuer tag is ignored. So is a record out of no address
you reach, whatever is wrong with it, since any two keys can sign one.

A hand-over is a record by the old issuer, held to its term as §6 holds any
record. One out of an issuer you reach whose `since_height` is below that
issuer's term is noise. Of the rest, the one with the earliest anchor ends the
term, and one anchored later, or not at all, was made outside it and is noise
too. Refuse every issuer record you hold if two records out of one issuer
share that earliest anchor; if the one that ends a term leads back to an
address already in the chain, or its `since_block` is not your chain's block
at `since_height`; or if a copy of any record out of an issuer you reach whose
`since_block` is your chain's is anchored at or below its `since_height`,
where no proof that verifies can put it. If the records out of the last
issuer you reach have no anchor yet, nobody can say where that term ends: you
hold no issuer terms until one has.

Read the issuer tag (§9) as §7 reads an address's: at least the read floor of
the relays you asked answered in full. Short of the floor, refuse every issuer
record you hold too, whatever you found: a hand-over you missed would leave
the issuer it hands to unknown, and every address that issuer bound would read
as plain Bitcoin. Once you refuse them, or while a hand-over waits for its
anchor, you hold no issuer terms. Then only a binding or takeover whose
`address_sig` verifies for the address could count, and you can check that
signature without terms: an address whose read holds one, or whose account
names a binding, is unread (§8); one whose complete read holds none is plain
Bitcoin, since no binding could count there.

Each issuer's term starts at the `since_height` of the hand-over into it (0
for the first). A term that ended counts only for records anchored at or below
the anchor of the hand-over that ended it. A record outside its issuer's term
is noise (§6, §7). orangecheck MUST NOT publish a hand-over until every record
the old issuer made has a published copy anchored at or below the hand-over's
`since_height`. This is what keeps an address orangecheck bound under the old
issuer from reading as plain Bitcoin (§10). orangecheck MUST NOT publish a
hand-over before its own OpenTimestamps proof is complete either, so no
verifier reads it without its anchor and holds no terms meanwhile.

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
6. a binding or a takeover: `address_sig` is present and verifies for
   `address`, and `nostr_sig` is present and verifies for `nostr`
   (`address_sig_missing`, `address_sig_invalid`, `nostr_sig_missing`,
   `nostr_sig_invalid`). A retire that carries either is refused
   (`custodial_key_signed`);
7. your header chain has a block at `since_height` (`since_unverified`), and
   it is `since_block` (`since_not_on_chain`).

Failing at step 1, 2, 3 or 5 means no issuer you trust signed this text
inside that issuer's term, and the record is noise, whoever else signed it.
That holds for a custodial binding the address's own key signed too: the
owner of a plain address can sign one with a second key of its own, with a
leaked old issuer key, or with the current issuer's key and a `since_height`
below its term. Note whether `address_sig` verifies, whatever else fails: §7
counts a binding or a takeover only when it does.

A wallet link or unlink is checked the same way, with its own signatures in
place of steps 3, 5 and 6: a link's `address_sig` and `wallet_sig` are both
present and verify (`address_sig_missing`, `address_sig_invalid`,
`wallet_sig_missing`, `wallet_sig_invalid`); an unlink carries at least one
(`unsigned`), and each it carries verifies. Note whose signatures verify,
whatever else fails: that tells a broken copy of a real record from noise.

## 7. Who holds an address's key

Read every record published for the address (§9), then:

- **A complete read, or the user's key.** A read is complete when at least
  the read floor of the relays you asked answered in full, each paged to its
  end, and none was cut off. The floor is the number asked, less the write
  quorum of 2, plus one, and never fewer than one: four of five (the same
  floor as OC Pledge SPEC §11 item 15). Short of the floor you may resolve
  `holder: user` from the records you hold, and the result is partial: a
  record you missed could only be a conflict the issuer made, such as a
  second binding, and that would refuse the person's own address. Anything
  else short of the floor is unread, a conflict among the records you hold
  included. It is never refused and never plain Bitcoin. Records may come
  from relays, the artifact's transport, a cache, or ochk.io's list of what
  it issued; you check each one the same way. With no issuer terms (§5), an
  address whose read holds a binding or takeover with a verifying
  `address_sig`, or whose account names a binding, is unread; one whose
  complete read holds none is plain Bitcoin.
- **Ignore noise.** Anyone can publish under the address's tag. A binding or
  a takeover counts only where an issuer you trust and the address's own key
  both signed it (§3.1), inside that issuer's term (§6 step 5); a retire,
  where the issuer did. Anything else is ignored, so the issuer alone cannot
  bind an address, and no key outside its term can refuse one.
- **Fail closed.** A record that counts is held once any copy of it
  verifies. If no copy does, the address is refused, never read as having no
  record.
- **No record.** With no binding, the address is plain Bitcoin. A binding the
  account itself names, as its did:oc record does, exists whether you found
  it or not.
- **One history.** Exactly one binding and at most one takeover, which names
  the binding's id, matches its did:oc and Nostr key, and has a
  `since_height` not below the binding's. Only a binding with
  `key_holder: orangecheck` is taken over. Anything else refuses the address.
- **Retires.** Only the issuer signs a retire, so it counts only against the
  binding with `key_holder: orangecheck` it names. One that names another
  binding, or a `user` binding, has no effect, whether it verifies or not.
  With no takeover, at most one counts, matching the binding's did:oc, with a
  `since_height` not below the binding's; anything else refuses the address.
- **Takeover against retire.** A retire counts against a takeover only when
  its anchor is at or below the takeover's `since_height`: it existed before
  the takeover could be made, and the address is refused. Otherwise the
  takeover stands and the retire has no effect, whatever it says.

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
| unread (§5 or §7) | any | unread |
| refused (§5 or §7) | any | refuse |
| no record | any | accept: plain Bitcoin |
| any | not a height, or `madeAfter ≥ anchoredAt` | refuse |
| a `key_holder: orangecheck` binding, whoever holds it now | `anchoredAt <` the binding's own anchor | accept: plain Bitcoin, from before any record |
| retired | any | refuse |
| `orangecheck` | any, a live sign-in included | refuse |
| `user` from the start | any | accept |
| taken over | `anchoredAt ≤` the takeover's `since_height` | refuse: orangecheck held the key |
| taken over | `live`, or `madeAfter ≥` the takeover's anchor | accept |
| taken over | anything else | accept |
| any, from a partial read (§7) | a refusal above, but for the evidence's own | unread |

**Unread** means the records were not read in full. It is never final: a verb
MUST NOT read it as plain Bitcoin, and MUST NOT refuse the artifact for it.
Each verb says what it does meanwhile (its signature is not yet checked).
Anyone can cut a read short (§10, Noise), so a refusal on it would be a
refusal anyone could hand out. A refusal comes only from records that
conflict or that no copy of verifies, and each of those needs an issuer's
signature. A partial read can accept a signature by the user's key and
nothing else, and refuses evidence that cannot be true as any read does.

A signature anchored above the takeover's `since_height` but at or below the
takeover's own anchor is in an ambiguous window and is accepted, which adds
nothing beyond the named residual (§10). So is a signature with no anchor.
A signature anchored below a custodial binding's own anchor existed before
any record, and no key orangecheck holds signed before then (§10, Published
before shown). It is plain Bitcoin. A binding with no anchor gives this to
nothing. One outside its issuer's term is noise (§6), and changes no
verdict.

Every verb applies this rule to every signature by an address that has a
binding: Attest attestations, Lock and Chat device binds, Stamp stamps,
Agent delegations, Vote ballots, Pledge pledges, and ochk.io sign-in. Each
passes the evidence its artifact carries. ochk.io sign-in refuses an address
orangecheck holds until its takeover exists.

### 8.1 Wallet links

**Which identity a wallet backs.** Read every record published under the
wallet's `oc-attest-key:<wallet>` tag (§9), then:

- **A complete read only.** The read must reach the floor of §7, whatever it
  found: a link or unlink you missed could only make another link count
  wrongly. Short of the floor, the wallet backs nobody you can name, and is
  refused.
- **Ignore noise.** A copy its own keys did not sign is ignored. A link both
  keys signed, or an unlink signed by the wallet or by its link's identity,
  counts once any copy verifies; if none does, the wallet is refused. Copies
  of one unlink may be signed by different keys: it is signed by every key
  that signed a copy that verifies.
- **Anchors order links.** A link counts from its anchor; one not yet
  anchored does not count yet. One identity at a time, in anchor order: a
  link anchored while another is in force never counts, not even after that
  one ends, and two anchored in one block with none in force never count.
- **Unlinks.** An unlink ends its link at the unlink's anchor. Asked about
  now, any unlink ends it, anchored or not. An unlink the wallet signed, of a
  link you do not hold, refuses the wallet. One signed only by an identity,
  of a link you do not hold, is ignored: anyone can sign for their own
  address.
- **At a height.** Asked about the block at a height instead of now, only
  links and unlinks anchored at or below it count.

**Whether it counts for an identity.** Given that, and the key holders of
the identity and of the wallet (§7):

| Case | Verdict |
|---|---|
| any of the three unread, and none refused | unread |
| any of the three refused | refuse |
| the wallet backs no identity | refuse: not linked |
| it backs another identity | refuse |
| your complete read of the identity holds no binding, though the link names one | refuse |
| the link names another did:oc or binding than the identity's | refuse |
| its `since_height` is below the takeover's | refuse: orangecheck held the key |
| its `address_sig` fails §8 at the later of the link's anchor and the binding's, `since_height` as `madeAfter` (the link names the binding, so it is never from before it) | refuse |
| its `wallet_sig` is unread under §8 the same way | unread |
| its `wallet_sig` fails §8 the same way, as when the wallet is itself an address orangecheck holds | refuse |
| otherwise | accept |

A linked wallet's coins then weigh for the identity as they weigh for the
wallet's own address: through an attestation by the wallet address,
re-resolved against the chain. The verbs that weigh a bond say where they
accept one by a linked wallet.

## 9. Publication

Kind 30078, the kind SPEC §6.1 already uses; no new kind.

| Tag | Value |
|---|---|
| `d` | `oc-attest-key:<address>:<id>`; an issuer record `oc-attest-key:issuer:<id>` |
| `t` | `oc-attest-key:<address>`, the tag a reader asks for (`#t`); none on an issuer record |
| `t` | `oc-attest-key`; an issuer record `oc-attest-key-issuer` |

A wallet link or unlink has `d` = `oc-attest-key:<wallet>:<id>` and a `t`
tag `oc-attest-key:<wallet>`, one `oc-attest-key:<identity address>`, and
`oc-attest-key`.

An issuer record names no one address, so it has exactly two tags: `d` =
`oc-attest-key:issuer:<id>` and `t` = `oc-attest-key-issuer`, the issuer tag
§5 reads. It carries no `oc-attest-key:<address>` tag and no `oc-attest-key`
tag (vector `kn01`).

No `t` tag is a bare address. SPEC §6.2's address query asks for the bare
address, so it returns attestations and never these records.

The event's content is the envelope (§3). The `d` tag carries the record's
own id, so no record replaces another, even under one publishing key.

Every record goes out under a fresh Nostr key made for it and dropped once
it has signed the event, as the host's records do in oc-chat SPEC §8.6. None
goes out under orangecheck's service key or the person's own. A record's
trust rests on its `issuer_sig` and `address_sig` (§3), never on who
published it, and a publishing key that was kept and then leaked could
replace a record on any relay that keeps only the newest event for a
pubkey, kind and `d` tag. Under a dropped key a record can never be replaced
or withdrawn either, so whoever makes one MUST check the finished envelope
against §5 or §6 (an issuer record against §5), under its own issuer terms
and header chain, and MUST NOT publish one that fails. ochk.io publishes every record to at least two of
the relays verifiers ask.

## 10. Security

- **Published before shown.** ochk.io publishes and stamps an address's
  binding before the address is first shown to anyone. So no signature by
  the address can predate its record. Withholding a record only matters if
  orangecheck misbehaves, and the fail-closed reads of §7 bound even that:
  a did:oc that names its binding cannot lose it. It is also why §8 accepts
  a signature anchored below a custodial binding's anchor. What remains is a
  signature orangecheck made before its own binding was anchored: misconduct
  in the first hours of a key no one else yet knows, tied to no did:oc.
- **Possession.** Every binding carries a signature by the key it binds
  (§3.1), so the issuer binds only a key it holds. Nothing the issuer signs
  alone refuses an address whose key it never held: a binding or takeover
  without the address's signature is noise, and a retire counts only against
  the custodial binding it names, before any takeover (§7).
- **The trust is named.** The issuer is a named address (§5). The custodial
  binding says orangecheck holds the key, which signs that binding and
  nothing else. The
  takeover says orangecheck held the key until the takeover was anchored, and
  that its deletion cannot be proven.
- **The residual.** orangecheck could keep a copy of a key it made. Nothing
  here can show it did not. A signature after the takeover could be
  orangecheck's, and §8 accepts it anyway, because refusing it would refuse
  the person's too. A kept copy could also sign a second binding, which
  refuses the address. This is why the identity address is never funded
  (§1).
- **A retire held back.** The issuer alone signs a retire, so it can sign one
  for a custodial binding, anchor it at or below the `since_height` of a
  takeover that has not been made yet, keep it back, and publish it after the
  takeover. That refuses the person's address (§7). It cannot make any
  signature count: a retire only ever refuses.
- **No anchors, no ended terms.** A custodial binding from an issuer term
  that has ended counts only with an anchor inside that term (§5); without
  one it is noise. A verifier that skips §4's anchor check does not conform:
  it would read every address bound in an ended term as plain Bitcoin, so
  signatures by orangecheck's copy of the key would count as the person's.
  One that cannot check anchors reads no key holder (§4).
- **Noise.** Records anyone publishes under an address's tag are ignored
  unless a trusted issuer signed them, and a binding or takeover unless the
  address's own key did too (§7). A custodial binding that no issuer you
  trust signed is ignored the same way, so the owner of a plain address
  cannot make verifiers refuse it. Ignored records still have to be read: a
  read pages every relay to its end, so a flood under an address's tag that
  gets a read cut off leaves it short of the floor, and the address is
  unread until a complete read, unless the records in hand give the user's
  key (§7). Issuer records off the walk from the named issuer are ignored
  whatever they say (§5), so two keys of one's own cannot refuse the issuer
  terms. They still have to be read too: a flood under the issuer tag that
  cuts issuer reads off leaves a verifier with no issuer terms, and every
  bound address is unread at every verifier reading those relays until a
  complete read. The owner of a plain address can sign a binding of its own
  and so make that address unread while the issuer tag is flooded: a delay,
  never a refusal.
- **The issuer's key.** A record counts only inside its issuer's term (§5),
  so a leaked old issuer key adds nothing after its term, even with an
  address's owner; neither does the current key with a `since_height` below
  its term. A hand-over is held to the same rule: one out of an ended term is
  noise, and none into an issuer is followed, so no key moves where a term
  starts or ends after the fact. Inside a term, the issuer's key and the
  address's own can make a late custodial binding. That refuses the address,
  and §8 keeps every signature anchored below the binding's anchor as plain
  Bitcoin. The current key can also make a hand-over of its own. If that one
  is anchored first, the term ends at its anchor and the address it names is
  an issuer from its `since_height` on, until a later draft names a new first
  issuer. It can leave every bound address unread as well, with two
  hand-overs anchored in one block or one back to an earlier issuer; that is
  never plain Bitcoin. A hand-over of its own with no anchor yet leaves them
  unread too (§5), but only until it is anchored: OpenTimestamps takes any
  digest from anyone, so anyone holding the published hand-over can anchor
  it within hours, and its signer cannot hold that open. Beyond the current
  key, the residual is a breach of §5's rule on the old records: a record the
  old issuer made with no copy anchored in its term is noise, so an address
  orangecheck bound with it reads as plain Bitcoin. When an issuer key is
  compromised, the hand-over still waits for the old records' anchors, a
  matter of hours. In that window the owner and the leaked key can make
  in-term late bindings, and §8 narrows them the same way.
- **Order.** Every ordering comes from anchors and block hashes, never from
  a signed date (§4).
- **One wallet, one identity at a time.** A wallet's coins count for at most
  one identity at any height (§8.1). Only the wallet's key makes a link, so
  nobody else can tie a wallet to an identity or block it; hiding a link of
  one's own only moves the wallet's history, and never makes it back two
  identities at once.
- **A wallet still signs as itself.** Its coins then weigh for its own
  address and for the identity it backs. A verifier that counts people,
  not addresses, treats a linked pair as one.
- **A link is public.** Anyone can see which wallet backs which identity.
  Someone who wants coins to back an account without publishing them uses
  `BOND.md`'s bond instead.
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
reference implementation in `keys/src/records.ts` and `keys/src/authorize.ts`:
records (`kr01`–`kr15`), issuer terms (`ki01`–`ki11`), key holder (`kh01`–`kh22`), signatures
(`ks01`–`ks10`), wallet records (`kw01`–`kw06`), wallet links (`kb01`–`kb16`)
and their broken copies (`kc01`–`kc06`), publication tags (`kn01`–`kn02`,
which never include a bare address), and lock authorizations (`ka01`–`ka03`).
Among them: a bound address
whose record cannot be fetched, or read short of the floor, is unread, never
refused (`kh06`, `ks07`), unless the records in hand give the user's key
(`kh21`, `ks09`); records that conflict refuse (`ks08`); an issuer record off the walk is ignored, and one on it
anchored at its own since block refuses (`ki07`, `ki08`), and an issuer read
short of the floor resolves no terms (`ki09`); a hand-over into the first
issuer is never followed (`ki02`); a hand-over not yet anchored leaves no
terms until it is (`ki10`); of two hand-overs out of one issuer the earliest
anchored ends its term and the other is noise, and two at one anchor refuse
(`ki11`); a copy whose anchor the
verifier did not check refuses the read, never plain Bitcoin (`kh14`,
`kr14`, `kw05`, `ki08`, `kb07`); a custodial binding outside
its issuer's term, or one no trusted issuer signed, is noise whatever the
address's own key signed (`kh14`, `kh18`, `kh22`); with no issuer terms an address whose
read holds a binding or takeover it signed is unread, and any other read is
plain Bitcoin (`kh20`); an address with no
record is plain Bitcoin (`kh05`, `ks06`); a signature anchored before the
takeover is refused (`ks02`), and one anchored below the custodial binding's
anchor is plain Bitcoin (`ks10`); a takeover with no binding before it is refused
(`kh07`); a binding without its proof of possession is refused (`kr06`) and,
alone, leaves the address plain Bitcoin (`kh16`); a custodial key's mint-time
signatures pass for no other record (`kr15`, `kw06`); a retire of a `user`
binding, or after a takeover, has no effect (`kh17`); a link signed while
orangecheck held the identity key, or from
before the takeover, is refused (`kb03`, `kb04`); one wallet backs one
identity at a time (`kb09`, `kb10`). Every key in the file is a disclosed
burn key.

## 12. Open questions

- The issuer address (§5).
- The matching rules in OC Stamp, OC Agent and OC Pledge, where a bond counts
  for its signer, are drafted separately.
