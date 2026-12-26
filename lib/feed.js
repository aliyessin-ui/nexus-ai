"use strict";
// RSS / Atom feed parsing (pure). Extracted verbatim from server.js;
// handleRss and the SSRF URL guard stay there / in lib/ssrf.js.
const { isValidHttpUrl } = require("./env");

function decodeXmlEntities(text) {
  return text
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#x([0-9a-fA-F]+);/g, (_, hex) => String.fromCodePoint(parseInt(hex, 16)))
    .replace(/&#(\d+);/g, (_, dec) => String.fromCodePoint(parseInt(dec, 10)))
    .replace(/&amp;/g, "&");
}

function xmlText(block, tag, stripDecodedHtml = false) {
  const match = block.match(new RegExp(`<${tag}(?:\\s[^>]*)?>([\\s\\S]*?)</${tag}>`, "i"));
  if (!match) return "";
  // Protect CDATA content from tag-stripping, then decode entities.
  const protectedText = match[1].replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, (_, inner) =>
    inner.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
  );
  let text = decodeXmlEntities(protectedText.replace(/<[^>]+>/g, " "));
  if (stripDecodedHtml) text = text.replace(/<[^>]+>/g, " ");
  return text.replace(/\s+/g, " ").trim();
}

function parseFeed(xml) {
  const items = [];
  const blocks =
    xml.match(/<item(?:\s[^>]*)?>[\s\S]*?<\/item>/gi) ||
    xml.match(/<entry(?:\s[^>]*)?>[\s\S]*?<\/entry>/gi) ||
    [];

  for (const block of blocks.slice(0, 20)) {
    const title = xmlText(block, "title").slice(0, 300) || "Untitled";
    let link = xmlText(block, "link");
    if (!link) {
      const href = block.match(/<link[^>]*href=["']([^"']+)["']/i);
      link = href ? decodeXmlEntities(href[1]) : "";
    }
    const date =
      xmlText(block, "pubDate") ||
      xmlText(block, "published") ||
      xmlText(block, "updated") ||
      xmlText(block, "dc:date");
    const summary = (xmlText(block, "description", true) || xmlText(block, "summary", true)).slice(0, 500);
    items.push({
      title,
      link: isValidHttpUrl(link) && !(() => { try { const u = new URL(link); return u.username || u.password; } catch { return true; } })() ? link : null,
      date: date || null,
      summary,
    });
  }

  const feedTitle = xmlText(xml.split(/<item|<entry/i)[0], "title").slice(0, 200);
  return { feedTitle: feedTitle || null, items };
}

module.exports = { decodeXmlEntities, xmlText, parseFeed };
