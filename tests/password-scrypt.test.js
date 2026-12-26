"use strict";
// Password scrypt hardening: OWASP parameters for new hashes, old-parameter
// hashes still verify and upgrade on login, absurd stored parameters are
// rejected without huge work, and hashing is async (no scryptSync).
const http=require("node:http"),fs=require("node:fs"),os=require("node:os"),path=require("node:path"),crypto=require("node:crypto");
const {spawn}=require("node:child_process");
const {makeStoreKeyring,decryptStorePayload}=require("../lib/store-crypto");const readStore=(f,secret)=>JSON.parse(decryptStorePayload(makeStoreKeyring(secret,null),fs.readFileSync(f,"utf8")).plaintext);

let passed=0;function ok(c,n){if(!c)throw new Error(`FAIL: ${n}`);passed++;console.log(`ok ${passed} - ${n}`);}
const OLD_N=16384;
function oldHash(password){const salt=crypto.randomBytes(16);const hash=crypto.scryptSync(password,salt,64,{N:OLD_N,r:8,p:1,maxmem:64*1024*1024});return `scrypt$${OLD_N}$8$1$${salt.toString("base64")}$${hash.toString("base64")}`;}
function user(id,email,passwordHash){return {id,email,passwordHash,plan:"free",subscriptionStatus:"none",currentPeriodEnd:null,createdAt:new Date().toISOString(),emailVerified:true,usage:{},memory:{enabled:true,notes:[]},workflows:[],schedules:[],scheduleInbox:[]};}
async function waitHealth(port){for(let i=0;i<80;i++){try{const r=await fetch(`http://127.0.0.1:${port}/api/health`);if(r.ok)return;}catch{}await new Promise(r=>setTimeout(r,100));}throw new Error("server did not start");}
class Client{constructor(port){this.base=`http://127.0.0.1:${port}`;this.cookies={};this.csrf="";}
 async req(p,{method="GET",body}={}){const h={};if(Object.keys(this.cookies).length)h.Cookie=Object.entries(this.cookies).map(([k,v])=>`${k}=${encodeURIComponent(v)}`).join("; ");if(this.csrf)h["X-CSRF-Token"]=this.csrf;let payload;if(body!==undefined){h["Content-Type"]="application/json";payload=JSON.stringify(body);}const res=await fetch(this.base+p,{method,headers:h,body:payload});for(const line of (res.headers.getSetCookie?res.headers.getSetCookie():[])){const[pair]=line.split(";");const i=pair.indexOf("=");const k=pair.slice(0,i),v=decodeURIComponent(pair.slice(i+1));if(v)this.cookies[k]=v;else delete this.cookies[k];}const text=await res.text();let json=null;try{json=JSON.parse(text);}catch{}if(json&&json.csrfToken)this.csrf=json.csrfToken;return{status:res.status,json,text};}}
async function main(){
 const serverSrc=fs.readFileSync(path.join(__dirname,"..","server.js"),"utf8");const passwordsSrc=fs.readFileSync(path.join(__dirname,"..","lib","passwords.js"),"utf8");
 ok(!serverSrc.includes("scryptSync")&&!passwordsSrc.includes("scryptSync"),"no scryptSync left (hashing never blocks the event loop)");
 ok(passwordsSrc.includes("SCRYPT_N=131072"),"new hashes use OWASP scrypt N=131072");
 const tmp=fs.mkdtempSync(path.join(os.tmpdir(),"sahbi-scrypt-"));const port=3477;
 const dataFile=path.join(tmp,"data.json");
 const salt16=crypto.randomBytes(16).toString("base64");
 const users=[
  user("u-old","old@example.com",oldHash("correct-horse-123")),
  user("u-bign","bign@example.com",`scrypt$1073741824$8$1$${salt16}$${crypto.randomBytes(64).toString("base64")}`),
  user("u-bigrp","bigrp@example.com",`scrypt$131072$999$999$${salt16}$${crypto.randomBytes(64).toString("base64")}`),
  user("u-bigkey","bigkey@example.com",`scrypt$131072$8$1$${salt16}$${crypto.randomBytes(4096).toString("base64")}`),
  user("u-bigmem","bigmem@example.com",`scrypt$262144$16$4$${salt16}$${crypto.randomBytes(64).toString("base64")}`),
 ];
 fs.writeFileSync(dataFile,JSON.stringify({schemaVersion:1,users,sessions:[],demoUsage:{},webhookEvents:[]}));
 const child=spawn(process.execPath,["server.js"],{cwd:path.join(__dirname,".."),env:{PATH:process.env.PATH||"",NODE_ENV:"test",PORT:String(port),DATA_FILE:dataFile,SESSION_SECRET:"test-session-secret"},stdio:["ignore","pipe","pipe"]});
 try{
  await waitHealth(port);
  const c=new Client(port);await c.req("/api/me");
  // Old-parameter hash verifies, then upgrades transparently and persists.
  let r=await c.req("/api/auth/login",{method:"POST",body:{email:"old@example.com",password:"correct-horse-123"}});
  ok(r.status===200,"old-parameter (N="+OLD_N+") hash still logs in");
  let saved=readStore(dataFile,"test-session-secret");
  const upgraded=saved.users.find(u=>u.email==="old@example.com").passwordHash;
  ok(upgraded.startsWith("scrypt$131072$8$1$"),"hash upgraded to N=131072 on login and persisted");
  ok(Buffer.from(upgraded.split("$")[5],"base64").length===64,"upgraded hash key length 64");
  const c2=new Client(port);await c2.req("/api/me");
  r=await c2.req("/api/auth/login",{method:"POST",body:{email:"old@example.com",password:"correct-horse-123"}});
  ok(r.status===200,"upgraded hash logs in again");
  const c3=new Client(port);await c3.req("/api/me");
  r=await c3.req("/api/auth/login",{method:"POST",body:{email:"old@example.com",password:"wrong-password-1"}});
  ok(r.status===401,"wrong password still rejected after upgrade");
  // Absurd stored parameters: rejected fast with the generic error, no crash.
  for(const email of ["bign@example.com","bigrp@example.com","bigkey@example.com","bigmem@example.com"]){
   const cx=new Client(port);await cx.req("/api/me");
   const t0=Date.now();
   r=await cx.req("/api/auth/login",{method:"POST",body:{email,password:"correct-horse-123"}});
   ok(r.status===401&&Date.now()-t0<10000,`absurd stored params rejected: ${email}`);
  }
  r=await c.req("/api/health");ok(r.status===200,"server healthy after absurd-parameter attempts");
  // Unknown email: dummy-hash path, same generic error.
  const c4=new Client(port);await c4.req("/api/me");
  r=await c4.req("/api/auth/login",{method:"POST",body:{email:"ghost@example.com",password:"correct-horse-123"}});
  ok(r.status===401,"unknown email generic 401 (dummy hash path)");
  // New registration stores current parameters.
  const c5=new Client(port);await c5.req("/api/me");
  r=await c5.req("/api/auth/register",{method:"POST",body:{email:"new@example.com",password:"correct-horse-456"}});
  ok(r.status===201,"register ok");
  saved=readStore(dataFile,"test-session-secret");
  const fresh=saved.users.find(u=>u.email==="new@example.com").passwordHash;
  ok(fresh.startsWith("scrypt$131072$8$1$"),"new account hash stored at N=131072,r=8,p=1");
  ok(!JSON.stringify(saved).includes("correct-horse-456"),"plaintext password never persisted");
  console.log(`password-scrypt: ${passed} assertions passed`);
 }finally{child.kill("SIGKILL");}
}
main().catch(err=>{console.error(err);process.exit(1);});
