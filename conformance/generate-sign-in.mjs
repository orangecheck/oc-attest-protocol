#!/usr/bin/env node
/**
 * Sign-in vector generator (tv42 to tv46), for SPEC Appendix A.5 and A.6.
 *
 *   node conformance/generate-sign-in.mjs
 *
 * Each vector carries everything a site reads to decide a sign-in: the signed
 * challenge, the key-holder records by name, the issuer and the since blocks.
 * A case says which of them a read returned and whether the read was complete.
 * The expected answers are written here by hand from the text, never taken
 * from an implementation.
 *
 * Every key is a disclosed burn key, derived from a published label: SHA-256
 * of `oc-keys vector <name>`, as oc-packages `keys/test-vectors/keys-v1.json`
 * derives its own, so `binding` and `takeover` here are that file's ks02
 * records. Never send bitcoin to these addresses. Signatures are RFC 6979
 * ECDSA and BIP-340 with fixed auxiliary bytes, so a rebuild is byte for byte
 * the same.
 *
 * Needs @orangecheck/keys and @orangecheck/bip322 from a node_modules; set
 * OC_KEYS_NODE_MODULES to name one.
 */

import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const NODE_MODULES =
    process.env.OC_KEYS_NODE_MODULES ?? join(__dirname, '..', '..', 'oc-packages', 'keys', 'node_modules');
const require = createRequire(join(NODE_MODULES, '_.js'));
const keys = require('@orangecheck/keys');
const { addressFromPrivateKey, signMessage } = require('@orangecheck/bip322');

const OUT_DIR = join(__dirname, 'vectors');
const label = (s) => new Uint8Array(createHash('sha256').update(`oc-keys vector ${s}`).digest());
const AUX = label('bip340 aux');
const ISSUER_KEY = label('issuer');
const ISSUER = addressFromPrivateKey(ISSUER_KEY, 'p2wpkh');
const DID = 'did:oc:0123456789abcdef0123456789abcdef';
const OTHER_DID = 'did:oc:fedcba9876543210fedcba9876543210';
/** Mainnet blocks. */
const HEADERS = {
    977000: '00000000000000000001d9ed66ca43dc7765b3d6e9767304247fca17a4b085da',
    977100: '00000000000000000000886598c890976f4cd4a493bb1c56d2021e8925525783',
};
const at = (height) => ({ height, block: HEADERS[height] });

/** A record as relays serve it, with the height its OpenTimestamps proof gives once checked. */
function copy(record, height, identity, sign) {
    const envelope = { record, issuer_sig: signMessage(ISSUER, record, ISSUER_KEY) };
    if (identity) Object.assign(envelope, sign(record, identity, AUX));
    return { envelope, anchor: { digest: keys.anchorDigest(envelope), height } };
}
/** An address orangecheck made for DID and its person took over. */
function account(name) {
    const secret = label(name);
    const k = keys.identityKeys(secret);
    const { address, nostr } = keys.deriveIdentity(secret);
    const binding = keys.bindingRecord({ didOc: DID, address, nostr, keyHolder: 'orangecheck', issuer: ISSUER, since: at(977000) });
    const id = keys.recordId(binding);
    const takeover = keys.takeoverRecord({ didOc: DID, address, nostr, binding: id, issuer: ISSUER, since: at(977100) });
    const retire = keys.retireRecord({ didOc: DID, address, binding: id, issuer: ISSUER, since: at(977100), reason: 'deleted' });
    return {
        address,
        addressKey: k.addressKey,
        binding: copy(binding, 977003, k, keys.possessionSign),
        takeover: copy(takeover, 977105, k, keys.identitySign),
        retire: copy(retire, 977105),
    };
}
const first = account('identity A');
const second = account('identity A, a second address');

const NONCE = '0123456789abcdef0123456789abcdef';
const AUDIENCE = 'https://example.com';
function signIn({ address, addressKey }) {
    const message =
        [
            'orangecheck-auth',
            `address: ${address}`,
            `nonce: ${NONCE}`,
            'issued_at: 2027-01-01T12:00:00Z',
            'expires_at: 2027-01-01T12:05:00Z',
            'ack: I authorize this session under the OrangeCheck auth challenge.',
            `audience: ${AUDIENCE}`,
            'purpose: login',
        ].join('\n') + '\n';
    return { address, message, signature: signMessage(address, message, addressKey), scheme: 'bip322' };
}
const site = {
    now: '2027-01-01T12:01:00Z',
    expected_nonce: NONCE,
    expected_audience: AUDIENCE,
    expected_purpose: 'login',
    issuer: ISSUER,
    headers: HEADERS,
};

// A copy of the takeover whose address signature is another record's.
const damaged = structuredClone(first.takeover);
damaged.envelope.address_sig = first.binding.envelope.address_sig;

const full = (...records) => ({ complete: true, records });
const short = (...records) => ({ complete: false, records });
const PLAIN = { accept: true, reason: 'unbound' };
const USER = { accept: true, reason: 'after_takeover' };
const HELD = { accept: false, reason: 'orangecheck_held' };
const RETIRED = { accept: false, reason: 'retired' };
const UNREAD = { accept: false, reason: 'unread' };
const one = (name, read, verdict, code, more = {}) => ({ name, read, ...more, verdict, code });

const records = { binding: first.binding, takeover: first.takeover };
const signInVector = (id, description, cases, more = {}) => ({
    id,
    category: 'sign_in',
    description,
    input: { ...signIn(first), ...site, records: { ...records, ...more }, cases },
    expected: { signature_valid: true },
});

const vectors = [
    signInVector(
        'tv42',
        'who signs in (SPEC Appendix A.5): one challenge signed by an address orangecheck made, judged live against what a read of its key-holder records returned. Taken over, it passes, from a short read too; held by orangecheck or retired, key_held; a read short of the floor that settles nothing, or no issuer terms, key_unread; a complete read with no record, plain Bitcoin',
        [
            one('taken over', full('binding', 'takeover'), USER, null),
            one('taken over, a short read', short('binding', 'takeover'), USER, null),
            one('orangecheck holds the key', full('binding'), HELD, 'key_held'),
            one('retired', full('binding', 'retire'), RETIRED, 'key_held'),
            one('no record, a complete read', full(), PLAIN, null),
            one('no record, a short read', short(), UNREAD, 'key_unread'),
            one('a custodial binding, a short read', short('binding'), UNREAD, 'key_unread'),
            one('taken over, the issuer read short', full('binding', 'takeover'), UNREAD, 'key_unread', {
                issuer_read: short(),
            }),
        ],
        { retire: first.retire }
    ),
    {
        id: 'tv43',
        category: 'sign_in_match',
        description:
            'when a site may match a sign-in to a did:oc it knows (SPEC Appendix A.6): two addresses, both bound to one did:oc by the issuer and both taken over, so each signs in. The first match records its address, and after it the other never matches. No match from a key orangecheck holds, from an address with no record, or to another did:oc',
        input: {
            ...site,
            sign_ins: { first: signIn(first), second: signIn(second) },
            records: {
                ...records,
                second_binding: second.binding,
                second_takeover: second.takeover,
            },
            cases: [
                ['first match', 'first', full('binding', 'takeover'), DID, null, null, true],
                ['the same address again', 'first', full('binding', 'takeover'), DID, 'first', null, true],
                ['another address after the first match', 'second', full('second_binding', 'second_takeover'), DID, 'first', null, false],
                ['that address, where none is recorded', 'second', full('second_binding', 'second_takeover'), DID, null, null, true],
                ['orangecheck holds the key', 'first', full('binding'), DID, null, 'key_held', false],
                ['no record', 'first', full(), DID, null, null, false],
                ['an account with another did:oc', 'first', full('binding', 'takeover'), OTHER_DID, null, null, false],
            ].map(([name, sign_in, read, did_oc, matched, code, match]) => ({
                name,
                sign_in,
                read,
                account: { did_oc, matched: matched && { first, second }[matched].address },
                code,
                match,
            })),
        },
        expected: { signatures_valid: true },
    },
    signInVector(
        'tv44',
        "record copies a site kept (SPEC Appendix A.5): added to a later read, they keep a taken-over address from reading as plain Bitcoin when relays drop its records, and settle a short read. A kept binding alone never answers key_held for a read that found the takeover, and a kept copy is checked as any other",
        [
            one('relays dropped the records, none kept', full(), PLAIN, null),
            one('relays dropped the records, both kept', full(), USER, null, { kept: ['binding', 'takeover'] }),
            one('a short read, none kept', short(), UNREAD, 'key_unread'),
            one('a short read, both kept', short(), USER, null, { kept: ['binding', 'takeover'] }),
            one('a binding kept, taken over since', full('binding', 'takeover'), USER, null, { kept: ['binding'] }),
            one('a binding kept, a short read', short(), UNREAD, 'key_unread', { kept: ['binding'] }),
            one('a damaged takeover kept, a short read', short(), UNREAD, 'key_unread', { kept: ['binding', 'damaged'] }),
        ],
        { damaged }
    ),
    signInVector(
        'tv45',
        'a complete read remembered (SPEC Appendix A.5): one of the site’s own, that asked at least five of the relays key records are published to and found no record, settles a later short read that finds none. Any record found since counts as in any read',
        [
            one('a short read finds nothing', short(), UNREAD, null, { full_read: { relays: 5 } }),
            one('the same, and nothing remembered', short(), UNREAD, 'key_unread'),
            one('the remembered read asked four relays', short(), UNREAD, 'key_unread', { full_read: { relays: 4 } }),
            one('a short read finds a custodial binding', short('binding'), UNREAD, 'key_unread', { full_read: { relays: 5 } }),
            one('a complete read finds it', full('binding'), HELD, 'key_held', { full_read: { relays: 5 } }),
            one('a short read finds it taken over', short('binding', 'takeover'), USER, null, { full_read: { relays: 5 } }),
        ]
    ),
    signInVector(
        'tv46',
        'when a site that offers it may let a person in as not checked yet (SPEC Appendix A.5): a short read that found no record, and nothing else. Not where a record was found, where the signature is refused, or where it passes',
        [
            one('a short read finds nothing', short(), UNREAD, 'key_unread', { not_checked_yet: true }),
            one('a short read finds a custodial binding', short('binding'), UNREAD, 'key_unread', { not_checked_yet: false }),
            one('the issuer read short, a record found', full('binding', 'takeover'), UNREAD, 'key_unread', {
                issuer_read: short(),
                not_checked_yet: false,
            }),
            one('orangecheck holds the key', full('binding'), HELD, 'key_held', { not_checked_yet: false }),
            one('taken over', full('binding', 'takeover'), USER, null, { not_checked_yet: false }),
            one('no record, a complete read', full(), PLAIN, null, { not_checked_yet: false }),
        ]
    ),
];

for (const v of vectors) writeFileSync(join(OUT_DIR, `${v.id}.json`), JSON.stringify(v, null, 2) + '\n');
const indexFile = join(OUT_DIR, 'index.json');
const ids = new Set(vectors.map((v) => v.id));
const index = JSON.parse(readFileSync(indexFile, 'utf8')).filter((v) => !ids.has(v.id));
for (const { id, category, description } of vectors) index.push({ id, category, description });
writeFileSync(indexFile, JSON.stringify(index, null, 2) + '\n');
console.log(`wrote ${[...ids].join(', ')}`);
