"use strict";
/* Nexus Coding projects: multi-file editor on the phone (localStorage),
   ZIP import/export, save agent code blocks to files, run/preview via the
   existing sandbox, and GitHub writes with the user's own token
   (request-only, never stored). Pure core is testable in Node. */
// CODING_PURE_START
const NexusCoding = (() => {
  const MAX_FILES = 50, MAX_FILE_CHARS = 100000, MAX_TOTAL_CHARS = 500000;
  const LANG_BY_EXT = { js: "javascript", mjs: "javascript", ts: "typescript", html: "html", htm: "html", css: "css", json: "json", md: "markdown", py: "python", rb: "ruby", go: "go", rs: "rust", java: "java", c: "c", cpp: "cpp", cs: "csharp", php: "php", sh: "bash", yml: "yaml", yaml: "yaml", toml: "toml", sql: "sql", txt: "text", xml: "xml", svg: "xml" };
  const TEXT_EXTS = new Set(Object.keys(LANG_BY_EXT).concat(["gitignore", "env.example", "dockerfile", "license", "readme"]));
  function safePath(p) {
    let s = String(p || "").trim().replace(/\\/g, "/").replace(/^\.\//, "").replace(/^\/+/, "");
    s = s.split("/").filter((seg) => seg && seg !== "." && seg !== "..").join("/");
    if (!s || s.length > 200 || /[\0-\x1f<>:"|?*]/.test(s)) return "";
    return s;
  }
  function langForPath(p) {
    const base = String(p || "").split("/").pop().toLowerCase();
    if (base === "dockerfile") return "dockerfile";
    const ext = base.includes(".") ? base.split(".").pop() : "";
    return LANG_BY_EXT[ext] || "text";
  }
  function looksLikePath(tok) {
    return /^[A-Za-z0-9._\-/]+$/.test(tok) && (tok.includes("/") || /\.[A-Za-z0-9]{1,10}$/.test(tok)) && !tok.startsWith(".") || /^\.gitignore$/.test(tok);
  }
  // Fence info: "js", "js src/app.js", "src/app.js", "path=src/app.js", "title=\"app.js\""
  function parseFenceInfo(info) {
    const raw = String(info || "").trim();
    let path = "", lang = "";
    const attr = raw.match(/(?:path|file|filename|title)\s*=\s*"?([A-Za-z0-9._\-/]+)"?/);
    if (attr) path = safePath(attr[1]);
    const tokens = raw.replace(/(?:path|file|filename|title)\s*=\s*"?[A-Za-z0-9._\-/]+"?/, "").trim().split(/\s+/).filter(Boolean);
    for (const tok of tokens) {
      if (!path && looksLikePath(tok)) path = safePath(tok);
      else if (!lang && /^[A-Za-z0-9+#-]+$/.test(tok)) lang = tok.toLowerCase();
    }
    if (!lang && path) lang = langForPath(path);
    return { lang, path };
  }
  function parseCodeBlocks(text) {
    const out = [];
    const re = /```([^\n`]*)\n([\s\S]*?)(?:```|$)/g;
    let m;
    while ((m = re.exec(String(text || "")))) {
      const { lang, path } = parseFenceInfo(m[1]);
      out.push({ lang, path, code: m[2].replace(/\n$/, "") });
      if (out.length >= MAX_FILES) break;
    }
    return out;
  }
  function packProject(files, cap) {
    const limit = cap || 7600;
    let out = "Here is my project. Reply with complete files in fenced code blocks labelled with their path, e.g. ```js src/app.js\n\n";
    let truncated = false;
    for (const f of files) {
      const block = "```" + langForPath(f.path) + " " + f.path + "\n" + f.content + "\n```\n\n";
      if (out.length + block.length > limit) { truncated = true; break; }
      out += block;
    }
    if (truncated) out += "[Some files omitted: prompt size limit. Ask me to send the rest.]\n";
    return { text: out, truncated };
  }
  // Inline sibling <link href="x.css"> and <script src="x.js"> for preview.
  function inlineHtml(files, entryPath) {
    const byPath = new Map(files.map((f) => [f.path, f.content]));
    const entry = byPath.get(entryPath) || byPath.get("index.html") || "";
    if (!entry) return "";
    const dir = entryPath && entryPath.includes("/") ? entryPath.slice(0, entryPath.lastIndexOf("/") + 1) : "";
    const resolve = (ref) => byPath.get(safePath(dir + ref)) ?? byPath.get(safePath(ref));
    let html = entry.replace(/<link[^>]+href=["']([^"']+\.css)["'][^>]*>/gi, (tag, ref) => {
      const css = resolve(ref);
      return css === undefined ? tag : "<style>\n" + css.replace(/<\/style/gi, "<\\/style") + "\n</style>";
    });
    html = html.replace(/<script[^>]+src=["']([^"']+\.js)["'][^>]*>\s*<\/script>/gi, (tag, ref) => {
      const js = resolve(ref);
      return js === undefined ? tag : "<script>\n" + js.replace(/<\/script/gi, "<\\/script") + "\n</" + "script>";
    });
    return html;
  }
  function importZipEntries(map, decode) {
    const files = []; let skipped = 0, total = 0;
    for (const [name, bytes] of map) {
      const path = safePath(name);
      const base = path.split("/").pop().toLowerCase();
      const ext = base.includes(".") ? base.split(".").pop() : base;
      if (!path || path.endsWith("/") || !TEXT_EXTS.has(ext) || bytes.length > MAX_FILE_CHARS) { skipped++; continue; }
      if (bytes.subarray(0, 1024).includes(0)) { skipped++; continue; }
      const content = decode(bytes);
      if (total + content.length > MAX_TOTAL_CHARS || files.length >= MAX_FILES) { skipped++; continue; }
      total += content.length;
      files.push({ path, content });
    }
    return { files, skipped };
  }
  return { MAX_FILES, MAX_FILE_CHARS, MAX_TOTAL_CHARS, safePath, langForPath, parseFenceInfo, parseCodeBlocks, packProject, inlineHtml, importZipEntries };
})();
if (typeof module !== "undefined" && module.exports) module.exports = NexusCoding;
// CODING_PURE_END

// ---- Browser UI ----
(function () {
  if (typeof document === "undefined") return;
  var $ = function (id) { return document.getElementById(id); };
  var listEl = $("proj-files"); if (!listEl) return;
  var editor = $("proj-editor"), nameEl = $("proj-name"), statusEl = $("proj-status");
  var KEY = "nexus-coding-project-v1";
  var project = load() || { files: [
    { path: "index.html", content: "<h1 style='color:#4da277'>Hello from my project</h1>\n<link rel=\"stylesheet\" href=\"style.css\">\n<script src=\"app.js\"></" + "script>" },
    { path: "style.css", content: "body { font-family: sans-serif; padding: 16px; }" },
    { path: "app.js", content: "console.log('project app.js ran');" },
  ], active: "index.html" };
  function load() { try { var p = JSON.parse(localStorage.getItem(KEY) || "null"); return p && Array.isArray(p.files) && p.files.length ? p : null; } catch (e) { return null; } }
  function save() { try { localStorage.setItem(KEY, JSON.stringify(project)); } catch (e) { status("Storage full — export ZIP to keep this project."); } }
  function status(t) { statusEl.textContent = t; }
  function activeFile() { return project.files.find(function (f) { return f.path === project.active; }) || project.files[0]; }
  function render() {
    listEl.textContent = "";
    project.files.forEach(function (f) {
      var b = document.createElement("button");
      b.type = "button"; b.className = "ghost-btn" + (f.path === project.active ? " proj-active" : "");
      b.textContent = f.path;
      b.addEventListener("click", function () { syncEditor(); project.active = f.path; save(); render(); });
      listEl.appendChild(b);
    });
    var f = activeFile();
    if (f) { project.active = f.path; nameEl.value = f.path; editor.value = f.content; $("proj-lang").textContent = NexusCoding.langForPath(f.path) + " · " + f.content.length + " chars"; }
  }
  function syncEditor() { var f = activeFile(); if (f) f.content = editor.value.slice(0, NexusCoding.MAX_FILE_CHARS); }
  editor.addEventListener("input", function () { syncEditor(); save(); });
  $("proj-new").addEventListener("click", function () {
    if (project.files.length >= NexusCoding.MAX_FILES) return status("Max " + NexusCoding.MAX_FILES + " files.");
    syncEditor();
    var n = 1, path = "file" + n + ".js";
    while (project.files.some(function (f) { return f.path === path; })) path = "file" + (++n) + ".js";
    project.files.push({ path: path, content: "" }); project.active = path; save(); render(); nameEl.focus(); nameEl.select();
  });
  $("proj-rename").addEventListener("click", function () {
    var f = activeFile(); if (!f) return;
    var path = NexusCoding.safePath(nameEl.value);
    if (!path) return status("Invalid file name.");
    if (project.files.some(function (x) { return x !== f && x.path === path; })) return status("That file already exists.");
    syncEditor(); f.path = path; project.active = path; save(); render(); status("Renamed to " + path);
  });
  $("proj-delete").addEventListener("click", function () {
    var f = activeFile(); if (!f) return;
    if (!window.confirm("Delete " + f.path + "?")) return;
    project.files = project.files.filter(function (x) { return x !== f; });
    if (!project.files.length) project.files = [{ path: "index.html", content: "" }];
    project.active = project.files[0].path; save(); render(); status("Deleted.");
  });
  $("proj-export").addEventListener("click", function () {
    syncEditor();
    var enc = new TextEncoder();
    var zip = NexusFiles.zipWrite(project.files.map(function (f) { return { name: f.path, data: enc.encode(f.content) }; }));
    var a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([zip], { type: "application/zip" }));
    a.download = "nexus-project.zip"; a.click();
    setTimeout(function () { URL.revokeObjectURL(a.href); }, 4000);
    status("ZIP downloaded (" + project.files.length + " files, stored/uncompressed).");
  });
  $("proj-import").addEventListener("change", async function (e) {
    var file = e.target.files[0]; e.target.value = ""; if (!file) return;
    try {
      if (file.size > 10 * 1024 * 1024) throw new Error("ZIP too large (max 10 MB).");
      var bytes = new Uint8Array(await file.arrayBuffer());
      var inflateRaw = async function (b) {
        var stream = new Blob([b]).stream().pipeThrough(new DecompressionStream("deflate-raw"));
        return new Uint8Array(await new Response(stream).arrayBuffer());
      };
      var map = await NexusFiles.zipRead(bytes, inflateRaw);
      var dec = new TextDecoder("utf-8", { fatal: false });
      var r = NexusCoding.importZipEntries(map, function (b) { return dec.decode(b); });
      if (!r.files.length) throw new Error("No text files found in that ZIP.");
      if (!window.confirm("Replace current project with " + r.files.length + " imported files?")) return;
      project = { files: r.files, active: (r.files.find(function (f) { return f.path.endsWith("index.html"); }) || r.files[0]).path };
      save(); render();
      status("Imported " + r.files.length + " files" + (r.skipped ? " (" + r.skipped + " skipped: binary/too large)" : "") + ".");
    } catch (err) { status("Import failed: " + err.message); }
  });
  $("proj-send").addEventListener("click", function () {
    syncEditor(); save();
    var packed = NexusCoding.packProject(project.files);
    if (typeof fillComposer === "function") fillComposer("coding", packed.text + "\nMy request: ");
    status(packed.truncated ? "Project packed (some files omitted — prompt limit)." : "Project packed into the Coding composer.");
  });
  $("proj-run").addEventListener("click", function () {
    syncEditor(); save();
    var f = activeFile();
    if (/\.html?$/.test(f.path)) {
      var html = NexusCoding.inlineHtml(project.files, f.path);
      if (window.NexusOpenInCode) window.NexusOpenInCode(html, "html");
      status("Previewing " + f.path + " with sibling CSS/JS inlined, in the sandbox.");
    } else if (/\.m?js$/.test(f.path)) {
      if (window.NexusOpenInCode) window.NexusOpenInCode(f.content, "js");
      status("Loaded " + f.path + " into the Code tool — tap Run there.");
    } else status("Only .html preview and .js run are supported; other languages need their own runtime.");
  });
  // Save agent code blocks into the project (called from result rendering).
  window.NexusSaveToProject = function (path, code) {
    var p = NexusCoding.safePath(path); if (!p) return false;
    syncEditor();
    var existing = project.files.find(function (f) { return f.path === p; });
    if (existing) existing.content = String(code).slice(0, NexusCoding.MAX_FILE_CHARS);
    else {
      if (project.files.length >= NexusCoding.MAX_FILES) { status("Project full (" + NexusCoding.MAX_FILES + " files)."); return false; }
      project.files.push({ path: p, content: String(code).slice(0, NexusCoding.MAX_FILE_CHARS) });
    }
    project.active = p; save(); render();
    status("Saved " + p + " to project.");
    var fold = $("proj-tool").closest("details"); if (fold) fold.open = true;
    $("proj-tool").scrollIntoView({ behavior: "smooth", block: "start" });
    return true;
  };
  window.NexusSaveAllToProject = function (blocks) {
    var saved = 0;
    blocks.forEach(function (b) { if (b.path && window.NexusSaveToProject(b.path, b.code)) saved++; });
    status("Saved " + saved + " files to project.");
  };

  // ---- GitHub writes with the user's own token ----
  var ghStatus = $("gh-status");
  function ghSay(t) { ghStatus.textContent = t; }
  $("gh-use-file").addEventListener("click", function () {
    var f = activeFile(); if (!f) return;
    syncEditor();
    $("gh-path").value = f.path;
    ghSay("Will write project file " + f.path + " (" + f.content.length + " chars).");
  });
  $("gh-write").addEventListener("click", async function () {
    var owner = $("gh-owner").value.trim(), repo = $("gh-repo").value.trim();
    var branch = $("gh-branch").value.trim(), path = NexusCoding.safePath($("gh-path").value);
    var token = $("gh-token").value.trim(), message = $("gh-message").value.trim();
    var f = activeFile(); syncEditor();
    if (!owner || !repo || !path) return ghSay("Fill owner, repo and file path.");
    if (!token) return ghSay("Paste your GitHub token (used once, never stored).");
    if (!f) return ghSay("No project file selected.");
    var summary = "Write " + f.path + " (" + f.content.length + " chars) to " + owner + "/" + repo +
      (branch ? " on branch " + branch : " on the default branch") + " as " + path + "?\n" +
      "This creates or updates that file with your token.";
    if (!window.confirm(summary)) return ghSay("Cancelled — nothing sent.");
    ghSay("Sending…");
    try {
      var res = await apiFetch("/api/github-write", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "put-file", confirmed: true, owner: owner, repo: repo, branch: branch, path: path, content: f.content, message: message || ("Update " + path + " via Nexus AI"), token: token }),
      });
      var data = await res.json().catch(function () { return {}; });
      if (!res.ok) throw new Error(data.error || ("HTTP " + res.status));
      ghSay((data.created ? "Created " : "Updated ") + path + " in " + owner + "/" + repo + (data.url ? " — " + data.url : ""));
    } catch (err) { ghSay("GitHub write failed: " + err.message); }
    finally { if ($("gh-clear").checked) $("gh-token").value = ""; }
  });
  $("gh-issue").addEventListener("click", async function () {
    var owner = $("gh-owner").value.trim(), repo = $("gh-repo").value.trim();
    var token = $("gh-token").value.trim(), title = $("gh-issue-title").value.trim();
    if (!owner || !repo || !title) return ghSay("Fill owner, repo and issue title.");
    if (!token) return ghSay("Paste your GitHub token (used once, never stored).");
    if (!window.confirm("Open issue \"" + title + "\" in " + owner + "/" + repo + " with your token?")) return ghSay("Cancelled — nothing sent.");
    ghSay("Sending…");
    try {
      var res = await apiFetch("/api/github-write", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "create-issue", confirmed: true, owner: owner, repo: repo, title: title, body: $("gh-issue-body").value, token: token }),
      });
      var data = await res.json().catch(function () { return {}; });
      if (!res.ok) throw new Error(data.error || ("HTTP " + res.status));
      ghSay("Issue #" + data.number + " opened" + (data.url ? " — " + data.url : ""));
    } catch (err) { ghSay("GitHub issue failed: " + err.message); }
    finally { if ($("gh-clear").checked) $("gh-token").value = ""; }
  });
  render();
})();
