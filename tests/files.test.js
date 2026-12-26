"use strict";
const assert = require("node:assert");
const zlib = require("node:zlib");
const F = require("../public/files.js");
let passed = 0;
function ok(name, cond) { assert.ok(cond, name); passed++; console.log(`ok ${passed} - ${name}`); }
const inflate = { raw: async (b) => zlib.inflateRawSync(b), zlib: async (b) => zlib.inflateSync(b) };
(async () => {
  // DOCX round-trip (generated fixture, stored zip)
  const docx = F.makeDocx("Hello Sahbi\nSecond line — café");
  ok("docx is a zip", docx[0] === 0x50 && docx[1] === 0x4b);
  const dt = await F.extractText("a.docx", docx, inflate);
  ok("docx extraction", dt.text.includes("Hello Sahbi") && dt.text.includes("Second line"));
  // DOCX with deflated entries (like real Word): rebuild via zlib deflate in zip manually
  const xlsx = F.makeXlsx("| Name | Score |\n|---|---|\n| Ali | 9 |\n| Sara | 10 |");
  ok("xlsx is a zip", xlsx[0] === 0x50 && xlsx[1] === 0x4b);
  const xt = await F.extractText("a.xlsx", xlsx, inflate);
  ok("xlsx extraction from markdown table", xt.text.includes("Ali\t9") && xt.text.includes("Sara\t10"));
  const xt2 = await F.extractText("b.xlsx", F.makeXlsx("one,two\n3,4"), inflate);
  ok("xlsx extraction csv lines", xt2.text.includes("one\ttwo"));
  // sharedStrings xlsx fixture
  const ssXlsx = F.zipWrite([
    { name: "xl/sharedStrings.xml", data: Buffer.from('<sst><si><t>Shared</t></si><si><t>Value</t></si></sst>') },
    { name: "xl/worksheets/sheet1.xml", data: Buffer.from('<worksheet><sheetData><row><c t="s"><v>0</v></c><c t="s"><v>1</v></c></row></sheetData></worksheet>') },
  ]);
  const st = await F.extractText("c.xlsx", ssXlsx, inflate);
  ok("xlsx sharedStrings", st.text.includes("Shared\tValue"));
  // PDF generation + extraction round-trip
  const pdf = F.makePdf("Hello PDF world\nSecond page line");
  ok("pdf header", Buffer.from(pdf).toString("latin1").startsWith("%PDF-1.4"));
  ok("pdf xref/eof", Buffer.from(pdf).toString("latin1").includes("%%EOF"));
  const pt = await F.extractText("a.pdf", pdf, inflate);
  ok("pdf text extraction", pt.text.includes("Hello PDF world"));
  // FlateDecode PDF fixture
  const content = "BT (Compressed hello) Tj ET";
  const comp = zlib.deflateSync(Buffer.from(content));
  const pdf2 = Buffer.concat([Buffer.from("%PDF-1.4\n1 0 obj<</Length " + comp.length + "/Filter/FlateDecode>>stream\n"), comp, Buffer.from("\nendstream endobj\n%%EOF")]);
  const pt2 = await F.extractText("b.pdf", new Uint8Array(pdf2), inflate);
  ok("pdf flate extraction", pt2.text.includes("Compressed hello"));
  // plain text + errors
  ok("txt extraction", (await F.extractText("a.txt", Buffer.from("hi"), inflate)).text === "hi");
  await assert.rejects(() => F.extractText("a.exe", Buffer.from("x"), inflate), /Unsupported/); passed++; console.log(`ok ${passed} - unsupported type error`);
  await assert.rejects(() => F.extractText("a.pdf", Buffer.from("%PDF-1.4 no streams"), inflate), /No extractable text/); passed++; console.log(`ok ${passed} - scanned pdf honest error`);
  console.log(`\n${passed} assertions passed`);
})().catch((e) => { console.error(e); process.exit(1); });
