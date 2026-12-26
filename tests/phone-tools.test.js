// Phone tools: static presence + pure logic units (no network, no upload).
const fs = require("fs"), path = require("path"), vm = require("vm");
let n = 0; const ok = (c,m)=>{ n++; if(!c) throw new Error(m); console.log("ok",n,"-",m); };
const root = path.join(__dirname,"..");
const html = fs.readFileSync(path.join(root,"public/index.html"),"utf8");
const js = fs.readFileSync(path.join(root,"public/app.js"),"utf8");
for (const id of ["phone-text","phone-data","phone-image","phone-file","phone-status","phone-count"])
  ok(html.includes('id="'+id+'"'), "phone tool id "+id);
ok(html.includes("Phone tools") && html.includes("nothing is uploaded"), "phone tools heading + privacy note");
const block = js.slice(js.indexOf("\n", js.indexOf("PHONE_TOOLS_PURE_START"))+1, js.indexOf("// PHONE_TOOLS_PURE_END"));
ok(!/https?:\/\//.test(block), "pure phone logic has no external URLs");
const ctx = { btoa:(s)=>Buffer.from(s,"binary").toString("base64"), atob:(s)=>Buffer.from(s,"base64").toString("binary"),
  unescape, escape, console };
vm.createContext(ctx); vm.runInContext(block + "\nthis.T=SahbiPhoneTools;", ctx);
const T = ctx.T;
ok(T.dedupeLines("a\nb\na")==="a\nb", "dedupe lines");
ok(T.sortLines("b\na")==="a\nb", "sort lines");
ok(T.titleCase("hello world")==="Hello World", "title case");
ok(T.count("one two").words===2, "word count");
ok(JSON.parse(T.csvToJson("a,b\n1,2"))[0].b==="2", "csv to json");
ok(T.jsonToCsv('[{"a":1,"b":"x,y"}]')==='a,b\n1,"x,y"', "json to csv quoting");
ok(T.b64Decode(T.b64Encode("سلام"))==="سلام", "base64 unicode roundtrip");
ok(T.fmtSize(2048)==="2.0 KB", "size format");
ok(js.includes("crypto.subtle.digest") && js.includes("createImageBitmap"), "hash + image client-side");
ok(!/phone[^\n]*fetch\(/.test(js), "no upload fetch in phone tools");
console.log(n+" assertions passed");
