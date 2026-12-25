# Changelog

## 1.0.0 — 2026-12-25

- Demo recipe format: inputs, ordered prompt steps, model settings, recorded
  fixture outputs, theme.
- Validator with 0–100 score, prompt-reference checks and a secret scan.
- Deterministic offline fixture replay with input substitution and
  `{{previous}}` chaining; live runs against OpenAI-compatible endpoints.
- Reproducibility manifest with SHA-256 recipe/prompt/fixture hashes.
- Recipe diff with breaking-change flags.
- Exports: standalone interactive demo page, Markdown prompt pack, SKILL.md.
- Three starter recipes, local studio (127.0.0.1, fixture replay only), and
  an MCP stdio server with six compute-only tools.
