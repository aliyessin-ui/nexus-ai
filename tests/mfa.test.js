"use strict";
const { generateSecret, totpCode, verifyTotp, otpauthUrl } = require("../lib/mfa");
let passed = 0;
function ok(cond, name) { if (!cond) throw new Error(`FAIL: ${name}`); passed++; console.log(`ok ${passed} - ${name}`); }
const secret = generateSecret();
ok(/^[A-Z2-7]{32}$/.test(secret), "secret is 32-char base32");
const now = Date.now();
const code = totpCode(secret, now);
ok(/^\d{6}$/.test(code), "code is 6 digits");
ok(verifyTotp(secret, code, now), "current code verifies");
ok(verifyTotp(secret, totpCode(secret, now - 30000), now), "previous step accepted (drift)");
ok(!verifyTotp(secret, "000000" === code ? "111111" : "000000", now), "wrong code rejected");
ok(!verifyTotp(secret, "12345", now), "short code rejected");
ok(otpauthUrl(secret, "a@example.com").startsWith("otpauth://totp/"), "otpauth url");
// RFC 4226 vector: secret "12345678901234567890" base32, counter 1 -> 287082
ok(totpCode("GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ", 30000) === "287082", "RFC test vector");
console.log(`\n${passed} assertions passed`);
