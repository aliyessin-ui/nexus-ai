"use strict";
const http=require("node:http"),fs=require("node:fs"),os=require("node:os"),path=require("node:path");
const {spawn}=require("node:child_process");
let passed=0;function ok(c,n){if(!c)throw new Error(`FAIL: ${n}`);passed++;console.log(`ok ${passed} - ${n}`);}
async function waitHealth(port){for(let i=0;i<50;i++){try{const r=await fetch(`http://127.0.0.1:${port}/api/health`);if(r.ok)return;}catch{}await new Promise(r=>setTimeout(r,100));}throw new Error("server did not start");}
class Client{constructor(port){this.base=`http://127.0.0.1:${port}`;this.cookies={};this.csrf="";}
 async req(p,{method="GET",body,headers={},raw}={}){const h={...headers};if(Object.keys(this.cookies).length)h.Cookie=Object.entries(this.cookies).map(([k,v])=>`${k}=${encodeURIComponent(v)}`).join("; ");if(this.csrf&&!h["X-CSRF-Token"])h["X-CSRF-Token"]=this.csrf;let payload=raw;if(body!==undefined){h["Content-Type"]="application/json";payload=JSON.stringify(body);}const res=await fetch(this.base+p,{method,headers:h,body:payload});const set=res.headers.getSetCookie?res.headers.getSetCookie():[];this.lastSetCookie=set;for(const line of set){const[pair]=line.split(";");const i=pair.indexOf("=");const k=pair.slice(0,i),v=decodeURIComponent(pair.slice(i+1));if(v)this.cookies[k]=v;else delete this.cookies[k];}const text=await res.text();let json=null;try{json=JSON.parse(text);}catch{}if(json&&json.csrfToken)this.csrf=json.csrfToken;return{status:res.status,json,text,headers:res.headers};}}
function rawGet(port,p){return new Promise((resolve,reject)=>{const req=http.request({host:"127.0.0.1",port,path:p,method:"GET"},res=>{let b="";res.on("data",c=>b+=c);res.on("end",()=>resolve({status:res.statusCode,text:b}));});req.on("error",reject);req.end();});}
async function main(){
 const tmp=fs.mkdtempSync(path.join(os.tmpdir(),"nexus-sec-"));const port=3431;
 const child=spawn(process.execPath,["server.js"],{cwd:path.join(__dirname,".."),env:{PATH: process.env.PATH || "", NODE_ENV: "test",PORT:String(port),DATA_FILE:path.join(tmp,"data.json"),SESSION_SECRET:"test-session-secret",NODE_ENV:"production",TRUST_PROXY:"true",AI_API_KEY:"dummy-operator-secret"},stdio:["ignore","pipe","pipe"]});
 try{
  await waitHealth(port);
  const c=new Client(port);
  let r=await c.req("/",{headers:{"X-Forwarded-Proto":"https"}});
  const csp=r.headers.get("content-security-policy")||"";
  ok(csp.includes("default-src 'self'")&&csp.includes("script-src 'self'")&&csp.includes("connect-src 'self'")&&csp.includes("frame-ancestors 'none'")&&csp.includes("base-uri 'self'")&&csp.includes("form-action 'self'")&&csp.includes("object-src 'none'"),"CSP strict directives");
  ok(/img-src[^;]*data:/.test(csp),"CSP img-src allows data: (fennec)");
  ok(r.headers.get("x-frame-options")==="DENY"&&r.headers.get("x-content-type-options")==="nosniff"&&r.headers.get("referrer-policy")==="no-referrer","clickjacking/nosniff/referrer headers");
  ok((r.headers.get("permissions-policy")||"").includes("camera=()"),"Permissions-Policy present");
  ok((r.headers.get("strict-transport-security")||"").includes("max-age=31536000"),"HSTS in production/https");
  r=await c.req("/api/health");
  ok(r.headers.get("cache-control")==="no-store"&&!r.text.includes("dummy-operator-secret"),"API no-store, operator key not leaked");
  r=await c.req("/api/connectors");
  ok(!r.text.includes("dummy-operator-secret"),"connectors status leaks no key values");
  r=await c.req("/api/nope");ok(r.status===404&&r.headers.get("cache-control")==="no-store"&&!!r.headers.get("content-security-policy"),"API 404 JSON + headers + no-store");

  // CSRF on every state-changing endpoint incl. auth + tools + logout + github
  const noCsrf=new Client(port);await noCsrf.req("/api/me");noCsrf.csrf="";
  for(const [name,p,body] of [["register","/api/auth/register",{email:"x@example.com",password:"correct-horse-123"}],["login","/api/auth/login",{email:"x@example.com",password:"correct-horse-123"}],["chat","/api/chat",{agent:"chat",prompt:"hi"}],["telegram","/api/telegram",{confirm:true,text:"hi"}],["webhook","/api/webhook",{confirm:true,task:{result:"r"}}],["rss","/api/rss",{url:"https://example.com/feed.xml"}],["image","/api/image",{confirm:true,prompt:"cat"}],["logout","/api/auth/logout",undefined]]){
    r=await noCsrf.req(p,{method:"POST",body});ok(r.status===403,`CSRF required: ${name}`);
  }
  r=await noCsrf.req("/api/github?owner=o&repo=r");ok(r.status===403,"CSRF required: github tool");
  await c.req("/api/me");
  r=await c.req("/api/chat",{method:"POST",body:{agent:"chat",prompt:"hi"},headers:{Origin:"https://evil.example"}});
  ok(r.status===403,"cross-origin Origin rejected even with token");

  // Auth: password policy, generic errors, cookie flags
  r=await c.req("/api/auth/register",{method:"POST",body:{email:"sec@example.com",password:"password123"}});
  ok(r.status===400,"common password rejected");
  r=await c.req("/api/auth/register",{method:"POST",body:{email:"sec@example.com",password:"correct-horse-999"}});
  ok(r.status===201,"register ok");
  ok(c.lastSetCookie.some(x=>x.startsWith("nexus_session=")&&x.includes("HttpOnly")&&x.includes("SameSite=Strict")&&x.includes("Secure")&&x.includes("Path=/")),"session cookie HttpOnly+Strict+Secure");
  r=await c.req("/api/auth/register",{method:"POST",body:{email:"sec@example.com",password:"correct-horse-999"}});
  ok(r.status===400&&!/already exists/.test(r.json.error),"duplicate email generic (no enumeration)");
  const unknown=await c.req("/api/auth/login",{method:"POST",body:{email:"ghost@example.com",password:"correct-horse-999"}});
  const wrong=await c.req("/api/auth/login",{method:"POST",body:{email:"sec@example.com",password:"wrong-password-1"}});
  ok(unknown.status===401&&wrong.status===401&&unknown.json.error===wrong.json.error,"login unknown vs wrong password identical");

  // Body limits / content type / JSON shape
  r=await c.req("/api/chat",{method:"POST",raw:"agent=chat",headers:{"Content-Type":"text/plain"}});
  ok(r.status===415,"non-JSON body rejected 415");
  r=await c.req("/api/chat",{method:"POST",raw:"[1,2,3]",headers:{"Content-Type":"application/json"}});
  ok(r.status===400,"non-object JSON rejected");
  r=await c.req("/api/chat",{method:"POST",raw:JSON.stringify({agent:"chat",prompt:"x".repeat(70000)}),headers:{"Content-Type":"application/json"}});
  ok(r.status===413,"oversized body rejected 413");

  // Static traversal
  for(const p of ["/%2e%2e/server.js","/..%2fserver.js","/server.js","/%2e%2e%2fpackage.json"]){
    const raw=await rawGet(port,p);
    ok((raw.status===403||raw.status===404)&&!raw.text.includes("createServer"),`traversal blocked: ${p}`);
  }

  // SSRF guard incl. IPv4-mapped IPv6 hex form
  for(const url of ["http://127.0.0.1/feed.xml","http://[::1]/feed.xml","http://[::ffff:7f00:1]/feed.xml","http://169.254.169.254/latest/meta-data/","http://10.0.0.1/feed.xml","file:///etc/passwd","https://user:pass@example.com/feed.xml","http://example.com:8080/feed.xml"]){
    r=await c.req("/api/rss",{method:"POST",body:{url}});
    ok(r.status===400,`SSRF blocked: ${url}`);
  }

  // XSS surface: no HTML sinks in client
  const appJs=fs.readFileSync(path.join(__dirname,"..","public","app.js"),"utf8");
  ok(!/\.innerHTML|\.outerHTML|insertAdjacentHTML|document\.write|\beval\(/.test(appJs),"client has no innerHTML/eval sinks");
  ok(appJs.includes("parsed.protocol")&&appJs.includes("textContent"),"client link scheme whitelist + textContent rendering");

  // Auth rate limiting (distinct emails: IP bucket trips, Retry-After sent)
  let limited=null;
  for(let i=0;i<12&&!limited;i++){r=await c.req("/api/auth/login",{method:"POST",body:{email:`probe${i}@example.com`,password:"wrong-password-1"}});if(r.status===429)limited=r;}
  ok(Boolean(limited)&&Number(limited.headers.get("retry-after"))>0,"auth rate limit 429 + Retry-After");

  console.log(`\n${passed} assertions passed`);
 }finally{child.kill();fs.rmSync(tmp,{recursive:true,force:true});}
}
main().catch(err=>{console.error(err);process.exit(1);});
