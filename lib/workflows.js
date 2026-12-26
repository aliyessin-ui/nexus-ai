"use strict";
// Automation workflows: per-account saved agent chains. Extracted
// verbatim from server.js; handleWorkflows (HTTP) stays there.
// MAX_PROMPT_CHARS (the normal prompt limit) lives here because
// fillWorkflowTemplate caps against it; server.js imports it back.
const crypto = require("node:crypto");

const MAX_PROMPT_CHARS = 8000;

// ---------------------------------------------------------------------------
// Automation workflows (per-account saved agent chains, unlimited use)
// ---------------------------------------------------------------------------
// A workflow is a short chain of agent steps saved with the account.
// Each step prompt is a template: {{input}} is the run input the user
// types, {{previous}} is the previous step's result (empty on step 1).
// Steps run sequentially on the server through executeAgentRun, so the
// agent prompts, same-language rule, Research search, and memory
// injection behave exactly as in chat. The provider/BYOK key comes from
// the Advanced fields per run and is never stored. Only simple
// anti-abuse rate limits apply; there is no usage cap to buy past.

const WORKFLOW_MAX_PER_USER = 10;
const WORKFLOW_MAX_NAME_CHARS = 80;
const WORKFLOW_MAX_STEPS = 5;
const WORKFLOW_MAX_PROMPT_CHARS = 2000;
const WORKFLOW_MAX_INPUT_CHARS = 4000;
const WORKFLOW_MAX_PREVIOUS_CHARS = 4000;
const WORKFLOW_AGENTS = ["research", "chat", "automation", "coding"];

function normalizeWorkflows(user) {
  if (!Array.isArray(user.workflows)) user.workflows = [];
  user.workflows = user.workflows
    .filter((w) => w && typeof w === "object" && Array.isArray(w.steps))
    .slice(0, WORKFLOW_MAX_PER_USER)
    .map((w) => ({
      id: typeof w.id === "string" && w.id ? w.id : crypto.randomUUID(),
      name: String(w.name || "Workflow").slice(0, WORKFLOW_MAX_NAME_CHARS),
      steps: w.steps
        .filter((step) => step && typeof step === "object" &&
          WORKFLOW_AGENTS.includes(step.agent) && typeof step.prompt === "string" && step.prompt.trim())
        .slice(0, WORKFLOW_MAX_STEPS)
        .map((step) => ({ agent: step.agent, prompt: step.prompt.slice(0, WORKFLOW_MAX_PROMPT_CHARS) })),
      createdAt: typeof w.createdAt === "string" ? w.createdAt : new Date().toISOString(),
      updatedAt: typeof w.updatedAt === "string" ? w.updatedAt : new Date().toISOString(),
    }))
    .filter((w) => w.steps.length > 0);
  return user.workflows;
}

function publicWorkflows(user) {
  return {
    workflows: normalizeWorkflows(user),
    limits: {
      maxWorkflows: WORKFLOW_MAX_PER_USER,
      maxNameChars: WORKFLOW_MAX_NAME_CHARS,
      maxSteps: WORKFLOW_MAX_STEPS,
      maxPromptChars: WORKFLOW_MAX_PROMPT_CHARS,
      maxInputChars: WORKFLOW_MAX_INPUT_CHARS,
    },
  };
}

function validateWorkflow(body) {
  const name = typeof body.name === "string" ? body.name.trim() : "";
  if (!name) return { error: "Workflow name is required." };
  if (name.length > WORKFLOW_MAX_NAME_CHARS) {
    return { error: `Workflow name is too long (max ${WORKFLOW_MAX_NAME_CHARS} characters).` };
  }
  if (!Array.isArray(body.steps) || body.steps.length === 0) {
    return { error: "Add at least one step." };
  }
  if (body.steps.length > WORKFLOW_MAX_STEPS) {
    return { error: `Too many steps (max ${WORKFLOW_MAX_STEPS}).` };
  }
  const steps = [];
  for (let i = 0; i < body.steps.length; i += 1) {
    const raw = body.steps[i];
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
      return { error: `Step ${i + 1} is invalid.` };
    }
    if (!WORKFLOW_AGENTS.includes(raw.agent)) {
      return { error: `Step ${i + 1}: invalid agent. Choose one of: research, chat, automation, coding.` };
    }
    // "prompt" is canonical; "template" is accepted as an alias.
    const prompt = typeof raw.prompt === "string" ? raw.prompt.trim()
      : typeof raw.template === "string" ? raw.template.trim() : "";
    if (!prompt) return { error: `Step ${i + 1}: prompt template is required.` };
    if (prompt.length > WORKFLOW_MAX_PROMPT_CHARS) {
      return { error: `Step ${i + 1}: prompt template is too long (max ${WORKFLOW_MAX_PROMPT_CHARS} characters).` };
    }
    steps.push({ agent: raw.agent, prompt });
  }
  return { name, steps };
}

// Placeholder substitution with hard caps: the run input and the previous
// result are each capped before substitution, and the finished prompt is
// capped at the normal prompt limit, so repeated placeholders in a
// template cannot blow past it.
function fillWorkflowTemplate(template, input, previous) {
  const safeInput = String(input || "").slice(0, WORKFLOW_MAX_INPUT_CHARS);
  const safePrevious = String(previous || "").slice(0, WORKFLOW_MAX_PREVIOUS_CHARS);
  return String(template)
    .replace(/\{\{\s*input\s*\}\}/g, () => safeInput)
    .replace(/\{\{\s*previous\s*\}\}/g, () => safePrevious)
    .slice(0, MAX_PROMPT_CHARS);
}

module.exports = { MAX_PROMPT_CHARS, WORKFLOW_MAX_PER_USER, WORKFLOW_MAX_NAME_CHARS, WORKFLOW_MAX_STEPS, WORKFLOW_MAX_PROMPT_CHARS, WORKFLOW_MAX_INPUT_CHARS, WORKFLOW_MAX_PREVIOUS_CHARS, WORKFLOW_AGENTS, normalizeWorkflows, publicWorkflows, validateWorkflow, fillWorkflowTemplate };
