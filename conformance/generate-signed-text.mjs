#!/usr/bin/env node
/**
 * Signed text vector generator (tv36, tv37).
 *
 *   node conformance/generate-signed-text.mjs
 *
 * A signature covers the canonical text, or that text without its final LF,
 * which is what a wallet that trims the text before signing it signs (SPEC
 * §4.1, BOND.md §3 step 4). It covers no other text: another LF, a CR, a
 * leading space, or a trim that also drops whitespace ending the last value
 * leave a signature that is sig_invalid. The message a verifier is given is
 * still the canonical text, so one given without its final LF is decode_error
 * (an attestation) or bond_malformed (a bond), and its id is still the hash of
 * the canonical text.
 *
 * tv36 holds attestations for disclosed burn key #1's bc1q address. tv37 holds
 * tv25's P2WPKH bond message, by private key 1, in tv25's and tv26's schema. A
 * case's `signed` is the text its signature covers when that is not `message`.
 *
 * Signs with @orangecheck/bip322 (BIP-322) and @noble/curves (BIP-137), both
 * deterministic (RFC 6979), resolved from an oc-packages checkout next to this
 * repository; set OC_SDK_NODE_MODULES to use another.
 */

import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const SDK_NODE_MODULES =
    process.env.OC_SDK_NODE_MODULES ?? join(__dirname, '..', '..', 'oc-packages', 'sdk', 'node_modules');
const require = createRequire(join(SDK_NODE_MODULES, '_.js'));
const { addressFromPrivateKey, signMessage, verifySignature } = require('@orangecheck/bip322');
const { secp256k1 } = require('@noble/curves/secp256k1.js');
const { sha256 } = require('@noble/hashes/sha2.js');

const OUT_DIR = join(__dirname, 'vectors');
// Disclosed burn key #1 (generate-signatures.mjs) and private key 1 (tv25). Never send bitcoin to their addresses.
const KEY = '0101010101010101010101010101010101010101010101010101010101010101';
const BOND_KEY = '0000000000000000000000000000000000000000000000000000000000000001';
const NONCE = '0011223344556677889900aabbccddee';
const ISSUED_AT = '2026-04-22T12:00:00Z';
const NBSP = String.fromCharCode(0xa0);

const hex = (h) => Uint8Array.from(h.match(/../g), (b) => parseInt(b, 16));
const withoutFinalLf = (text) => text.slice(0, -1);
// What a trimming wallet signs: JavaScript's trim, which also drops U+00A0 and every other space.
const trimmed = (text) => text.trim();

// BIP-137: header byte (base + recovery id), then r and s, over the signed-message hash.
const bip137 = (text, key, base) => {
    const bytes = new TextEncoder().encode(text);
    if (bytes.length > 0xffff) throw new Error('message too long for a three-byte length');
    // CompactSize length: one byte below 253, else 0xfd and two bytes little-endian.
    const size = bytes.length < 253 ? [bytes.length] : [0xfd, bytes.length & 0xff, bytes.length >> 8];
    const prefix = new TextEncoder().encode('\u0018Bitcoin Signed Message:\n');
    const hash = sha256(sha256(Uint8Array.from([...prefix, ...size, ...bytes])));
    const recovered = secp256k1.sign(hash, hex(key), { prehash: false, format: 'recovered' });
    return Buffer.from([base + recovered[0], ...recovered.subarray(1)]).toString('base64');
};

// Non-ASCII as \u escapes, so a space that ends a value shows in the file.
const toJson = (value) =>
    JSON.stringify(value, null, 2).replace(/[\u0080-￿]/g, (c) => `\\u${c.charCodeAt(0).toString(16).padStart(4, '0')}`) + '\n';

// ─── tv36: attestations ──────────────────────────────────────────────────

const ADDRESS = addressFromPrivateKey(KEY, 'p2wpkh');
const attestation = (extensions) =>
    [
        'orangecheck',
        'identities: github:conformance',
        `address: ${ADDRESS}`,
        'purpose: portable reputation attestation (non-custodial)',
        `nonce: ${NONCE}`,
        `issued_at: ${ISSUED_AT}`,
        'ack: I attest control of this address and bind it to my identities.',
        ...Object.keys(extensions)
            .sort()
            .map((k) => `${k}: ${extensions[k]}`),
    ].join('\n') + '\n';
const canonical = attestation({});
const spaceScope = attestation({ scope: 'x:@alice ' });
const nbspScope = attestation({ scope: `x:@alice${NBSP}` });
const bip322 = (text) => signMessage(ADDRESS, text, KEY);
const legacy = (text) => bip137(text, KEY, 39);

// [name, message, signed, sign, code]
const attestationCases = [
    ['canonical, signed over the canonical text (control)', canonical, canonical, bip322, 'sig_ok_bip322'],
    ['canonical, signed without its final LF', canonical, withoutFinalLf(canonical), bip322, 'sig_ok_bip322'],
    ['canonical, BIP-137 signed without its final LF', canonical, withoutFinalLf(canonical), legacy, 'sig_ok_legacy'],
    ['canonical, signed with a second LF', canonical, canonical + '\n', bip322, 'sig_invalid'],
    ['canonical, signed with CRLF in place of the final LF', canonical, withoutFinalLf(canonical) + '\r\n', bip322, 'sig_invalid'],
    ['canonical, signed with a leading space', canonical, ' ' + canonical, bip322, 'sig_invalid'],
    ['a scope ending in a space, signed without its final LF', spaceScope, withoutFinalLf(spaceScope), bip322, 'sig_ok_bip322'],
    ['a scope ending in a space, signed over the trimmed text', spaceScope, trimmed(spaceScope), bip322, 'sig_invalid'],
    ['a scope ending in U+00A0, signed without its final LF', nbspScope, withoutFinalLf(nbspScope), bip322, 'sig_ok_bip322'],
    ['a scope ending in U+00A0, signed over the trimmed text', nbspScope, trimmed(nbspScope), bip322, 'sig_invalid'],
    ['the message given without its final LF, signed over it', withoutFinalLf(canonical), withoutFinalLf(canonical), bip322, 'decode_error'],
    ['the message given without its final LF, signed over the canonical text', withoutFinalLf(canonical), canonical, bip322, 'decode_error'],
].map(([name, message, signed, sign, code]) => {
    const signature = sign(signed);
    if (!verifySignature(ADDRESS, signed, signature)) throw new Error(`${name}: self-verify failed`);
    const overMessage = verifySignature(ADDRESS, message, signature);
    const overShorter = message.endsWith('\n') && verifySignature(ADDRESS, withoutFinalLf(message), signature);
    if (code !== 'decode_error' && (overMessage || overShorter) !== code.startsWith('sig_ok_')) {
        throw new Error(`${name}: verifies against ${code}`);
    }
    return { name, message, ...(signed === message ? {} : { signed }), signature, code };
});

writeFileSync(
    join(OUT_DIR, 'tv36.json'),
    toJson({
        id: 'tv36',
        category: 'signed_text',
        description:
            "attestations for burn key #1's address whose signature covers the canonical text or that text without its final LF, which verify (SPEC §4.1), or another text, which is sig_invalid: a second LF, CRLF, a leading space, or a trim that also drops a space or U+00A0 ending the last value; a message given without its final LF is decode_error, whatever its signature covers. A case's signed is the text its signature covers when that is not message, and its code the first of decode_error and the signature codes a verifier returns",
        input: { address: ADDRESS, now: ISSUED_AT, cases: attestationCases },
        expected: {},
    }),
    'utf8'
);

// ─── tv37: bonds ─────────────────────────────────────────────────────────

const BOND_ADDRESS = addressFromPrivateKey(BOND_KEY, 'p2wpkh');
const bond = [
    'orangecheck-bond',
    `address: ${BOND_ADDRESS}`,
    'outpoint: 1bd631f9d28188be398bae26c018e93ec4d276d25d8f969b6cbc28eab13686c9:0',
    'subject: did:oc:0123456789abcdef0123456789abcdef',
    'nonce: 00112233445566778899aabbccddeeff',
    'issued_at: 2026-10-16T12:00:00Z',
    'expires_at: 2026-10-16T12:10:00Z',
    'ack: I back this subject with this coin. It stays in my wallet.',
].join('\n') + '\n';
const BOND_NOW = '2026-10-16T12:05:00Z';
const tv25 = JSON.parse(readFileSync(join(OUT_DIR, 'tv25.json'), 'utf8'));
if (tv25.input.bonds[0].message !== bond) throw new Error("the bond message is not tv25's");
const bondSigned = (signed, signature) => {
    if (!verifySignature(BOND_ADDRESS, signed, signature)) throw new Error('bond self-verify failed');
    return signature;
};
const bonds = [
    ['BIP-322 simple', signMessage(BOND_ADDRESS, withoutFinalLf(bond), BOND_KEY)],
    ['BIP-137', bip137(withoutFinalLf(bond), BOND_KEY, 39)],
].map(([, signature]) => ({
    address: BOND_ADDRESS,
    message: bond,
    signed: withoutFinalLf(bond),
    signature: bondSigned(withoutFinalLf(bond), signature),
}));
const bondCases = [
    { now: BOND_NOW, message: bond, signed: bond + '\n', reason: 'sig_invalid' },
    { now: BOND_NOW, message: bond, signed: withoutFinalLf(bond) + '\r\n', reason: 'sig_invalid' },
    { now: BOND_NOW, message: withoutFinalLf(bond), reason: 'bond_malformed' },
].map((c) => {
    const signed = c.signed ?? c.message;
    const signature = bondSigned(signed, signMessage(BOND_ADDRESS, signed, BOND_KEY));
    return { now: c.now, message: c.message, ...(c.signed ? { signed } : {}), signature, reason: c.reason };
});
const bondId = createHash('sha256').update(bond, 'utf8').digest('hex');
if (bondId !== tv25.expected.bond_ids[0]) throw new Error("the bond id is not tv25's");

writeFileSync(
    join(OUT_DIR, 'tv37.json'),
    toJson({
        id: 'tv37',
        category: 'bond_signature',
        description:
            "tv25's P2WPKH bond message by private key 1, BIP-322 simple and BIP-137 signed without its final LF, which verify inside the signing window with tv25's bond id (BOND.md §3 step 4, SPEC §4.1); a signature over the message with a second LF or with CRLF is sig_invalid, and the message given without its final LF is bond_malformed. A bond's or case's signed is the text its signature covers when that is not message",
        input: { now: BOND_NOW, bonds, cases: bondCases },
        expected: { bond_ids: bonds.map(() => bondId) },
    }),
    'utf8'
);

const all = readdirSync(OUT_DIR)
    .filter((f) => f.startsWith('tv') && f.endsWith('.json'))
    .sort()
    .map((f) => {
        const v = JSON.parse(readFileSync(join(OUT_DIR, f), 'utf8'));
        return { id: v.id, category: v.category, description: v.description };
    });
writeFileSync(join(OUT_DIR, 'index.json'), JSON.stringify(all, null, 2) + '\n', 'utf8');
console.log(`Wrote tv36 (${attestationCases.length} cases), tv37 (${bonds.length} bonds, ${bondCases.length} cases) → ${OUT_DIR}`);
