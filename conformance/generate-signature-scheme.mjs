#!/usr/bin/env node
/**
 * Signature scheme vector generator (tv35).
 *
 *   node conformance/generate-signature-scheme.mjs
 *
 * Each case is an attestation for one of disclosed burn key #1's addresses,
 * with a signature whose bytes decide its scheme (SPEC §4): a `ful` or `pof`
 * prefix is sig_unsupported_script, exactly 65 bytes without the `smp` prefix
 * is a legacy BIP-137 signature, and anything else is BIP-322 simple. A
 * BIP-137 signature verifies when the key it recovers derives the address:
 * either key form for P2PKH, the compressed key for P2SH-P2WPKH and P2WPKH,
 * and the compressed key's BIP-86 output key for P2TR. The header's
 * address-type flag is ignored, so header 27 (an uncompressed P2PKH key) on a
 * bc1q address from the compressed key verifies, and a bc1q or 3… address
 * built from the uncompressed key never does. P2PKH has no BIP-322 simple
 * form. Burn key #2 signs each BIP-137 case's message for the "another key"
 * cases. A case's code is the signature code a verifier returns.
 *
 * Signs with @orangecheck/bip322 (BIP-322) and @noble/curves (BIP-137), both
 * deterministic (RFC 6979), resolved from an oc-packages checkout next to this
 * repository; set OC_SDK_NODE_MODULES to use another.
 */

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
const { ripemd160 } = require('@noble/hashes/legacy.js');
const { bech32, createBase58check } = require('@scure/base');

const OUT_DIR = join(__dirname, 'vectors');
// Disclosed burn keys #1 and #2 (generate-signatures.mjs). Never send bitcoin to any of their addresses.
const KEY = '0101010101010101010101010101010101010101010101010101010101010101';
const OTHER_KEY = '0202020202020202020202020202020202020202020202020202020202020202';
const NONCE = '0011223344556677889900aabbccddee';
const ISSUED_AT = '2026-04-22T12:00:00Z';

const hex = (h) => Uint8Array.from(h.match(/../g), (b) => parseInt(b, 16));
const hash160 = (b) => ripemd160(sha256(b));
const base58check = createBase58check(sha256);
const p2wpkh = (pubkey) => bech32.encode('bc', [0, ...bech32.toWords(hash160(pubkey))]);
const p2shP2wpkh = (pubkey) =>
    base58check.encode(Uint8Array.from([0x05, ...hash160(Uint8Array.from([0x00, 0x14, ...hash160(pubkey)]))]));
const p2pkh = (pubkey) => base58check.encode(Uint8Array.from([0x00, ...hash160(pubkey)]));

const compressed = secp256k1.getPublicKey(hex(KEY), true);
const uncompressed = secp256k1.getPublicKey(hex(KEY), false);
const ADDR = {
    bc1q: p2wpkh(compressed),
    bc1qUncompressed: p2wpkh(uncompressed),
    p2sh: p2shP2wpkh(compressed),
    p2shUncompressed: p2shP2wpkh(uncompressed),
    bc1p: addressFromPrivateKey(KEY, 'p2tr'),
    p2pkh: p2pkh(compressed),
    p2pkhUncompressed: p2pkh(uncompressed),
};
if (ADDR.bc1q !== addressFromPrivateKey(KEY, 'p2wpkh')) throw new Error('bc1q derivation disagrees with bip322');

const message = (address) =>
    [
        'orangecheck',
        'identities: github:conformance',
        `address: ${address}`,
        'purpose: portable reputation attestation (non-custodial)',
        `nonce: ${NONCE}`,
        `issued_at: ${ISSUED_AT}`,
        'ack: I attest control of this address and bind it to my identities.',
    ].join('\n') + '\n';

// BIP-137: header byte (base + recovery id), then r and s, over the signed-message hash.
const bip137 = (text, key, base) => {
    const bytes = new TextEncoder().encode(text);
    if (bytes.length > 0xffff) throw new Error('message too long for a three-byte length');
    // CompactSize length: one byte below 253, else 0xfd and two bytes little-endian.
    const size = bytes.length < 253 ? [bytes.length] : [0xfd, bytes.length & 0xff, bytes.length >> 8];
    const prefix = new TextEncoder().encode('\u0018Bitcoin Signed Message:\n');
    const hash = sha256(sha256(Uint8Array.from([...prefix, ...size, ...bytes])));
    const recovered = secp256k1.sign(hash, hex(key), { prehash: false, format: 'recovered' });
    const header = base + recovered[0];
    return { header, signature: Buffer.from([header, ...recovered.subarray(1)]).toString('base64') };
};

const VALID = new Set(['sig_ok_legacy', 'sig_ok_bip322']);
const cases = [];
const add = (name, address, signature, code) => {
    const text = message(address);
    const valid = verifySignature(address, text, signature);
    if (valid !== VALID.has(code)) throw new Error(`${name}: verifies ${valid}, expected ${code}`);
    cases.push({ name, address, message: text, signature, code });
};

// [address key, form, header base, note]: each verifies for key #1, and burn key #2's signature never does.
const LEGACY = [
    ['bc1q', 'bc1q from the compressed key', 31, ''],
    ['bc1q', 'bc1q from the compressed key', 39, ''],
    ['bc1q', 'bc1q from the compressed key', 27, ': the uncompressed flag is ignored'],
    ['p2sh', '3… (P2SH-P2WPKH) from the compressed key', 35, ''],
    ['bc1p', 'bc1p (BIP-86 of the compressed key)', 31, ''],
    ['p2pkh', '1… from the compressed key', 31, ''],
    ['p2pkhUncompressed', '1… from the uncompressed key', 27, ''],
];
for (const [key, form, base, note] of LEGACY) {
    const { header, signature } = bip137(message(ADDR[key]), KEY, base);
    add(`BIP-137 header ${header} on ${form}${note}`, ADDR[key], signature, 'sig_ok_legacy');
}
for (const [key, form] of [
    ['bc1qUncompressed', 'bc1q whose program is hash160(uncompressed key)'],
    ['p2shUncompressed', '3… whose script hashes the uncompressed key'],
]) {
    const { header, signature } = bip137(message(ADDR[key]), KEY, 27);
    add(`BIP-137 header ${header} on ${form}: segwit uses the compressed key`, ADDR[key], signature, 'sig_invalid');
}
for (const [key, form, base] of LEGACY) {
    const { header, signature } = bip137(message(ADDR[key]), OTHER_KEY, base);
    add(`BIP-137 header ${header} by another key on ${form}`, ADDR[key], signature, 'sig_invalid');
}
{
    const { header, signature } = bip137(message(ADDR.bc1q), KEY, 43);
    add(`BIP-137 shape with header ${header}, above 42, on bc1q`, ADDR.bc1q, signature, 'sig_invalid');
    add('a BIP-137 signature behind the smp prefix, read as BIP-322 simple', ADDR.bc1q, `smp${signature}`, 'sig_invalid');
}

const simple = signMessage(ADDR.bc1q, message(ADDR.bc1q), KEY);
add('BIP-322 simple on bc1q (control)', ADDR.bc1q, simple, 'sig_ok_bip322');
add('BIP-322 simple with the smp prefix on bc1q (control)', ADDR.bc1q, `smp${simple}`, 'sig_ok_bip322');
// A P2WPKH witness by the 1… address's own key, over the 1… address's message: P2PKH has no simple form.
const ownKeyWitness = signMessage(ADDR.bc1q, message(ADDR.p2pkh), KEY);
add('BIP-322 simple on 1… by its own key', ADDR.p2pkh, ownKeyWitness, 'sig_invalid');
add('BIP-322 simple with the smp prefix on 1… by its own key', ADDR.p2pkh, `smp${ownKeyWitness}`, 'sig_invalid');
add('the ful prefix (BIP-322 full) on bc1q', ADDR.bc1q, `ful${simple}`, 'sig_unsupported_script');
add('the pof prefix (BIP-322 proof of funds) on bc1q', ADDR.bc1q, `pof${simple}`, 'sig_unsupported_script');

const vector = {
    id: 'tv35',
    category: 'signature_scheme',
    description:
        "attestations for burn key #1's addresses whose signature's bytes decide its scheme (SPEC §4): a ful or pof prefix is sig_unsupported_script, 65 bytes without the smp prefix is BIP-137, and anything else BIP-322 simple; a BIP-137 signature verifies (sig_ok_legacy) when the key it recovers derives the address, either key form for 1…, the compressed key for 3… and bc1q, its BIP-86 output key for bc1p, whatever the header's address-type flag says, and is sig_invalid by another key, from an uncompressed key on a segwit address, or with a header above 42; BIP-322 simple verifies (sig_ok_bip322) on bc1q with or without smp and is sig_invalid on 1…, which has no simple form. Each case's code is the signature code a verifier returns",
    input: {
        identities: [{ protocol: 'github', identifier: 'conformance' }],
        nonce: NONCE,
        issued_at: ISSUED_AT,
        now: ISSUED_AT,
        cases,
    },
    expected: {},
};
writeFileSync(join(OUT_DIR, 'tv35.json'), JSON.stringify(vector, null, 2) + '\n', 'utf8');

const all = readdirSync(OUT_DIR)
    .filter((f) => f.startsWith('tv') && f.endsWith('.json'))
    .sort()
    .map((f) => {
        const v = JSON.parse(readFileSync(join(OUT_DIR, f), 'utf8'));
        return { id: v.id, category: v.category, description: v.description };
    });
writeFileSync(join(OUT_DIR, 'index.json'), JSON.stringify(all, null, 2) + '\n', 'utf8');
console.log(`Wrote tv35 (${cases.length} cases) → ${OUT_DIR}`);
