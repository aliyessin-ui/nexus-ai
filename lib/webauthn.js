"use strict";
/**
 * WebAuthn / passkeys (zero dependencies, node:crypto only).
 *
 * Hand-rolled, bounds-checked CBOR + COSE parsing and verification for:
 *   - attestation formats "none" and "packed" (self attestation, and
 *     basic attestation where the signature is verified with the x5c
 *     leaf certificate key). Every other format is rejected.
 *   - credential algorithms ES256 (-7, EC P-256) and RS256 (-257,
 *     RSA PKCS#1 v1.5 + SHA-256). Everything else is rejected.
 *
 * Attestation trust note: the server requests attestation "none", so no
 * authenticator trust chain / FIDO MDS validation is performed. A packed
 * x5c chain, if an authenticator returns one anyway, is checked only for
 * a well-formed leaf whose key verifies the attestation signature; it
 * carries the same assurance as "none" (possession of the credential
 * private key is what login later proves). Registration itself requires
 * an authenticated session + password (+ MFA when enabled), so an
 * attacker cannot bind a credential to someone else's account.
 *
 * All parsers are fuzz-safe: hard caps on input size, nesting depth,
 * item count, string/byte lengths; indefinite-length CBOR, duplicate map
 * keys, trailing bytes, reserved/simple values and out-of-range integers
 * are rejected. Every failure throws WebAuthnError with a stable code;
 * callers must return a generic error to clients.
 */
const crypto = require("node:crypto");

class WebAuthnError extends Error {
  constructor(code, message) {
    super(message || code);
    this.name = "WebAuthnError";
    this.code = code;
  }
}
function fail(code, message) { throw new WebAuthnError(code, message); }

const MAX_CBOR_BYTES = 64 * 1024;
const MAX_CBOR_DEPTH = 10;
const MAX_CBOR_ITEMS = 512;
const MAX_CLIENT_DATA_BYTES = 8192;
const MAX_CREDENTIAL_ID_BYTES = 1023;
const ALG_ES256 = -7;
const ALG_RS256 = -257;

// ---------------------------------------------------------------- CBOR ---
// Decoder for the CBOR subset WebAuthn uses. Maps decode to JS Map (int
// and text keys preserved distinctly), byte strings to Buffer.
function decodeCbor(buf, options) {
  if (!Buffer.isBuffer(buf)) fail("cbor_type", "CBOR input must be a Buffer");
  if (buf.length === 0 || buf.length > MAX_CBOR_BYTES) fail("cbor_size", "CBOR input size out of bounds");
  const state = { buf, offset: 0, items: 0 };
  const value = decodeItem(state, 0);
  if (!options || !options.allowTrailing) {
    if (state.offset !== buf.length) fail("cbor_trailing", "Trailing bytes after CBOR value");
  }
  return { value, bytesRead: state.offset };
}

function readByte(state) {
  if (state.offset >= state.buf.length) fail("cbor_truncated", "Truncated CBOR");
  return state.buf[state.offset++];
}
function readBytes(state, n) {
  if (!Number.isSafeInteger(n) || n < 0 || state.offset + n > state.buf.length) {
    fail("cbor_truncated", "Truncated CBOR byte/text string");
  }
  const out = state.buf.subarray(state.offset, state.offset + n);
  state.offset += n;
  return out;
}
// Argument of a CBOR head: additional-info 0..23 inline, 24/25/26/27
// follow in 1/2/4/8 bytes. 28..30 reserved, 31 indefinite: rejected.
function readArgument(state, info) {
  if (info < 24) return info;
  if (info === 24) return readByte(state);
  if (info === 25) { const b = readBytes(state, 2); return b.readUInt16BE(0); }
  if (info === 26) { const b = readBytes(state, 4); return b.readUInt32BE(0); }
  if (info === 27) {
    const b = readBytes(state, 8);
    const v = b.readBigUInt64BE(0);
    if (v > BigInt(Number.MAX_SAFE_INTEGER)) fail("cbor_int_range", "CBOR integer out of range");
    return Number(v);
  }
  fail("cbor_reserved", "Reserved or indefinite-length CBOR is not accepted");
}
function decodeItem(state, depth) {
  if (depth > MAX_CBOR_DEPTH) fail("cbor_depth", "CBOR nesting too deep");
  if (++state.items > MAX_CBOR_ITEMS) fail("cbor_items", "Too many CBOR items");
  const head = readByte(state);
  const major = head >> 5;
  const info = head & 0x1f;
  switch (major) {
    case 0: return readArgument(state, info); // unsigned int
    case 1: { // negative int: -1 - n
      const n = readArgument(state, info);
      if (n > Number.MAX_SAFE_INTEGER - 1) fail("cbor_int_range", "CBOR integer out of range");
      return -1 - n;
    }
    case 2: { // byte string
      const len = readArgument(state, info);
      return Buffer.from(readBytes(state, len));
    }
    case 3: { // text string (must be valid UTF-8)
      const len = readArgument(state, info);
      const raw = readBytes(state, len);
      try {
        return new TextDecoder("utf-8", { fatal: true }).decode(raw);
      } catch { fail("cbor_utf8", "CBOR text string is not valid UTF-8"); }
      break;
    }
    case 4: { // array
      const len = readArgument(state, info);
      if (len > MAX_CBOR_ITEMS) fail("cbor_items", "CBOR array too large");
      const arr = new Array(len);
      for (let i = 0; i < len; i++) arr[i] = decodeItem(state, depth + 1);
      return arr;
    }
    case 5: { // map; keys limited to int/text, duplicates rejected
      const len = readArgument(state, info);
      if (len > MAX_CBOR_ITEMS) fail("cbor_items", "CBOR map too large");
      const map = new Map();
      for (let i = 0; i < len; i++) {
        const key = decodeItem(state, depth + 1);
        if (typeof key !== "number" && typeof key !== "string") {
          fail("cbor_map_key", "CBOR map key must be an integer or text");
        }
        if (map.has(key)) fail("cbor_duplicate_key", "Duplicate CBOR map key");
        map.set(key, decodeItem(state, depth + 1));
      }
      return map;
    }
    case 7: { // simple / float: only false/true/null are meaningful here
      if (info === 20) return false;
      if (info === 21) return true;
      if (info === 22) return null;
      fail("cbor_simple", "Unsupported CBOR simple/float value");
      break;
    }
    default: // major 6 (tags) and anything else
      fail("cbor_major", "Unsupported CBOR major type");
  }
}

// ------------------------------------------------------------- helpers ---
function b64url(buf) { return Buffer.from(buf).toString("base64url"); }
// Strict base64url decode for client-supplied fields.
function b64urlDecode(value, maxBytes, field) {
  if (typeof value !== "string" || value.length === 0 || value.length > Math.ceil(maxBytes * 4 / 3) + 4 ||
      !/^[A-Za-z0-9_-]+={0,2}$/.test(value)) {
    fail("encoding", `Invalid base64url in ${field || "field"}`);
  }
  const buf = Buffer.from(value, "base64url");
  if (buf.length === 0 || buf.length > maxBytes) fail("encoding", `Decoded ${field || "field"} size out of bounds`);
  // Reject non-canonical encodings (ignored trailing bits / padding games).
  if (b64url(buf) !== value.replace(/=+$/, "")) fail("encoding", `Non-canonical base64url in ${field || "field"}`);
  return buf;
}
function sha256(buf) { return crypto.createHash("sha256").update(buf).digest(); }
function timingSafeBufEqual(a, b) {
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}
function credentialIdHash(credentialIdBuf) { return sha256(credentialIdBuf).toString("hex"); }

// ------------------------------------------------------ clientDataJSON ---
function parseClientData(clientDataJSON, expected) {
  if (!Buffer.isBuffer(clientDataJSON) || clientDataJSON.length === 0 ||
      clientDataJSON.length > MAX_CLIENT_DATA_BYTES) {
    fail("client_data_size", "clientDataJSON size out of bounds");
  }
  let data;
  try { data = JSON.parse(clientDataJSON.toString("utf8")); } catch { fail("client_data_json", "clientDataJSON is not JSON"); }
  if (!data || typeof data !== "object" || Array.isArray(data)) fail("client_data_json", "clientDataJSON must be an object");
  if (data.type !== expected.type) fail("client_data_type", "Unexpected clientData type");
  if (typeof data.challenge !== "string" ||
      !timingSafeBufEqual(Buffer.from(data.challenge), Buffer.from(expected.challenge))) {
    fail("challenge_mismatch", "Challenge does not match");
  }
  if (data.origin !== expected.origin) fail("origin_mismatch", "Origin does not match");
  if (data.crossOrigin === true) fail("cross_origin", "Cross-origin WebAuthn is not accepted");
  return data;
}

// --------------------------------------------------- authenticatorData ---
const FLAG_UP = 0x01, FLAG_UV = 0x04, FLAG_BE = 0x08, FLAG_BS = 0x10, FLAG_AT = 0x40, FLAG_ED = 0x80;
function parseAuthenticatorData(authData, options) {
  const forRegistration = Boolean(options && options.forRegistration);
  if (!Buffer.isBuffer(authData) || authData.length < 37 || authData.length > MAX_CBOR_BYTES) {
    fail("auth_data_size", "authenticatorData size out of bounds");
  }
  const rpIdHash = authData.subarray(0, 32);
  const flags = authData[32];
  const signCount = authData.readUInt32BE(33);
  if (!(flags & FLAG_UP)) fail("user_presence", "User presence flag missing");
  if (!(flags & FLAG_UV)) fail("user_verification", "User verification is required");
  const parsed = {
    rpIdHash: Buffer.from(rpIdHash),
    flags,
    signCount,
    backupEligible: Boolean(flags & FLAG_BE),
    backedUp: Boolean(flags & FLAG_BS),
    credentialId: null,
    cosePublicKey: null,
    aaguid: null,
  };
  let offset = 37;
  if (flags & FLAG_AT) {
    if (!forRegistration) fail("auth_data_at", "Attested credential data not expected in an assertion");
    if (authData.length < offset + 18) fail("auth_data_truncated", "Truncated attested credential data");
    parsed.aaguid = authData.subarray(offset, offset + 16).toString("hex");
    offset += 16;
    const credIdLen = authData.readUInt16BE(offset);
    offset += 2;
    if (credIdLen < 1 || credIdLen > MAX_CREDENTIAL_ID_BYTES || offset + credIdLen > authData.length) {
      fail("credential_id", "Credential ID length out of bounds");
    }
    parsed.credentialId = Buffer.from(authData.subarray(offset, offset + credIdLen));
    offset += credIdLen;
    const rest = authData.subarray(offset);
    const decoded = decodeCbor(rest, { allowTrailing: Boolean(flags & FLAG_ED) });
    parsed.cosePublicKey = decoded.value;
    offset += decoded.bytesRead;
  } else if (forRegistration) {
    fail("auth_data_at", "Registration must include attested credential data");
  }
  if (flags & FLAG_ED) {
    // Extensions follow; unknown extensions are ignored per spec, but
    // they must at least be one well-formed CBOR value consuming the rest.
    const ext = authData.subarray(offset);
    if (ext.length === 0) fail("auth_data_extensions", "Extension flag set but no extension data");
    decodeCbor(ext);
  } else if (offset !== authData.length) {
    fail("auth_data_trailing", "Trailing bytes in authenticatorData");
  }
  return parsed;
}
function checkRpIdHash(parsed, rpId) {
  if (!timingSafeBufEqual(parsed.rpIdHash, sha256(Buffer.from(rpId, "utf8")))) {
    fail("rp_mismatch", "RP ID hash does not match");
  }
}

// ------------------------------------------------------------ COSE key ---
function coseKeyToJwk(cose) {
  if (!(cose instanceof Map)) fail("cose_type", "COSE public key must be a map");
  const kty = cose.get(1);
  const alg = cose.get(3);
  if (alg === ALG_ES256) {
    if (kty !== 2) fail("cose_kty", "ES256 key must be EC2");
    if (cose.get(-1) !== 1) fail("cose_curve", "ES256 key must be P-256");
    const x = cose.get(-2), y = cose.get(-3);
    if (!Buffer.isBuffer(x) || x.length !== 32 || !Buffer.isBuffer(y) || y.length !== 32) {
      fail("cose_coords", "P-256 coordinates must be 32 bytes each");
    }
    const jwk = { kty: "EC", crv: "P-256", x: b64url(x), y: b64url(y) };
    assertUsablePublicKey(jwk, alg);
    return { alg, jwk };
  }
  if (alg === ALG_RS256) {
    if (kty !== 3) fail("cose_kty", "RS256 key must be RSA");
    const n = cose.get(-1), e = cose.get(-2);
    if (!Buffer.isBuffer(n) || n.length < 256 || n.length > 512) {
      fail("cose_rsa_modulus", "RSA modulus must be 2048-4096 bits");
    }
    if (!Buffer.isBuffer(e) || e.length < 1 || e.length > 8) fail("cose_rsa_exponent", "RSA exponent out of bounds");
    const exponent = e.reduce((acc, byte) => acc * 256n + BigInt(byte), 0n);
    if (exponent < 3n || exponent % 2n === 0n) fail("cose_rsa_exponent", "RSA exponent must be odd and >= 3");
    if ((n[0] & 0x80) === 0 && n.length === 256) fail("cose_rsa_modulus", "RSA modulus below 2048 bits");
    // A real RSA modulus is a product of two odd primes: odd, and in
    // canonical form (no leading zero byte). Even/padded moduli are
    // invalid keys, not authenticator output. Same for the exponent.
    if ((n[n.length - 1] & 1) === 0) fail("cose_rsa_modulus", "RSA modulus must be odd");
    if (n[0] === 0 || e[0] === 0) fail("cose_rsa_modulus", "RSA parameters must not have a leading zero byte");
    const jwk = { kty: "RSA", n: b64url(n), e: b64url(e) };
    assertUsablePublicKey(jwk, alg);
    return { alg, jwk };
  }
  fail("cose_alg", "Only ES256 (-7) and RS256 (-257) credentials are accepted");
}
function assertUsablePublicKey(jwk, alg) {
  let key;
  try { key = crypto.createPublicKey({ key: jwk, format: "jwk" }); }
  catch { fail("cose_key_invalid", "Credential public key is not usable"); }
  const expectedType = alg === ALG_ES256 ? "ec" : "rsa";
  if (key.asymmetricKeyType !== expectedType) fail("cose_key_invalid", "Credential public key type mismatch");
  if (alg === ALG_RS256) {
    const details = key.asymmetricKeyDetails || {};
    if (!details.modulusLength || details.modulusLength < 2048 || details.modulusLength > 4096) {
      fail("cose_rsa_modulus", "RSA modulus must be 2048-4096 bits");
    }
  }
  return key;
}
function verifySignature(alg, jwkOrKey, signedBytes, signature) {
  if (!Buffer.isBuffer(signature) || signature.length < 8 || signature.length > 1024) return false;
  const key = Buffer.isBuffer(jwkOrKey) || (jwkOrKey && jwkOrKey.type === "public")
    ? jwkOrKey
    : assertUsablePublicKey(jwkOrKey, alg);
  try {
    if (alg === ALG_ES256) {
      return crypto.verify("sha256", signedBytes, { key, dsaEncoding: "der" }, signature);
    }
    if (alg === ALG_RS256) {
      return crypto.verify("sha256", signedBytes, { key, padding: crypto.constants.RSA_PKCS1_PADDING }, signature);
    }
  } catch { return false; }
  return false;
}

// ---------------------------------------------------------- registration ---
/**
 * Verify a registration response. expected: {challenge, origin, rpId}.
 * Returns the credential record fields to store (public key only).
 */
function verifyRegistration(input, expected) {
  if (!input || typeof input !== "object") fail("attestation_shape", "Registration input must be an object");
  const attestationObject = input.attestationObject;
  const clientDataJSON = input.clientDataJSON;
  parseClientData(clientDataJSON, { type: "webauthn.create", challenge: expected.challenge, origin: expected.origin });
  const decoded = decodeCbor(attestationObject);
  const att = decoded.value;
  if (!(att instanceof Map)) fail("attestation_type", "Attestation object must be a CBOR map");
  const fmt = att.get("fmt");
  const attStmt = att.get("attStmt");
  const authData = att.get("authData");
  if (typeof fmt !== "string" || !(attStmt instanceof Map) || !Buffer.isBuffer(authData)) {
    fail("attestation_shape", "Attestation object is missing fmt/attStmt/authData");
  }
  const parsed = parseAuthenticatorData(authData, { forRegistration: true });
  checkRpIdHash(parsed, expected.rpId);
  const { alg, jwk } = coseKeyToJwk(parsed.cosePublicKey);
  const signedBytes = Buffer.concat([authData, sha256(clientDataJSON)]);

  if (fmt === "none") {
    if (attStmt.size !== 0) fail("attestation_none_stmt", "fmt=none must carry an empty attStmt");
  } else if (fmt === "packed") {
    const stmtAlg = attStmt.get("alg");
    const sig = attStmt.get("sig");
    if (stmtAlg !== alg) fail("attestation_alg", "Packed attestation alg must match the credential alg");
    if (!Buffer.isBuffer(sig)) fail("attestation_sig", "Packed attestation is missing its signature");
    const x5c = attStmt.get("x5c");
    if (x5c === undefined) {
      // Self attestation: signature by the credential key itself.
      if (!verifySignature(alg, jwk, signedBytes, sig)) fail("attestation_sig_invalid", "Packed self-attestation signature invalid");
    } else {
      // Basic attestation: verify with the leaf certificate key. No
      // trust-chain/MDS validation (attestation "none" was requested);
      // see the header note. A leaf that is a CA cert is rejected.
      if (!Array.isArray(x5c) || x5c.length < 1 || x5c.length > 5 ||
          x5c.some((c) => !Buffer.isBuffer(c) || c.length === 0 || c.length > 8192)) {
        fail("attestation_x5c", "Packed x5c chain out of bounds");
      }
      let leaf;
      try { leaf = new crypto.X509Certificate(x5c[0]); } catch { fail("attestation_x5c", "Packed leaf certificate is not parseable"); }
      if (leaf.ca) fail("attestation_x5c_ca", "Packed leaf certificate must not be a CA certificate");
      const now = Date.now();
      const from = Date.parse(leaf.validFrom), to = Date.parse(leaf.validTo);
      if (!Number.isFinite(from) || !Number.isFinite(to) || now < from || now > to) {
        fail("attestation_x5c_expired", "Packed leaf certificate is not currently valid");
      }
      if (!verifySignature(alg, leaf.publicKey, signedBytes, sig)) {
        fail("attestation_sig_invalid", "Packed attestation signature invalid");
      }
    }
  } else {
    fail("attestation_fmt", `Attestation format "${fmt.slice(0, 32)}" is not accepted`);
  }

  return {
    credentialId: b64url(parsed.credentialId),
    credentialIdHash: credentialIdHash(parsed.credentialId),
    alg,
    publicKeyJwk: jwk,
    signCount: parsed.signCount,
    backupEligible: parsed.backupEligible,
    backedUp: parsed.backedUp,
    aaguid: parsed.aaguid,
  };
}

// ------------------------------------------------------------- assertion ---
/**
 * Verify a login assertion against a stored credential
 * {alg, publicKeyJwk, signCount}. Throws WebAuthnError; a sign-count
 * regression throws code "sign_count_regression" (possible cloned
 * authenticator) so the caller can flag the credential.
 */
function verifyAssertion(input, credential, expected) {
  if (!input || typeof input !== "object") fail("assertion_shape", "Assertion input must be an object");
  if (!credential || typeof credential !== "object") fail("assertion_shape", "Stored credential must be an object");
  parseClientData(input.clientDataJSON, { type: "webauthn.get", challenge: expected.challenge, origin: expected.origin });
  const parsed = parseAuthenticatorData(input.authenticatorData, { forRegistration: false });
  checkRpIdHash(parsed, expected.rpId);
  const signedBytes = Buffer.concat([input.authenticatorData, sha256(input.clientDataJSON)]);
  if (!verifySignature(credential.alg, credential.publicKeyJwk, signedBytes, input.signature)) {
    fail("signature_invalid", "Assertion signature invalid");
  }
  const stored = Number.isInteger(credential.signCount) ? credential.signCount : 0;
  // Synced passkeys commonly report 0 forever; only a non-zero counter
  // that fails to advance over a non-zero stored counter is a clone sign.
  if (parsed.signCount > 0 && stored > 0 && parsed.signCount <= stored) {
    fail("sign_count_regression", "Authenticator sign counter did not advance (possible cloned authenticator)");
  }
  return {
    signCount: Math.max(stored, parsed.signCount),
    backupEligible: parsed.backupEligible,
    backedUp: parsed.backedUp,
  };
}

module.exports = {
  WebAuthnError,
  ALG_ES256,
  ALG_RS256,
  decodeCbor,
  b64url,
  b64urlDecode,
  credentialIdHash,
  parseClientData,
  parseAuthenticatorData,
  coseKeyToJwk,
  verifyRegistration,
  verifyAssertion,
};
