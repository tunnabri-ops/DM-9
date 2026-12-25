# DM-9

**Reproducible AI demo recipes.** One JSON file describes a whole demo — its
inputs, the exact prompts, the model settings, and a recorded fixture output
for every step — so the demo can be replayed offline, exported as a standalone
page, handed to a coding agent as a prompt pack, and reproduced months later
from a hash-stamped manifest.

Zero dependencies. Node.js 18+.

Inspired by [google-gemini/demolab](https://github.com/google-gemini/demolab),
the skills/prompts/scripts library for building and reproducing model demos.
DM-9 is an original implementation of the reproducibility idea, not a copy.

## Why

A demo that only exists as a screen recording or a chat transcript cannot be
rebuilt, retested, or trusted. A DM-9 recipe makes the demo a checked-in
artifact:

- **Fixture replay** — every step carries a recorded output, so the demo runs
  offline and deterministically, with your own input values substituted in.
- **Validation** — a 0–100 score catches unknown prompt references, missing
  fixtures, duplicate ids, unrecorded model settings, and secret-looking
  strings before you share the recipe.
- **Manifest** — SHA-256 hashes of the recipe, each prompt, and each fixture,
  plus model name/temperature/seed, so "same demo" is verifiable.
- **Diff** — compare two recipe versions; prompt, model, removed-input and
  output-type changes are flagged breaking.
- **Exports** — a standalone interactive HTML page (no network, strict CSP),
  a Markdown prompt pack with a rebuild checklist, and a `SKILL.md` so an
  agent can rerun the demo.
- **Live runs** — the same recipe can run against any OpenAI-compatible chat
  endpoint, prompts in order, `{{previous}}` chained between steps.

## Quick start

```sh
git clone https://github.com/tunnabri-ops/DM-9.git
cd DM-9
node bin/dm9.js templates
node bin/dm9.js init product-copy-studio recipe.json
node bin/dm9.js validate recipe.json
node bin/dm9.js run recipe.json --set product="PeakPad"
node bin/dm9.js export recipe.json demo.html   # open demo.html in a browser
node bin/dm9.js studio                          # http://127.0.0.1:4179
```

Or just `node bin/dm9.js demo` to validate and replay a built-in template.

## The recipe format

```json
{
  "name": "product-copy-studio",
  "title": "Product Copy Studio",
  "tagline": "One product brief in, launch-ready copy out.",
  "audience": "Indie makers launching a product",
  "model": { "provider": "openai-compatible", "name": "your-model", "temperature": 0.7, "seed": 42 },
  "theme": { "accent": "#6d28d9", "mode": "auto" },
  "inputs": [
    { "id": "product", "label": "Product name", "type": "text", "required": true, "default": "TrailMix Notes" },
    { "id": "tone", "label": "Tone", "type": "select", "options": ["playful", "plain", "premium"], "default": "plain" }
  ],
  "steps": [
    {
      "id": "headline",
      "title": "Headline options",
      "output": "markdown",
      "prompt": "Write 5 headline options for {{product}}. Tone: {{tone}}.",
      "fixture": "1. {{product}}: notes that work where signal does not\n..."
    }
  ]
}
```

- Input types: `text`, `textarea`, `select`, `number`, `toggle`.
- Output types: `text`, `markdown`, `json`, `table`, `code`.
- Prompts reference inputs as `{{input_id}}` and the prior step's output as
  `{{previous}}`. Fixtures may use the same placeholders, and JSON fixtures
  stay structured.
- Three starter recipes live in [`examples/`](examples/): product copy,
  data explainer, and code reviewer.

## Commands

| Command | What it does |
|---|---|
| `dm9 templates` | List built-in starter recipes |
| `dm9 init <template> [file]` | Write a starter recipe (never overwrites) |
| `dm9 validate <recipe.json>` | Score 0–100 with errors and warnings |
| `dm9 run <recipe.json> [--set k=v]` | Replay fixtures offline |
| `dm9 run <recipe.json> --live` | Run against an OpenAI-compatible endpoint |
| `dm9 manifest <recipe.json> [--md]` | Reproducibility manifest |
| `dm9 diff <old.json> <new.json>` | Diff versions, flag breaking changes |
| `dm9 export <recipe.json> [out]` | Standalone interactive demo page |
| `dm9 pack <recipe.json>` | Prompt pack + `SKILL.md` to stdout |
| `dm9 demo` | Validate and replay the product-copy template |
| `dm9 studio [port]` | Local studio on 127.0.0.1 (fixture replay only) |
| `dm9 mcp` | MCP stdio server (compute only, no live runs) |

Live runs read `DM9_ENDPOINT` (default `https://api.openai.com/v1`) and
`DM9_API_KEY` from the environment. Keys are never written into a recipe,
an export, or a manifest — and the validator rejects recipes that contain
secret-looking strings.

## MCP server

`node bin/dm9.js mcp` speaks newline-delimited JSON-RPC 2.0 with six tools:
`validate_recipe`, `run_fixture`, `manifest`, `prompt_pack`, `diff_recipes`,
and `templates`. It is compute-only: no filesystem access and no live model
calls, so an agent can check and replay recipes safely.

## Honest limits

- Fixtures are recorded outputs, not model calls. Replay shows what was
  recorded (with your inputs substituted); it does not prove the live model
  still answers the same way. Re-record fixtures after model changes.
- The exported page replays fixtures only. It deliberately has no API key
  field and loads nothing from the network.
- Live mode supports OpenAI-compatible chat completions only, one prompt per
  step, no streaming and no tool calls.
- The secret scan is a pattern check, not a guarantee. Review a recipe before
  publishing it, as you would any file.

## Tests

```sh
npm test
```

24 tests cover validation, manifest hashing, diffing, fixture replay, live
runs against a fake endpoint, export escaping, the studio API, and the MCP
server.

## License

MIT — see [LICENSE](LICENSE).
