"use strict";
/* MCP (Model Context Protocol) client helpers: Streamable HTTP transport
   only (JSON-RPC 2.0 over POST; JSON or SSE-framed responses). No stdio /
   local-process servers. Calls are user-driven only — Nexus never lets an
   agent call MCP tools autonomously. Pure helpers here; the server proxy
   (POST /api/mcp in server.js) owns auth, SSRF checks and the fetch. */

const MCP_PROTOCOL_VERSION = "2025-03-26";
const MCP_TIMEOUT_MS = 15_000;
const MCP_MAX_RESPONSE_BYTES = 1024 * 1024;
const MCP_MAX_TOOLS = 100;
const MCP_MAX_RESULT_TEXT_CHARS = 20_000;
const MCP_MAX_SCHEMA_CHARS = 8_000;

function httpError(status, message) {
  return Object.assign(new Error(message), { status });
}

// Remove every occurrence of the user's bearer token from anything the
// upstream server sends back, so a server that echoes it cannot leak it
// into the browser response (or anywhere else).
function scrubToken(value, token) {
  if (!token) return value;
  if (typeof value === "string") return value.split(token).join("[redacted]");
  if (Array.isArray(value)) return value.map((v) => scrubToken(v, token));
  if (value && typeof value === "object") {
    const out = {};
    for (const [k, v] of Object.entries(value)) out[k] = scrubToken(v, token);
    return out;
  }
  return value;
}

// Parse a Streamable HTTP response body: plain JSON, a JSON-RPC batch
// array, or SSE framing (event:/data: lines; notifications and other
// messages may precede the response). Returns the JSON-RPC message whose
// id matches expectedId. Throws httpError(502) on anything unusable.
function parseMcpResponse(text, contentType, expectedId) {
  const body = String(text || "").trim();
  if (!body) throw httpError(502, "The MCP server returned an empty response.");
  const messages = [];
  const isSse = /text\/event-stream/i.test(String(contentType || "")) ||
    /^(event|data|id|retry):/m.test(body);
  if (isSse) {
    let dataLines = [];
    const flush = () => {
      if (!dataLines.length) return;
      const raw = dataLines.join("\n").trim();
      dataLines = [];
      if (!raw || raw === "[DONE]") return;
      try { messages.push(JSON.parse(raw)); } catch { /* ignore non-JSON events */ }
    };
    for (const line of body.split(/\r?\n/)) {
      if (line === "") { flush(); continue; }
      if (line.startsWith("data:")) dataLines.push(line.slice(5).replace(/^ /, ""));
      // event:/id:/retry:/comment lines carry no payload we need.
    }
    flush();
  } else {
    let parsed;
    try { parsed = JSON.parse(body); }
    catch { throw httpError(502, "The MCP server returned a response that was not valid JSON or SSE."); }
    if (Array.isArray(parsed)) messages.push(...parsed);
    else messages.push(parsed);
  }
  const match = messages.find((m) => m && typeof m === "object" && m.id === expectedId &&
    (Object.prototype.hasOwnProperty.call(m, "result") || Object.prototype.hasOwnProperty.call(m, "error")));
  if (!match) {
    throw httpError(502, "The MCP server response did not contain a reply to this request (id mismatch).");
  }
  return match;
}

function rpcResult(message, token) {
  if (message.error) {
    const raw = message.error && typeof message.error.message === "string"
      ? message.error.message : "unknown error";
    const clean = String(scrubToken(raw, token)).replace(/\s+/g, " ").slice(0, 300);
    throw httpError(502, `MCP server error: ${clean}`);
  }
  return scrubToken(message.result, token);
}

// Cap + shape the tools/list result for the browser.
function sanitizeTools(result) {
  const list = result && Array.isArray(result.tools) ? result.tools : null;
  if (!list) throw httpError(502, "The MCP server did not return a tools list.");
  const tools = list.slice(0, MCP_MAX_TOOLS)
    .filter((t) => t && typeof t.name === "string" && t.name)
    .map((t) => {
      let schema = t.inputSchema && typeof t.inputSchema === "object" && !Array.isArray(t.inputSchema)
        ? t.inputSchema : { type: "object", properties: {} };
      let schemaTruncated = false;
      if (JSON.stringify(schema).length > MCP_MAX_SCHEMA_CHARS) {
        schema = { type: "object", properties: {} };
        schemaTruncated = true;
      }
      return {
        name: t.name.slice(0, 128),
        title: typeof t.title === "string" ? t.title.slice(0, 200) : "",
        description: typeof t.description === "string" ? t.description.slice(0, 1000) : "",
        inputSchema: schema,
        schemaTruncated,
      };
    });
  const nextCursor = result && typeof result.nextCursor === "string" && result.nextCursor.length <= 512
    ? result.nextCursor : null;
  return { tools, nextCursor, truncated: list.length > MCP_MAX_TOOLS };
}

// Extract displayable text from a tools/call result; non-text content
// (image/audio/resource) is summarised by type, never inlined as base64.
function sanitizeCallResult(result) {
  const content = result && Array.isArray(result.content) ? result.content : [];
  const parts = [];
  const contentTypes = [];
  for (const item of content.slice(0, 50)) {
    if (!item || typeof item !== "object") continue;
    const type = typeof item.type === "string" ? item.type.slice(0, 40) : "unknown";
    contentTypes.push(type);
    if (type === "text" && typeof item.text === "string") parts.push(item.text);
    else if (type === "resource" && item.resource && typeof item.resource.text === "string") {
      parts.push(item.resource.text);
    } else if (type !== "text") {
      parts.push(`[${type} content omitted]`);
    }
  }
  let text = parts.join("\n");
  let truncated = false;
  if (text.length > MCP_MAX_RESULT_TEXT_CHARS) {
    text = text.slice(0, MCP_MAX_RESULT_TEXT_CHARS);
    truncated = true;
  }
  let structuredContent = null;
  if (result && result.structuredContent !== undefined) {
    const raw = JSON.stringify(result.structuredContent);
    structuredContent = raw && raw.length <= MCP_MAX_RESULT_TEXT_CHARS
      ? result.structuredContent : null;
    if (!structuredContent && raw) truncated = true;
  }
  if (!text && structuredContent !== null) text = JSON.stringify(structuredContent, null, 2);
  return {
    isError: Boolean(result && result.isError),
    text, truncated, contentTypes, structuredContent,
  };
}

module.exports = {
  MCP_PROTOCOL_VERSION, MCP_TIMEOUT_MS, MCP_MAX_RESPONSE_BYTES,
  MCP_MAX_TOOLS, MCP_MAX_RESULT_TEXT_CHARS,
  scrubToken, parseMcpResponse, rpcResult, sanitizeTools, sanitizeCallResult,
};
