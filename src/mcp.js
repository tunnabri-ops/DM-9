'use strict';

// Minimal MCP stdio server (newline-delimited JSON-RPC 2.0). Compute only:
// it validates, replays fixtures and renders packs from recipes the caller
// supplies. It never runs a live model and never touches the filesystem.

const readline = require('node:readline');
const { validateRecipe, manifest, diffRecipes, templates } = require('./recipe');
const { runFixture } = require('./run');
const { promptPack, skillFile } = require('./render');

const TOOLS = [
  {
    name: 'validate_recipe',
    description: 'Score a DM-9 demo recipe 0-100: structure, prompt references, fixtures for offline replay, secret scan.',
    inputSchema: { type: 'object', required: ['recipe'], properties: { recipe: { type: 'object' } } },
  },
  {
    name: 'run_fixture',
    description: 'Replay a recipe offline from its recorded fixtures with the given input values. Deterministic, no network.',
    inputSchema: {
      type: 'object', required: ['recipe'],
      properties: { recipe: { type: 'object' }, values: { type: 'object' } },
    },
  },
  {
    name: 'manifest',
    description: 'Reproducibility manifest for a recipe: recipe/prompt/fixture hashes, model settings, offline-replay status.',
    inputSchema: { type: 'object', required: ['recipe'], properties: { recipe: { type: 'object' } } },
  },
  {
    name: 'prompt_pack',
    description: 'Markdown prompt pack (inputs, verbatim prompts, fixtures, rebuild checklist) plus a SKILL.md for the recipe.',
    inputSchema: { type: 'object', required: ['recipe'], properties: { recipe: { type: 'object' } } },
  },
  {
    name: 'diff_recipes',
    description: 'Diff two recipe versions and flag breaking changes (model, prompt, removed input/step, output type).',
    inputSchema: {
      type: 'object', required: ['before', 'after'],
      properties: { before: { type: 'object' }, after: { type: 'object' } },
    },
  },
  {
    name: 'templates',
    description: 'The three built-in starter recipes (product copy, data explainer, code reviewer).',
    inputSchema: { type: 'object', properties: {} },
  },
];

function callTool(name, args = {}) {
  switch (name) {
    case 'validate_recipe': return validateRecipe(args.recipe);
    case 'run_fixture': return runFixture(args.recipe, args.values || {});
    case 'manifest': return manifest(args.recipe);
    case 'prompt_pack': return { pack: promptPack(args.recipe), skill: skillFile(args.recipe) };
    case 'diff_recipes': return diffRecipes(args.before, args.after);
    case 'templates': return { templates: templates() };
    default: throw new Error(`unknown tool: ${name}`);
  }
}

function handle(message) {
  const { id, method, params } = message;
  if (method === 'initialize') {
    return {
      jsonrpc: '2.0', id,
      result: {
        protocolVersion: '2024-11-05',
        capabilities: { tools: {} },
        serverInfo: { name: 'dm-9', version: '1.0.0' },
      },
    };
  }
  if (method === 'tools/list') return { jsonrpc: '2.0', id, result: { tools: TOOLS } };
  if (method === 'tools/call') {
    try {
      const result = callTool(params.name, params.arguments || {});
      return {
        jsonrpc: '2.0', id,
        result: { content: [{ type: 'text', text: JSON.stringify(result, null, 2) }] },
      };
    } catch (e) {
      return {
        jsonrpc: '2.0', id,
        result: { isError: true, content: [{ type: 'text', text: e.message }] },
      };
    }
  }
  if (id === undefined) return null;
  return { jsonrpc: '2.0', id, error: { code: -32601, message: `method not found: ${method}` } };
}

function serveMcp(input = process.stdin, output = process.stdout) {
  const rl = readline.createInterface({ input });
  rl.on('line', (line) => {
    if (!line.trim()) return;
    let message;
    try { message = JSON.parse(line); } catch { return; }
    const reply = handle(message);
    if (reply) output.write(`${JSON.stringify(reply)}\n`);
  });
  return rl;
}

module.exports = { TOOLS, callTool, handle, serveMcp };
