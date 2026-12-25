'use strict';

// Demo recipes: one JSON file that fully describes an AI demo — its inputs,
// the exact prompts, the model settings, and a recorded fixture output for
// every step, so the demo can be replayed offline and reproduced later.

const crypto = require('node:crypto');

const INPUT_TYPES = ['text', 'textarea', 'select', 'number', 'toggle'];
const OUTPUT_TYPES = ['text', 'markdown', 'json', 'table', 'code'];
const ID_RE = /^[a-z][a-z0-9_-]*$/;
const SECRET_RE = /(sk-[A-Za-z0-9_-]{16,}|api[_-]?key\s*[:=]\s*\S+|-----BEGIN [A-Z ]*PRIVATE KEY-----)/i;

function canonical(value) {
  if (Array.isArray(value)) return value.map(canonical);
  if (value && typeof value === 'object') {
    const out = {};
    for (const key of Object.keys(value).sort()) out[key] = canonical(value[key]);
    return out;
  }
  return value;
}

function hash(value) {
  const text = typeof value === 'string' ? value : JSON.stringify(canonical(value));
  return crypto.createHash('sha256').update(text).digest('hex');
}

function slugify(text) {
  return String(text || '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48) || 'demo';
}

function promptRefs(text) {
  const refs = [];
  const re = /\{\{\s*([a-z][a-z0-9_-]*)\s*\}\}/gi;
  let m;
  while ((m = re.exec(String(text || '')))) refs.push(m[1]);
  return [...new Set(refs)];
}

function renderTemplate(text, context) {
  return String(text).replace(/\{\{\s*([a-z][a-z0-9_-]*)\s*\}\}/gi, (whole, key) => {
    if (context && Object.prototype.hasOwnProperty.call(context, key) && context[key] !== undefined) {
      return String(context[key]);
    }
    return whole;
  });
}

function renderDeep(value, context) {
  if (typeof value === 'string') return renderTemplate(value, context);
  if (Array.isArray(value)) return value.map((v) => renderDeep(v, context));
  if (value && typeof value === 'object') {
    const out = {};
    for (const [k, v] of Object.entries(value)) out[k] = renderDeep(v, context);
    return out;
  }
  return value;
}

function validateRecipe(recipe) {
  const errors = [];
  const warnings = [];
  if (!recipe || typeof recipe !== 'object' || Array.isArray(recipe)) {
    return { valid: false, score: 0, errors: ['recipe must be a JSON object'], warnings };
  }
  const err = (m) => errors.push(m);
  const warn = (m) => warnings.push(m);

  if (!recipe.name || !ID_RE.test(recipe.name)) err('name must be a lowercase slug (letters, digits, - or _)');
  if (!recipe.title || String(recipe.title).trim().length < 3) err('title is required (3+ characters)');
  if (!recipe.tagline) warn('no tagline: the demo page and prompt pack read better with one');
  if (!recipe.audience) warn('no audience: say who this demo is for');

  const model = recipe.model || {};
  if (!model.name) warn('model.name missing: reproducibility needs the exact model recorded');
  if (model.temperature !== undefined && (typeof model.temperature !== 'number' || model.temperature < 0 || model.temperature > 2)) {
    err('model.temperature must be a number between 0 and 2');
  }
  if (model.seed !== undefined && !Number.isInteger(model.seed)) err('model.seed must be an integer');
  if (model.seed === undefined) warn('no model.seed: live runs will not be reproducible');

  const inputs = Array.isArray(recipe.inputs) ? recipe.inputs : null;
  if (!inputs || inputs.length === 0) err('inputs must be a non-empty array');
  const inputIds = new Set();
  for (const input of inputs || []) {
    if (!input || !ID_RE.test(input.id || '')) { err(`input id "${input && input.id}" is not a valid slug`); continue; }
    if (inputIds.has(input.id)) err(`duplicate input id "${input.id}"`);
    inputIds.add(input.id);
    if (!input.label) warn(`input "${input.id}" has no label`);
    if (!INPUT_TYPES.includes(input.type)) err(`input "${input.id}" type must be one of ${INPUT_TYPES.join(', ')}`);
    if (input.type === 'select' && (!Array.isArray(input.options) || input.options.length < 2)) {
      err(`select input "${input.id}" needs at least 2 options`);
    }
    if (input.default === undefined) warn(`input "${input.id}" has no default: fixture replay needs one`);
  }
  if (inputs && inputs.length > 12) warn('more than 12 inputs: demos convert better with fewer fields');

  const steps = Array.isArray(recipe.steps) ? recipe.steps : null;
  if (!steps || steps.length === 0) err('steps must be a non-empty array');
  const stepIds = new Set();
  (steps || []).forEach((step, i) => {
    if (!step || !ID_RE.test(step.id || '')) { err(`step ${i + 1} id "${step && step.id}" is not a valid slug`); return; }
    if (stepIds.has(step.id)) err(`duplicate step id "${step.id}"`);
    stepIds.add(step.id);
    if (!step.title) warn(`step "${step.id}" has no title`);
    if (!step.prompt || String(step.prompt).trim().length < 10) err(`step "${step.id}" prompt is missing or too short`);
    for (const ref of promptRefs(step.prompt)) {
      if (ref !== 'previous' && !inputIds.has(ref)) err(`step "${step.id}" prompt references unknown input "{{${ref}}}"`);
      if (ref === 'previous' && i === 0) warn(`step "${step.id}" uses {{previous}} but is the first step`);
    }
    if (!OUTPUT_TYPES.includes(step.output || 'text')) err(`step "${step.id}" output must be one of ${OUTPUT_TYPES.join(', ')}`);
    if (step.fixture === undefined || step.fixture === null || step.fixture === '') {
      warn(`step "${step.id}" has no fixture: it cannot be replayed offline`);
    } else if (typeof step.fixture === 'string' && step.fixture.length > 20000) {
      warn(`step "${step.id}" fixture is over 20k characters`);
    }
  });
  if (steps && steps.length > 12) warn('more than 12 steps: consider splitting the demo');

  const theme = recipe.theme || {};
  if (theme.accent && !/^#[0-9a-f]{6}$/i.test(theme.accent)) err('theme.accent must be a #rrggbb colour');
  if (theme.mode && !['light', 'dark', 'auto'].includes(theme.mode)) err('theme.mode must be light, dark or auto');

  if (SECRET_RE.test(JSON.stringify(recipe))) {
    err('recipe contains something that looks like a secret or API key: remove it before sharing');
  }

  const score = Math.max(0, 100 - errors.length * 15 - warnings.length * 4);
  return { valid: errors.length === 0, score, errors, warnings };
}

function mergeValues(recipe, values = {}) {
  const merged = {};
  for (const input of recipe.inputs || []) {
    if (values[input.id] !== undefined) merged[input.id] = values[input.id];
    else if (input.default !== undefined) merged[input.id] = input.default;
  }
  const missing = (recipe.inputs || [])
    .filter((i) => i.required && (merged[i.id] === undefined || merged[i.id] === ''))
    .map((i) => i.id);
  return { values: merged, missing };
}

function manifest(recipe, options = {}) {
  const check = validateRecipe(recipe);
  return {
    format: 'dm9-manifest/1',
    name: recipe.name || null,
    title: recipe.title || null,
    recipeHash: hash(recipe),
    model: {
      provider: (recipe.model || {}).provider || null,
      name: (recipe.model || {}).name || null,
      temperature: (recipe.model || {}).temperature ?? null,
      seed: (recipe.model || {}).seed ?? null,
    },
    inputs: (recipe.inputs || []).map((i) => ({ id: i.id, type: i.type, default: i.default ?? null })),
    steps: (recipe.steps || []).map((s) => ({
      id: s.id,
      output: s.output || 'text',
      promptHash: hash(String(s.prompt || '')),
      fixtureHash: s.fixture === undefined ? null : hash(s.fixture),
      hasFixture: s.fixture !== undefined && s.fixture !== null && s.fixture !== '',
    })),
    reproducibleOffline: (recipe.steps || []).every((s) => s.fixture !== undefined && s.fixture !== null && s.fixture !== ''),
    validation: { valid: check.valid, score: check.score, errors: check.errors.length, warnings: check.warnings.length },
    generatedAt: options.now || null,
  };
}

function diffRecipes(before, after) {
  const changes = [];
  const add = (kind, detail, breaking) => changes.push({ kind, detail, breaking: Boolean(breaking) });
  if (before.name !== after.name) add('name', `${before.name} -> ${after.name}`, true);
  if (before.title !== after.title) add('title', 'title changed');
  const bm = before.model || {};
  const am = after.model || {};
  if (bm.name !== am.name) add('model', `model ${bm.name || '(none)'} -> ${am.name || '(none)'}`, true);
  if (bm.temperature !== am.temperature) add('model', `temperature ${bm.temperature} -> ${am.temperature}`);
  if (bm.seed !== am.seed) add('model', `seed ${bm.seed} -> ${am.seed}`);

  const bInputs = new Map((before.inputs || []).map((i) => [i.id, i]));
  const aInputs = new Map((after.inputs || []).map((i) => [i.id, i]));
  for (const id of aInputs.keys()) if (!bInputs.has(id)) add('input-added', id, aInputs.get(id).required);
  for (const [id, input] of bInputs) {
    if (!aInputs.has(id)) add('input-removed', id, true);
    else if (hash(input) !== hash(aInputs.get(id))) add('input-changed', id);
  }

  const bSteps = new Map((before.steps || []).map((s) => [s.id, s]));
  const aSteps = new Map((after.steps || []).map((s) => [s.id, s]));
  for (const id of aSteps.keys()) if (!bSteps.has(id)) add('step-added', id);
  for (const [id, step] of bSteps) {
    const next = aSteps.get(id);
    if (!next) { add('step-removed', id, true); continue; }
    if (step.prompt !== next.prompt) add('prompt-changed', id, true);
    if (hash(step.fixture ?? null) !== hash(next.fixture ?? null)) add('fixture-changed', id);
    if ((step.output || 'text') !== (next.output || 'text')) add('output-type-changed', id, true);
  }
  return {
    identical: changes.length === 0,
    breaking: changes.some((c) => c.breaking),
    changes,
    beforeHash: hash(before),
    afterHash: hash(after),
  };
}

function templates() {
  return JSON.parse(JSON.stringify(TEMPLATES));
}

const TEMPLATES = [
  {
    name: 'product-copy-studio',
    title: 'Product Copy Studio',
    tagline: 'One product brief in, launch-ready copy out.',
    audience: 'Indie makers launching a product',
    model: { provider: 'openai-compatible', name: 'your-model', temperature: 0.7, seed: 42 },
    theme: { accent: '#6d28d9', mode: 'auto' },
    inputs: [
      { id: 'product', label: 'Product name', type: 'text', required: true, default: 'TrailMix Notes' },
      { id: 'audience', label: 'Who is it for?', type: 'text', required: true, default: 'hikers who journal offline' },
      { id: 'tone', label: 'Tone', type: 'select', options: ['playful', 'plain', 'premium'], default: 'plain' },
    ],
    steps: [
      {
        id: 'headline',
        title: 'Headline options',
        output: 'markdown',
        prompt: 'Write 5 headline options for {{product}}, a product for {{audience}}. Tone: {{tone}}. Each under 8 words, no hype words.',
        fixture: '1. {{product}}: notes that work where signal does not\n2. Your trail journal, offline by design\n3. Write it down. Sync it later.\n4. Built for {{audience}}\n5. Small notes, long trails',
      },
      {
        id: 'blurb',
        title: 'Launch blurb',
        output: 'text',
        prompt: 'Using the strongest headline from this list:\n{{previous}}\nWrite a 40-word launch blurb for {{product}} in a {{tone}} tone.',
        fixture: '{{product}} keeps your trail notes on your phone, not in a cloud you cannot reach. Write offline, add photos, and sync when you are back. Made for {{audience}} who would rather watch the ridge than a loading spinner.',
      },
    ],
  },
  {
    name: 'data-explainer',
    title: 'Data Explainer',
    tagline: 'Paste numbers, get the story they tell.',
    audience: 'Founders reading a weekly metrics dump',
    model: { provider: 'openai-compatible', name: 'your-model', temperature: 0.2, seed: 7 },
    theme: { accent: '#0f766e', mode: 'auto' },
    inputs: [
      { id: 'metrics', label: 'Metrics (one per line)', type: 'textarea', required: true, default: 'signups 1240 (+12%)\nactivation 38% (-3pt)\nchurn 2.1% (flat)' },
      { id: 'question', label: 'Question', type: 'text', default: 'What should we fix first?' },
    ],
    steps: [
      {
        id: 'reading',
        title: 'Reading',
        output: 'markdown',
        prompt: 'Explain these metrics in plain language. Flag anything moving the wrong way.\n{{metrics}}',
        fixture: '- **Signups** grew 12% to 1,240: acquisition is healthy.\n- **Activation** fell 3 points to 38%: new users are not reaching the first win.\n- **Churn** is flat at 2.1%: existing users are staying.',
      },
      {
        id: 'answer',
        title: 'Answer',
        output: 'text',
        prompt: 'Based on this reading:\n{{previous}}\nAnswer: {{question}} Give one priority and why.',
        fixture: 'Fix activation first. Signups are already growing, so every point of activation you recover is worth more than more traffic. Churn is stable, so the leak is at the front door, not the back.',
      },
    ],
  },
  {
    name: 'code-reviewer',
    title: 'Code Reviewer',
    tagline: 'A second pair of eyes on a small function.',
    audience: 'Developers who want a quick review',
    model: { provider: 'openai-compatible', name: 'your-model', temperature: 0.1, seed: 1 },
    theme: { accent: '#b45309', mode: 'dark' },
    inputs: [
      { id: 'code', label: 'Code', type: 'textarea', required: true, default: 'function total(items){let t=0;for(const i of items)t+=i.price*i.qty;return t}' },
      { id: 'focus', label: 'Focus', type: 'select', options: ['bugs', 'readability', 'performance'], default: 'bugs' },
    ],
    steps: [
      {
        id: 'review',
        title: 'Review',
        output: 'json',
        prompt: 'Review this code for {{focus}}. Reply with JSON: {"issues":[{"severity":"high|medium|low","note":"..."}],"verdict":"..."}\n{{code}}',
        fixture: { issues: [{ severity: 'medium', note: 'No guard for missing price/qty: NaN would poison the total.' }, { severity: 'low', note: 'Floating-point money: consider integer cents.' }], verdict: 'Works for clean input; harden before billing use.' },
      },
    ],
  },
];

module.exports = {
  INPUT_TYPES, OUTPUT_TYPES, canonical, hash, slugify, promptRefs,
  renderTemplate, renderDeep, validateRecipe, mergeValues, manifest,
  diffRecipes, templates,
};
