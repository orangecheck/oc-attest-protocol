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
 * built from the uncompressed key never does. A BIP-137 signature cut to 64
 * bytes or given a 66th is read as BIP-322 simple. P2PKH has no BIP-322 simple
 * form, and a bc1p address signs only by its key path (§1), so a valid
 * script-path spend of a one-leaf tree is sig_invalid. BIP-322 holds a simple
 * signature to a transaction's rules, so a high S, a size that is not a
 * minimal CompactSize, a byte after the witness stack, and on bc1p an explicit
 * 0x00 hash type, an annex or an empty second item are sig_invalid; a key-path
 * bc1p signature is the control. A BIP-137 signature with a high S verifies, as
 * Bitcoin Core's verifymessage takes it. These rows need @orangecheck/bip322
 * 1.2.0 or later to check. Burn key #2 signs each
 * BIP-137 case's message for the "another key" cases. A case's code is the
 * signature code a verifier returns.
 *
 * Signs with @orangecheck/bip322 (BIP-322 for bc1q) and @noble/curves (BIP-137,
 * BIP-322 for 3… and the script path), deterministic (RFC 6979, and zero aux
 * randomness for BIP-340), resolved from an oc-packages checkout next to this
 * repository; set OC_SDK_NODE_MODULES to use another. The taproot tree code
 * checks itself against BIP-341's wallet test vector for a one-leaf tree; the
 * script path's sighash is BIP-342's.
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
const { schnorr, secp256k1 } = require('@noble/curves/secp256k1.js');
const { sha256 } = require('@noble/hashes/sha2.js');
const { ripemd160 } = require('@noble/hashes/legacy.js');
const { bech32, bech32m, createBase58check } = require('@scure/base');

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
// secp256k1's group order.
const N = 0xfffffffffffffffffffffffffffffffebaaedce6af48a03bbfd25e8cd0364141n;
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

// BIP-322's to_spend outpoint, and the parts of to_sign each sighash below reads.
const cat = (...parts) => Uint8Array.from(parts.flatMap((p) => [...p]));
const sha256d = (b) => sha256(sha256(b));
const tagged = (tag, ...parts) => {
    const t = sha256(new TextEncoder().encode(tag));
    return sha256(cat(t, t, ...parts));
};
const compactSize = (n) => (n < 253 ? [n] : [0xfd, n & 0xff, n >> 8]);
const ZERO4 = new Uint8Array(4);
const ZERO8 = new Uint8Array(8);
const OP_RETURN_OUTPUT = cat(ZERO8, [0x01, 0x6a]);
const toSpendOutpoint = (text, scriptPubKey) => {
    const messageHash = tagged('BIP0322-signed-message', new TextEncoder().encode(text));
    const tx = cat(ZERO4, [0x01], new Uint8Array(32), [0xff, 0xff, 0xff, 0xff], [0x22, 0x00, 0x20], messageHash,
        ZERO4, [0x01], ZERO8, compactSize(scriptPubKey.length), scriptPubKey, ZERO4);
    return cat(sha256d(tx), ZERO4);
};
const simpleSignature = (stack) =>
    Buffer.from(cat(compactSize(stack.length), ...stack.flatMap((item) => [compactSize(item.length), item]))).toString('base64');

// BIP-322 simple for P2SH-P2WPKH: the P2WPKH witness, over the BIP-143 sighash of to_sign
// spending to_spend's P2SH output. The address is addressKey's; the witness is key's.
const signP2shP2wpkh = (text, key, addressKey = key) => {
    const pubkey = secp256k1.getPublicKey(hex(key), true);
    const program = cat([0x00, 0x14], hash160(secp256k1.getPublicKey(hex(addressKey), true)));
    const outpoint = toSpendOutpoint(text, cat([0xa9, 0x14], hash160(program), [0x87]));
    const scriptCode = cat([0x19, 0x76, 0xa9, 0x14], hash160(pubkey), [0x88, 0xac]);
    const sighash = sha256d(cat(ZERO4, sha256d(outpoint), sha256d(ZERO4), outpoint, scriptCode, ZERO8, ZERO4,
        sha256d(OP_RETURN_OUTPUT), ZERO4, [0x01, 0x00, 0x00, 0x00]));
    const der = secp256k1.sign(sighash, hex(key), { prehash: false, lowS: true, format: 'der' });
    return simpleSignature([cat(der, [0x01]), pubkey]);
};

// A one-leaf taproot tree (BIP-341): its leaf hash, output key and control block.
const oneLeafTree = (internalX, script) => {
    const leaf = tagged('TapLeaf', [0xc0], compactSize(script.length), script);
    const tweak = tagged('TapTweak', internalX, leaf);
    const P = secp256k1.Point.fromHex('02' + Buffer.from(internalX).toString('hex'));
    const Q = P.add(secp256k1.Point.BASE.multiply(BigInt('0x' + Buffer.from(tweak).toString('hex')))).toBytes(true);
    return { leaf, outputX: Q.subarray(1), control: cat([0xc0 | (Q[0] & 1)], internalX) };
};
{
    // BIP-341 wallet-test-vectors.json, scriptPubKey[1].
    const t = oneLeafTree(
        hex('187791b6f712a8ea41c8ecdd0ee77fab3e85263b37e1ec18a3651926b3a6cf27'),
        hex('20d85a959b0290bf19bb89ed43c916be835475d013da4b362117393e25a48229b8ac')
    );
    if (
        Buffer.from(t.outputX).toString('hex') !== '147c9c57132f6e7ecddba9800bb0c4449251c92a1e60371ee77557b6620f3ea3' ||
        Buffer.from(t.control).toString('hex') !== 'c1187791b6f712a8ea41c8ecdd0ee77fab3e85263b37e1ec18a3651926b3a6cf27'
    ) {
        throw new Error('the taproot tree disagrees with BIP-341');
    }
}

// A bc1p whose tree is one leaf, <key #1's x> OP_CHECKSIG, with key #1's x as its internal key,
// and a BIP-322 simple signature spending it by that leaf (BIP-342 sighash, SIGHASH_DEFAULT).
const xOnly = compressed.subarray(1);
const LEAF_SCRIPT = cat([0x20], xOnly, [0xac]);
const TREE = oneLeafTree(xOnly, LEAF_SCRIPT);
const TREE_ADDR = bech32m.encode('bc', [1, ...bech32m.toWords(TREE.outputX)]);
const signScriptPath = (text, key) => {
    const scriptPubKey = cat([0x51, 0x20], TREE.outputX);
    const outpoint = toSpendOutpoint(text, scriptPubKey);
    const sighash = tagged('TapSighash', [0x00, 0x00], ZERO4, ZERO4, sha256(outpoint), sha256(ZERO8),
        sha256(cat(compactSize(scriptPubKey.length), scriptPubKey)), sha256(ZERO4), sha256(OP_RETURN_OUTPUT),
        [0x02], ZERO4, TREE.leaf, [0x00], [0xff, 0xff, 0xff, 0xff]);
    const sig = schnorr.sign(sighash, hex(key), new Uint8Array(32));
    if (!schnorr.verify(sig, sighash, xOnly)) throw new Error('script path: the leaf signature does not verify');
    return simpleSignature([sig, LEAF_SCRIPT, TREE.control]);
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
{
    // Exactly 65 bytes is BIP-137; one byte short or over is BIP-322 simple, which 1… has no form of.
    const { header, signature } = bip137(message(ADDR.p2pkh), KEY, 31);
    const bytes = Buffer.from(signature, 'base64');
    add(`BIP-137 header ${header} on 1… cut to 64 bytes`, ADDR.p2pkh, bytes.subarray(0, 64).toString('base64'), 'sig_invalid');
    add(`BIP-137 header ${header} on 1… with a 66th byte`, ADDR.p2pkh, Buffer.concat([bytes, Buffer.from([0x00])]).toString('base64'), 'sig_invalid');
}
{
    // (r, n − s) with the other y parity recovers the same key; BIP-137, as Bitcoin Core's verifymessage, takes it.
    const { header, signature } = bip137(message(ADDR.bc1q), KEY, 39);
    const bytes = Buffer.from(signature, 'base64');
    const s = BigInt('0x' + bytes.subarray(33).toString('hex'));
    const high = Buffer.from((N - s).toString(16).padStart(64, '0'), 'hex');
    const other = 39 + ((header - 39) ^ 1);
    const flipped = Buffer.concat([Buffer.from([other]), bytes.subarray(1, 33), high]).toString('base64');
    add(`BIP-137 header ${other} on bc1q with a high S: BIP-137 is not held to a low S`, ADDR.bc1q, flipped, 'sig_ok_legacy');
}

const simple = signMessage(ADDR.bc1q, message(ADDR.bc1q), KEY);
add('BIP-322 simple on bc1q (control)', ADDR.bc1q, simple, 'sig_ok_bip322');
add('BIP-322 simple with the smp prefix on bc1q (control)', ADDR.bc1q, `smp${simple}`, 'sig_ok_bip322');
add('BIP-322 simple on 3… (P2SH-P2WPKH)', ADDR.p2sh, signP2shP2wpkh(message(ADDR.p2sh), KEY), 'sig_ok_bip322');
// A valid signature by another key over the 3… address's to_spend: the witness key must be the one it commits to.
add('BIP-322 simple on 3… (P2SH-P2WPKH) with a witness by another key', ADDR.p2sh,
    signP2shP2wpkh(message(ADDR.p2sh), OTHER_KEY, KEY), 'sig_invalid');
add('BIP-322 simple spending a one-leaf bc1p by its script path: key path only', TREE_ADDR,
    signScriptPath(message(TREE_ADDR), KEY), 'sig_invalid');
// A P2WPKH witness by the 1… address's own key, over the 1… address's message: P2PKH has no simple form.
const ownKeyWitness = signMessage(ADDR.bc1q, message(ADDR.p2pkh), KEY);
add('BIP-322 simple on 1… by its own key', ADDR.p2pkh, ownKeyWitness, 'sig_invalid');
add('BIP-322 simple with the smp prefix on 1… by its own key', ADDR.p2pkh, `smp${ownKeyWitness}`, 'sig_invalid');
// BIP-322 checks a simple signature as a transaction's (§4): the witness is the whole signature,
// an ECDSA signature has a low S and SIGHASH_ALL, and a Schnorr one is 64 bytes or 65 ending in 0x01.
const stackOf = (signature) => {
    const b = Buffer.from(signature, 'base64');
    const items = [];
    let at = 1;
    for (let i = 0; i < b[0]; i++) {
        items.push(b.subarray(at + 1, at + 1 + b[at]));
        at += 1 + b[at];
    }
    if (at !== b.length) throw new Error('not a short witness');
    return items;
};
const derInt = (n) => {
    let h = n.toString(16);
    if (h.length % 2) h = '0' + h;
    return /^[89a-f]/.test(h) ? '00' + h : h;
};
const highS = (signature) => {
    const [sig, pubkey] = stackOf(signature);
    const der = sig.subarray(0, -1);
    const rLen = der[3];
    const r = der.subarray(4, 4 + rLen);
    const s = BigInt('0x' + Buffer.from(der.subarray(6 + rLen)).toString('hex'));
    const high = hex(derInt(N - s));
    if (N - s <= N / 2n) throw new Error('S was not low');
    return simpleSignature([cat([0x30, 4 + r.length + high.length, 0x02, r.length], r, [0x02, high.length], high, [0x01]), pubkey]);
};
const trailingByte = (signature) => Buffer.concat([Buffer.from(signature, 'base64'), Buffer.from([0x00])]).toString('base64');
const simpleP2sh = signP2shP2wpkh(message(ADDR.p2sh), KEY);
const simpleTr = signMessage(ADDR.bc1p, message(ADDR.bc1p), KEY, { auxRand: new Uint8Array(32) });
const [trSig] = stackOf(simpleTr);
if (trSig.length !== 64) throw new Error('the bc1p control is not a 64-byte key-path signature');
add('BIP-322 simple on bc1p by its key path (control)', ADDR.bc1p, simpleTr, 'sig_ok_bip322');
add('BIP-322 simple on bc1q with a high S', ADDR.bc1q, highS(simple), 'sig_invalid');
add('BIP-322 simple on 3… (P2SH-P2WPKH) with a high S', ADDR.p2sh, highS(simpleP2sh), 'sig_invalid');
add('BIP-322 simple on bc1q with a byte after the witness stack', ADDR.bc1q, trailingByte(simple), 'sig_invalid');
add('BIP-322 simple on 3… (P2SH-P2WPKH) with a byte after the witness stack', ADDR.p2sh, trailingByte(simpleP2sh), 'sig_invalid');
add('BIP-322 simple on bc1p with a byte after the witness stack', ADDR.bc1p, trailingByte(simpleTr), 'sig_invalid');
add('BIP-322 simple on bc1p with an explicit 0x00 hash type', ADDR.bc1p, simpleSignature([cat(trSig, [0x00])]), 'sig_invalid');
add('BIP-322 simple on bc1p with an annex', ADDR.bc1p, simpleSignature([trSig, Uint8Array.of(0x50)]), 'sig_invalid');
add('BIP-322 simple on bc1p with an empty second item', ADDR.bc1p, simpleSignature([trSig, new Uint8Array(0)]), 'sig_invalid');
{
    // A transaction writes each count and length as a minimal CompactSize; 0xfd and two bytes is for 253 and up.
    const b = Buffer.from(simple, 'base64');
    add('BIP-322 simple on bc1q with its item count not a minimal CompactSize', ADDR.bc1q,
        Buffer.concat([Buffer.from([0xfd, b[0], 0x00]), b.subarray(1)]).toString('base64'), 'sig_invalid');
    const t = Buffer.from(simpleTr, 'base64');
    add('BIP-322 simple on bc1p with its signature length not a minimal CompactSize', ADDR.bc1p,
        Buffer.concat([t.subarray(0, 1), Buffer.from([0xfd, t[1], 0x00]), t.subarray(2)]).toString('base64'), 'sig_invalid');
}
add('the ful prefix (BIP-322 full) on bc1q', ADDR.bc1q, `ful${simple}`, 'sig_unsupported_script');
add('the pof prefix (BIP-322 proof of funds) on bc1q', ADDR.bc1q, `pof${simple}`, 'sig_unsupported_script');

const vector = {
    id: 'tv35',
    category: 'signature_scheme',
    description:
        "attestations for burn key #1's addresses whose signature's bytes decide its scheme (SPEC §4): a ful or pof prefix is sig_unsupported_script, 65 bytes without the smp prefix is BIP-137, and anything else BIP-322 simple; a BIP-137 signature verifies (sig_ok_legacy) when the key it recovers derives the address, either key form for 1…, the compressed key for 3… and bc1q, its BIP-86 output key for bc1p, whatever the header's address-type flag says, and is sig_invalid by another key, from an uncompressed key on a segwit address, or with a header above 42; a BIP-137 signature cut to 64 bytes or given a 66th is read as BIP-322 simple; BIP-322 simple verifies (sig_ok_bip322) on bc1q with or without smp and on 3…, and on bc1p by its key path, and is sig_invalid on 1…, which has no simple form, on 3… with a witness by a key the address does not commit to, on a bc1p spent by a script path, since a bc1p address signs only by its key path (§1), and wherever it breaks a rule BIP-322 holds a transaction's signature to: a high S on bc1q or 3…, a size that is not a minimal CompactSize, a byte after the witness stack, or on bc1p an explicit 0x00 hash type, an annex or an empty second item. A BIP-137 signature is not held to a low S. Each case's code is the signature code a verifier returns",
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
