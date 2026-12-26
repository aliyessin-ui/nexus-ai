"use strict";
// Environment + URL helpers shared by server.js and lib modules.

function env(name) {
  const value = process.env[name];
  return typeof value === "string" ? value.trim() : "";
}

function cleanBaseUrl(value) {
  return value.replace(/\/+$/, "");
}

function isValidHttpUrl(value) {
  try {
    const url = new URL(value);
    return url.protocol === "http:" || url.protocol === "https:";
  } catch {
    return false;
  }
}

module.exports = { env, cleanBaseUrl, isValidHttpUrl };
