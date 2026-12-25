'use strict';

// Exports: a standalone interactive demo page, a prompt pack for a coding
// agent, a SKILL.md, and a manifest in Markdown. Everything is escaped;
// the exported page loads nothing from the network.

const { manifest, slugify } = require('./recipe');

function escapeHtml(text) {
  return String(text ?? '')
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

function exportHtml(recipe) {
  const accent = /^#[0-9a-f]{6}$/i.test((recipe.theme || {}).accent || '') ? recipe.theme.accent : '#6d28d9';
  const embedded = JSON.stringify(recipe).replace(/</g, '\\u003c');
  const title = escapeHtml(recipe.title || recipe.name || 'Demo');
  const tagline = escapeHtml(recipe.tagline || '');
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'">
<title>${title}</title>
<style>
:root{--accent:${accent};color-scheme:light dark}
*{box-sizing:border-box}body{margin:0;font:16px/1.55 system-ui,sans-serif;background:#0f0f14;color:#f2f2f5}
@media(prefers-color-scheme:light){body{background:#fafafc;color:#17171c}}
main{max-width:760px;margin:0 auto;padding:40px 20px 64px}
h1{margin:0 0 6px;font-size:34px;letter-spacing:-.02em}.tag{opacity:.75;margin:0 0 28px}
label{display:block;font-weight:600;margin:18px 0 6px}
input,textarea,select{width:100%;padding:10px 12px;border-radius:10px;border:1px solid #8886;background:transparent;color:inherit;font:inherit}
button{margin-top:24px;padding:12px 22px;border:0;border-radius:999px;background:var(--accent);color:#fff;font:inherit;font-weight:700;cursor:pointer}
.step{margin-top:28px;padding:18px;border:1px solid #8884;border-radius:14px}
.step h2{margin:0 0 10px;font-size:18px}.step pre{white-space:pre-wrap;margin:0;font:inherit}
.note{margin-top:32px;font-size:13px;opacity:.65}
</style>
</head>
<body>
<main>
<h1>${title}</h1>
<p class="tag">${tagline}</p>
<div id="form"></div>
<button id="run" type="button">Run demo</button>
<div id="out"></div>
<p class="note">Offline replay of recorded fixture outputs. Prompts, model settings and fixtures live in the DM-9 recipe this page was exported from.</p>
</main>
<script>
const recipe = ${embedded};
const form = document.getElementById('form');
const fields = {};
for (const input of recipe.inputs || []) {
  const label = document.createElement('label');
  label.textContent = input.label || input.id;
  form.appendChild(label);
  let el;
  if (input.type === 'textarea') { el = document.createElement('textarea'); el.rows = 5; }
  else if (input.type === 'select') {
    el = document.createElement('select');
    for (const opt of input.options || []) { const o = document.createElement('option'); o.value = opt; o.textContent = opt; el.appendChild(o); }
  } else if (input.type === 'toggle') { el = document.createElement('input'); el.type = 'checkbox'; }
  else { el = document.createElement('input'); el.type = input.type === 'number' ? 'number' : 'text'; }
  if (input.default !== undefined && input.type !== 'toggle') el.value = input.default;
  if (input.type === 'toggle') el.checked = Boolean(input.default);
  form.appendChild(el);
  fields[input.id] = { input, el };
}
function render(text, ctx) {
  return String(text).replace(/\\{\\{\\s*([a-z][a-z0-9_-]*)\\s*\\}\\}/gi, (w, k) =>
    Object.prototype.hasOwnProperty.call(ctx, k) ? String(ctx[k]) : w);
}
function deep(value, ctx) {
  if (typeof value === 'string') return render(value, ctx);
  if (Array.isArray(value)) return value.map((v) => deep(v, ctx));
  if (value && typeof value === 'object') { const o = {}; for (const k in value) o[k] = deep(value[k], ctx); return o; }
  return value;
}
document.getElementById('run').addEventListener('click', () => {
  const values = {};
  for (const id in fields) {
    const { input, el } = fields[id];
    values[id] = input.type === 'toggle' ? el.checked : el.value;
  }
  const out = document.getElementById('out');
  out.textContent = '';
  let previous = '';
  for (const step of recipe.steps || []) {
    const ctx = Object.assign({}, values, { previous });
    const output = deep(step.fixture, ctx);
    const text = typeof output === 'string' ? output : JSON.stringify(output, null, 2);
    const box = document.createElement('section'); box.className = 'step';
    const h = document.createElement('h2'); h.textContent = step.title || step.id;
    const pre = document.createElement('pre'); pre.textContent = text;
    box.appendChild(h); box.appendChild(pre); out.appendChild(box);
    previous = text;
  }
});
</script>
</body>
</html>
`;
}

function promptPack(recipe) {
  const m = manifest(recipe);
  const lines = [
    `# ${recipe.title || recipe.name} — prompt pack`,
    '',
    recipe.tagline || '',
    '',
    `- Audience: ${recipe.audience || '(not stated)'}`,
    `- Model: ${(recipe.model || {}).name || '(not recorded)'} (temperature ${(recipe.model || {}).temperature ?? 'default'}, seed ${(recipe.model || {}).seed ?? 'none'})`,
    `- Recipe hash: \`${m.recipeHash}\``,
    `- Reproducible offline: ${m.reproducibleOffline ? 'yes, every step has a fixture' : 'no, some steps lack fixtures'}`,
    '',
    '## Inputs',
    '',
    ...(recipe.inputs || []).map((i) => `- \`{{${i.id}}}\` (${i.type}) ${i.label || ''}${i.default !== undefined ? ` — default: ${JSON.stringify(i.default)}` : ''}`),
    '',
    '## Steps',
  ];
  (recipe.steps || []).forEach((step, i) => {
    lines.push(
      '',
      `### ${i + 1}. ${step.title || step.id} (\`${step.id}\`, output: ${step.output || 'text'})`,
      '',
      'Prompt:',
      '',
      '```text',
      String(step.prompt || ''),
      '```',
      '',
      'Recorded fixture output:',
      '',
      '```',
      typeof step.fixture === 'string' ? step.fixture : JSON.stringify(step.fixture ?? null, null, 2),
      '```',
    );
  });
  lines.push(
    '',
    '## Rebuild checklist',
    '',
    '- [ ] Inputs match the list above, with the same defaults',
    '- [ ] Prompts are used verbatim, in order, with {{previous}} fed from the prior step',
    '- [ ] Model name, temperature and seed match the manifest',
    '- [ ] Fixture replay produces the recorded outputs with default inputs',
    '- [ ] No API key or secret is committed anywhere',
    '',
  );
  return lines.join('\n');
}

function skillFile(recipe) {
  const name = slugify(recipe.name || recipe.title);
  return [
    '---',
    `name: ${name}`,
    `description: Run or rebuild the "${recipe.title || name}" demo from its DM-9 recipe. Use when asked to reproduce, extend or re-record this demo.`,
    '---',
    '',
    `# ${recipe.title || name}`,
    '',
    recipe.tagline || '',
    '',
    '## How to run it',
    '',
    '1. Validate the recipe first; fix every error before running.',
    '2. Replay fixtures offline to see the recorded behaviour with default inputs.',
    '3. For a live run, use the recorded model, temperature and seed; keys come from the environment, never from the recipe.',
    '4. After any prompt or model change, re-record fixtures and regenerate the manifest.',
    '',
    '## Steps',
    '',
    ...(recipe.steps || []).map((s, i) => `${i + 1}. **${s.title || s.id}** (\`${s.id}\`) — output: ${s.output || 'text'}`),
    '',
    '## Rules',
    '',
    '- Never invent fixture outputs; record them from a real run or label them as samples.',
    '- Never put an API key in the recipe, the exported page, or this file.',
    '',
  ].join('\n');
}

function manifestMarkdown(recipe) {
  const m = manifest(recipe);
  return [
    `# Reproducibility manifest — ${m.title || m.name}`,
    '',
    `- Recipe hash: \`${m.recipeHash}\``,
    `- Model: ${m.model.name || '(not recorded)'} via ${m.model.provider || '(provider not recorded)'}`,
    `- Temperature: ${m.model.temperature ?? 'default'} · Seed: ${m.model.seed ?? 'none'}`,
    `- Reproducible offline: ${m.reproducibleOffline ? 'yes' : 'no'}`,
    `- Validation: ${m.validation.valid ? 'valid' : 'INVALID'}, score ${m.validation.score}/100`,
    '',
    '| Step | Output | Prompt hash | Fixture hash |',
    '|---|---|---|---|',
    ...m.steps.map((s) => `| ${s.id} | ${s.output} | \`${s.promptHash.slice(0, 12)}…\` | ${s.fixtureHash ? `\`${s.fixtureHash.slice(0, 12)}…\`` : 'none'} |`),
    '',
  ].join('\n');
}

module.exports = { escapeHtml, exportHtml, promptPack, skillFile, manifestMarkdown };
