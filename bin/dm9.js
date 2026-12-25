#!/usr/bin/env node
'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { validateRecipe, manifest, diffRecipes, templates } = require('../src/recipe');
const { runFixture, runLive } = require('../src/run');
const { exportHtml, promptPack, skillFile, manifestMarkdown } = require('../src/render');
const { serve } = require('../src/server');
const { serveMcp } = require('../src/mcp');

const HELP = `DM-9 — reproducible AI demo recipes

Usage:
  dm9 templates                     List built-in starter recipes
  dm9 init <template> [file]        Write a starter recipe (default: recipe.json)
  dm9 validate <recipe.json>        Score a recipe and list errors/warnings
  dm9 run <recipe.json> [--set k=v]  Replay fixtures offline (deterministic)
  dm9 run <recipe.json> --live      Run against an OpenAI-compatible endpoint
                                    (DM9_ENDPOINT, DM9_API_KEY from the environment)
  dm9 manifest <recipe.json> [--md] Reproducibility manifest (JSON or Markdown)
  dm9 diff <old.json> <new.json>    Diff two recipe versions, flag breaking changes
  dm9 export <recipe.json> [out]    Standalone interactive demo page (default: demo.html)
  dm9 pack <recipe.json>            Prompt pack + SKILL.md (Markdown, to stdout)
  dm9 demo                          Validate and replay the product-copy template
  dm9 studio [port]                 Local studio on 127.0.0.1 (default 4179)
  dm9 mcp                           MCP stdio server (compute only, no live runs)
`;

function readRecipe(file) {
  return JSON.parse(fs.readFileSync(file, 'utf8'));
}

function parseSets(args) {
  const values = {};
  for (let i = 0; i < args.length; i++) {
    if (args[i] === '--set' && args[i + 1]) {
      const eq = args[i + 1].indexOf('=');
      if (eq > 0) values[args[i + 1].slice(0, eq)] = args[i + 1].slice(eq + 1);
      i++;
    }
  }
  return values;
}

function printRun(result) {
  console.log(`${result.name} (${result.mode}${result.model ? `, ${result.model}` : ''})`);
  for (const out of result.outputs) {
    console.log(`\n## ${out.title}`);
    console.log(typeof out.output === 'string' ? out.output : JSON.stringify(out.output, null, 2));
  }
}

async function main(argv) {
  const [command, ...args] = argv;
  switch (command) {
    case 'templates':
      for (const t of templates()) console.log(`${t.name}\t${t.title} — ${t.tagline}`);
      break;
    case 'init': {
      const template = templates().find((t) => t.name === args[0]);
      if (!template) throw new Error(`unknown template "${args[0] || ''}": run "dm9 templates"`);
      const file = args[1] || 'recipe.json';
      if (fs.existsSync(file)) throw new Error(`${file} already exists: refusing to overwrite`);
      fs.writeFileSync(file, `${JSON.stringify(template, null, 2)}\n`);
      console.log(`wrote ${file} from template ${template.name}`);
      break;
    }
    case 'validate': {
      const check = validateRecipe(readRecipe(args[0]));
      console.log(`score ${check.score}/100 — ${check.valid ? 'valid' : 'INVALID'}`);
      for (const e of check.errors) console.log(`  error: ${e}`);
      for (const w of check.warnings) console.log(`  warning: ${w}`);
      if (!check.valid) process.exitCode = 1;
      break;
    }
    case 'run': {
      const recipe = readRecipe(args[0]);
      const values = parseSets(args);
      const result = args.includes('--live')
        ? await runLive(recipe, values)
        : runFixture(recipe, values);
      printRun(result);
      break;
    }
    case 'manifest': {
      const recipe = readRecipe(args[0]);
      console.log(args.includes('--md') ? manifestMarkdown(recipe) : JSON.stringify(manifest(recipe), null, 2));
      break;
    }
    case 'diff': {
      const diff = diffRecipes(readRecipe(args[0]), readRecipe(args[1]));
      if (diff.identical) { console.log('identical recipes'); break; }
      for (const c of diff.changes) console.log(`${c.breaking ? 'BREAKING' : 'change  '} ${c.kind}: ${c.detail}`);
      if (diff.breaking) process.exitCode = 1;
      break;
    }
    case 'export': {
      const recipe = readRecipe(args[0]);
      const check = validateRecipe(recipe);
      if (!check.valid) throw new Error(`invalid recipe: ${check.errors.join('; ')}`);
      const out = args[1] || 'demo.html';
      fs.writeFileSync(out, exportHtml(recipe));
      console.log(`wrote ${out} (${path.basename(out)} is fully standalone, no network)`);
      break;
    }
    case 'pack': {
      const recipe = readRecipe(args[0]);
      console.log(promptPack(recipe));
      console.log('\n---\n');
      console.log(skillFile(recipe));
      break;
    }
    case 'demo': {
      const recipe = templates()[0];
      const check = validateRecipe(recipe);
      console.log(`template ${recipe.name}: score ${check.score}/100, ${check.errors.length} errors, ${check.warnings.length} warnings`);
      printRun(runFixture(recipe));
      break;
    }
    case 'studio': {
      const port = Number(args[0]) || 4179;
      await serve(port);
      console.log(`DM-9 studio at http://127.0.0.1:${port} (fixture replay only)`);
      break;
    }
    case 'mcp':
      serveMcp();
      break;
    default:
      console.log(HELP);
      if (command && command !== 'help' && command !== '--help') process.exitCode = 1;
  }
}

main(process.argv.slice(2)).catch((e) => {
  console.error(`error: ${e.message}`);
  process.exitCode = 1;
});
