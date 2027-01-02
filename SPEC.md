---
title: OrangeCheck Protocol — Specification
status: Stable (Normative)
version: 2.4.0
license: MIT
audience: engineers implementing issuers/verifiers/wallet integrations
conformance: REQUIRED sections are marked **(normative)**
---

# OrangeCheck Protocol — Specification

This document defines the **normative** requirements for producing, publishing, and verifying OrangeCheck attestations. Normative keywords **MUST / SHOULD / MAY** follow RFC‑2119.

> **Scope.** OrangeCheck is a portable, multi-protocol Bitcoin **sybil-resistance primitive** — not a reputation system. Attestations prove Bitcoin address control, bind to external identities (Nostr, DNS, Twitter, etc.), and are published to decentralized networks for universal discovery and verification.

---

## 1) Terminology **(normative)**

- **Attestation** — A cryptographically signed proof of Bitcoin address control with bound identities
- **Attestation ID** — Deterministic identifier: `SHA-256(canonical_message)` encoded as lowercase hex (64 chars)
- **Address** — Bitcoin singlesig address:
  - **Mainnet:** `P2WPKH (bc1q…)`, `P2TR (bc1p…)`, `P2SH-P2WPKH (3…)`, or `P2PKH (1…)`
  - **Testnet/Signet:** `P2WPKH (tb1q…)`, `P2TR (tb1p…)`, `P2SH-P2WPKH (2…)`, or `P2PKH (m…/n…)`
  - A `3…` or `2…` address signs only as P2SH-P2WPKH, one key nested in P2SH, and a `bc1p…` or `tb1p…` address only by its key path (§4)
- **Message** — canonical UTF‑8 text per §2
- **Scheme** — how a signature is checked: `bip322` (BIP-322 simple) or `legacy` (BIP-137). The signature's bytes decide it (§4); a `scheme` field or parameter is a label
- **UTXO** — confirmed, unspent transaction output at `addr` at verification time
- **RP** — relying party (site/app interpreting the attestation)
- **Identity Binding** — Cryptographic link between Bitcoin address and external identity (Nostr, DNS, Twitter, GitHub, etc.)

---

## 2) Canonical Message **(normative)**

A **text** message with **LF** line endings and **exactly one trailing LF**. Field **order and wording are fixed**.

### 2.1 Core (7 lines)

```
orangecheck
identities: <IDENTITY_BINDINGS>
address: <BITCOIN_ADDRESS>
purpose: portable reputation attestation (non-custodial)
nonce: <RANDOM_16B_HEX_LOWER>
issued_at: <ISO8601_UTC_Z>
ack: I attest control of this address and bind it to my identities.
```

**Rules**
- **Line 1:** `orangecheck` — MUST be exact literal (no version number)
- **Line 2:** `identities:` — Multi-protocol identity bindings (see §2.1.1). Empty allowed.
- **Line 3:** `address:` — MUST be **mainnet** singlesig (see §1). Non‑mainnet MUST be rejected unless `network: testnet` or `network: signet` extension is present.
- **Line 4:** `purpose:` — MUST be exact literal above
- **Line 5:** `nonce:` — 16 random bytes encoded as **32 lowercase hex**
- **Line 6:** `issued_at:` — RFC‑3339 / ISO‑8601 UTC with `Z`
- **Line 7:** `ack:` — MUST be exact literal above

Issuers MUST prevent edits to wording/order after generation and MUST include exactly one trailing LF.

### 2.1.1 Identity Bindings Format **(normative)**

The `identities:` field contains comma-separated protocol-prefixed identifiers:

**Format:** `protocol:identifier[,protocol:identifier...]`

**Registered Protocols:**
- `nostr:npub1...` — Nostr public key (bech32 npub format, 63 chars)
- `dns:example.com` — DNS domain
- `x:@username` — X handle. Supersedes the v0 `twitter:` registration; legacy `twitter:` bindings remain valid and verifiers SHOULD treat them as `x:`.
- `github:username` — GitHub username

Earlier drafts registered `email:`, `web:`, and `did:`; those are **retired for v0**. They may return in a future version once reliable, decentralized proof-of-control mechanisms are specified. Implementations encountering unknown protocols MUST follow the "unknown protocols preserved but MAY be ignored" rule below.

**Rules:**
- Identifiers MUST be sorted lexicographically by full string (`protocol:identifier`)
- Empty identities field allowed: `identities: ` (single space, no bindings)
- Maximum total length: 512 UTF-8 bytes
- Unknown protocols MUST be preserved but MAY be ignored by verifiers
- Duplicate protocols allowed (e.g., multiple GitHub accounts)
- A protocol is a lowercase letter, then lowercase letters, digits, `_` or `-`
- An identifier holds no comma and no whitespace at either end: a space, U+00A0, U+1680, U+2000 to U+200A, U+202F, U+205F, U+3000 or U+FEFF. A builder **MUST NOT** write one that does. A verifier reads `identities:` as written (§2.2), so a message holding one is not written as this section writes it (§7.1 step 1.h, vector `tv33`)

**Examples** (the last, with no bindings, ends in one space):
```
identities: nostr:npub1alice...,x:@alice
identities: dns:alice.com,github:alice,nostr:npub1alice...
identities: 
```

### 2.2 Extensions (signed) **(normative)**

Optional **additional** lines follow, each `key: value` on its own line, with a value: an extension with an empty value is left out (vector `tv15`).

- Keys: printable ASCII with no space, colon or capital letter, such as `relay_hints`, **sorted lexicographically** (deterministic)
- Each key, core or extension, appears **at most once**. A verifier **MUST** reject a message that repeats a key with `decode_error`: a key signed twice has two values, and two verifiers could read different ones.
- Each value, core or extension, is **one line**. It holds no C0 control character (U+0000 to U+001F), DEL (U+007F), U+0085, U+2028 or U+2029, and no lone surrogate. A builder **MUST NOT** write such a value, and a verifier **MUST** reject a message that holds one with `decode_error` (vector `tv32`): a wallet or another reader may show a control character or separator as a line break, and so display a line that no verifier reads. An implementation whose strings are UTF-16 **MUST** refuse a lone surrogate before it encodes the message, since an encoder writes U+FFFD in its place and one signature would then cover two strings.
- A reader takes each value, core or extension, **as written**: every character after the first `: ` on its line, up to the LF. It **MUST NOT** trim it. A value that whitespace pads is not the value inside it: `bond: 5000` followed by a space is `bond_malformed`, an `aud:` ending in U+00A0 does not equal the origin before it, and an `expires:` or `issued_at:` ending in a space is not an RFC-3339 date-time (vector `tv33`). The signer and every verifier then read one value from each signed line.
- A builder **SHOULD NOT** write a value that begins or ends in whitespace (the characters §2.1.1 lists). The person signing can't see it, and a wallet that trims the text before signing it drops whitespace that ends the last value along with the final LF, so its signature covers another text and is `sig_invalid` (§4.1, vector `tv36`).
- Entire message (core + extensions) is signed
- Verifiers **MUST** ignore unknown keys unless local policy requires them

**Registered keys:**
- `aud:` — origin hint (e.g., `https://example.com`). RPs **MAY** require equality to their origin
- `bond:` — integer (sats), written in base-10 ASCII digits (`0`–`9`) only, with no sign, point, exponent, separator or space, and at most 2^53 - 1. A verifier **MUST** fail an attestation whose `bond:` value is anything else with `bond_malformed` (vector `tv29`). If present, verifiers **MUST**:
  1. Fail verification if confirmed spendable balance at `address:` **< bond** (status: `bond_insufficient`)
  2. Use **exactly** `bond` for all displays and scoring (any surplus is ignored)
  3. Derive `days_unspent` for the bonded stake via the **oldest-first greedy** rule (see §5.4)
- `expires:` — RFC-3339 UTC. Verifiers **SHOULD** warn or reject if in the past. A verifier **MUST** reject as `expired` an attestation whose `expires:` value is present but is not an RFC-3339 date-time.
- `network:` — `mainnet` (default), `testnet`, or `signet`. The address MUST be one of the selected network's (§7.1 step 3): a builder writes no other value, and no address of another network under it
- `publish:` — comma-separated list of publishing targets (e.g., `nostr,ipfs`)
- `relay_hints:` — comma-separated Nostr relay URLs (e.g., `wss://relay1.com,wss://relay2.com`)
- `scope:` — human label for context (e.g., `x:@alice`, `web:alice.dev`)
- `scoring:` — string (algorithm id, e.g., `reference`, `tier`, `time-weighted`). **Advisory.** Verifiers **MAY** compute if supported; **MUST** still return raw metrics

### 2.3 ABNF **(normative)**

```
message         = core extlines
core            = "orangecheck" LF
                  "identities: " identities LF
                  "address: " addr LF
                  "purpose: portable reputation attestation (non-custodial)" LF
                  "nonce: " nonce LF
                  "issued_at: " isotime LF
                  "ack: I attest control of this address and bind it to my identities." LF
extlines        = *( extline )
extline         = key ": " value LF
key             = 1*( %x21-39 / %x3B-40 / %x5B-7E ) ; printable ASCII, no ":" or A-Z (§2.2)
value           = *value-char                       ; as written, never trimmed (§2.2)
value-char      = %x20-7E / %x80-84 / %x86-2027 / %x202A-D7FF / %xE000-10FFFF
                                                    ; code points, UTF-8 encoded (§2.2)
identities      = [ identity-binding *( "," identity-binding ) ]
identity-binding = protocol ":" identifier
protocol        = %x61-7A *( %x61-7A / %x30-39 / "_" / "-" )
                                                    ; a-z, then a-z, 0-9, "_" or "-"
identifier      = 1*id-char                         ; no whitespace at either end (§2.1.1)
id-char         = %x20-2B / %x2D-7E / %x80-84 / %x86-2027 / %x202A-D7FF / %xE000-10FFFF
                                                    ; a value-char other than ","
addr            = 1*( %x21-7E )
nonce           = 32hexdig-lower
isotime         = 1*( %x20-7E )                     ; MUST parse as RFC3339 UTC ("Z")
hexdig-lower    = %x30-39 / %x61-66                 ; 0-9 or a-f
LF              = %x0A
```

> Implementations MUST enforce exact literals for header/purpose/ack and **one trailing LF**.

---

## 3) Attestation ID **(normative)**

Every attestation has a deterministic, content-addressed identifier.

**Derivation:**
```
attestation_id = SHA-256(canonical_message)
```

**Encoding:** Lowercase hexadecimal (64 characters)

**Properties:**
- Deterministic: Same message → same ID
- Collision-resistant: Different messages → different IDs
- Content-addressed: ID proves message integrity
- URL-safe: Can be used in paths and query parameters

---

## 4) Signature Schemes **(normative)**

A signature is base64, or hex (§5.1). Its bytes decide its scheme. A verifier **MUST** choose the check by them alone, and **MUST NOT** choose it by the address or by a `scheme` value (§5):

1. A signature that begins `ful` or `pof`, a BIP-322 full or proof-of-funds signature, is not supported: `sig_unsupported_script`.
2. A signature that decodes to exactly 65 bytes, without the `smp` prefix, is a legacy BIP-137 (`signmessage`) signature.
3. Any other signature is BIP-322 simple, with or without the `smp` prefix.

**BIP-137.** The first byte is the header, from 27 to 42, and `(header − 27) mod 4` is the recovery id. A verifier recovers the public key from the signature over the double SHA-256 of `"\x18Bitcoin Signed Message:\n"`, the message's length in bytes as a CompactSize and the message. It **MUST** accept the signature when that key derives `addr`, and only then:

- P2PKH: from the compressed or the uncompressed key;
- P2SH-P2WPKH: from the compressed key, as the P2SH of `0x0014 ‖ hash160(key)`;
- P2WPKH: from the compressed key;
- P2TR: as the BIP-86 output key of the compressed key, a key path with no script tree.

The header's range also names an address type (27–30 uncompressed P2PKH, 31–34 compressed P2PKH, 35–38 P2SH-P2WPKH, 39–42 P2WPKH), and wallets do not agree on it. A verifier **MUST** ignore it: the recovered key decides. No segwit or taproot address is derived from the uncompressed key. A BIP-137 signature is not a transaction's, and a verifier **MUST** accept one with a high S, as Bitcoin Core's `verifymessage` does: `(r, n − s)` under the other recovery id recovers the same key.

**BIP-322 simple.** A verifier **MUST** accept a valid BIP-322 simple signature for a P2WPKH, P2SH-P2WPKH or single-key P2TR (key path) address. P2PKH has no simple form, so a BIP-322 simple signature for a P2PKH address is `sig_invalid`. BIP-322 checks the signature as a transaction's, and a verifier **MUST** hold it to these rules:

- The witness is the whole signature, serialized as a transaction's: its item count and each item's length are minimal CompactSizes, and no bytes follow the stack. For P2WPKH and P2SH-P2WPKH it is exactly two items, a signature and a 33-byte compressed key. For P2TR it is exactly one item, the key-path signature, with no annex.
- An ECDSA signature is strict DER (BIP-66), has a low S (BIP-146: S at most half the curve order) and ends in SIGHASH_ALL (`0x01`).
- A Schnorr signature is 64 bytes, SIGHASH_DEFAULT, or 65 bytes ending in SIGHASH_ALL (`0x01`).

A signature that breaks any of them is `sig_invalid`, even one a node's script check would accept, such as a high S or an annex.

**Result.** A signature that verifies returns `sig_ok_legacy` (BIP-137) or `sig_ok_bip322` (BIP-322 simple). One that does not verify by the scheme its bytes name returns `sig_invalid`. Vector `tv35`.

### 4.1 Signed text **(normative)**

A signature covers the message's canonical bytes (§2), or those bytes without their final LF, which is what a wallet that trims the text before signing it signs. A verifier **MUST** accept a signature over either text and **MUST NOT** accept one over any other. A signature over the message with a second LF, with a CR, with a leading space, or trimmed of whitespace that ends the last value as well as of the final LF, is `sig_invalid`.

Only the signature check reads the second text. The message a verifier is given is still the canonical text with its final LF (§7.1 step 1.b): it reads the values from it and computes the attestation id from it (§3). Issuers still write the final LF (§2). Vector `tv36`.

---

## 5) Wire Formats **(normative)**

### 5.1 Verify URL (by components)

```
/verify?addr=<ADDR>&msg=<BASE64URL_UTF8_MSG>&sig=<SIG>&scheme=<SCHEME>
```

- `msg` — base64url (padding optional) of the **entire** message (core + extensions)
- `sig` — the signature, base64 or hex (§4)
- `scheme` — `bip322` or `legacy`, a label: the signature's bytes decide how it is checked (§4)

### 5.2 Verify URL (by attestation ID)

```
/verify/<ATTESTATION_ID>
/verify?id=<ATTESTATION_ID>
```

Verifiers **MUST** support lookup by attestation ID. Implementation:
1. Query local cache/database
2. Query Nostr relays (if `relay_hints` available)
3. Query IPFS (if CID available)
4. Return 404 if not found

### 5.3 JSON Envelope **(normative)**

```json
{
  "attestation_id": "a3f5b8c2d1e4f6a7b8c9d0e1f2a3b4c5d6e7f8a9b0c1d2e3f4a5b6c7d8e9f0a1",
  "scheme": "bip322",
  "address": "bc1q...",
  "identities": [
    {"protocol": "nostr", "identifier": "npub1..."},
    {"protocol": "twitter", "identifier": "@alice"}
  ],
  "message": "orangecheck\nidentities: nostr:npub1...,twitter:@alice\n...",
  "message_b64url": "b3Jhbmdl...",
  "signature": "AkcwRAIg...",
  "issued_at": "2026-04-22T12:00:00Z",
  "expires_at": "2027-04-22T12:00:00Z",
  "verification_url": "https://attest.ochk.io/attest/a3f5b8c2...",
  "publish_targets": ["nostr", "ipfs"],
  "relay_hints": ["wss://relay.damus.io", "wss://relay.primal.net"]
}
```

**Signed fields.** Only `message` and `signature` travel under the signature.
`attestation_id` is the SHA-256 of `message`, and `address`, `identities`,
`issued_at`, `expires_at` and `message_b64url` are copies of what the message
says. `scheme` is a label for the signature's scheme, which its bytes decide: a
verifier **MUST NOT** choose the check by it, or fail a signature for it (§4).
Anyone can republish an envelope with those copies changed. A verifier
**MUST** recompute `attestation_id` from `message` and **MUST** read the
address, identities, issue time and expiry from `message` itself (§2.1, §2.2);
it **MUST NOT** use, sort by or return the envelope's copies. Where copies of
one `attestation_id` carry different signatures, only a signature that verifies
counts.

---

## 6) Publishing to Nostr **(normative)**

Attestations **MAY** be published to Nostr relays for decentralized discovery.

### 6.1 Nostr Event Format

**Event Kind:** `30078` (Parameterized Replaceable Event per NIP-78)

```json
{
  "kind": 30078,
  "tags": [
    ["d", "<attestation_id>"],
    ["t", "<bitcoin_address>"],
    ["t", "oc-attest"],
    ["address", "<bitcoin_address>"],
    ["scheme", "bip322"],
    ["issued_at", "<rfc3339>"],
    ["i", "<protocol>:<identifier>"],
    ["expires", "<rfc3339>"],
    ["relay", "<relay_url>"]
  ],
  "content": "<full_json_envelope>",
  "created_at": <unix_timestamp>,
  "pubkey": "<nostr_pubkey_if_bound>",
  "sig": "<nostr_event_signature>"
}
```

[`NIP_ORANGECHECK.md`](./NIP_ORANGECHECK.md) defines each tag and the event's invariants. Relays index single-letter tags only, so the `t` tag is what makes an attestation findable by address; `address` is a readable copy no relay filter matches. Each bound identity gets its own `i` tag, because a relay matches `#i` against a tag's first value only.

> **Erratum (2026-11-03).** This example carried an `addr` tag, `sats`, `days`, `score` and `v` tags, several identities in one `i` tag and a Unix `expires`. The reference SDK and attest.ochk.io do not publish that shape, and no relay indexes `addr`, so the `#addr` query in §6.2 never matched. The example now shows the event they publish, as `NIP_ORANGECHECK.md` defines it. No message, id or signature change.

**Publishing Rules:**
1. If `nostr:npub1...` identity is bound, event MUST be signed by that npub's private key
2. If no Nostr identity bound, event MAY be signed by any key (ephemeral or service key)
3. Event `content` contains full JSON envelope for complete verification
4. Event is replaceable at a relay: a newer event with the same `d` tag from the same key replaces the older one there (NIP-33). That is relay behaviour, not a reader rule: `attestation_id` leaves out the signature, so copies under one id can differ in it, and a reader considers each copy and takes the first whose signature verifies (§7.2 step 4)
5. A service key vouches for delivery only, not for the claims: its signature says the publisher relayed the envelope, nothing about the address or the bound identities, and a service-key publisher MAY decline envelopes it will not carry (for example, bindings with no proof scheme)
6. A publisher SHOULD keep publishing an attestation until at least two of the relays verifiers ask, each asked alone, serve back a copy whose signature verifies, or every one of them does when verifiers ask fewer than two, and SHOULD NOT report it as published until then. This is the publisher's practice, not a guarantee: a verifier MUST NOT assume it, since a holder can write an attestation to one relay alone (SECURITY.md §4 obligation 7)

**Note on key choice (informative).** Authenticity of the attestation is the BIP-322 (or legacy) signature inside `event.content` — the Nostr wrapper key is transport, not proof. Per-event ephemeral keys produce fresh, history-less Nostr pubkeys that anti-spam-strict relays may reject; reference implementations SHOULD instead use a stable service key whose pubkey accumulates relay history once. The reference broadcaster at `attest.ochk.io/api/publish-attestation` accepts an envelope, re-verifies its signature, signs the kind-30078 wrapper with a stable family key, and fans out to a wide relay set. Verifiers MUST NOT trust attestations based on the Nostr wrapper pubkey under any circumstance — re-derive `attestation_id = sha256(canonical_message)` and re-check the inner signature against the address.

### 6.2 Discovery Queries

**By Attestation ID:**
```json
{"kinds": [30078], "#d": ["<attestation_id>"]}
```

**By Bitcoin Address:**
```json
{"kinds": [30078], "#t": ["<bitcoin_address>"]}
```

**By Identity:**
```json
{"kinds": [30078], "#i": ["nostr:npub1..."]}
```

---

## 7) Verification Algorithm **(normative)**

### 7.1 Verification by Components

Given `(addr, msg, sig, scheme)`:

1. **Canonical checks**
   a. Decode `msg` (base64url → UTF‑8). The UTF-8 decode is strict: bytes that are not well-formed UTF-8, such as `ED A0 80` (an encoded surrogate), are refused, never replaced with U+FFFD
   b. Ensure LF line ends, no CR anywhere, and **exactly one** trailing LF
   c. Header and core lines present & in order, nothing among them; exact literals for header/purpose/ack; every line after them is an extension
   d. If extensions exist, **keys are printable ASCII with no space, colon or capital letter (§2.2) and lexicographically sorted**, each line `key: value` with a value
   e. `address` line value equals `addr`
   f. `nonce` matches 32 hex lowercase
   g. `issued_at` parses as RFC‑3339 UTC (else `decode_error`)
   h. `identities` field parses (protocol:identifier format) and is written as §2.1.1 writes it, sorted
   i. No key appears twice (§2.2)
   j. Every value is one line: no C0 control character, DEL, U+0085, U+2028, U+2029 or lone surrogate (§2.2)

   A message that fails any of a–d, f or h–j is not an attestation, however validly it is signed: return `decode_error` (vectors `tv30`, `tv32`). Each check reads values as written (§2.2), so an `issued_at` or identity that whitespace pads fails it (vector `tv33`). A message that fails e names an address other than the request's `addr`: return `bad_request` (vector `tv33`).

2. **Attestation ID derivation**
   - Compute `attestation_id = SHA-256(msg)`
   - Return in verification response

3. **Network selection**
   - If `network: testnet` present, use testnet
   - If `network: signet` present, use signet
   - Otherwise use mainnet, whatever else a `network:` value is (values are read as written, §2.2)
   - Address prefix MUST match selected network: an `addr` that decodes as another network's address (a `tb1…`, `m…` or `n…` address under mainnet, a `bc1…` or `1…` address under testnet or signet) returns `bad_request` (vector `tv34`), before any Policy code such as `network_testmode`

4. **Signature verification** (§4)
   - Choose the scheme by the signature's bytes, never by `scheme`. A `ful` or `pof` signature returns `sig_unsupported_script`.
   - Verify the signature for `addr` by that scheme over `msg`, or over `msg` without its final LF, and over no other text (§4.1, vectors `tv35`, `tv36`).
   - If it does not verify: `sig_invalid`. A valid signature returns `sig_ok_legacy` or `sig_ok_bip322`.
   - **Key holder** ([KEY-HOLDER.md](./KEY-HOLDER.md) §8, 2.3.0). Judge a signature that verifies for `addr` with no evidence: `issued_at` is its signer's claim, so an attestation carries no anchored time. Read the address's key-holder records (KEY-HOLDER §9) from the relays you read attestations from (§6), to KEY-HOLDER §7's floor. A refusal returns `sig_key_held` in place of `sig_ok_*`. A key holder that could not be read (a read short of the floor, or any other case KEY-HOLDER §8 reads as unread) returns `sig_key_unread`, never `sig_invalid`: check again later. An address with no record is plain Bitcoin, and its result is as before (vectors `tv38`–`tv41`).

5. **Bonded stake handling**
   - Fetch **confirmed, unspent UTXOs** for `addr`.
   - If `bond:` extension is present:
     a. Parse `bond` as integer (base-10 ASCII). A value §2.2 does not allow returns **bond_malformed** (invalid).
     b. Compute `confirmed_balance` = sum(UTXO values).
     c. If `confirmed_balance < bond`, return **bond_insufficient** (invalid).
     d. Set `sats_bonded := bond` (ignore surplus).
     e. Compute `days_unspent` via **oldest-first greedy** rule:
        + Sort UTXOs by `(block_height ASC, txid ASC, vout ASC)` (oldest first).
        + Greedily select UTXOs until `sum ≥ bond`; call this multiset `S_bond`.
        + Let `first_seen := max(confirmation_time(u))` for `u ∈ S_bond` (the youngest in `S_bond`).
        + `days_unspent := floor( (now_utc - first_seen) / 86,400 )`.
   - Else (no `bond:` extension):
     a. `sats_bonded` = sum(UTXO values).
     b. `first_seen` = min(confirmation time) across all UTXOs.
     c. `days_unspent` = floor((now_utc − first_seen) / 86_400).
     d. A verifier that enforces a minimum amount (`min_sats`) MUST instead
        compute `days_unspent` by the oldest-first greedy rule of 5.e with
        `min_sats` in place of `bond`. Taking the oldest coin alone lets an
        old dust output lend its age to a fresh deposit.

6. **Compute score**
   - `score_v0` per §8 using `sats_bonded` and `days_unspent` from step 5.

7. **Policy (optional)**
   - If `aud:` present, RP **MAY** require equality to its own origin.
   - If `expires:` present and `< now`, **SHOULD** warn or reject.
   - If `expires:` present and not an RFC‑3339 date-time, **MUST** reject with `expired`.
   - If `issued_at` is more than two minutes ahead of the verifier's clock, **MUST** reject with `not_yet_valid`.

8. **Result**
   - Return status + metrics (see §9).

**Determinism.** Verifiers SHOULD round metrics to appropriate precision for display.

### 7.2 Choosing among attestations **(normative)**

A lookup by id, address or identity can return several events. Anyone can
publish an event under a subject's tags, so a verifier reads every event a
relay holds for the subject, paging past a relay's limit, up to a bound it
states, rather than the newest event or a small window. A verifier that
answers with one attestation:

1. considers only envelopes whose signed message names the queried subject
   (SECURITY.md §4, obligation 6);
2. orders them by the `issued_at` in the signed message, newest first, never by
   the envelope's `issued_at` or the Nostr event's `created_at`;
3. treats an attestation whose signed `issued_at` is more than two minutes
   ahead of its own clock as not yet valid, and skips it;
4. takes the first whose signature verifies.

Before it merges or deduplicates answers from different relays, a verifier MUST
verify each event under NIP-01 (its `id` is the SHA-256 of its serialized
fields, and its `sig` verifies for its `pubkey`) and drop one that fails, so it
never takes the place of another relay's copy.

---

## 8) Metrics & Scoring **(normative)**

### 8.1 Required Metrics

Verifiers **MUST** compute and return:

- **`sats_bonded`** (integer) — Sum of confirmed, unspent UTXO values at the address, OR if `bond:` extension is present, exactly that value
- **`days_unspent`** (integer) — Floor of days since earliest confirmation time among active UTXOs, OR if `bond:` extension is present, or for a verifier enforcing a minimum amount (§7 step 5.d), computed via oldest-first greedy rule (see §7.5)

Verifiers **MAY** additionally return a `score` computed per §8.3. If returned it MUST be tagged with its algorithm identifier.

These raw metrics are the **source of truth** for all reputation assessment.

### 8.2 Optional Scoring

Verifiers **MAY** compute additional scores to aid UX and comparison. If scores are provided:

- Scores **MUST** include an algorithm identifier (e.g., `score_v0`, `score_tier`)
- Scores **MUST NOT** be assumed comparable across different algorithms
- Scores **SHOULD** be documented with their formula or logic

### 8.3 Reference Score (score_v0)

The protocol defines a reference scoring algorithm for interoperability, where `ln` is the natural logarithm:

```
score_v0 = round( ln(1 + sats_bonded) * (1 + days_unspent / 30), 2 )
```

**Output:** Decimal number (typically 10-250)

**Interpretation:**
- 10-20: Low commitment
- 20-50: Medium commitment
- 50-100: Good commitment
- 100+: Excellent commitment

Verifiers implementing `score_v0` **MUST** use this exact formula.

### 8.4 Alternative Scoring Algorithms

RPs are encouraged to compute scores tailored to their use case. See `/registry/scoring.md` for:
- Registered algorithms (`tier`, `time-weighted`, `amount-weighted`, etc.)
- Formula specifications
- Use case guidance

The `scoring:` extension (§2.2) allows Subjects to suggest a preferred algorithm, but RPs **MUST** validate raw metrics independently. (See §8.3 for the canonical `score_v0` formula.)

### 8.5 Display Requirements

When displaying scores:
- **MUST** show the algorithm identifier (e.g., "Score: 55.3 (v0)" or "Tier: Gold")
- **SHOULD** provide explanation of what the score means
- **MAY** show raw metrics alongside scores for transparency
- **MUST** when `bond` is present, display `Bonded: <sats_bonded> sats` and **SHOULD** indicate that any surplus balance is ignored.

### 8.6 Security Considerations

- RPs **MUST NOT** trust scores without validating `sats_bonded` and `days_unspent`
- Scores are **advisory** interpretations, not cryptographic proofs
- Different algorithms may be vulnerable to different gaming strategies
- RPs should choose algorithms that align with their threat model

---

## 9) Status & Error Codes **(normative)**

**Signature**  
- `sig_ok_bip322`  
- `sig_ok_legacy`  
- `sig_invalid`  
- `sig_unsupported_script`  
- `sig_key_held` (2.3.0: the signature verifies, and KEY-HOLDER.md §8 refuses it: orangecheck holds or held the key, or a record refuses it, §7.1 step 4)  
- `sig_key_unread` (2.3.0: the signature verifies, and the address's key-holder records could not be read in full; not a refusal, check again later)

**Bond**
- `bond_confirmed` (X sats)
- `bond_zero`
- `bond_pending` (unconfirmed UTXOs ignored)
- `bond_insufficient` (confirmed balance < bond extension value)
- `bond_malformed` (a `bond:` value that is not base-10 ASCII digits of at most 2^53 - 1)

**Policy**  
- `aud_mismatch`  
- `expired`  
- `not_yet_valid` (signed `issued_at` more than two minutes ahead of the verifier's clock)  
- `network_testmode` (testnet or signet indicated but verifier not in test mode)

**Transport / Input**  
- `bad_request` (missing params, an `addr` that is not the message's `address:` value, §7.1 step 1.e, or an `addr` of another network than the one the message selects, step 3)  
- `decode_error` (base64url or UTF‑8)  
- `invalid_scheme` (reserved: a verifier does not choose the check by `scheme`, §4)

Verifiers **SHOULD** map codes to human‑readable strings in UI and MAY expose raw codes via API.

A verification result's `ok` is **true** only when the signature is valid
(`sig_ok_*`; `sig_key_held` and `sig_key_unread` take its place, so neither is ok), the bond is confirmed (`bond_confirmed`), and no Policy code
applies. A valid signature over a zero or pending bond therefore yields
`ok: false` with `sig_ok_*` and `bond_zero` / `bond_pending`. Interfaces
**MAY** present signature validity and bond state separately (for example
"valid proof · 0 sats"), but **MUST NOT** present such a result as passing a
stake gate.

---

## 10) Conformance **(normative)**

An implementation **conforms** to OCP v0 if:  
- **Issuer** produces canonical messages per §2.  
- **Verifier** validates & computes per §5 and emits codes from §9.  
- Unknown extensions are ignored safely, unless RP policy opts in.  
- `scheme` handling matches §4.

---

## 11) Test Vectors **(normative list; fixtures in repo)**

The vectors are in `conformance/vectors/`, indexed by `index.json`. `conformance/README.md` lists each one,
what it pins down and the schema of its category.

---

## 12) Security & Privacy Notes **(informative)**

- Use **fresh, single‑purpose addresses** to limit linkability. Rotate freely.  
- Consider Tor/VPN for verifier network queries; cross‑check multiple Esplora endpoints when critical.  
- Bind to origin with `aud:` if the RP wants phishing resistance for site‑scoped proofs.

---

## 13) Versioning & Registry **(normative)**

- Protocol header string `orangecheck` and the seven core lines are **frozen** for v0.  
- Any change to header, core wording/order, canonicalization, or signature schemes **REQUIRES** a version bump.  
- The **extension key registry** lives at `registry/extensions.md`. Proposals MUST include: motivation, security notes, expected verifier behavior, and conformance tests.

---

## 14) Appendix A — Signed-Challenge Auth **(normative)**

OrangeCheck defines a sibling wire format for one-shot auth flows ("prove you control this address right now") that deliberately cannot be confused with a reputation attestation. An RP issues a short-lived challenge, the holder signs it (§4), and the RP binds the proven address to a session. A.1 to A.3, A.5 and A.6 are normative; A.4 is informative. Live reference implementation at [`ochk.io/signin`](https://ochk.io/signin) + [`/api/auth/*`](https://ochk.io/docs/api-reference/auth-host).

### A.1 Challenge Message

```
orangecheck-auth
address: <addr>
nonce: <32-lowercase-hex>
issued_at: <YYYY-MM-DDTHH:MM:SSZ>
expires_at: <YYYY-MM-DDTHH:MM:SSZ>
ack: I authorize this session under the OrangeCheck auth challenge.
[<ext_key>: <ext_value> ...]
```

**Normative rules:**

1. Header literal MUST be `orangecheck-auth` (not `orangecheck`) so signatures cannot cross-verify against attestations.
2. The `ack:` literal MUST equal the string above — any other ack MUST cause verification to fail.
3. Core lines MUST appear in the order shown, each exactly once, with nothing among them.
4. Extension keys MUST be lowercase printable ASCII with no colon or space, MUST NOT be a core key, and MUST appear at most once each, sorted in strictly ascending byte order. Each extension MUST carry a non-empty value.
5. `expires_at − issued_at` SHOULD be ≤ 10 minutes; implementations MUST reject expired challenges.
6. **A challenge is valid only in its canonical form.** Every line after the header is `<key>: <value>`. A reader takes the value as every byte after the first `: ` on its line, and does not trim it. No value holds a C0 control character (U+0000 to U+001F), DEL (U+007F), U+0085, U+2028 or U+2029: an issuer MUST NOT write one, and a reader MUST answer `malformed` for one, because a wallet or another reader may show it as a line break and so display lines that a verifier does not read. Nor does a value hold a lone surrogate: an implementation whose strings are UTF-16 MUST refuse one before it encodes the text, since an encoder writes U+FFFD in its place and one signature would then cover two strings. There are no blank lines. Lines end in LF, with no CR anywhere, and the text ends in one LF. `issued_at` and `expires_at` are written `YYYY-MM-DDTHH:MM:SSZ` (UTC, whole seconds, a four-digit year from 0000 to 9999); a reader MUST check that pattern before it parses a time, since a date parser may also read an extended year such as `+010000-01-01T00:00:00Z`. A verifier MUST accept the canonical text, and MUST accept the same text without its final LF (a shell's command substitution drops it) as the same challenge. Whichever of the two it is given, it MUST accept a signature over the canonical text or over that text without its final LF, which is what a wallet that trims the text before signing it signs. It MUST NOT accept a signature over any other text: a trim that also drops a space at the end of the last value leaves a signature over another text, which is `sig_invalid`. It MUST answer `malformed` for any other text it is given, however validly signed, so that every verifier reads the same values from the same signed bytes. A relying party that issued the challenge SHOULD also compare the text it is given byte for byte with the text it issued, rather than the signed bytes, which may lack the final LF. Vector `tv31`.
7. An issuer **SHOULD NOT** write a value that begins or ends in whitespace (the characters §2.1.1 lists): a wallet that trims the challenge before signing it drops whitespace that ends the last value along with the final LF, and its signature then covers another text (rule 6).

### A.2 Registered Extensions

- `audience:` — expected RP origin (e.g., `https://example.com`). Verifier MUST require equality if the application passes `expectedAudience`.
- `purpose:` — human-readable label for the flow (e.g., `login`, `ochk-signin`). Verifier MUST require equality if the application passes `expectedPurpose`.

### A.3 Verification

Signature verification follows SPEC §4 (`bip322` or `legacy`) against the canonical challenge text, including its final LF, or against that text without its final LF (A.1 rule 6). A signature that verifies is then judged for `address` under [KEY-HOLDER.md](./KEY-HOLDER.md) §8, as SPEC §7.1 step 4 judges an attestation's (2.3.0), with `live` as the evidence when the relying party resolved KEY-HOLDER §7 for `address` before it issued the challenge, and none otherwise.

Verifiers MUST fail with a specific reason. Recommended codes:

- `malformed` — the text is not in the canonical form of A.1 (header literal, ack, core lines, extension lines, characters, line ends or times).
- `expired` — `now > expires_at`.
- `not_yet_valid` — `now < issued_at` (clock skew).
- `sig_invalid` — signature does not verify against `address`.
- `sig_unsupported_scheme` — a BIP-322 full or proof-of-funds signature (`ful` or `pof`, §4).
- `key_held` — the signature verifies, and KEY-HOLDER.md §8 refuses it for `address`. With `live` or with none, the same records give the same code (vectors `tv38`–`tv40` judge with none, `tv41` with `live`).
- `key_unread` — the signature verifies, and the address's key-holder records could not be read in full. Sign-in waits and tries again; it is never refused for this.
- `nonce_mismatch` — caller-supplied `expectedNonce` disagrees with the message's nonce.
- `audience_mismatch` / `purpose_mismatch` — caller-supplied expected value disagrees.

### A.4 Why a Separate Wire Format **(informative)**

Attestations (SPEC §2) and auth challenges (this appendix) have opposite lifetimes and risk profiles. An attestation is content-addressed and meant to be long-lived and discoverable; an auth challenge is nonce-addressed and must not be replayable. Using the *same* header literal for both would let an attacker replay an old attestation signature as a login, or vice versa. The `orangecheck-auth` vs `orangecheck` split closes that door at the grammar level — no shared parser path, no ambiguity.

### A.5 Which addresses sign in **(normative)**

Every address of §1 can sign in, with one exception: an address whose key orangecheck holds. An address made by orangecheck and taken over by its person signs in like any other. Nothing in the challenge or the signature tells these apart. The address's key-holder records do ([KEY-HOLDER.md](./KEY-HOLDER.md)), and you check them yourself, with the records and your own header chain.

Only a mainnet P2WPKH address can have such records. Any other address needs no read.

**In this order:**

1. Read the address's records and the issuer's, and resolve who holds its key (KEY-HOLDER §5, §7).
2. Issue the challenge (A.1).
3. Verify the signature and judge it with `live` (A.3).

Read first, then issue. That order is what makes the answer `live`: it shows the key was used after the state you resolved.

| What you resolved | Sign-in |
|---|---|
| the read is complete and the address has no record | passes: plain Bitcoin |
| the user holds the key, taken over or from the start, a partial read included | passes |
| in a complete read, orangecheck holds the key, or it is retired | `key_held` |
| in a complete read, the records refuse the address | `key_held` |
| anything else from a read short of the floor, no issuer terms with a record the address signed, or a record held aside | `key_unread` |

KEY-HOLDER §8 decides each case. This table only names the common ones.

**When you find no record.** A complete read with no record is plain Bitcoin. A short read with no record is not: it is `key_unread`, since the record may sit on a relay that did not answer.

One thing settles it: a complete read of your own that found no record for this address. It may be of any age. ochk.io publishes an address's record before anyone is shown the address (KEY-HOLDER §10), so an address that had none then is plain Bitcoin while nothing you read since says otherwise. Because you lean on it for good, that read MUST have asked at least five of the relays ochk.io publishes key records to, whatever floor your other reads use. Keep, beside the user, that you read in full, which relays you asked, and when. That a person signed in once is not enough to keep: the read may have been short, or never made. Any record you find later counts as in any read, a short one included.

Once you have signed a person in by an address with records, keep a copy of its binding and takeover, with their proofs, beside the user. Keep a custodial binding and its takeover together, never that binding alone. Add those copies to every later read: KEY-HOLDER §7 takes records from a cache, checked the same way. Then a relay that drops a record does not turn the address into plain Bitcoin, and a short read still gives the user's key. Keep them as well as reading, never in place of it.

**Read each time.** Apart from what the two paragraphs above let you keep, read for each sign-in. Never answer `key_held` from a read you kept: the person may have taken the key over since. A read that began before the challenge was issued and ended after it gives no `live`.

A read made after the signature also serves, and misses nothing published in between. It gives no `live`, and the same records give the same answer (A.3). It can't tell a challenge orangecheck signed just before the takeover, which adds nothing to the residual KEY-HOLDER §10 names.

**When you cannot read.** `key_unread` is not a refusal. Say that the check did not finish and let the person try again with a new challenge. You MUST NOT sign them in on it, and MUST NOT tell them their key was refused. Another way in that you offer stays open.

**Not checked yet (optional).** A site MAY let a person in for now when the signature verifies, the read was short, and no record was found. It is off unless the site turns it on. It is not for a read that found a record it could not settle. The risk is one: an address orangecheck holds, signed for by orangecheck or by someone who took its keys.

This is a third state, not a pass. A site that offers it:

- MUST mark the session as not checked yet, and tell the person;
- MUST read again within an hour, and until a read is complete. A record that refuses the signature ends the session and undoes what it made. A pass makes it an ordinary session, with no new signature;
- MUST end it after 24 hours without a complete read;
- MUST NOT let it: match or link an account that exists, or a did:oc (A.6); change a way in; move money or set where money goes; share anything about the person with someone else; publish or sign for them; count as proof of a real person; or answer where a fresh proof is asked for.

### A.6 Hosting a sign-in **(normative)**

You need no account with anyone to sign people in with A.1 to A.5. You need a BIP-322 verifier, a header chain and the relays. ochk.io is one host among any that follow this.

**A relying party, for itself:**

1. MUST set `audience` to its own origin and `purpose` to `login`, and MUST check both, with the nonce it issued. The nonce MUST be tied to the browser or app that asked for it, by a cookie for example, and refused from any other.
2. MUST accept each nonce once.
3. MUST take the address from the verified challenge, never from the request beside it.
4. Starts a session of its own. Nobody else can end it: a sign-out at ochk.io or at any other host does not reach it. So it MUST give the person a way to end every session they have with it.

**What to keep.** The address, and the record copies A.5 names where there are any.

**Matching someone you already know.** You may hold a person's did:oc from a host's sign-in. Their binding names both the did:oc and the address, signed by the address's own key. You MAY match the two when all of these hold:

- the sign-in passed;
- you resolved that the user holds the key;
- the did:oc is the one in the binding that counts (KEY-HOLDER §7).

**The first match is the only one.** Record the address with the account when you match it. From then on that did:oc MUST NOT match any other address, whatever the other address's records say. Link another address only after a sign-in to that account by a way already on it.

**Who you trust for it.** The address's key signs for itself. It does not show that the did:oc had no other address, and no record lists them. So a first match trusts the issuer (KEY-HOLDER §5) for which address is whose: an issuer, or someone who took its key, could bind a new address to a did:oc you know and sign in as that person. Where you can, make the first match while the person is signed in the way you already know them. Then you trust the issuer for nothing more than you already do, and you SHOULD do it that way.

You MUST NOT match on a did:oc from anywhere else, such as the request, a record that does not count, or a binding whose key orangecheck still holds. An address with no record names no did:oc, so there is nothing to match: link it to an account only after that account's own sign-in.

**A host between you and the person** works in one of three ways.

- **It hands you the proof.** You get the signed challenge, `{ "message": …, "signature": … }`, whose `audience` is your origin and whose nonce is yours, and you verify it as above. You don't trust the host for who signed. The person trusts it to sign them in, and not itself: your nonce passes through it, so a bad host can open its own session at your site, have the person sign that session's challenge, and be signed in as them. The browser tie in rule 1 stops a proof taken from one browser being used in another. It does not stop this. Only signing on your own page does, or a wallet that checks the page it is asked on against the `audience`.
- **It checks for you.** You send it the signed challenge and it answers. Then you trust it for A.3 and for who holds the key. When it passes a signature without having read that, it MUST say so in the answer, and you decide as A.5 says: for you it is `key_unread`.
- **It hands you its word**, such as a token it signs. Then you trust that host for who signed in, and it MUST be named: the token says who issued it, and you check that against the host you chose. ochk.io's tokens are this kind. Their format is not part of this document.

**Whoever signs for the person**, a wallet, or any tool that holds the key, SHOULD show the `audience` before it signs, and SHOULD refuse a challenge that has none. A site that gets a person to sign another site's challenge signs in there as them.

**A host may ask for more.** A.5 says when a signature is the person's. A host that gives its people other ways in MAY keep this one off until the person turns it on, since the address is the account's permanent name and its key can't be replaced. Its refusal is then its own, and it MUST NOT answer `key_held` or `key_unread` for it.

**A host that made the keys.** The issuer of identity keys (KEY-HOLDER §5) holds its own list of them. A host that holds that list MAY judge by it first. It MUST then refuse a key the list says it holds or retired. It MUST also look up on the relays an address the list does not name, and refuse when a record it read refuses: an ended key may have left the list. It MAY let an unread, late or failed read pass. What it would have missed is a key the issuer ended and says it deleted, and refusing would lock every person out of their own wallet whenever the relays are down.

**A second proof.** Some changes ask the person to prove themselves again after they signed in. A signature by the key that signed in shows only that key again. So does a passkey that opens that key, whichever of the two came first: they are one proof, and it counts once. Where the change can't be undone, ask for a different proof if the person has one.

After a sign-in by another way, a signature by the key can be that second proof. It SHOULD NOT count until 7 days after the takeover, and the 7 days SHOULD start again when the lock is made anew or restored with the phrase: someone dropped then may have kept the key.

---

## 14b) Appendix B — Bonds **(normative; see `BOND.md`)**

A third wire format, header `orangecheck-bond`, lets one unspent coin privately back one subject. The relying party sees floors (at least N sats, at least D days) and a nullifier keyed by the registry for that audience, never the coin. Message, verification, the bond claim, the nullifier and the floor ladder are specified in [`BOND.md`](BOND.md); vectors `tv24`–`tv28`. Like `orangecheck-auth`, its header keeps its signatures from being replayed as an attestation or a sign-in.

---

## 15) References **(informative)**

- BIP‑322: Generic Message Signing for Bitcoin
- RFC‑2119: Key words for use in RFCs to Indicate Requirement Levels
- RFC‑3339 / ISO‑8601: Date and Time on the Internet
- NIP-78: Arbitrary Custom App Data (Nostr kind 30078)
