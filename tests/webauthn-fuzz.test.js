"use strict";
/* Deterministic fuzz/property tests for lib/webauthn.js (issue #52).
   Truncated, mutated, oversized and deeply-nested CBOR/COSE/
   authenticator inputs must never crash with a non-WebAuthnError,
   hang, or be accepted as a valid assertion. Seeded PRNG: same
   inputs every run, no network, no dependencies. */
const crypto = require("node:crypto");
const {
  decodeCbor, b64urlDecode, parseAuthenticatorData, coseKeyToJwk,
  verifyRegistration, verifyAssertion, WebAuthnError,
} = require("../lib/webauthn");
let passed = 0;
function ok(cond, name) { if (!cond) throw new Error(`FAIL: ${name}`); passed++; console.log(`ok ${passed} - ${name}`); }

// mulberry32: tiny deterministic PRNG.
let seed = 0x5eed1234;
function rnd() {
  seed |= 0; seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
const randInt = (n) => Math.floor(rnd() * n);
function randBytes(n) { const b = Buffer.alloc(n); for (let i = 0; i < n; i++) b[i] = randInt(256); return b; }
function mutate(buf) {
  const b = Buffer.from(buf);
  const flips = 1 + randInt(4);
  for (let i = 0; i < flips && b.length; i++) b[randInt(b.length)] ^= 1 << randInt(8);
  return b;
}
// Every failure must be a WebAuthnError; anything else is a crash bug.
function onlyWebAuthnError(fn, label) {
  try { fn(); return "accepted"; } catch (err) {
    if (err instanceof WebAuthnError) return "rejected";
    throw new Error(`${label}: non-WebAuthnError crash: ${err && err.stack || err}`);
  }
}

const started = Date.now();

// 1) Random garbage into every parser entry point.
let rejected = 0;
for (let i = 0; i < 4000; i++) {
  const buf = randBytes(randInt(300));
  if (onlyWebAuthnError(() => decodeCbor(buf), "decodeCbor") === "rejected") rejected++;
  onlyWebAuthnError(() => parseAuthenticatorData(buf, { forRegistration: i % 2 === 0 }), "parseAuthenticatorData");
  onlyWebAuthnError(() => b64urlDecode(buf.toString("latin1"), 1024, "fuzz"), "b64urlDecode");
}
ok(rejected > 3900, `random garbage rejected by CBOR decoder (${rejected}/4000)`);

// 2) Structured CBOR attacks: nesting, huge lengths, indefinite,
 //    duplicate keys, reserved heads, trailing bytes, oversized input.
const attacks = [
  Buffer.concat([Buffer.alloc(100, 0x81), Buffer.from([0])]), // deep nesting
  Buffer.concat([Buffer.alloc(11, 0x81), Buffer.from([0])]), // just past depth cap
  Buffer.from([0x5b, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff]), // byte string, 2^64-1 len
  Buffer.from([0x9b, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff]), // array, huge len
  Buffer.from([0xbb, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff]), // map, huge len
  Buffer.from([0x5f, 0x42, 1, 2, 0xff]), // indefinite byte string
  Buffer.from([0x9f, 1, 2, 0xff]), // indefinite array
  Buffer.from([0xa2, 1, 2, 1, 3]), // duplicate map key
  Buffer.from([0x1c]), Buffer.from([0x1d]), Buffer.from([0x1e]), // reserved info
  Buffer.from([0xf8, 0x20]), Buffer.from([0xf9, 0x3c, 0x00]), // simple/float16
  Buffer.from([0xc0, 0x00]), // tag
  Buffer.from([0x00, 0x00]), // trailing bytes
  Buffer.from([0x62, 0xff, 0xfe]), // invalid UTF-8 text
  Buffer.alloc(64 * 1024 + 1, 0x00), // oversized
  Buffer.from([0x3b, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff]), // negative int out of range
  Buffer.from([0xa1, 0x81, 0x01, 0x02]), // array as map key
];
for (const [i, buf] of attacks.entries()) {
  ok(onlyWebAuthnError(() => decodeCbor(buf), `attack ${i}`) === "rejected", `structured CBOR attack ${i} rejected`);
}

// 3) COSE key fuzz: random maps / mutated valid keys never crash,
//    and invalid EC points / RSA parameters are rejected.
const { publicKey } = crypto.generateKeyPairSync("ec", { namedCurve: "P-256" });
const jwk = publicKey.export({ format: "jwk" });
const validCose = new Map([[1, 2], [3, -7], [-1, 1],
  [-2, Buffer.from(jwk.x, "base64url")], [-3, Buffer.from(jwk.y, "base64url")]]);
ok(coseKeyToJwk(validCose).alg === -7, "valid COSE key still accepted");
for (let i = 0; i < 500; i++) {
  const m = new Map(validCose);
  const key = [1, 3, -1, -2, -3][randInt(5)];
  m.set(key, rnd() < 0.5 ? randInt(600) - 300 : randBytes(randInt(600)));
  onlyWebAuthnError(() => coseKeyToJwk(m), "coseKeyToJwk");
}
ok(true, "500 mutated COSE keys: no crash");
const evenModulus = Buffer.alloc(256, 0xff); evenModulus[255] = 0xfe;
ok(onlyWebAuthnError(() => coseKeyToJwk(new Map([[1, 3], [3, -257],
  [-1, evenModulus], [-2, Buffer.from([1, 0, 1])]])), "even RSA") === "rejected",
  "even RSA modulus rejected");
ok(onlyWebAuthnError(() => coseKeyToJwk(new Map([[1, 2], [3, -7], [-1, 1],
  [-2, Buffer.alloc(32)], [-3, Buffer.alloc(32)]])), "zero EC") === "rejected",
  "EC point (0,0) rejected");

// 4) Null / wrong-type inputs: WebAuthnError, never TypeError.
const expected = { challenge: "Y2hhbGxlbmdl", origin: "http://localhost", rpId: "localhost" };
for (const bad of [null, undefined, 42, "x", []]) {
  ok(onlyWebAuthnError(() => verifyRegistration(bad, expected), "reg bad input") === "rejected",
    `verifyRegistration(${String(bad)}) rejected cleanly`);
  ok(onlyWebAuthnError(() => verifyAssertion(bad, { alg: -7, publicKeyJwk: jwk, signCount: 0 }, expected),
    "assert bad input") === "rejected", `verifyAssertion(${String(bad)}) rejected cleanly`);
}

// 5) Mutated valid assertion: signature covers authData+clientData,
//    so every mutation must be rejected, none may crash or pass.
const sha256 = (b) => crypto.createHash("sha256").update(b).digest();
const keyPair = crypto.generateKeyPairSync("ec", { namedCurve: "P-256" });
const storedJwk = keyPair.publicKey.export({ format: "jwk" });
const authData = Buffer.alloc(37);
sha256(Buffer.from("localhost")).copy(authData, 0);
authData[32] = 0x01 | 0x04; authData.writeUInt32BE(2, 33);
const clientDataJSON = Buffer.from(JSON.stringify({
  type: "webauthn.get", challenge: expected.challenge, origin: expected.origin, crossOrigin: false,
}));
const signature = crypto.sign("sha256", Buffer.concat([authData, sha256(clientDataJSON)]),
  { key: keyPair.privateKey, dsaEncoding: "der" });
const stored = { alg: -7, publicKeyJwk: storedJwk, signCount: 1 };
ok(verifyAssertion({ authenticatorData: authData, clientDataJSON, signature }, stored, expected).signCount === 2,
  "valid assertion still verifies");
let acceptedMutations = 0;
for (let i = 0; i < 1500; i++) {
  const field = ["authenticatorData", "clientDataJSON", "signature"][randInt(3)];
  const input = { authenticatorData: authData, clientDataJSON, signature };
  input[field] = rnd() < 0.3
    ? input[field].subarray(0, randInt(input[field].length)) // truncation
    : mutate(input[field]);
  if (onlyWebAuthnError(() => verifyAssertion(input, stored, expected), "mutated assertion") === "accepted") {
    acceptedMutations++;
  }
}
ok(acceptedMutations === 0, `1500 mutated/truncated assertions all rejected (${acceptedMutations} accepted)`);

// 6) Mutated registration objects: never crash (fmt=none carries no
//    signature, so some mutations yield a different credential by
//    design; registration requires an authenticated session).
function cborHead(major, arg) {
  if (arg < 24) return Buffer.from([(major << 5) | arg]);
  if (arg < 256) return Buffer.from([(major << 5) | 24, arg]);
  const b = Buffer.alloc(3); b[0] = (major << 5) | 25; b.writeUInt16BE(arg, 1); return b;
}
function cbor(v) {
  if (typeof v === "number") return v >= 0 ? cborHead(0, v) : cborHead(1, -1 - v);
  if (typeof v === "string") { const b = Buffer.from(v); return Buffer.concat([cborHead(3, b.length), b]); }
  if (Buffer.isBuffer(v)) return Buffer.concat([cborHead(2, v.length), v]);
  if (v instanceof Map) return Buffer.concat([cborHead(5, v.size), ...[...v].flatMap(([k, val]) => [cbor(k), cbor(val)])]);
  throw new Error("encoder");
}
const regAuthData = Buffer.concat([
  (() => { const h = Buffer.alloc(37); sha256(Buffer.from("localhost")).copy(h, 0);
    h[32] = 0x01 | 0x04 | 0x40; h.writeUInt32BE(1, 33); return h; })(),
  Buffer.alloc(16), Buffer.from([0, 32]), crypto.randomBytes(32), cbor(validCose),
]);
const regClient = Buffer.from(JSON.stringify({
  type: "webauthn.create", challenge: expected.challenge, origin: expected.origin, crossOrigin: false,
}));
const attestationObject = cbor(new Map([["fmt", "none"], ["attStmt", new Map()], ["authData", regAuthData]]));
ok(verifyRegistration({ attestationObject, clientDataJSON: regClient }, expected).alg === -7,
  "valid registration still verifies");
for (let i = 0; i < 1500; i++) {
  const input = {
    attestationObject: rnd() < 0.3 ? attestationObject.subarray(0, randInt(attestationObject.length)) : mutate(attestationObject),
    clientDataJSON: mutate(regClient),
  };
  onlyWebAuthnError(() => verifyRegistration(input, expected), "mutated registration");
}
ok(true, "1500 mutated/truncated registrations: no crash");

ok(Date.now() - started < 30000, `fuzz suite bounded in time (${Date.now() - started}ms)`);
console.log(`\n${passed} assertions passed`);
