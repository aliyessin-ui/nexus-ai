"use strict";
/* Sahbi Files: client-side document reading + export, zero dependencies.
   Files are processed on the phone; nothing is uploaded except the image
   the user explicitly sends for AI transcription (OCR) with their own key.
   Pure core is testable in Node (inflate injected); UI runs in browser. */
// FILES_PURE_START
const SahbiFiles = (() => {
  const MAX_FILE_BYTES = 10 * 1024 * 1024;
  const MAX_TEXT_CHARS = 200000;
  const crcTable = (() => { const t = new Int32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c; } return t; })();
  function crc32(bytes) { let c = 0xffffffff; for (let i = 0; i < bytes.length; i++) c = crcTable[(c ^ bytes[i]) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; }
  const enc = new TextEncoder(), dec = new TextDecoder("utf-8", { fatal: false });
  function zipWrite(entries) {
    const chunks = [], central = []; let offset = 0;
    for (const { name, data } of entries) {
      const nameBytes = enc.encode(name), crc = crc32(data);
      const local = new DataView(new ArrayBuffer(30));
      local.setUint32(0, 0x04034b50, true); local.setUint16(4, 20, true); local.setUint16(6, 0x0800, true);
      local.setUint32(14, crc, true); local.setUint32(18, data.length, true); local.setUint32(22, data.length, true);
      local.setUint16(26, nameBytes.length, true);
      chunks.push(new Uint8Array(local.buffer), nameBytes, data);
      const cen = new DataView(new ArrayBuffer(46));
      cen.setUint32(0, 0x02014b50, true); cen.setUint16(4, 20, true); cen.setUint16(6, 20, true); cen.setUint16(8, 0x0800, true);
      cen.setUint32(16, crc, true); cen.setUint32(20, data.length, true); cen.setUint32(24, data.length, true);
      cen.setUint16(28, nameBytes.length, true); cen.setUint32(42, offset, true);
      central.push(new Uint8Array(cen.buffer), nameBytes);
      offset += 30 + nameBytes.length + data.length;
    }
    const cenSize = central.reduce((a, c) => a + c.length, 0);
    const end = new DataView(new ArrayBuffer(22));
    end.setUint32(0, 0x06054b50, true); end.setUint16(8, entries.length, true); end.setUint16(10, entries.length, true);
    end.setUint32(12, cenSize, true); end.setUint32(16, offset, true);
    const all = [...chunks, ...central, new Uint8Array(end.buffer)];
    const out = new Uint8Array(all.reduce((a, c) => a + c.length, 0)); let p = 0;
    for (const c of all) { out.set(c, p); p += c.length; }
    return out;
  }
  async function zipRead(bytes, inflateRaw) {
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    let eocd = -1;
    for (let i = bytes.length - 22; i >= 0 && i >= bytes.length - 22 - 65536; i--) if (view.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
    if (eocd < 0) throw new Error("Not a valid ZIP-based file (DOCX/XLSX).");
    const count = view.getUint16(eocd + 10, true); let p = view.getUint32(eocd + 16, true);
    const files = new Map();
    for (let n = 0; n < count; n++) {
      if (view.getUint32(p, true) !== 0x02014b50) break;
      const method = view.getUint16(p + 10, true), compSize = view.getUint32(p + 20, true);
      const nameLen = view.getUint16(p + 28, true), extraLen = view.getUint16(p + 30, true), commentLen = view.getUint16(p + 32, true);
      const localOff = view.getUint32(p + 42, true);
      const name = dec.decode(bytes.subarray(p + 46, p + 46 + nameLen));
      const lNameLen = view.getUint16(localOff + 26, true), lExtraLen = view.getUint16(localOff + 28, true);
      const dataStart = localOff + 30 + lNameLen + lExtraLen;
      const comp = bytes.subarray(dataStart, dataStart + compSize);
      if (compSize <= 20 * 1024 * 1024) {
        if (method === 0) files.set(name, comp.slice());
        else if (method === 8) files.set(name, await inflateRaw(comp));
      }
      p += 46 + nameLen + extraLen + commentLen;
    }
    return files;
  }
  const xmlUnescape = (s) => s.replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&#x([0-9a-fA-F]+);/g, (_, h) => String.fromCodePoint(parseInt(h, 16))).replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(+d)).replace(/&amp;/g, "&");
  const xmlEscape = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  function capText(text) {
    const t = String(text).replace(/\r\n/g, "\n").trim();
    return t.length > MAX_TEXT_CHARS ? { text: t.slice(0, MAX_TEXT_CHARS), truncated: true } : { text: t, truncated: false };
  }
  async function docxToText(bytes, inflateRaw) {
    const files = await zipRead(bytes, inflateRaw);
    const doc = files.get("word/document.xml");
    if (!doc) throw new Error("No word/document.xml inside — not a DOCX file.");
    let xml = dec.decode(doc);
    xml = xml.replace(/<w:tab[^>]*\/>/g, "\t").replace(/<w:br[^>]*\/>/g, "\n").replace(/<\/w:p>/g, "\n").replace(/<\/w:tr>/g, "\n").replace(/<\/w:tc>/g, "\t");
    const parts = [];
    for (const m of xml.matchAll(/<w:t[^>]*>([^<]*)<\/w:t>|(\n|\t)/g)) parts.push(m[1] !== undefined ? xmlUnescape(m[1]) : m[2]);
    return capText(parts.join("").replace(/[ \t]+\n/g, "\n").replace(/\n{3,}/g, "\n\n"));
  }
  async function xlsxToText(bytes, inflateRaw) {
    const files = await zipRead(bytes, inflateRaw);
    const shared = [];
    const ss = files.get("xl/sharedStrings.xml");
    if (ss) for (const si of dec.decode(ss).matchAll(/<si>([\s\S]*?)<\/si>/g)) {
      let s = ""; for (const t of si[1].matchAll(/<t[^>]*>([^<]*)<\/t>/g)) s += xmlUnescape(t[1]); shared.push(s);
    }
    const sheetNames = [...files.keys()].filter((k) => /^xl\/worksheets\/sheet\d+\.xml$/.test(k)).sort().slice(0, 5);
    if (!sheetNames.length) throw new Error("No worksheets inside — not an XLSX file.");
    const out = [];
    for (const name of sheetNames) {
      const xml = dec.decode(files.get(name)); const rows = [];
      for (const row of xml.matchAll(/<row[^>]*>([\s\S]*?)<\/row>/g)) {
        const cells = [];
        for (const c of row[1].matchAll(/<c[^>]*?(?:\st="([^"]*)")?[^>]*>([\s\S]*?)<\/c>|<c[^>]*\/>/g)) {
          const type = c[1], inner = c[2] || "";
          const v = (inner.match(/<v>([^<]*)<\/v>/) || [])[1];
          const is = (inner.match(/<is>[\s\S]*?<t[^>]*>([^<]*)<\/t>/) || [])[1];
          cells.push(type === "s" && v !== undefined ? (shared[+v] ?? "") : is !== undefined ? xmlUnescape(is) : v !== undefined ? xmlUnescape(v) : "");
        }
        if (cells.some((x) => x !== "")) rows.push(cells.join("\t"));
        if (rows.length >= 1000) break;
      }
      out.push(rows.join("\n"));
    }
    return capText(out.join("\n\n"));
  }
  async function pdfToText(bytes, inflateZlib) {
    const raw = dec.decode(bytes.subarray(0, 8));
    if (!raw.startsWith("%PDF")) throw new Error("Not a PDF file.");
    const texts = [];
    const marker = enc.encode("stream"), endMarker = enc.encode("endstream");
    const find = (needle, from) => { outer: for (let i = from; i + needle.length <= bytes.length; i++) { for (let j = 0; j < needle.length; j++) if (bytes[i + j] !== needle[j]) continue outer; return i; } return -1; };
    let pos = 0;
    while (true) {
      const sIdx = find(marker, pos); if (sIdx < 0) break;
      if (dec.decode(bytes.subarray(Math.max(0, sIdx - 3), sIdx)) === "end") { pos = sIdx + 6; continue; }
      let dataStart = sIdx + 6;
      if (bytes[dataStart] === 13) dataStart++;
      if (bytes[dataStart] === 10) dataStart++;
      const eIdx = find(endMarker, dataStart); if (eIdx < 0) break;
      let dataEnd = eIdx;
      if (bytes[dataEnd - 1] === 10) dataEnd--;
      if (bytes[dataEnd - 1] === 13) dataEnd--;
      const slice = bytes.subarray(dataStart, dataEnd);
      let data;
      try { data = await inflateZlib(slice); } catch { data = slice; }
      const content = dec.decode(data);
      pos = eIdx + 9;
      if (!content.includes("Tj") && !content.includes("TJ")) continue;
      for (const t of content.matchAll(/\((?:\\.|[^\\()])*\)\s*Tj|\[(?:[^\]])*\]\s*TJ|<([0-9A-Fa-f\s]+)>\s*Tj/g)) {
        if (t[1]) { const hex = t[1].replace(/\s/g, ""); let str = ""; for (let i = 0; i + 3 < hex.length; i += 4) { const code = parseInt(hex.slice(i, i + 4), 16); if (code >= 32) str += String.fromCharCode(code); } texts.push(str); continue; }
        let str = "";
        for (const lit of t[0].matchAll(/\((?:\\.|[^\\()])*\)/g)) str += lit[0].slice(1, -1).replace(/\\([()\\])/g, "$1").replace(/\\n/g, "\n").replace(/\\r/g, "").replace(/\\(\d{1,3})/g, (_, o) => String.fromCharCode(parseInt(o, 8)));
        texts.push(str);
      }
      texts.push("\n");
    }
    const joined = texts.join(" ").replace(/[ \t]+/g, " ").replace(/ ?\n ?/g, "\n").trim();
    if (!joined) throw new Error("No extractable text in this PDF (it may be scanned images). PDF text extraction is limited — try OCR on a photo/screenshot of the page instead.");
    return capText(joined);
  }
  async function extractText(name, bytes, inflate) {
    if (bytes.length > MAX_FILE_BYTES) throw new Error("File too large (max 10 MB).");
    const ext = (name.split(".").pop() || "").toLowerCase();
    if (["txt", "md", "csv", "json", "log"].includes(ext)) return { ...capText(dec.decode(bytes)), kind: ext };
    if (ext === "docx") return { ...(await docxToText(bytes, inflate.raw)), kind: ext };
    if (ext === "xlsx") return { ...(await xlsxToText(bytes, inflate.raw)), kind: ext };
    if (ext === "pdf") return { ...(await pdfToText(bytes, inflate.zlib)), kind: ext };
    throw new Error("Unsupported file type. Supported: TXT, MD, CSV, JSON, DOCX, XLSX, PDF, or an image for AI transcription (OCR).");
  }
  function makeDocx(text) {
    const paras = String(text).split(/\n/).map((line) => `<w:p><w:r><w:t xml:space="preserve">${xmlEscape(line)}</w:t></w:r></w:p>`).join("");
    return zipWrite([
      { name: "[Content_Types].xml", data: enc.encode('<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>') },
      { name: "_rels/.rels", data: enc.encode('<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>') },
      { name: "word/document.xml", data: enc.encode(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>${paras}</w:body></w:document>`) },
    ]);
  }
  function textToRows(text) {
    const lines = String(text).split(/\n/).filter((l) => l.trim() !== "");
    const table = lines.filter((l) => l.includes("|"));
    if (table.length >= 2) {
      const rows = table.filter((l) => !/^\|?[\s:|-]+\|?$/.test(l)).map((l) => l.replace(/^\||\|$/g, "").split("|").map((c) => c.trim()));
      if (rows.length) return rows;
    }
    return lines.map((l) => l.includes("\t") ? l.split("\t") : l.includes(",") ? l.split(",").map((c) => c.trim()) : [l]);
  }
  function makeXlsx(text) {
    const rows = textToRows(text).slice(0, 1000);
    const colName = (i) => { let s = ""; i++; while (i > 0) { const m = (i - 1) % 26; s = String.fromCharCode(65 + m) + s; i = Math.floor((i - 1) / 26); } return s; };
    const sheetRows = rows.map((row, r) => `<row r="${r + 1}">${row.map((cell, c) => {
      const num = /^-?\d+(\.\d+)?$/.test(String(cell).trim());
      return num ? `<c r="${colName(c)}${r + 1}"><v>${cell}</v></c>` : `<c r="${colName(c)}${r + 1}" t="inlineStr"><is><t xml:space="preserve">${xmlEscape(cell)}</t></is></c>`;
    }).join("")}</row>`).join("");
    return zipWrite([
      { name: "[Content_Types].xml", data: enc.encode('<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/></Types>') },
      { name: "_rels/.rels", data: enc.encode('<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>') },
      { name: "xl/workbook.xml", data: enc.encode('<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="Sahbi" sheetId="1" r:id="rId1"/></sheets></workbook>') },
      { name: "xl/_rels/workbook.xml.rels", data: enc.encode('<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/></Relationships>') },
      { name: "xl/worksheets/sheet1.xml", data: enc.encode(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>${sheetRows}</sheetData></worksheet>`) },
    ]);
  }
  function makePdf(text) {
    const lines = [];
    for (const rawLine of String(text).split(/\n/)) {
      let line = rawLine.replace(/[^\x20-\x7E\xA0-\xFF]/g, "?");
      while (line.length > 95) { let cut = line.lastIndexOf(" ", 95); if (cut < 40) cut = 95; lines.push(line.slice(0, cut)); line = line.slice(cut).trimStart(); }
      lines.push(line);
    }
    const perPage = 45, pages = [];
    for (let i = 0; i < lines.length; i += perPage) pages.push(lines.slice(i, i + perPage));
    if (!pages.length) pages.push([""]);
    const objects = [];
    const pageIds = pages.map((_, i) => 4 + i * 2);
    objects[1] = "<< /Type /Catalog /Pages 2 0 R >>";
    objects[2] = `<< /Type /Pages /Kids [${pageIds.map((id) => id + " 0 R").join(" ")}] /Count ${pages.length} >>`;
    objects[3] = "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>";
    pages.forEach((pageLines, i) => {
      const content = "BT /F1 11 Tf 50 790 Td 15 TL " + pageLines.map((l) => `(${l.replace(/\\/g, "\\\\").replace(/\(/g, "\\(").replace(/\)/g, "\\)")}) Tj T*`).join(" ") + " ET";
      objects[pageIds[i]] = `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Contents ${pageIds[i] + 1} 0 R /Resources << /Font << /F1 3 0 R >> >> >>`;
      objects[pageIds[i] + 1] = `<< /Length ${content.length} >>\nstream\n${content}\nendstream`;
    });
    let pdf = "%PDF-1.4\n"; const offsets = [0];
    for (let id = 1; id < objects.length; id++) { offsets[id] = pdf.length; pdf += `${id} 0 obj\n${objects[id]}\nendobj\n`; }
    const xref = pdf.length;
    pdf += `xref\n0 ${objects.length}\n0000000000 65535 f \n`;
    for (let id = 1; id < objects.length; id++) pdf += String(offsets[id]).padStart(10, "0") + " 00000 n \n";
    pdf += `trailer\n<< /Size ${objects.length} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`;
    return enc.encode(pdf);
  }
  return { MAX_FILE_BYTES, MAX_TEXT_CHARS, crc32, zipWrite, zipRead, docxToText, xlsxToText, pdfToText, extractText, makeDocx, makeXlsx, makePdf, textToRows };
})();
if (typeof module !== "undefined" && module.exports) module.exports = SahbiFiles;
// FILES_PURE_END

// ---- Browser UI ----
(function () {
  if (typeof document === "undefined") return;
  var $ = function (id) { return document.getElementById(id); };
  var input = $("sahbi-file"); if (!input) return;
  var out = $("sahbi-file-output"), status = $("sahbi-file-status");
  var extracted = "", extractedName = "sahbi-file";
  function say(m) { if (status) status.textContent = m; }
  function download(blob, name) { var a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = name; a.click(); setTimeout(function () { URL.revokeObjectURL(a.href); }, 4000); }
  async function inflateWith(format, bytes) {
    var stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream(format));
    return new Uint8Array(await new Response(stream).arrayBuffer());
  }
  var inflate = { raw: function (b) { return inflateWith("deflate-raw", b); }, zlib: function (b) { return inflateWith("deflate", b); } };
  function showText(text, note) {
    extracted = text;
    out.textContent = "";
    var meta = document.createElement("p");
    meta.textContent = text.length + " chars · " + text.split("\n").length + " lines" + (note ? " · " + note : "");
    var pre = document.createElement("pre"); pre.dir = "auto";
    pre.textContent = text.slice(0, 4000) + (text.length > 4000 ? "\n…[preview truncated]" : "");
    out.append(meta, pre);
  }
  input.addEventListener("change", async function () {
    var f = input.files[0]; if (!f) return;
    extractedName = f.name.replace(/\.[^.]+$/, "") || "sahbi-file";
    try {
      if (f.size > SahbiFiles.MAX_FILE_BYTES) throw new Error("File too large (max 10 MB). الملف كبير بزاف.");
      if (f.type.startsWith("image/")) { say("Image ready — press AI transcription (OCR). الصورة واجدة، اضغط نسخ بالذكاء الاصطناعي."); showText("", f.name + " · image"); return; }
      var bytes = new Uint8Array(await f.arrayBuffer());
      var r = await SahbiFiles.extractText(f.name, bytes, inflate);
      showText(r.text, r.kind.toUpperCase() + (r.truncated ? " · truncated at 200k chars" : ""));
      say("Extracted on your phone — nothing uploaded. تم الاستخراج في هاتفك.");
    } catch (e) { say("Error: " + e.message); }
  });
  $("sahbi-file-use").addEventListener("click", function () {
    if (!extracted) { say("Extract a file first."); return; }
    var prompt = $("prompt"); if (!prompt) return;
    var block = "\n\n--- File: " + extractedName + " ---\n" + extracted.slice(0, 6000);
    prompt.value = (prompt.value + block).slice(0, 8000);
    prompt.scrollIntoView({ behavior: "smooth", block: "center" }); prompt.focus();
    say("Added to prompt (first 6000 chars). تزاد في الطلب.");
  });
  $("sahbi-file-copy").addEventListener("click", async function () {
    if (!extracted) { say("Extract a file first."); return; }
    await navigator.clipboard.writeText(extracted); say("Copied ✓");
  });
  $("sahbi-file-ocr").addEventListener("click", async function () {
    var f = input.files[0];
    if (!f || !f.type.startsWith("image/")) { say("Choose an image first for AI transcription."); return; }
    say("Transcribing with your AI provider… يستعمل مفتاحك وحصتك.");
    try {
      var bmp = await createImageBitmap(f);
      var scale = Math.min(1, 1280 / Math.max(bmp.width, bmp.height));
      var canvas = document.createElement("canvas");
      canvas.width = Math.round(bmp.width * scale); canvas.height = Math.round(bmp.height * scale);
      canvas.getContext("2d").drawImage(bmp, 0, 0, canvas.width, canvas.height);
      var dataUrl = canvas.toDataURL("image/jpeg", 0.85);
      var res = await apiFetch("/api/ocr", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ provider: $("provider") ? $("provider").value : "", byok: ($("byok-key") && $("byok-key").value.trim()) ? { apiKey: $("byok-key").value.trim(), baseUrl: ($("provider") && $("provider").value === "openclaw" && $("openclaw-base-url")) ? $("openclaw-base-url").value.trim() : undefined } : undefined, model: $("model") ? $("model").value : "", imageDataUrl: dataUrl }),
      });
      var data = await res.json().catch(function () { return {}; });
      if (!res.ok) throw new Error(data.error || ("OCR failed (HTTP " + res.status + ")"));
      showText(data.text || "", "AI transcription · " + (data.model || ""));
      say("Transcribed ✓ Check the text — AI can make mistakes.");
    } catch (e) { say("Error: " + e.message); }
  });
  // Export buttons (result panel + phone text tool share data-export)
  document.querySelectorAll("[data-sahbi-export]").forEach(function (btn) {
    btn.addEventListener("click", function () {
      var format = btn.getAttribute("data-sahbi-export");
      var source = btn.getAttribute("data-sahbi-export-source");
      var text = source === "result" ? ($("result-body") ? $("result-body").innerText : "") : ($("phone-text") ? $("phone-text").value : extracted);
      if (!text || !text.trim()) { say("Nothing to export yet."); return; }
      var name = "sahbi-result";
      if (format === "md" || format === "txt") download(new Blob([text], { type: "text/plain;charset=utf-8" }), name + "." + format);
      else if (format === "docx") download(new Blob([SahbiFiles.makeDocx(text)], { type: "application/vnd.openxmlformats-officedocument.wordprocessingml.document" }), name + ".docx");
      else if (format === "xlsx") download(new Blob([SahbiFiles.makeXlsx(text)], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }), name + ".xlsx");
      else if (format === "pdf") download(new Blob([SahbiFiles.makePdf(text)], { type: "application/pdf" }), name + ".pdf");
      say("Downloaded ." + format + (format === "pdf" ? " — PDF is Latin-text best; use DOCX for Arabic." : ""));
    });
  });
})();
