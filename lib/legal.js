"use strict";
// Legal-page placeholders, substituted at serve time from the operator's
// environment so the shipped pages never show raw {{...}} markers.
// Env values are HTML-escaped: operator config must not inject markup.
const { env } = require("./env");

const DEFAULT_OPERATOR_NAME = "the operator of this Sahbi AI deployment";
const DEFAULT_SUPPORT_CONTACT = "the project GitHub Issues page";

function escapeHtml(value) {
  return String(value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function legalIdentity(getEnv = env) {
  return {
    operatorName: getEnv("OPERATOR_NAME") || DEFAULT_OPERATOR_NAME,
    // SUPPORT_EMAIL is the older name for the same contact; keep it working.
    supportContact: getEnv("SUPPORT_CONTACT") || getEnv("SUPPORT_EMAIL") || DEFAULT_SUPPORT_CONTACT,
  };
}

function renderLegalPage(html, getEnv = env) {
  const { operatorName, supportContact } = legalIdentity(getEnv);
  return String(html)
    .split("{{OPERATOR_NAME}}").join(escapeHtml(operatorName))
    .split("{{SUPPORT_CONTACT}}").join(escapeHtml(supportContact));
}

module.exports = { DEFAULT_OPERATOR_NAME, DEFAULT_SUPPORT_CONTACT, escapeHtml, legalIdentity, renderLegalPage };
