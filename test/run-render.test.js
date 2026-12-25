'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { templates } = require('../src/recipe');
const { runFixture, runLive, parseOutput } = require('../src/run');
const { exportHtml, promptPack, skillFile, manifestMarkdown, escapeHtml } = require('../src/render');

test('fixture replay substitutes inputs and chains previous', () => {
  const result = runFixture(templates()[0], { product: 'PeakPad', audience: 'climbers' });
  assert.equal(result.mode, 'fixture');
  assert.match(result.outputs[0].output, /PeakPad/);
  assert.match(result.outputs[1].prompt, /PeakPad: notes/);
  assert.match(result.outputs[1].output, /climbers/);
});

test('fixture replay is deterministic', () => {
  const a = runFixture(templates()[1]);
  const b = runFixture(templates()[1]);
  assert.deepEqual(a, b);
});

test('missing required input and missing fixture throw', () => {
  const r = templates()[0];
  delete r.inputs[0].default;
  assert.throws(() => runFixture(r, {}), /missing required input/);
  const r2 = templates()[0];
  delete r2.steps[1].fixture;
  assert.throws(() => runFixture(r2), /no fixture to replay/);
});

test('json fixture outputs stay structured', () => {
  const result = runFixture(templates()[2]);
  assert.equal(result.outputs[0].parsed.kind, 'json');
  assert.equal(result.outputs[0].parsed.data.issues.length, 2);
});

test('parseOutput handles json, table and bad json', () => {
  assert.deepEqual(parseOutput('{"a":1}', 'json').data, { a: 1 });
  assert.match(parseOutput('nope', 'json').error, /not valid JSON/);
  const table = parseOutput('| A | B |\n|---|---|\n| 1 | 2 |', 'table');
  assert.deepEqual(table.rows, [['A', 'B'], ['1', '2']]);
});

test('live run posts prompts in order with seed and previous', async () => {
  const recipe = templates()[0];
  recipe.model.name = 'test-model';
  const calls = [];
  const fetchImpl = async (url, opts) => {
    calls.push({ url, body: JSON.parse(opts.body), auth: opts.headers.authorization });
    return {
      ok: true,
      json: async () => ({ choices: [{ message: { content: `reply ${calls.length}` } }] }),
    };
  };
  const result = await runLive(recipe, {}, { endpoint: 'https://example.test/v1/', apiKey: 'test-key', fetchImpl });
  assert.equal(result.mode, 'live');
  assert.equal(calls.length, 2);
  assert.equal(calls[0].url, 'https://example.test/v1/chat/completions');
  assert.equal(calls[0].body.seed, 42);
  assert.equal(calls[0].auth, 'Bearer test-key');
  assert.match(calls[1].body.messages[0].content, /reply 1/);
});

test('live run refuses placeholder model and surfaces HTTP errors', async () => {
  await assert.rejects(() => runLive(templates()[0], {}, { fetchImpl: async () => ({ ok: true }) }), /set model\.name/);
  const recipe = templates()[0];
  recipe.model.name = 'm';
  await assert.rejects(
    () => runLive(recipe, {}, { fetchImpl: async () => ({ ok: false, status: 429 }) }),
    /HTTP 429/,
  );
});

test('exported page is standalone, escaped and embeds the recipe safely', () => {
  const r = templates()[0];
  r.title = 'Evil </script><script>alert(1)</script>';
  const html = exportHtml(r);
  assert.ok(!html.includes('</script><script>alert(1)'));
  assert.ok(html.includes('\\u003c/script>'));
  assert.ok(!/src="https?:/.test(html));
  assert.match(html, /Content-Security-Policy/);
  assert.match(html, /Run demo/);
});

test('prompt pack and skill file carry prompts, fixtures and rules', () => {
  const pack = promptPack(templates()[1]);
  assert.match(pack, /Rebuild checklist/);
  assert.match(pack, /\{\{metrics\}\}/);
  assert.match(pack, /Recipe hash/);
  const skill = skillFile(templates()[1]);
  assert.match(skill, /^---\nname: data-explainer/);
  assert.match(skill, /Never put an API key/);
  assert.match(manifestMarkdown(templates()[1]), /Reproducibility manifest/);
});

test('escapeHtml escapes the five characters', () => {
  assert.equal(escapeHtml(`<a href="x">'&'</a>`), '&lt;a href=&quot;x&quot;&gt;&#39;&amp;&#39;&lt;/a&gt;');
});
