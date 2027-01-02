# OrangeCheck Conformance Vectors

Machine-readable test vectors any OCP implementation must pass.

Each file in `vectors/` is a JSON document with a fixed schema (below). Implementations — TypeScript, Python, Rust, Swift, Go, whatever comes next — load these files in their test suite and assert the expected output matches. If your implementation disagrees with a vector, one of the two is wrong. Open an issue.

## Scope of this vector set (v0)

This vector set covers:

| Area | Vectors | What it pins down |
|---|---|---|
| Canonical message format | `tv01`–`tv04` | Byte-for-byte canonical text the signer sees. |
| Identity list ordering / escaping | `tv05`–`tv07` | Lexicographic sort; rejection of unsafe characters. |
| Attestation ID derivation | `tv08`–`tv09` | `sha256(canonical_message_bytes)` → 64-hex, lowercase. |
| `score_v0` reference algorithm | `tv10`–`tv13` | Exact output of the published formula. |
| Extension sorting + `bond` semantics | `tv14`–`tv16` | Lex sort of ext keys; bond surplus ignored. |
| Error / rejection cases | `tv17`–`tv20` | Inputs an implementation MUST refuse. |
| **BIP-322 signature verification** | `tv21`–`tv23` | Real signatures over canonical messages, plus a tamper-detection negative. |
| Bonds ([BOND.md](../BOND.md)) | `tv24`–`tv28`, `tv37` | The bond message and its id (`tv24`), signatures inside and outside the signing window (`tv25`–`tv26`), keyed nullifiers for two audiences (`tv27`), the floors an audience sees (`tv28`), and signatures over the bond without its final LF, which verify with its id, and over other texts, which do not (`tv37`). A bond or case whose signature covers a text other than its `message` names it in `signed`. |
| `bond:` extension values | `tv29` | Which `bond:` values give an amount, and which are `bond_malformed`. |
| Canonical form (SPEC §7.1 step 1) | `tv30` | Messages validly signed by burn key #1 that are not attestations in canonical form, each `decode_error`, and a canonical control that is not. |
| Challenge form (SPEC Appendix A.1) | `tv31` | `orangecheck-auth` challenges validly signed by burn key #1 that are not in canonical form, each `malformed`, among them a repeated `audience:` line, an audience holding U+2028 and a time in an extended year, and a canonical control that verifies. The canonical text and that text without its final LF verify with a signature over either, and a signature over a trimmed text that lost a final space is `sig_invalid`. |
| One-line values (SPEC §2.2) | `tv32` | Attestations validly signed by burn key #1 with a value holding a C0 control, DEL, U+0085, U+2028 or U+2029, in an extension, an identity, the address or issued_at, each `decode_error` and refused by a builder, and a control holding a value outside ASCII. |
| Values as written (SPEC §2.2) | `tv33` | Attestations validly signed by burn key #1 with one value that whitespace pads: a `bond:` (`bond_malformed`), an `aud:` (`aud_mismatch`), an `expires:` (`expired`), an identity or `issued_at` (`decode_error`) or the address (`bad_request`), and a control that pads nothing. Each case's `builder`, where it has one, says whether a builder writes its identities and extensions or refuses them. |
| Network prefix (SPEC §7.1 step 3) | `tv34` | Attestations validly signed by burn key #1 for its mainnet, testnet or regtest address: an address of another network than the message selects is `bad_request`, before `network_testmode`, under a padded or capitalised `network:` value too, which selects mainnet; controls on their own network, in test mode where it is testnet's. Each case's `builder` says whether a builder writes it: none but `mainnet`, `testnet` or `signet`, and no address of another network. |
| Signature scheme (SPEC §4) | `tv35` | Attestations for burn key #1's addresses whose signature's bytes decide its scheme: BIP-137 verifies on `1…` from either key form, on `3…` and `bc1q…` from the compressed key and on `bc1p…` by its BIP-86 key, whatever the header's address-type flag says, and is `sig_invalid` by another key, from an uncompressed key on a segwit address, above header 42 or behind the `smp` prefix, and one cut to 64 bytes or given a 66th is read as BIP-322 simple. A BIP-137 signature with a high S verifies. BIP-322 simple verifies on `bc1q…` with or without `smp`, on `3…` and on `bc1p…` by its key path, and is `sig_invalid` on `1…`, on `3…` with a witness by a key the address does not commit to, on a `bc1p…` spent by a script path (key path only, §1), and where it breaks a rule BIP-322 holds a transaction's signature to: a high S, a size that is not a minimal CompactSize, a byte after the witness stack, and on `bc1p…` an explicit `0x00` hash type, an annex or an empty second item. A `ful` or `pof` signature is `sig_unsupported_script`. |
| Key holder ([KEY-HOLDER.md](../KEY-HOLDER.md) §8) | `tv38`–`tv41` | tv21's attestation and tv31's canonical challenge, each a `bip322_signature` vector whose signature verifies, with a `key_holder_check` block: the verdict KEY-HOLDER §8 gives and the code it makes (`sig_key_held`, `sig_ok_bip322`, `sig_key_unread`; for a challenge, `key_held`, `key_unread` or none). |
| Signed text (SPEC §4.1) | `tv36` | Attestations for burn key #1's address whose signature covers the canonical text or that text without its final LF, which verify, or another text, which is `sig_invalid`: a second LF, CRLF, a leading space, or a trim that also drops a space or U+00A0 ending the last value. A message given without its final LF is `decode_error`. |
| Running a sign-in (SPEC Appendix A.5, A.6) | `tv42`–`tv46` | One challenge signed by an address orangecheck made, and the records a read returned. Who signs in and with which code (`tv42`); when a sign-in may match a did:oc a site knows, and that the first match is the only one (`tv43`); what record copies a site kept change (`tv44`); what a complete read it remembers settles, and what it doesn't (`tv45`); and when a site may let a person in as not checked yet (`tv46`). |

The signature vectors (`tv21`–`tv23`) use **disclosed burn keys** — private keys published inside `conformance/generate-signatures.mjs` that are never to be used for real funds. They exist only so the vector set stays deterministically reproducible. A new implementation proves its BIP-322 verifier is correct by making `tv21` + `tv22` verify and `tv23` fail.

## Vector schema

```jsonc
{
  "id": "tv01",
  "category": "canonical_message",
  "description": "bare address, no identities, no extensions",
  "input": {
    // inputs specific to the category — see per-category schemas below
  },
  "expected": {
    // what a conforming implementation must produce (or reject)
  }
}
```

### Category: `canonical_message`

```jsonc
{
  "input": {
    "address": "bc1q...",
    "identities": [{ "protocol": "github", "identifier": "alice" }],
    "extensions": { "bond": "1000000" },
    // Fixed nonce + issued_at so output is deterministic
    "nonce": "0011223344556677889900aabbccddee",
    "issued_at": "2026-04-22T12:00:00Z"
  },
  "expected": {
    // Byte-for-byte canonical message. Includes trailing \n.
    "message": "orangecheck\nidentities: github:alice\n..."
  }
}
```

### Category: `attestation_id`

```jsonc
{
  "input": { "message": "orangecheck\n..." },
  "expected": { "attestation_id": "<64-char lowercase hex>" }
}
```

### Category: `identities_format`

```jsonc
{
  "input": { "identities": [{ "protocol": "...", "identifier": "..." }, ...] },
  "expected": { "formatted": "protocol1:id1,protocol2:id2" }
}
```

### Category: `score_v0`

```jsonc
{
  "input": { "sats_bonded": 100000, "days_unspent": 30 },
  "expected": { "score_v0": 23.04 }
}
```

### Category: `reject`

```jsonc
{
  "input": { "identities": [{ "protocol": "github", "identifier": "alice\nevil" }] },
  "expected": { "rejects": true, "reason_contains": "newline" }
}
```

### Category: `bip322_signature`

```jsonc
{
  "input": {
    "address": "bc1q...",
    "message": "orangecheck\n...",
    "signature": "<base64 BIP-322 signature>",
    "scheme": "bip322"
  },
  "expected": { "valid": true }   // or false, for negative vectors
}
```


A `bip322_signature` vector may carry `key_holder_check` (`tv38`–`tv41`), for SPEC §7.1 step 4 and Appendix A.3:

```jsonc
"key_holder_check": {
  "keys_vector": "ks01",          // the keys-v1.json vector whose records give the verdict (with keys_case)
  "evidence": {},                 // none for an attestation; { "live": true } for a challenge case
  "verdict": { "accept": false, "reason": "orangecheck_held" },
  "code": "sig_key_held"          // what the verifier returns; a challenge vector gives "cases" of these, code null when sign-in passes
}
```

Judging needs the address's key-holder records, so the vector supplies the verdict; oc-packages `keys/test-vectors/keys-v1.json` computes it. `expected.valid` stays the signature check of SPEC §4 alone.

### Category: `bond_extension`

```jsonc
{
  "input": { "values": ["100000", "5000abc", "..."] },
  "expected": { "bonds": [100000, null, "..."] }
}
```

`bonds[i]` is the amount the `bond:` value `values[i]` gives, or `null` when SPEC §2.2 does not allow it and a verifier fails the attestation with `bond_malformed`. A signer refuses to write a value whose answer is `null`.

### Category: `canonical_form`

```jsonc
{
  "input": {
    "address": "bc1q...",            // burn key #1, as tv21
    "scheme": "bip322",
    "cases": [
      { "name": "canonical (control)", "message": "orangecheck\n...", "signature": "<base64>", "reason": null },
      { "name": "no trailing LF (1.b)", "message": "orangecheck\n...", "signature": "<base64>", "reason": "decode_error" }
    ]
  },
  "expected": { "signatures_valid": true }
}
```

Every case's signature verifies for `address`. A verifier answers `reason`: `decode_error` for each message that is not an attestation in canonical form (SPEC §7.1 step 1), before any chain read, and does not for the control. `conformance/generate-canonical-form.mjs` regenerates the vector byte for byte.

### Category: `challenge_form`

```jsonc
{
  "input": {
    "address": "bc1q...",            // burn key #1, as tv21
    "scheme": "bip322",
    "now": "2026-04-22T12:01:00Z",
    "expected_nonce": "0011223344556677889900aabbccddee",
    "expected_audience": "https://example.com",
    "expected_purpose": "login",
    "cases": [
      { "name": "canonical (control)", "message": "orangecheck-auth\n...", "signature": "<base64>", "reason": null },
      { "name": "a repeated audience line", "message": "orangecheck-auth\n...", "signature": "<base64>", "reason": "malformed" },
      { "name": "canonical, signed without its final LF", "message": "orangecheck-auth\n...", "signed": "orangecheck-auth\n...", "signature": "<base64>", "reason": null }
    ]
  },
  "expected": { "signatures_valid": true }
}
```

Every case's signature verifies for `address` over `signed` when the case has one, and over `message` when it does not. A verifier given `now` and the expected nonce, audience and purpose answers `reason`: `malformed` for each challenge that is not in canonical form (SPEC Appendix A.1 rule 6), and verifies the control. It verifies the canonical text and that text without its final LF with a signature over either, and answers `sig_invalid` for a challenge whose last value ends in a space, signed over its trimmed text. `conformance/generate-challenge-form.mjs` regenerates the vector byte for byte.

### Category: `value_form`

```jsonc
{
  "input": {
    "address": "bc1q...",            // burn key #1, as tv21
    "scheme": "bip322",
    "nonce": "0011223344556677889900aabbccddee",
    "issued_at": "2026-04-22T12:00:00Z",
    "cases": [
      {
        "name": "an aud holding U+2028",
        "identities": [{ "protocol": "github", "identifier": "conformance" }],
        "extensions": { "aud": "https://example.com\u2028network: testnet", "expires": "2030-01-01T00:00:00Z" },
        "message": "orangecheck\n...",
        "signature": "<base64>",
        "reason": "decode_error"
      },
      {
        "name": "an issued_at ending in U+2028",
        "identities": [{ "protocol": "github", "identifier": "conformance" }],
        "extensions": { "aud": "https://example.com", "expires": "2030-01-01T00:00:00Z" },
        "issued_at": "2026-04-22T12:00:00Z\u2028", // optional: a core value written in place of the input's
        "message": "orangecheck\n...",
        "signature": "<base64>",
        "reason": "decode_error"
      }
    ]
  },
  "expected": { "signatures_valid": true }
}
```

Every case's signature verifies for the input's `address`. A case's `address` or `issued_at`, when present, is the value its message holds in place of the input's; each ends in the character, where a reader that trims the value would drop it. A verifier given the input's `address` answers `reason`: `decode_error` for each message with a value that is not one line (SPEC §2.2, §7.1 step 1.j), and does not for the control. A builder given a case's `identities` and `extensions`, with the vector's `nonce`, and the case's `address` and `issued_at` where it has them (the input's otherwise), refuses to write each such message, and writes the control's `message` byte for byte. A lone surrogate is not a case: JSON cannot carry one portably (RFC 8259 §8.2), so an implementation whose strings are UTF-16 tests it on its own. `conformance/generate-value-form.mjs` regenerates the vector byte for byte.

### Category: `value_as_written`

```jsonc
{
  "input": {
    "address": "bc1q...",            // burn key #1, as tv21
    "scheme": "bip322",
    "nonce": "0011223344556677889900aabbccddee",
    "issued_at": "2026-04-22T12:00:00Z",
    "now": "2026-04-22T12:00:00Z",   // the verifier's clock
    "expected_aud": "https://example.com",
    "cases": [
      {
        "name": "an aud ending in U+00A0",
        "identities": [{ "protocol": "github", "identifier": "conformance" }],
        "extensions": { "aud": "https://example.com\u00a0", "expires": "2030-01-01T00:00:00Z" },
        "message": "orangecheck\n...",
        "signature": "<base64>",
        "reason": "aud_mismatch",
        "builder": "writes"           // optional: "writes" or "refuses"
      },
      {
        "name": "an address ending in a space",
        "identities": [{ "protocol": "github", "identifier": "conformance" }],
        "extensions": { "aud": "https://example.com", "expires": "2030-01-01T00:00:00Z" },
        "address": "bc1q... ",         // optional: a core value written in place of the input's
        "message": "orangecheck\n...",
        "signature": "<base64>",
        "reason": "bad_request"
      }
    ]
  },
  "expected": { "signatures_valid": true }
}
```

Every case's signature verifies for the input's `address`. A verifier given the input's `address` and `expected_aud`, with its clock at `now`, reads each value as written (SPEC §2.2) and answers `reason`, the first of `decode_error`, `bad_request`, `aud_mismatch`, `expired` and `bond_malformed` it returns, or null for the control. A reader that trims would take each padded value as the one inside it. Where a case has `builder`, a builder given its `identities` and `extensions`, with the input's `address`, `nonce` and `issued_at`, writes `message` byte for byte (`writes`) or refuses them (`refuses`: a padded `bond:` or identity).

### Category: `signature_scheme`

```jsonc
{
  "input": {
    "identities": [{ "protocol": "github", "identifier": "conformance" }],
    "nonce": "0011223344556677889900aabbccddee",
    "issued_at": "2026-04-22T12:00:00Z",
    "now": "2026-04-22T12:00:00Z",   // the verifier's clock
    "cases": [
      { "name": "BIP-137 header 31 on bc1q from the compressed key", "address": "bc1q...", "message": "orangecheck\n...", "signature": "<base64>", "code": "sig_ok_legacy" },
      { "name": "BIP-322 simple on 1… by its own key", "address": "1...", "message": "orangecheck\n...", "signature": "<base64>", "code": "sig_invalid" }
    ]
  },
  "expected": {}
}
```

Each case's `message` is a canonical attestation for its `address`, with the input's identities, nonce and issue time. A verifier with its clock at `now` returns the case's `code` for the signature (SPEC §4): `sig_ok_legacy`, `sig_ok_bip322`, `sig_invalid` or `sig_unsupported_script`. Whatever scheme a caller names, the signature's bytes decide the check. `conformance/generate-signature-scheme.mjs` regenerates the vector byte for byte.

### Category: `signed_text`

```jsonc
{
  "input": {
    "address": "bc1q...",            // burn key #1, as tv21
    "now": "2026-04-22T12:00:00Z",   // the verifier's clock
    "cases": [
      { "name": "canonical, signed over the canonical text (control)", "message": "orangecheck\n...", "signature": "<base64>", "code": "sig_ok_bip322" },
      { "name": "canonical, signed without its final LF", "message": "orangecheck\n...", "signed": "orangecheck\n...", "signature": "<base64>", "code": "sig_ok_bip322" }
    ]
  },
  "expected": {}
}
```

Each case's signature verifies for `address` over `signed` when the case has one, and over `message` when it does not. A verifier given `address` and `message`, with its clock at `now`, returns the case's `code`: `decode_error` for a message that is not canonical, whatever its signature covers, and otherwise the signature's code (SPEC §4.1), `sig_ok_bip322` or `sig_ok_legacy` for a signature over the canonical text or that text without its final LF and `sig_invalid` for one over any other text. `conformance/generate-signed-text.mjs` regenerates the vector, and `tv37`, byte for byte.

### Category: `sign_in` and `sign_in_match`

```jsonc
{
  "input": {
    "address": "bc1q...", "message": "orangecheck-auth\n...", "signature": "<base64>", "scheme": "bip322",
    "now": "2027-01-01T12:01:00Z",
    "expected_nonce": "...", "expected_audience": "https://example.com", "expected_purpose": "login",
    "issuer": "bc1q...",             // the first issuer (KEY-HOLDER.md §5), a burn key here
    "headers": { "977000": "<block hash>" },  // the since blocks on your chain
    "records": { "binding": { "envelope": {}, "anchor": { "digest": "...", "height": 977003 } } },
    "cases": [
      {
        "name": "taken over, a short read",
        "read": { "complete": false, "records": ["binding", "takeover"] },  // what the address's read returned
        "issuer_read": { "complete": true, "records": [] },  // absent: this, a complete read with no hand-over
        "kept": ["binding"],         // copies the site kept, added to the read (tv44)
        "full_read": { "relays": 5 },  // an earlier complete read of its own that found no record (tv45)
        "verdict": { "accept": true, "reason": "after_takeover" },  // KEY-HOLDER §8, live, over the read and the kept copies
        "code": null,                // what the site answers under A.5; null signs the person in
        "not_checked_yet": false     // whether a site that offers it may let them in for now (tv46)
      }
    ]
  },
  "expected": { "signature_valid": true }
}
```

Every read is made before the challenge is issued, so the evidence is `live`. An `anchor` is what a copy's OpenTimestamps proof gives once you have checked it. `verdict` is there so that a part of an implementation can be tested alone: one that reads records must reach it from `records`. `tv45`'s first case is the one where `code` is not `verdict`'s own, since the site settles it from what it remembers.

`sign_in_match` (`tv43`) has two `sign_ins`, `first` and `second`, each with its own address, and each case names one. `account` is what the site holds: its `did_oc`, and the address it `matched` before, or `null`. `match` says whether the two may be matched (SPEC Appendix A.6).

`conformance/generate-sign-in.mjs` regenerates both byte for byte. Its expected answers are written by hand, never taken from an implementation.

## Running the vectors

### TypeScript (`@orangecheck/sdk` >= 0.1.4)

In [oc-packages](https://github.com/orangecheck/oc-packages), which vendors a copy of `vectors/` under `sdk/src/__tests__/vectors/`:

```bash
cd sdk
yarn test            # vitest, including src/__tests__/conformance.test.ts
```

### Python (`orangecheck` >= 0.1.2)

In oc-packages, with its own copy under `sdk-py/tests/vectors/`:

```bash
cd sdk-py
pytest tests/test_conformance.py
```

### Your implementation

Read the vectors/ files, run each through the appropriate entry point, assert `expected` matches (exactly — no "close enough" on byte-level canonical outputs). Report results in [github.com/orangecheck/oc-attest-protocol/issues](https://github.com/orangecheck/oc-attest-protocol/issues).

## Changelog

- **v0 (2026-04-22)** — Initial format + ID + scoring + error-case vectors (`tv01`–`tv20`).
- **v0.2 (2026-04-22)** — Added `bip322_signature` category (`tv21`–`tv23`): real P2WPKH + P2TR signatures and a tamper-detection negative, generated by `generate-signatures.mjs` using disclosed burn keys.
- **2026-10-16** — Added the bond vectors `tv24`–`tv28` with [BOND.md](../BOND.md) (draft): message and id, signatures and their window, keyed nullifiers, floors.
- **2026-10-24** — Added `bond_extension` (`tv29`): which `bond:` values give an amount and which are `bond_malformed` (SPEC §2.2).
- **2026-11-09** — Added `challenge_form` (`tv31`): sign-in challenges that are not in canonical form are `malformed` (SPEC Appendix A.1).
- **2026-11-09** — Added `value_form` (`tv32`): an attestation with a value that is not one line is `decode_error`, and a builder refuses to write it (SPEC §2.2).
- **2026-11-10** — Added `value_as_written` (`tv33`): a verifier reads each value as written, never trimmed, and a builder refuses a padded `bond:` or identity (SPEC §2.2).
- **2026-11-22** — `challenge_form` (`tv31`) gains four cases: the canonical text and that text without its final LF verify with a signature over either, and a signature over a trimmed text that lost a final space is `sig_invalid`. A case whose signature covers a text other than its `message` names it in `signed` (SPEC Appendix A.1 rule 6).
- **2026-11-22** — Added `signature_scheme` (`tv35`): a signature's bytes decide its scheme, and a BIP-137 signature verifies on every singlesig address type when the key it recovers derives the address, whatever its header's address-type flag (SPEC §4).
- **2026-11-23** — `signature_scheme` (`tv35`) gains thirteen cases: a BIP-322 simple signature is `sig_invalid` on `3…` with a witness by another key, with a high S, a non-minimal CompactSize, a byte after the witness stack, or on `bc1p…` an explicit `0x00` hash type, an annex or an empty second item; a `bc1p…` key-path signature and a BIP-137 signature with a high S verify (SPEC §4).
- **2026-11-22** — Added `signed_text` (`tv36`): an attestation signature over the canonical text or that text without its final LF verifies, and one over any other text is `sig_invalid` (SPEC §4.1). Added `tv37` to `bond_signature`: a bond signature over the bond without its final LF verifies with the bond's id (BOND.md §3 step 4); a bond whose signature covers a text other than its `message` names it in `signed`.
- **2026-11-30** — Added `key_holder_check` to `bip322_signature` (`tv38`–`tv41`): a signature that verifies by an address whose key orangecheck holds is `sig_key_held`, one whose records could not be read is `sig_key_unread`, and one by a key taken over is `sig_ok_bip322`; a sign-in challenge gives `key_held` and `key_unread` (SPEC §7.1 step 4, Appendix A.3, KEY-HOLDER.md §8).
- **2027-01-02** — Added `sign_in` (`tv42`, `tv44`–`tv46`) and `sign_in_match` (`tv43`): who signs in by what a read of the key-holder records returned, what copies and reads a site keeps change, when it may wait for a full check, and when it may match a did:oc it knows (SPEC Appendix A.5, A.6).
