"use strict";
// AI provider + connector configuration (operator env keys, BYOK-only
// OpenClaw) and the public connector status payload. Extracted verbatim
// from server.js; getConnectorStatus takes the server version as an
// argument so this module never requires server.js.
const { env, cleanBaseUrl, isValidHttpUrl } = require("./env");
const { googleConfigured } = require("./google");
const { httpError } = require("./http-error");
const { assertHostIsPublic, assertPublicPort } = require("./ssrf");
const { MATT_POCOCK_SKILLS } = require("../skills/matt-pocock-skills");

// ---------------------------------------------------------------------------
// AI providers
// ---------------------------------------------------------------------------

const PROVIDER_DEFS = [
  {
    id: "poe",
    label: "Poe",
    keyEnv: "POE_API_KEY",
    modelEnv: "POE_MODEL",
    baseEnv: "POE_BASE_URL",
    defaultBase: "https://api.poe.com/v1",
    defaultModel: "assistant",
    hint: "Set POE_API_KEY (from poe.com/api/keys). One key, many models; runs spend Poe points.",
  },
  {
    id: "openai",
    label: "OpenAI",
    keyEnv: "OPENAI_API_KEY",
    modelEnv: "OPENAI_MODEL",
    baseEnv: "OPENAI_BASE_URL",
    defaultBase: "https://api.openai.com/v1",
    defaultModel: "gpt-4o-mini",
    hint: "Set OPENAI_API_KEY. Runs spend OpenAI credits.",
  },
  {
    id: "openrouter",
    label: "OpenRouter",
    keyEnv: "OPENROUTER_API_KEY",
    modelEnv: "OPENROUTER_MODEL",
    baseEnv: "OPENROUTER_BASE_URL",
    defaultBase: "https://openrouter.ai/api/v1",
    defaultModel: "openai/gpt-4o-mini",
    hint: "Set OPENROUTER_API_KEY. Model ids look like openai/gpt-4o-mini.",
  },
  {
    id: "groq",
    label: "Groq",
    keyEnv: "GROQ_API_KEY",
    modelEnv: "GROQ_MODEL",
    baseEnv: "GROQ_BASE_URL",
    defaultBase: "https://api.groq.com/openai/v1",
    defaultModel: "llama-3.3-70b-versatile",
    hint: "Set GROQ_API_KEY for fast open models.",
  },
  {
    id: "deepseek",
    label: "DeepSeek",
    keyEnv: "DEEPSEEK_API_KEY",
    modelEnv: "DEEPSEEK_MODEL",
    baseEnv: "DEEPSEEK_BASE_URL",
    defaultBase: "https://api.deepseek.com/v1",
    defaultModel: "deepseek-chat",
    hint: "Set DEEPSEEK_API_KEY.",
  },
  {
    id: "ollama",
    label: "Ollama (local)",
    keyEnv: null, // no key; enabled only when OLLAMA_MODEL is set
    modelEnv: "OLLAMA_MODEL",
    baseEnv: "OLLAMA_BASE_URL",
    defaultBase: "http://127.0.0.1:11434/v1",
    defaultModel: "",
    hint: "Run Ollama locally and set OLLAMA_MODEL (for example llama3.1). No key, no cloud cost.",
  },
  {
    id: "openclaw",
    label: "OpenClaw",
    // Per-user BYOK only: each user supplies their own gateway token
    // (API key field) and gateway base URL per request. There is no
    // operator-shared token/URL and no env fallback.
    keyEnv: null,
    modelEnv: null,
    baseEnv: null,
    defaultBase: "",
    defaultModel: "openclaw",
    byokOnly: true,
    hint: "BYOK: enter your own OpenClaw gateway token (API key field) and gateway base URL (its /v1 endpoint). Request-only, never stored.",
  },
  {
    id: "custom",
    label: "Custom (AI_*)",
    keyEnv: "AI_API_KEY",
    modelEnv: "AI_MODEL",
    baseEnv: "AI_BASE_URL",
    defaultBase: "https://api.poe.com/v1",
    defaultModel: "assistant",
    hint: "Backward-compatible custom endpoint: set AI_API_KEY, AI_BASE_URL and AI_MODEL.",
  },
];

function isLoopbackHost(hostname) {
  const host = String(hostname || "").toLowerCase().replace(/^\[|\]$/g, "").replace(/\.$/, "");
  return host === "localhost" || host.endsWith(".localhost") || host === "::1" ||
    /^127(?:\.\d{1,3}){3}$/.test(host);
}

async function assertOpenClawBaseUrl(rawUrl) {
  // Browser-supplied BYOK gateway URL, so this is an SSRF surface:
  // https to a public host only (private/loopback/metadata addresses
  // blocked after DNS resolution, reusing the RSS guard), or http to
  // loopback only when the operator explicitly enables a local gateway
  // with OPENCLAW_ALLOW_LOCAL=true (self-hosted single-trust setups).
  // The URL is never stored, logged, or returned.
  let url;
  try {
    url = new URL(String(rawUrl || "").trim());
  } catch {
    throw httpError(400, "Enter a valid OpenClaw gateway base URL (for example https://your-gateway.example/v1).");
  }
  if (url.username || url.password || url.search || url.hash) {
    throw httpError(400, "OpenClaw gateway base URL must not contain credentials, a query string, or a fragment.");
  }
  const host = url.hostname.toLowerCase().replace(/^\[|\]$/g, "");
  if (url.protocol === "http:") {
    if (env("OPENCLAW_ALLOW_LOCAL") === "true" && isLoopbackHost(host)) {
      return cleanBaseUrl(url.toString());
    }
    throw httpError(400, "OpenClaw gateway base URL must use https (http is allowed only to a loopback gateway when the operator enables local gateways).");
  }
  if (url.protocol !== "https:") {
    throw httpError(400, "OpenClaw gateway base URL must start with https://.");
  }
  assertPublicPort(url, "OpenClaw");
  await assertHostIsPublic(host, "Local/private OpenClaw gateway addresses are blocked. Use a public https gateway URL.");
  return cleanBaseUrl(url.toString());
}

function resolveProvider(def) {
  if (def.id === "openclaw") {
    // BYOK only: operator env token/base URL are deliberately ignored so
    // one user's gateway can never be shared with everyone. "Configured"
    // here means BYOK is available; a request still needs the user's own
    // token + base URL (see handleChat), and it is never the default.
    return { ...def, apiKey: "", baseUrl: "", defaultModel: def.defaultModel, configured: true, byokOnly: true };
  }
  const apiKey = def.keyEnv ? env(def.keyEnv) : "";
  const baseUrl = cleanBaseUrl(env(def.baseEnv) || def.defaultBase);
  const defaultModel = env(def.modelEnv) || def.defaultModel;
  let configured;
  if (def.id === "ollama") {
    // Explicit opt-in only: a model name means the operator runs Ollama.
    configured = Boolean(env("OLLAMA_MODEL")) && isValidHttpUrl(baseUrl);
  } else {
    configured = Boolean(apiKey) && isValidHttpUrl(baseUrl);
  }
  return { ...def, apiKey, baseUrl, defaultModel, configured };
}

function getProviders() {
  return PROVIDER_DEFS.map(resolveProvider);
}

function defaultProvider(providers) {
  // BYOK-only providers (OpenClaw) have no operator credentials, so they
  // can never be the implicit default.
  return providers.find((provider) => provider.configured && !provider.byokOnly) || null;
}

const MODEL_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._:\/-]{0,127}$/;

function validateModel(model) {
  return typeof model === "string" && MODEL_PATTERN.test(model);
}

// ---------------------------------------------------------------------------
// Other connectors configuration
// ---------------------------------------------------------------------------

function getSearchProviders() {
  return [
    {
      id: "tavily",
      label: "Tavily",
      keyEnv: "TAVILY_API_KEY",
      apiKey: env("TAVILY_API_KEY"),
      baseUrl: cleanBaseUrl(env("TAVILY_BASE_URL") || "https://api.tavily.com"),
      hint: "Set TAVILY_API_KEY to give the Research Agent live web search with citations.",
    },
    {
      id: "brave",
      label: "Brave Search",
      keyEnv: "BRAVE_SEARCH_API_KEY",
      apiKey: env("BRAVE_SEARCH_API_KEY"),
      baseUrl: cleanBaseUrl(
        env("BRAVE_SEARCH_BASE_URL") || "https://api.search.brave.com/res/v1/web"
      ),
      hint: "Set BRAVE_SEARCH_API_KEY to give the Research Agent live web search with citations.",
    },
  ].map((provider) => ({
    ...provider,
    configured: Boolean(provider.apiKey) && isValidHttpUrl(provider.baseUrl),
  }));
}

function getConnectorStatus(version) {
  const providers = getProviders();
  const search = getSearchProviders();
  const imageModel = env("IMAGE_MODEL");
  const imageProvider =
    providers.find((p) => p.id === "openai" && p.configured) ||
    providers.find((p) => p.id === "custom" && p.configured) ||
    null;

  return {
    version: version,
    providers: providers.map((p) => ({
      id: p.id,
      label: p.label,
      configured: p.configured,
      defaultModel: p.defaultModel,
      keyEnv: p.keyEnv,
      modelEnv: p.modelEnv,
      baseEnv: p.baseEnv,
      byokOnly: Boolean(p.byokOnly),
      hint: p.hint,
    })),
    search: search.map((p) => ({
      id: p.id,
      label: p.label,
      configured: p.configured,
      keyEnv: p.keyEnv,
      hint: p.hint,
    })),
    costPolicy: {
      chat: "task-quota", image: "task-quota",
      schedules: "byok+task-quota", search: "operator-plan-gated",
      github: "operator-rate-limited",
      webhook: "operator-rate-limited", rss: "free-rate-limited",
      jellykit: "free-rate-limited", metricool: "byok", voicestudio: "byok",
      instagram: "included", engineeringSkills: "included-with-task",
      gmail: "oauth-rate-limited", googleCalendar: "oauth-rate-limited",
      mcp: "byok-rate-limited",
    },
    connectors: [
      {
        id: "github",
        label: "GitHub (read-only)",
        configured: true,
        envVars: ["GITHUB_TOKEN (optional, for private repos / higher limits)"],
        hint: "Works for public repositories with no token. Set GITHUB_TOKEN for private repos.",
      },
      {
        id: "webhook",
        label: "Webhook",
        configured: Boolean(env("WEBHOOK_URL")) && isValidHttpUrl(env("WEBHOOK_URL")),
        envVars: ["WEBHOOK_URL", "WEBHOOK_SECRET (optional)"],
        hint: "Set WEBHOOK_URL to POST saved results as JSON (asks first). URL comes from the server only.",
      },
      {
        id: "rss",
        label: "RSS / Atom reader",
        configured: true,
        envVars: [],
        hint: "Paste a public feed URL in the tools section. Private/local addresses are blocked.",
      },
      {
        id: "jellykit",
        label: "JellyKit",
        configured: true,
      },
      {
        id: "metricool",
        label: "Metricool",
        // Per-user BYOK: available to everyone with their own token;
        // no operator token exists to configure.
        configured: true,
        byokOnly: true,
        hint: "BYOK: enter your own Metricool token, userId and blogId in the Metricool tool. Request-only, never stored.",
      },
      {
        id: "voicestudio",
        label: "Voice Studio",
        // BYOK-available: browser speech works on the phone; the server
        // connector uses each user's own VoiceStudio URL/token per request.
        configured: true,
        available: true,
        byok: true,
        hint: "Browser voice on your phone, or bring your own VoiceStudio server URL + token (request-only, never stored). Only Sahbi languages.",
      },
      {
        id: "engineering-skills",
        label: "Engineering Skills",
        configured: true,
        hint: "27 built-in Matt Pocock engineering/productivity skills (MIT). Pick one in Tools or start a Coding prompt with a command such as /tdd, /diagnosing-bugs, /to-spec, or /ask-matt.",
        skills: MATT_POCOCK_SKILLS.map((skill) => ({ command: skill.command, category: skill.category, description: skill.description })),
      },
      {
        id: "gmail",
        label: "Gmail",
        configured: googleConfigured(env),
        hint: googleConfigured(env)
          ? "Connect your own Google account in Tools: read/search Gmail; sending always asks first."
          : "Not set up yet: the operator must set GOOGLE_CLIENT_ID + GOOGLE_CLIENT_SECRET (Google OAuth app).",
      },
      {
        id: "google-calendar",
        label: "Google Calendar",
        configured: googleConfigured(env),
        hint: googleConfigured(env)
          ? "Connect your own Google account in Tools: upcoming events; creating an event always asks first."
          : "Not set up yet: the operator must set GOOGLE_CLIENT_ID + GOOGLE_CLIENT_SECRET (Google OAuth app).",
      },
      {
        id: "mcp",
        label: "MCP connectors",
        // Per-user BYOK: each user adds their own MCP server URL + optional
        // bearer token in Tools; nothing is configured or stored server-side.
        configured: true,
        byokOnly: true,
        hint: "BYOK: add your own MCP server (Streamable HTTP) in Tools. You run every tool call yourself after a confirmation — agents never call MCP tools on their own. Token is request-only, never stored on the server.",
      },
      {
        id: "image",
        label: "Image generation",
        configured: Boolean(imageModel && imageProvider),
        envVars: ["IMAGE_MODEL", "OPENAI_API_KEY or AI_API_KEY"],
        hint: "Set IMAGE_MODEL (for example gpt-image-1) with an OpenAI or custom provider. Generating may cost money and asks first.",
      },
    ],
    image: {
      configured: Boolean(imageModel && imageProvider),
      model: imageModel || null,
      provider: imageProvider ? imageProvider.id : null,
    },
  };
}

module.exports = { PROVIDER_DEFS, isLoopbackHost, assertOpenClawBaseUrl, resolveProvider, getProviders, defaultProvider, MODEL_PATTERN, validateModel, getSearchProviders, getConnectorStatus };
