---
name: dm-9
description: Build, validate, replay and export reproducible AI demo recipes with DM-9. Use when asked to make a model demo reproducible, record demo fixtures, export a standalone demo page, or diff two demo versions.
---

# DM-9 — reproducible AI demo recipes

A recipe is one JSON file: `inputs` (text/textarea/select/number/toggle),
ordered `steps` (prompt with `{{input_id}}` and `{{previous}}` placeholders,
an output type, and a recorded `fixture`), `model` settings
(name/temperature/seed), and a `theme`.

## Workflow

1. Start from a template: `node bin/dm9.js templates`, then
   `node bin/dm9.js init <template> recipe.json`.
2. Validate before anything else: `node bin/dm9.js validate recipe.json`.
   Fix every error; treat "no fixture" warnings as unfinished work.
3. Replay offline: `node bin/dm9.js run recipe.json --set key=value`.
4. Export a standalone page: `node bin/dm9.js export recipe.json demo.html`.
5. Before sharing, print `node bin/dm9.js manifest recipe.json --md` and
   confirm the recipe hash and model settings are the ones you mean to ship.
6. After editing a recipe, run `node bin/dm9.js diff old.json new.json`;
   breaking changes need re-recorded fixtures.

## Rules

- Never invent fixture outputs and present them as recorded model answers.
  Label sample fixtures as samples, or record them from a real live run.
- Never put an API key in a recipe, export, or manifest. Live runs read
  `DM9_ENDPOINT` / `DM9_API_KEY` from the environment only.
- The exported page and the studio replay fixtures only; they never call a
  model. Say so when handing them over.
- Keep prompts verbatim in the recipe: the prompt hash is part of the
  reproducibility claim.
