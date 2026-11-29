# Changelog

All notable, normative-surface changes to **OC Attest** — the protocol and
its conformance vectors. SDK / package changelogs live in
[`oc-packages`](https://github.com/orangecheck/oc-packages) per package.

This file follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/)
conventions. The protocol uses [Semantic Versioning](https://semver.org/) at
the spec level: a MINOR bump is wire-compatible; a MAJOR bump invalidates
existing attestations.

---

## [Unreleased]

### Added

- **`KEY-HOLDER.md`, a proposal (not normative).** Public records that say who holds an ochk.io address's identity key: a binding, a takeover, a retire and an issuer hand-over, each content-addressed text signed beside it, plus a wallet link and unlink, signed by the identity and the wallet, that let another of the person's addresses count for the identity, one identity per wallet at a time; published on kind 30078 under `d` = `oc-attest-key:<address>:<id>` and `t` = `oc-attest-key:<address>`, so the attestation address query never returns them. Every binding carries a signature by the key it binds, so an issuer binds only a key it holds, and a retire, which the issuer alone signs, counts only against the custodial binding it names. Changes of holder are ordered by OpenTimestamps anchors, never by signed dates. A custodial binding signed by its own key and a trusted issuer is held outside that issuer's term, and only issuer records on the walk from the named issuer can refuse the issuer terms. The issuer tag is read to the same floor as an address's, and without issuer terms an address whose read holds a binding or takeover its own key signed is unread, while any other complete read is still plain Bitcoin. Whoever makes a record checks the finished envelope against §6 and publishes none that fails, since a record under a dropped key can never be replaced. A verifier refuses a signature by an address whose key orangecheck held when the signature was anchored, reads an address whose read fell short of the floor as unread, never as a refusal or as plain Bitcoin, and reads an address with no record as plain Bitcoin. Every record goes out under a fresh Nostr key, dropped after signing, and its maker SHOULD name a since block 6 below the tip. Nothing in SPEC.md changes. Vectors: `keys/test-vectors/keys-v1.json` in oc-packages.

### Changed

- **`KEY-HOLDER.md` 1.0-draft-13, an anchor covers the signatures, and a record reaches by its anchor.** §4: an OpenTimestamps proof stamps a copy's anchor digest, SHA-256 over the tag `oc-attest-key:anchor:v1`, the id and each signature slot in a fixed order, each framed by a 4-byte big-endian length; it is computed from parsed fields, so a re-serialized copy keeps it, and an empty signature gives none. Each copy is verified on its own before copies are grouped. A proof of anything else is no proof from that copy, never a refusal. A record stamped over its id has no anchor until it is stamped again. §5: a hand-over the walk sets aside names a suspect, anchored or not; a custodial binding or takeover by a suspect, or outside its issuer's term, is held aside (§7): never noise and never a refusal, it makes unread every signature it reaches, whatever later step of §6 it fails, and only a bad anchor on it refuses. §6: placement comes before the anchor's order, and an anchor at or below a since block counts only against one on the chain. §7: a refusal names the record it comes from, and a retire's issuer is never matched to the binding's. §8: a signature anchored below the record a refusal comes from reads as without it, and a record with no anchor yet makes an anchored signature at most unread; only an anchor of the signature itself gives `anchoredAt`. §10 names a hand-over revealed late, its reach and its end, the unread forms, and what still reaches below a record's anchor. Vectors `kr16`, `ki12`, `kh23`–`kh26`, `ks11`–`ks14`, `kb17`, `kt01`–`kt02`, `kp01`–`kp07` and `kv01`–`kv05`.
- **`KEY-HOLDER.md` 1.0-draft-12, the issuer walk goes forward only.** §5: the address the document names is the first issuer, and hand-overs are followed out of each issuer reached, never into one. A hand-over is a record by the old issuer, held to its term: one naming a block below the term is noise, the earliest anchored of the rest ends the term at its anchor, and one anchored later, or not at all, is noise. Two at that anchor refuse every issuer record, and one out of the last issuer with no anchor yet leaves no issuer terms until it has one. orangecheck MUST NOT publish a hand-over before its own OpenTimestamps proof is complete. §10 names what a current issuer key can still do. Vectors `ki01`–`ki11` in `keys/test-vectors/keys-v1.json`.
- **`KEY-HOLDER.md` 1.0-draft-11, a record counts only inside its issuer's term.** §6 and §7: a record outside its issuer's term is noise, a custodial binding the address's own key signed included, so no key outside its term can refuse an address. §5: orangecheck MUST NOT publish a hand-over until every record the old issuer made has a published copy anchored at or below the hand-over's `since_height`. §4: a verifier MUST check the OpenTimestamps proof of every record copy that carries one against its own header chain, and one that cannot reads no key holder, never plain Bitcoin; §10 names a verifier that skips the check as non-conforming. §2.5: whoever makes a record MUST check it against §6 before publishing it. §10 names the residuals: a breach of the hand-over rule, and the hours a compromised issuer key stays in its term before a hand-over, when §8 narrows its late bindings. Vectors `kh14`, `kh18`, `kh22`, and the unchecked-anchor cases of `kr14`, `kw05`, `ki08` and `kb07`, in `keys/test-vectors/keys-v1.json`.
- **`KEY-HOLDER.md` 1.0-draft-10, the unread verdict.** §8 gains a third outcome beside accept and refuse: unread, for a read short of the floor or one with no issuer terms to check it under. It is never final; a verb MUST NOT read it as plain Bitcoin and MUST NOT refuse the artifact for it. A refusal now comes only from records that conflict or that no copy of verifies. §7 lets a read short of the floor resolve the user's key from the records in hand, as a partial result, and nothing else. §5 and §7: with no issuer terms, only a binding or takeover whose `address_sig` verifies blocks. §8: a signature anchored below a custodial binding's own anchor is plain Bitcoin, whoever holds the key now; a binding outside its issuer's term still refuses the address first (§10). §8.1 reads a wallet link the same way, from no earlier than its binding's anchor. §3.2 accepts a partial read that gives the user's key, and refuses an address §7 refuses or leaves unread. Vectors `kh20`, `kh21`, `ks07`–`ks10`, `kb03`, `kb07`, `kb08` and `ka02` in `keys/test-vectors/keys-v1.json`.
- **`KEY-HOLDER.md` §3.2, a lock authorization.** After a takeover, adding or removing a passkey that opens the account's lock, or storing its phrase copy, needs a BIP-322 signature by the identity address over an `oc-keys:authorize:v1` text naming the did:oc, the address, the operation, the credential and ochk.io's one-time nonce, beside the session. ochk.io rebuilds the text from its own values, refuses unless the address is held by the user, accepts each nonce once and never removes the last passkey. The text is never published, and its header is no record's, verb's or sign-in's. Vectors `ka01`–`ka03` in `keys/test-vectors/keys-v1.json`.
- **`KEY-HOLDER.md` §9 (editorial).** An issuer record's tags are stated in full: `d` = `oc-attest-key:issuer:<id>` and `t` = `oc-attest-key-issuer`, with no `oc-attest-key:<address>` or `oc-attest-key` tag, as vector `kn01` and `publicationTags` in `@orangecheck/keys` already have it. No record, id or vector changes.

## [2.2.0] — 2026-11-23

**Minor release. No attestation, bond or challenge text, and no id, changes.**

### Changed

- **§4: the signature's bytes decide its scheme, and BIP-137 is accepted on every singlesig address type.** A verifier MUST choose the check by the signature alone: a `ful` or `pof` prefix is `sig_unsupported_script`, exactly 65 bytes without the `smp` prefix is BIP-137, and anything else is BIP-322 simple, with or without `smp`. A BIP-137 signature MUST verify when the key it recovers derives the address: either key form for P2PKH, the compressed key for P2SH-P2WPKH and P2WPKH, and the compressed key's BIP-86 output key for P2TR. A verifier MUST ignore the address type the header's range names. BIP-322 simple MUST verify for P2WPKH, P2SH-P2WPKH and single-key P2TR; P2PKH has no simple form. The envelope's and the verify URL's `scheme` is a label (§5.1, §5.3), and `invalid_scheme` is reserved (§9). §1 lists P2SH-P2WPKH (`3…`, `2…`) among the address types, A.3's `sig_unsupported_scheme` example is a full or proof-of-funds signature, and §7.1 step 4, `BOND.md`, `PROTOCOL.md`, `INTEGRATION.md`, `NIP_ORANGECHECK.md` and the README say the same. New vector `tv35`. 2.1.0 required no verifier to accept a BIP-322 full or proof-of-funds signature (§9 `sig_unsupported_script`); 2.2.0 names them by their `ful` and `pof` prefixes, reads an unprefixed signature as BIP-322 simple, and refuses a P2TR simple signature that spends by a script path (`sig_invalid`). A verifier that refused a BIP-137 signature on a `3…`, `bc1q…` or `bc1p…` address, checked the header's flag, or chose the check by `scheme` must now follow §4 to conform. Reference implementation: `@orangecheck/sdk`, which has checked signatures this way since 1.16.0.
- **§4.1 and `BOND.md` §3 step 4: an attestation or bond signature may cover the message without its final LF.** A verifier MUST accept a signature over the canonical text or over that text without its final LF, because a wallet that trims the text before signing it signs the second, and MUST NOT accept one over any other text. The message a verifier is given is still the canonical text: one without its final LF is `decode_error` (`bond_malformed` for a bond), and the attestation and bond ids are still the hash of the canonical text. Issuers still write the final LF. New vectors `tv36` (`signed_text`) and `tv37` (`bond_signature`, whose bonds and cases may name the text their signature covers in `signed`). `BOND.md` is 1.2.0-draft. A verifier that accepted only a signature over the canonical text must now accept the second to conform. Appendix A.1 rule 6 already says the same of a challenge. Reference implementation: `@orangecheck/sdk` 1.28.0, and `verify_bond_signature` in the Python `orangecheck` package from 3.21.0.
- **§2.2 and Appendix A.1 rule 7: an issuer SHOULD NOT write a value that begins or ends in whitespace** (the characters §2.1.1 lists). The person signing can't see it, and a wallet that trims the text drops whitespace ending the last value with the final LF, so its signature covers another text and is `sig_invalid`. Verifiers still read every value as written (§2.2).
- **Appendix A.1–A.3 are normative**, as their MUSTs already read, and A.4, the reason for a separate wire format, is informative. The rules and the challenge text are unchanged.
- **§4: the rules a BIP-322 simple signature is held to are named.** The witness is the whole signature, serialized as a transaction's: minimal CompactSizes, nothing after the stack, exactly a signature and a 33-byte compressed key for P2WPKH and P2SH-P2WPKH, and exactly one key-path item for P2TR, with no annex. An ECDSA signature is strict DER with a low S and SIGHASH_ALL. A Schnorr signature is 64 bytes (SIGHASH_DEFAULT) or 65 ending in SIGHASH_ALL. Any other signature is `sig_invalid`. A BIP-137 signature is not held to a low S, as Bitcoin Core's `verifymessage` does not hold it. Vector `tv35` gains eleven `sig_invalid` cases: a P2SH-P2WPKH witness by a key the address does not commit to; a high S on P2WPKH and on P2SH-P2WPKH; a byte after the stack on P2WPKH, P2SH-P2WPKH and P2TR; a non-minimal CompactSize on P2WPKH and on P2TR; and a P2TR signature with an explicit `0x00` hash type, with an annex, or with an empty second item. It also gains two cases that verify: a P2TR key-path control, and a BIP-137 signature with a high S. A verifier that accepted any of these must now refuse it to conform. Reference implementations: `@orangecheck/bip322` 1.2.0, and `verify_bip322_signature` in the Python `orangecheck` package from 3.21.0.

## [2.1.0] — 2026-11-22

**Minor release. No attestation, challenge text or id change.**

### Changed

- **Appendix A.1 rule 6 and A.3: a challenge signature may cover the text without its final LF.** Whichever of the two forms a verifier is given, the canonical text or that text without its final LF, it accepts a signature over either, because a wallet that trims the text before signing it signs the second. Reading the text without its final LF as the same challenge moves from MAY to MUST. A signature over any other text is `sig_invalid`, among them one over a text whose last value ended in a space that the trim also dropped. A relying party that issued the challenge compares the text it is given, not the signed bytes, with the text it issued. Vector `tv31` gains four cases; each case whose signature covers a text other than its `message` names that text in `signed`. Challenges are written as before, and every challenge signature a verifier accepted under 2.0.0 it still accepts. A verifier that used 2.0.0's MAY to refuse the text without its final LF must now accept it to conform to 2.1.0. Reference implementation: `@orangecheck/sdk` 1.27.0.

## [2.0.0] — 2026-11-21

**Major release.** 2.0.0 refuses these attestations that 1.0's text accepted:

- one that writes a key twice (§2.2);
- one with an extension whose value is empty (§2.2);
- one with an identity whose protocol starts with a digit (§2.1.1);
- one whose `bond:` value carries a sign (§2.2);
- one whose `issued_at` is more than two minutes ahead of the verifier's clock, until the clock reaches it (§7 step 7).

The message's lines and literals, its id and BIP-322 signing are unchanged. No published attestation we found (12 events on five relays, read 2026-11-21) carries any of them.

### Added

- **`BOND.md` — bonds (1.1, draft).** A third wire format, `orangecheck-bond`: one unspent coin backs one subject, signed once with BIP-322. A relying party sees floors (`1000`…`10000000` sats, `7`…`365` days) and a nullifier the registry keys with its own secret, so the relying party can't search the chain for the coin. One coin backs one subject at a time, and a coin released by one subject backs another only once every claim that carried it has expired. A coin banned at an audience stays banned until it moves, and moving it restarts its age. Signing windows are capped at an hour. Additive: attestations and their ids are unchanged. Vectors `tv24`–`tv28`. Reference implementation: `@orangecheck/sdk` 1.13.0.

- **`LIFECYCLE.md`** — normative companion document specifying what a publisher MAY do to an attestation after publication. Reaffirms `NIP_ORANGECHECK.md` §Revocation's "no explicit revocation event" stance and clarifies the §Revocation §2 wording ambiguity around "parameterised replacement": because the d-tag *is* the `attestation_id` (line 61), same-d replacement is structurally impossible — two distinct attestations from the same address coexist as separate canonical events under their own `(pubkey, kind, d)` coordinates. The only protocol-level primitives are `expires_at` (forward-looking commitment, set at sign time) and bond withdrawal via UTXO spend (the de-facto exit; verifier sees it on next live check). Reaffirms that dashboard-local hide flags and NIP-09 deletion-request events have no protocol force, and gives implementers a compliance summary distinguishing honest from dishonest "revoke" UI affordances. No protocol changes; clarification only.

### Changed

- **§2.2, §7.1 step 3 and §9: the address is on the network the message selects.** A message selects testnet or signet only by a `network:` value that is exactly `testnet` or `signet`, and mainnet otherwise, so a value that whitespace pads or capitalises selects mainnet. An `addr` that decodes as another network's address (a `tb1…` address with no `network:` line, a `bc1…` address under `network: testnet` or `signet`, any regtest address) is `bad_request`, before `network_testmode`, so a mainnet address under `network: testnet` is `bad_request` even outside test mode. Signet's addresses are testnet's. A builder writes no `network:` value but `mainnet`, `testnet` or `signet`, and no address of another network under it. Vector `tv34`: 14 attestations, each validly BIP-322 signed by burn key #1 for its mainnet, testnet or regtest address, with each case's verifier test mode and whether a builder writes it; `conformance/generate-network-prefix.mjs` regenerates it. Every message the reference builder writes is unchanged, except one whose address is not on its network, or whose `network:` value is none of the three, which it now refuses. Reference implementation: `@orangecheck/sdk` 1.26.2.
- **§11 points at the vectors that exist.** It suggested a set, `tv1.json` to `tv12.json`, with a schema none of the vectors uses; it now names `conformance/vectors/` and `conformance/README.md`, which lists each vector and its category's schema.
- **§2.1.1, §2.2, §2.3, §7.1 step 1 and §9: a value is read as written.** A reader takes every character after the first `: ` on a line and does not trim it, so a value that whitespace pads is not the value inside it: a padded `bond:` is `bond_malformed`, a padded `aud:` is `aud_mismatch`, a padded `expires:` is `expired`, and a padded `issued_at:` or identity is `decode_error`. An identifier holds no whitespace at either end, and a builder must not write one that does. §7.1 step 1.e's failure, an address that is not the request's, is `bad_request`, as §9 now says. The ABNF agrees with the prose and the reference SDK: a message ends at its last line's LF, with no blank line after it; an extension key is printable ASCII with no space, colon or capital letter, as `relay_hints` is; a protocol starts with a letter and may hold `_` and `-`; an identifier may hold any value character but a comma. Vector `tv33`: 11 attestations, each validly BIP-322 signed by burn key #1 with one value padded by a space, U+00A0, U+3000 or U+FEFF, and a control; `conformance/generate-value-as-written.mjs` regenerates it. Every message the reference builder writes is unchanged, except one with a padded identity, which it now refuses. Reference implementation: `@orangecheck/sdk` 1.26.1.

- **§2.2, §2.3 and §7.1 step 1.j: every value is one line.** A value, core or extension, holds no C0 control character, DEL, U+0085, U+2028 or U+2029, which a wallet may show as a line break, and no lone surrogate, which a UTF-16 encoder writes as U+FFFD so that one signature would cover two strings. A builder must not write one, and a verifier answers `decode_error` for one, however validly signed. The ABNF's `value` now names the code points it allows; it said printable ASCII while allowing UTF-8. Appendix A.1 rule 6 refuses a lone surrogate too. §7.1 step 1.a: the UTF-8 decode is strict, so bytes that are not well-formed UTF-8 are `decode_error`, never read as U+FFFD. Vector `tv32`: 16 such attestations, with the value in an extension, an identity, the address or `issued_at`, each validly BIP-322 signed by burn key #1, and a control holding a value outside ASCII; `conformance/generate-value-form.mjs` regenerates it. Every message the reference builder writes from one-line values is unchanged. Reference implementation: `@orangecheck/sdk` 1.26.0.
- **Appendix A.1: a sign-in challenge is valid only in its canonical form.** Rule 6 names the form: every line after the header is `key: value`, the core lines once each in order with nothing among them, then extensions with lowercase ASCII keys (no colon or space, no core key), each once, in ascending order and with a value; each value every byte after the first `: `, untrimmed, holding no C0 control character, DEL, U+0085, U+2028 or U+2029, which a wallet may show as a line break; no blank lines; LF line ends with no CR and one trailing LF; `issued_at` and `expires_at` written `YYYY-MM-DDTHH:MM:SSZ` with a four-digit year, checked before any date parser reads them. An issuer must not write such a character, and a reader must accept that text and may accept it without its final LF, as a shell's command substitution passes it. Any other text is `malformed`, however validly signed, and a relying party that issued the challenge should also compare the signed text with the text it issued. Vector `tv31`: 22 such challenges, each validly BIP-322 signed by burn key #1, among them a repeated `audience:` line, an audience holding U+2028 and a time in an extended year, and a canonical control; `conformance/generate-challenge-form.mjs` regenerates it. Every challenge the reference issuer writes is unchanged. Reference implementation: `@orangecheck/sdk` 1.25.1.
- **§7.1 step 1: a message that is not in canonical form is `decode_error`, however validly signed.** Step 1 now says each check in full: LF line ends with no CR and one trailing LF; the header and core lines in order with nothing among them; lowercase extension keys, sorted, each with a value (§2.2 says an empty one is left out, as `tv15` writes it); identities written sorted, as §2.1.1 writes them. §2.1's example with no bindings now ends in the one space its rule gives it. Vector `tv30`: 20 such messages, each validly BIP-322 signed by burn key #1, and a canonical control; `conformance/generate-canonical-form.mjs` regenerates it. Every message the reference builder writes is unchanged. Reference implementation: `@orangecheck/sdk` 1.25.0.
- **A `dns:` binding is proven by one file.** README.md, PROTOCOL.md, NIP_ORANGECHECK.md, INTEGRATION.md and `registry/extensions.md` offered a DNS TXT record (`_orangecheck.<domain>`, or `orangecheck=<id>`) and a `.well-known/orangecheck.json` file as ways to prove a domain. No verifier reads either: the reference SDK and attest.ochk.io read only `https://<domain>/.well-known/orangecheck.txt`, and anyone who published a TXT record could never be verified. Every document now names that file as the one method. `registry/extensions.md` also says NIP-05 is a `/.well-known/nostr.json` lookup, not a TXT record. Informative text only; no message, id or signature change.
- **PROTOCOL.md's header agrees with SPEC.md.** It said "status: Draft, version: v0" beside SPEC.md's Stable 1.0, so a reader could take the overview's status for the spec's. It now says it is the informative design and rationale for SPEC.md 1.0, and that SPEC.md governs where they differ.
- **§6.1 and §6.2 erratum: an attestation is found by address through its `t` tag.** §6.1's example event carried an `addr` tag, `sats`, `days`, `score` and `v` tags, several identities in one `i` tag and a Unix `expires`, and §6.2 queried `#addr`. Relays index single-letter tags only, so that query never matched, and the reference SDK and attest.ochk.io do not publish that shape. §6.1 now shows the event they publish, as `NIP_ORANGECHECK.md` defines it, and §6.2 queries `#t`. No message, id or signature change.
- **SECURITY.md §4 obligation 7 and §3: "not shared" needs a read a flood could not cut off.** A verifier refuses with `stake_unread` unless the read floor of relays (those asked, less 2, plus 1) finished reading the address with a short page and none was cut off; the holder writes the other attestation, so no write quorum is assumed. §3 names the residual: an attestation held only on a relay that is silent for a check stays unseen by it. Reference implementation: `@orangecheck/sdk` 1.18.3.
- **§2.2, §7 step 5.a and §9: a `bond:` value is base-10 ASCII digits of at most 2^53 - 1; any other value fails as `bond_malformed`** (new Bond code). Vector `tv29`.
- **§6.1 rule 5: a service key vouches for delivery only, not for the claims.** A service-key publisher MAY decline envelopes it will not carry, such as bindings with no proof scheme. The reference broadcaster at attest.ochk.io builds the event from the signed message alone and carries `dns:`, `github:`, `x:` and `twitter:` bindings, at most 8 of up to 128 characters each.
- **§5.3: signed fields.** Only `message` and `signature` are signed; the envelope's `address`, `identities`, `issued_at`, `expires_at` and `message_b64url` are copies. A verifier reads those fields from the message and does not use, sort by or return the envelope's copies. Where copies of one id carry different signatures, only a signature that verifies counts. SECURITY.md §4 obligations 6 and 7 and NIP_ORANGECHECK.md invariant 6 say the same. Reference implementation: `@orangecheck/sdk` 1.15.0.
- **§7.2 (new): choosing among attestations.** A verifier answering with one attestation for an address or identity orders candidates by the signed `issued_at`, skips any dated more than two minutes ahead of its clock, and takes the first whose signature verifies.
- **§2.2 and §7 step 7: an `expires:` that is not an RFC-3339 date-time is rejected as `expired`.**
- **§2.2 and §7.1.i: a message that repeats any key is rejected with `decode_error`.** NIP_ORANGECHECK.md discovery follows.
- **§7.2: a lookup reads every event a relay holds for the subject,** paging past the relay's limit up to a stated bound, and lets the signatures choose. Reference implementation: `@orangecheck/sdk` 1.16.2 (2,000 events per relay).
- **§7.2: each event is verified under NIP-01 before relay answers are merged.** A verifier drops an event whose `id` or `sig` fails before it merges or deduplicates what relays returned, so a relay serving junk under another event's id cannot displace that attestation.
- **§6.1 rule 4: replacement is relay behaviour, not a reader rule.** `attestation_id` leaves out the signature, so a newer copy under one id can carry a junk one; a reader considers each copy and takes the first whose signature verifies (§7.2 step 4).
- **§6.1 rule 6: a publisher reports an attestation as published only once two relays serve it back.** It keeps publishing until at least two of the relays verifiers ask, each asked alone, serve back a copy whose signature verifies (every one, when they ask fewer than two). Verifiers MUST NOT assume it: SECURITY.md §4 obligation 7 still reads the stake from the read floor, since a holder can write to one relay alone.
- **§7 step 7 and §9: a signed `issued_at` more than two minutes ahead of the verifier's clock is rejected as `not_yet_valid`** (new Policy code), and §7.1.g names `decode_error` for an `issued_at` that is not RFC-3339. Reference implementation: `@orangecheck/sdk` 1.16.1.

- **§7 step 5.d: amount and age are paired.** A verifier enforcing a minimum amount and a minimum age counts the oldest coins first until they cover the amount, and ages that set by its youngest coin. Taking the single oldest coin let old dust lend its age to a fresh deposit. Reference implementation: `@orangecheck/sdk` 1.12.0 `check()`.

- **§9: when a result is `ok`.** `ok` requires a valid signature, a confirmed bond and no policy code, so a zero or pending bond gives `ok: false` with `sig_ok_*` and `bond_zero` / `bond_pending`. This states the rule the reference SDK already applied, and removes an ambiguity that let two verifiers disagree.
- **Verifier obligations 6 and 7** (SECURITY.md §4). A verifier takes the subject from the signed message, not relay tags, and holds one bond to one identity per protocol, refusing with `stake_shared`. §3 already stated the second rule ("the bond doesn't multiply"); §4 now makes it a verifier duty. Reference implementation: `@orangecheck/sdk` 1.7.0.
- **`NIP_ORANGECHECK.md` discovery corrected.** Relays index single-letter tags only, so the documented `#address` filter never matched. By-address discovery is `#t`, the `t` tags are now in the event structure, `#t: ["oc-attest"]` enumerates attestations, and `nostr:` identities are matched in npub or hex form. The SDK and attest.ochk.io already published `t` tags; this brings the document into line.

- **Identity protocol `twitter:` renamed to `x:`** (§2.1.1, `registry/extensions.md`). `x:@username` is the registered handle for the platform (rebranded from Twitter). Wire-compatible: legacy `twitter:` bindings remain valid and verifiers SHOULD treat them as `x:`. Existing conformance vectors (`tv03`, `tv09`) keep their `twitter:` messages + ids as legacy fixtures.

## [1.0] — 2026-04-25

Spec is now stable. The protocol shipped earlier; this release marks the
explicit guarantee that the canonical-message format, the BIP-322 signing
rules, the sats-bonded / days-unspent semantics, and the `/api/check`
response shape are FROZEN at v1. Future MINOR versions add fields without
breaking existing verifiers; future MAJOR versions require coordinated
upgrade.

### Added

- `LICENSE` (MIT — matches the rest of the OrangeCheck family).
- `SECURITY.md` — verifier-facing threat model, the family-pattern
  per-protocol security doc.
- `WHY.md` — symlink to `VISION.md` so the protocol repo follows the family
  file layout.
- `test-vectors/` — symlink to `conformance/vectors/`, also for family-shape
  parity.

### Changed

- README + integration docs now link the docs.ochk.io umbrella as the
  reader's first stop instead of the per-subdomain attest.ochk.io site.

## [0.2] — 2026-04-12

### Added

- `conformance/v0.2/` — real BIP-322 signature vectors (replacing the v0.1
  smoke-test stubs). Reference implementations in `oc-packages/sdk` (TS)
  and `oc-packages/sdk-py` (Python) are required to round-trip every vector
  on every CI run.
- `conformance/generate-signatures.mjs` — deterministic harness for
  regenerating vectors when the canonical-message format changes.

### Changed

- Canonical-message field order frozen: `address` → `sats_bonded` →
  `days_unspent` → `attested_handles` → `nonce` → `issued_at` →
  `expires_at` → `attestation_id`. The `id` is the SHA-256 of the
  RFC-8785-canonicalised payload, computed AFTER signing.

## [0.1] — 2026-03-04

Initial public draft.

### Added

- `PROTOCOL.md`, `SPEC.md`, `README.md`, `INTEGRATION.md`, `VISION.md`,
  `NIP_ORANGECHECK.md` — the first complete description of the protocol.
- `conformance/v0.1/` — placeholder smoke-test vectors.
- `examples/` — minimal worked examples for sign + verify against a forum
  gate, an airdrop allowlist, and a Nostr relay.
- `registry/` — handle-prefix registry (`github:`, `nostr:`, `email:`,
  `ens:`, `twitter:`, `web:`).
