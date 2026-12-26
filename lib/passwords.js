"use strict";
// Password hashing (scrypt). Extracted verbatim from server.js, except
// dummyPasswordHash inlines randomToken(24) and
// upgradePasswordHashIfNeeded takes saveStore as a callback so this
// module never requires server.js.
const crypto = require("node:crypto");

// Password hashing: scrypt at OWASP-recommended parameters (N=131072, r=8,
// p=1). Async crypto.scrypt so hashing never blocks the event loop; maxmem
// is sized for the ~128 MiB working set (Node's 32 MiB default would throw).
const SCRYPT_N=131072,SCRYPT_R=8,SCRYPT_P=1,SCRYPT_KEYLEN=64,SCRYPT_SALT_BYTES=16;
const SCRYPT_MAXMEM=256*1024*1024;
function scryptAsync(password,salt,keylen,options){return new Promise((resolve,reject)=>{crypto.scrypt(password,salt,keylen,options,(err,derived)=>err?reject(err):resolve(derived));});}
async function hashPassword(password){
  const salt=crypto.randomBytes(SCRYPT_SALT_BYTES);
  const hash=await scryptAsync(password,salt,SCRYPT_KEYLEN,{N:SCRYPT_N,r:SCRYPT_R,p:SCRYPT_P,maxmem:SCRYPT_MAXMEM});
  return `scrypt$${SCRYPT_N}$${SCRYPT_R}$${SCRYPT_P}$${salt.toString("base64")}$${hash.toString("base64")}`;
}
// Bounds-check stored parameters before verifying: a corrupt or hostile
// stored hash must not force huge CPU/memory work. Older hashes (lower N)
// stay within bounds and remain verifiable.
function parsePasswordHash(stored){
  try{const parts=String(stored).split("$");if(parts.length!==6||parts[0]!=="scrypt")return null;
  const N=Number(parts[1]),r=Number(parts[2]),p=Number(parts[3]);
  if(!Number.isInteger(N)||!Number.isInteger(r)||!Number.isInteger(p))return null;
  if(N<1024||N>262144||(N&(N-1))!==0||r<1||r>16||p<1||p>4)return null;
  if(128*N*r*p>SCRYPT_MAXMEM)return null;
  const salt=Buffer.from(parts[4],"base64"),expected=Buffer.from(parts[5],"base64");
  if(salt.length<8||salt.length>64||expected.length<16||expected.length>128)return null;
  return {N,r,p,salt,expected};}catch{return null;}
}
async function verifyPassword(password,stored){
  const parsed=parsePasswordHash(stored);if(!parsed)return false;
  try{const actual=await scryptAsync(password,parsed.salt,parsed.expected.length,{N:parsed.N,r:parsed.r,p:parsed.p,maxmem:SCRYPT_MAXMEM});
  return actual.length===parsed.expected.length&&crypto.timingSafeEqual(actual,parsed.expected);}catch{return false;}
}
function passwordHashNeedsUpgrade(stored){
  const parsed=parsePasswordHash(stored);
  return Boolean(parsed&&(parsed.N<SCRYPT_N||parsed.r<SCRYPT_R||parsed.p<SCRYPT_P||parsed.expected.length<SCRYPT_KEYLEN));
}
// Verified against when the email is unknown, so login timing does not
// reveal whether an account exists. Generated lazily (async) at current
// parameters and cached as a promise so concurrent logins share one hash.
let dummyPasswordHashPromise=null;
function dummyPasswordHash(){
  if(!dummyPasswordHashPromise)dummyPasswordHashPromise=hashPassword(crypto.randomBytes(24).toString("base64url"));
  return dummyPasswordHashPromise;
}
// Transparent upgrade: after a fully successful login, rehash a
// below-current stored hash at current parameters and persist it. A
// failure here must never block the login itself.
async function upgradePasswordHashIfNeeded(user,password,saveStore){
  if(!passwordHashNeedsUpgrade(user.passwordHash))return;
  try{user.passwordHash=await hashPassword(password);saveStore();}
  catch(err){console.error("Password hash upgrade failed:",err.code||err.name);}
}

module.exports = { SCRYPT_N, SCRYPT_R, SCRYPT_P, SCRYPT_KEYLEN, SCRYPT_SALT_BYTES, SCRYPT_MAXMEM, scryptAsync, hashPassword, parsePasswordHash, verifyPassword, passwordHashNeedsUpgrade, dummyPasswordHash, upgradePasswordHashIfNeeded };
