'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const {
  validateRecipe, manifest, diffRecipes, templates, hash, promptRefs, renderTemplate,
} = require('../src/recipe');

test('all built-in templates validate at 100', () => {
  for (const t of templates()) {
    const check = validateRecipe(t);
    assert.equal(check.valid, true, `${t.name}: ${check.errors.join('; ')}`);
    assert.equal(check.score, 100, `${t.name} warnings: ${check.warnings.join('; ')}`);
  }
});

test('unknown prompt reference is an error', () => {
  const r = templates()[0];
  r.steps[0].prompt = 'Write about {{nope}} at length please.';
  const check = validateRecipe(r);
  assert.equal(check.valid, false);
  assert.match(check.errors.join(' '), /unknown input/);
});

test('duplicate ids and bad select options are errors', () => {
  const r = templates()[0];
  r.inputs.push({ id: 'product', label: 'Again', type: 'select', options: ['only'], default: 'only' });
  const check = validateRecipe(r);
  assert.match(check.errors.join(' '), /duplicate input id/);
  assert.match(check.errors.join(' '), /at least 2 options/);
});

test('missing fixture warns but stays valid', () => {
  const r = templates()[0];
  delete r.steps[0].fixture;
  const check = validateRecipe(r);
  assert.equal(check.valid, true);
  assert.match(check.warnings.join(' '), /cannot be replayed offline/);
  assert.ok(check.score < 100);
});

test('secret-looking content is rejected', () => {
  const r = templates()[0];
  r.steps[0].fixture = 'key is sk-abcdefghijklmnopqrstuvwxyz0123456789';
  const check = validateRecipe(r);
  assert.equal(check.valid, false);
  assert.match(check.errors.join(' '), /secret/);
});

test('temperature and seed are range-checked', () => {
  const r = templates()[0];
  r.model.temperature = 3;
  r.model.seed = 1.5;
  const check = validateRecipe(r);
  assert.match(check.errors.join(' '), /temperature/);
  assert.match(check.errors.join(' '), /seed/);
});

test('manifest hashes are stable and key-order independent', () => {
  const r = templates()[1];
  const shuffled = JSON.parse(JSON.stringify(Object.fromEntries(Object.entries(r).reverse())));
  assert.equal(manifest(r).recipeHash, manifest(shuffled).recipeHash);
  assert.equal(manifest(r).reproducibleOffline, true);
  assert.equal(manifest(r).steps.length, 2);
  assert.ok(manifest(r).steps.every((s) => s.promptHash.length === 64 && s.fixtureHash.length === 64));
});

test('diff flags prompt and model changes as breaking', () => {
  const a = templates()[0];
  const b = templates()[0];
  b.steps[0].prompt += ' Be brief.';
  b.model.name = 'other-model';
  const diff = diffRecipes(a, b);
  assert.equal(diff.breaking, true);
  assert.ok(diff.changes.some((c) => c.kind === 'prompt-changed'));
  assert.ok(diff.changes.some((c) => c.kind === 'model'));
  assert.equal(diffRecipes(a, templates()[0]).identical, true);
});

test('diff flags removed input as breaking, fixture change as not', () => {
  const a = templates()[0];
  const b = templates()[0];
  b.inputs = b.inputs.filter((i) => i.id !== 'tone');
  b.steps[0].fixture = 'new recorded output';
  const diff = diffRecipes(a, b);
  assert.ok(diff.changes.some((c) => c.kind === 'input-removed' && c.breaking));
  assert.ok(diff.changes.some((c) => c.kind === 'fixture-changed' && !c.breaking));
});

test('promptRefs and renderTemplate handle spacing and unknowns', () => {
  assert.deepEqual(promptRefs('Hi {{ name }}, {{name}} and {{previous}}'), ['name', 'previous']);
  assert.equal(renderTemplate('Hi {{name}} {{missing}}', { name: 'Ana' }), 'Hi Ana {{missing}}');
  assert.equal(hash('x'), hash('x'));
  assert.notEqual(hash({ a: 1 }), hash({ a: 2 }));
});
