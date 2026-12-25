'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { templates } = require('../src/recipe');
const { createServer } = require('../src/server');
const { handle, TOOLS } = require('../src/mcp');

async function withServer(fn) {
  const server = createServer();
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const base = `http://127.0.0.1:${server.address().port}`;
  try { await fn(base); } finally { server.close(); }
}

test('studio serves the page and templates', async () => {
  await withServer(async (base) => {
    const page = await (await fetch(`${base}/`)).text();
    assert.match(page, /DM-9 Studio/);
    const data = await (await fetch(`${base}/api/templates`)).json();
    assert.equal(data.templates.length, 3);
  });
});

test('studio validates, replays, manifests and exports', async () => {
  await withServer(async (base) => {
    const post = async (pathName, body) => {
      const res = await fetch(`${base}${pathName}`, {
        method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body),
      });
      return { status: res.status, data: await res.json() };
    };
    const recipe = templates()[0];
    const check = await post('/api/validate', { recipe });
    assert.equal(check.data.score, 100);
    const run = await post('/api/run', { recipe, values: { product: 'PeakPad' } });
    assert.match(run.data.outputs[0].output, /PeakPad/);
    const man = await post('/api/manifest', { recipe });
    assert.equal(man.data.format, 'dm9-manifest/1');
    const exp = await post('/api/export', { recipe });
    assert.match(exp.data.html, /Run demo/);
    assert.match(exp.data.pack, /prompt pack/);
    const bad = await post('/api/run', { recipe: { name: 'x' } });
    assert.equal(bad.status, 400);
    const missing = await post('/api/validate', {});
    assert.equal(missing.status, 400);
  });
});

test('mcp lists tools and answers calls', () => {
  assert.equal(TOOLS.length, 6);
  const list = handle({ jsonrpc: '2.0', id: 1, method: 'tools/list' });
  assert.equal(list.result.tools.length, 6);
  const call = handle({
    jsonrpc: '2.0', id: 2, method: 'tools/call',
    params: { name: 'validate_recipe', arguments: { recipe: templates()[0] } },
  });
  assert.match(call.result.content[0].text, /"score": 100/);
  const init = handle({ jsonrpc: '2.0', id: 3, method: 'initialize' });
  assert.equal(init.result.serverInfo.name, 'dm-9');
});

test('mcp reports tool errors without crashing', () => {
  const call = handle({
    jsonrpc: '2.0', id: 4, method: 'tools/call',
    params: { name: 'run_fixture', arguments: { recipe: { name: 'x' } } },
  });
  assert.equal(call.result.isError, true);
  const unknown = handle({ jsonrpc: '2.0', id: 5, method: 'nope' });
  assert.equal(unknown.error.code, -32601);
});
