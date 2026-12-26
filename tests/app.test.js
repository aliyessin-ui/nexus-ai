"use strict";
const http=require("node:http"),fs=require("node:fs"),os=require("node:os"),path=require("node:path"),crypto=require("node:crypto");
const {spawn}=require("node:child_process");
const {makeStoreKeyring,decryptStorePayload}=require("../lib/store-crypto");const readStore=(f,secret)=>JSON.parse(decryptStorePayload(makeStoreKeyring(secret,null),fs.readFileSync(f,"utf8")).plaintext);

let passed=0;function ok(cond,name){if(!cond)throw new Error(`FAIL: ${name}`);passed++;console.log(`ok ${passed} - ${name}`);}
function listen(server){return new Promise(r=>server.listen(0,"127.0.0.1",()=>r(server.address().port)));}
async function waitHealth(port){for(let i=0;i<50;i++){try{const r=await fetch(`http://127.0.0.1:${port}/api/health`);if(r.ok)return;}catch{}await new Promise(r=>setTimeout(r,100));}throw new Error("server did not start");}
class Client{constructor(port){this.base=`http://127.0.0.1:${port}`;this.cookies={};this.csrf="";}
 async req(p,{method="GET",body,headers={},raw}={}){const h={...headers};if(Object.keys(this.cookies).length)h.Cookie=Object.entries(this.cookies).map(([k,v])=>`${k}=${encodeURIComponent(v)}`).join(";");if(this.csrf&&!h["X-CSRF-Token"])h["X-CSRF-Token"]=this.csrf;let payload=raw;if(body!==undefined){h["Content-Type"]="application/json";payload=JSON.stringify(body);}const res=await fetch(this.base+p,{method,headers:h,body:payload});const set=res.headers.getSetCookie?res.headers.getSetCookie():[];this.lastSetCookie=set;for(const line of set){const [pair]=line.split(";");const i=pair.indexOf("=");const k=pair.slice(0,i),v=decodeURIComponent(pair.slice(i+1));if(v)this.cookies[k]=v;else delete this.cookies[k];}const text=await res.text();let json=null;try{json=JSON.parse(text);}catch{}if(json&&json.csrfToken)this.csrf=json.csrfToken;return{status:res.status,json,text,headers:res.headers};}}
async function main(){
 const seen=[];
 const mock=http.createServer((req,res)=>{let b="";req.on("data",c=>b+=c);req.on("end",()=>{seen.push({url:req.url,auth:req.headers.authorization||"",body:b});const send=(o)=>{res.writeHead(200,{"Content-Type":"application/json"});res.end(JSON.stringify(o));};
  if(req.url.endsWith("/chat/completions"))return send({model:"mock-model",choices:[{message:{content:"Mock AI answer"}}]});
  if(req.url.endsWith("/search"))return send({results:[{title:"Mock Source",url:"https://example.com/source",content:"Mock snippet"}]});
  if(req.url.includes("/repos/owner/repo/issues"))return send([{number:1,title:"Issue",html_url:"https://example.com/i",user:{login:"u"}}]);
  if(req.url.includes("/repos/owner/repo/pulls"))return send([]);
  if(req.url.includes("/repos/owner/repo"))return send({full_name:"owner/repo",description:"d",html_url:"https://example.com/r",private:false,stargazers_count:1,forks_count:0,open_issues_count:1,default_branch:"main",language:"JavaScript",license:{spdx_id:"MIT"},updated_at:"2026-01-01"});
  if(req.url.includes("/sendMessage"))return send({ok:true});
  if(req.url.endsWith("/images/generations"))return send({data:[{url:"https://example.com/image.png"}]});
  if(req.url.endsWith("/feed.xml")){res.writeHead(200,{"Content-Type":"application/rss+xml"});return res.end("<rss><channel><title>Feed</title><item><title>Item</title><link>https://example.com/a</link><description>Desc</description></item></channel></rss>");}
  if(req.url.endsWith("/hook"))return send({ok:true});
  res.writeHead(404);res.end("{}");});});
 const mockPort=await listen(mock);const mockBase=`http://127.0.0.1:${mockPort}`;
 const tmp=fs.mkdtempSync(path.join(os.tmpdir(),"sahbi-hosted-"));
 const children=[];
 async function start(port,env){const child=spawn(process.execPath,["server.js"],{cwd:path.join(__dirname,".."),env:{PATH: process.env.PATH || "", NODE_ENV: "test",PORT:String(port),DATA_FILE:path.join(tmp,`data-${port}.json`),SESSION_SECRET:"test-session-secret",...env},stdio:["ignore","pipe","pipe"]});children.push(child);await waitHealth(port);return child;}
 try{
  await start(3411,{DEMO_OPERATOR_FUNDED:"true",AI_API_KEY:"dummy-operator",AI_BASE_URL:mockBase+"/v1",AI_MODEL:"mock-model",TAVILY_API_KEY:"dummy-search",TAVILY_BASE_URL:mockBase,GITHUB_API_BASE_URL:mockBase,WEBHOOK_URL:mockBase+"/hook",IMAGE_MODEL:"mock-image",RSS_ALLOW_PRIVATE:"true"});
  const demo=new Client(3411);
  let r=await demo.req("/api/health");ok(r.status===200&&r.json.version==="0.4.0"&&r.json.store.writable===true,"health version + store writable");
  r=await demo.req("/");ok(r.text.includes("صاحبك الذكي يساعدك")&&r.text.includes("MADE FOR ALGERIA")&&r.text.includes("Ask Sahbi anything...")&&!r.text.includes("plans-list")&&!r.text.includes("Pricing")&&r.text.includes("Try the demo")&&!r.text.includes("Sample preview")&&!r.text.includes("Demo uses your own API key")&&r.text.includes("connectors-list")&&r.text.includes("Connectors")&&!r.text.includes("POE_API_KEY"),"UI tagline/no pricing/compact demo");
  r=await demo.req("/api/plans");ok(r.status===404,"no plans endpoint");
  r=await demo.req("/api/me");ok(r.json.quota.unlimited===true&&r.json.csrfToken,"unlimited usage and csrf issued");
  const noCsrf=new Client(3411);await noCsrf.req("/api/me");noCsrf.csrf="";r=await noCsrf.req("/api/chat",{method:"POST",body:{agent:"chat",prompt:"hi"}});ok(r.status===403,"CSRF required for chat");
  r=await demo.req("/api/chat",{method:"POST",body:{agent:"chat",prompt:"x".repeat(8001)}});ok(r.status===400&&r.json.code==="prompt_too_long","demo prompt cap");
  r=await demo.req("/api/chat",{method:"POST",body:{agent:"research",prompt:"topic",searchProvider:"tavily"}});ok(r.status===200&&r.json.sources.length===1,"demo live search available to everyone");
  r=await demo.req("/api/github?owner=owner&repo=repo");ok(r.status===200,"demo github available");
  r=await demo.req("/api/chat",{method:"POST",body:{agent:"chat",prompt:"one"}});ok(r.status===200&&r.json.result.includes("Mock AI")&&r.json.quota.unlimited===true,"demo chat 1 unlimited");
  r=await demo.req("/api/chat",{method:"POST",body:{agent:"chat",prompt:"two"}});ok(r.status===200&&r.json.quota.usedToday>=2,"demo chat 2 usage tracked");
  r=await demo.req("/api/chat",{method:"POST",body:{agent:"chat",prompt:"three"}});ok(r.status===200,"demo chat 3 no daily limit");

  const user=new Client(3411);await user.req("/api/me");
  r=await user.req("/api/auth/register",{method:"POST",body:{email:"a@example.com",password:"short"}});ok(r.status===400,"weak password rejected");
  r=await user.req("/api/auth/register",{method:"POST",body:{email:"a@example.com",password:"correct-horse-123"}});ok(r.status===201&&r.json.user.email==="a@example.com","register account");
  ok(user.lastSetCookie.some(x=>x.startsWith("sahbi_session=")&&x.includes("HttpOnly")),"session cookie HttpOnly");
  r=await user.req("/api/auth/register",{method:"POST",body:{email:"a@example.com",password:"correct-horse-123"}});ok(r.status===400&&!/already exists/.test(r.json.error),"duplicate email generic (no enumeration)");
  const bad=new Client(3411);await bad.req("/api/me");r=await bad.req("/api/auth/login",{method:"POST",body:{email:"a@example.com",password:"wrong-password"}});ok(r.status===401,"wrong password rejected");
  r=await user.req("/api/me");ok(r.json.authenticated&&r.json.quota.unlimited===true,"me unlimited");
  r=await user.req("/api/chat",{method:"POST",body:{agent:"research",prompt:"topic",searchProvider:"tavily"}});ok(r.status===200&&r.json.sources.length===1,"user live search available");
  r=await user.req("/api/chat",{method:"POST",body:{agent:"chat",prompt:"hello"}});ok(r.status===200&&r.json.quota.usedToday>=1,"user chat usage tracked");
  r=await user.req("/api/github?owner=owner&repo=repo");ok(r.status===200&&r.json.repository.fullName==="owner/repo","user github tool");
  r=await user.req("/api/rss",{method:"POST",body:{url:mockBase+"/feed.xml"}});ok(r.status===200&&r.json.items.length===1,"user rss tool");
  r=await user.req("/api/image",{method:"POST",body:{confirm:true,prompt:"cat"}});ok(r.status===200&&r.json.image.includes("image.png"),"user image available");
  r=await user.req("/api/webhook",{method:"POST",body:{confirm:true,task:{result:"result"}}});ok(r.status===200&&r.json.sent,"user webhook send");
  const savedRaw=fs.readFileSync(path.join(tmp,"data-3411.json"),"utf8");const saved=JSON.stringify(readStore(path.join(tmp,"data-3411.json"),"test-session-secret"));ok(savedRaw.startsWith("sahbi-store:v1:")&&!savedRaw.includes("correct-horse-123")&&!saved.includes("correct-horse-123")&&saved.includes("scrypt$"),"password stored only as scrypt hash, store encrypted at rest");
  r=await user.req("/api/auth/logout",{method:"POST"});ok(r.status===200,"logout");
  r=await user.req("/api/me");ok(!r.json.authenticated,"session cleared after logout");

  await start(3412,{DEMO_OPERATOR_FUNDED:"false",POE_BASE_URL:mockBase+"/v1"});
  const byok=new Client(3412);await byok.req("/api/me");
  r=await byok.req("/api/chat",{method:"POST",body:{agent:"chat",prompt:"hello",provider:"poe"}});ok(r.status===402&&r.json.code==="demo_setup_required"&&r.json.samplePreview.includes("SAMPLE PREVIEW ONLY"),"unfunded demo honest setup state");
  r=await byok.req("/api/chat",{method:"POST",body:{agent:"chat",prompt:"hello",provider:"poe",byok:{apiKey:"dummy-byok-secret"}}});ok(r.status===200&&r.json.byok===true&&r.json.quota.unlimited===true,"BYOK demo chat works unlimited");
  ok(seen.some(x=>x.auth==="Bearer dummy-byok-secret"),"BYOK key sent only to provider mock");
  const saved2=fs.existsSync(path.join(tmp,"data-3412.json"))?fs.readFileSync(path.join(tmp,"data-3412.json"),"utf8"):"";ok(!saved2.includes("dummy-byok-secret"),"BYOK key not persisted");
  const user2=new Client(3412);await user2.req("/api/me");await user2.req("/api/auth/register",{method:"POST",body:{email:"b@example.com",password:"correct-horse-456"}});
  r=await user2.req("/api/chat",{method:"POST",body:{agent:"chat",prompt:"hello"}});ok(r.status===503&&/No AI provider/.test(r.json.error),"unconfigured provider honest 503");
  r=await byok.req("/api/connectors");ok(r.status===200&&r.json.providers.length===8,"existing connectors endpoint/provider set");
  console.log(`\n${passed} assertions passed`);
 }finally{children.forEach(c=>c.kill());mock.close();fs.rmSync(tmp,{recursive:true,force:true});}
}
main().catch(err=>{console.error(err);process.exit(1);});
