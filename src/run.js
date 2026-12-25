'use strict';

// Running a recipe two ways: fixture replay (offline, deterministic, what the
// exported demo page does) and live (any OpenAI-compatible chat endpoint).
// Live keys come from the caller/environment and are never stored.

const { validateRecipe, mergeValues, renderTemplate, renderDeep } = require('./recipe');

function prepare(recipe, values) {
  const check = validateRecipe(recipe);
  if (!check.valid) {
    const e = new Error(`invalid recipe: ${check.errors.join('; ')}`);
    e.validation = check;
    throw e;
  }
  const { values: merged, missing } = mergeValues(recipe, values);
  if (missing.length) throw new Error(`missing required input(s): ${missing.join(', ')}`);
  return merged;
}

function asText(output) {
  return typeof output === 'string' ? output : JSON.stringify(output, null, 2);
}

function parseOutput(output, type) {
  if (type === 'json') {
    if (output && typeof output === 'object') return { kind: 'json', data: output };
    try { return { kind: 'json', data: JSON.parse(String(output)) }; }
    catch { return { kind: 'json', data: null, error: 'output is not valid JSON' }; }
  }
  if (type === 'table') {
    const rows = String(output).trim().split('\n')
      .filter((line) => line.includes('|'))
      .map((line) => line.replace(/^\||\|$/g, '').split('|').map((c) => c.trim()))
      .filter((cells) => !cells.every((c) => /^:?-{2,}:?$/.test(c)));
    return { kind: 'table', rows };
  }
  return { kind: type || 'text', text: asText(output) };
}

function runFixture(recipe, values = {}) {
  const merged = prepare(recipe, values);
  const outputs = [];
  let previous = '';
  for (const step of recipe.steps) {
    if (step.fixture === undefined || step.fixture === null || step.fixture === '') {
      throw new Error(`step "${step.id}" has no fixture to replay`);
    }
    const context = { ...merged, previous };
    const prompt = renderTemplate(step.prompt, context);
    const output = renderDeep(step.fixture, context);
    outputs.push({
      stepId: step.id, title: step.title || step.id, prompt,
      output, outputType: step.output || 'text',
      parsed: parseOutput(output, step.output || 'text'),
    });
    previous = asText(output);
  }
  return { mode: 'fixture', name: recipe.name, values: merged, outputs };
}

async function runLive(recipe, values = {}, options = {}) {
  const merged = prepare(recipe, values);
  const endpoint = options.endpoint || process.env.DM9_ENDPOINT || 'https://api.openai.com/v1';
  const apiKey = options.apiKey || process.env.DM9_API_KEY || '';
  const model = options.model || (recipe.model || {}).name;
  if (!model || model === 'your-model') throw new Error('set model.name in the recipe (or pass a model) before a live run');
  const fetchImpl = options.fetchImpl || globalThis.fetch;
  if (typeof fetchImpl !== 'function') throw new Error('no fetch available: Node 18+ is required for live runs');

  const outputs = [];
  let previous = '';
  for (const step of recipe.steps) {
    const context = { ...merged, previous };
    const prompt = renderTemplate(step.prompt, context);
    const res = await fetchImpl(`${endpoint.replace(/\/$/, '')}/chat/completions`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        ...(apiKey ? { authorization: `Bearer ${apiKey}` } : {}),
      },
      body: JSON.stringify({
        model,
        temperature: (recipe.model || {}).temperature ?? 0.7,
        ...((recipe.model || {}).seed !== undefined ? { seed: recipe.model.seed } : {}),
        messages: [{ role: 'user', content: prompt }],
      }),
    });
    if (!res.ok) throw new Error(`live step "${step.id}" failed: HTTP ${res.status}`);
    const data = await res.json();
    const output = data && data.choices && data.choices[0] && data.choices[0].message
      ? String(data.choices[0].message.content || '')
      : '';
    if (!output) throw new Error(`live step "${step.id}" returned no content`);
    outputs.push({
      stepId: step.id, title: step.title || step.id, prompt,
      output, outputType: step.output || 'text',
      parsed: parseOutput(output, step.output || 'text'),
    });
    previous = output;
  }
  return { mode: 'live', name: recipe.name, model, values: merged, outputs };
}

module.exports = { runFixture, runLive, parseOutput };
