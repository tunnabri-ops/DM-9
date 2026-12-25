'use strict';

// Local studio server. Binds to 127.0.0.1 only, fixture replay only:
// live runs (and their keys) stay in the CLI.

const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const { validateRecipe, manifest, templates } = require('./recipe');
const { runFixture } = require('./run');
const { exportHtml, promptPack } = require('./render');

const MAX_BODY = 512 * 1024;

function sendJson(res, status, body) {
  const text = JSON.stringify(body);
  res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'content-length': Buffer.byteLength(text) });
  res.end(text);
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > MAX_BODY) { reject(new Error('request body too large')); req.destroy(); return; }
      chunks.push(chunk);
    });
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });
}

function createServer() {
  const indexHtml = fs.readFileSync(path.join(__dirname, '..', 'public', 'index.html'), 'utf8');
  return http.createServer(async (req, res) => {
    const url = new URL(req.url, 'http://127.0.0.1');
    try {
      if (req.method === 'GET' && url.pathname === '/') {
        res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
        res.end(indexHtml);
        return;
      }
      if (req.method === 'GET' && url.pathname === '/api/templates') {
        sendJson(res, 200, { templates: templates() });
        return;
      }
      if (req.method === 'POST' && url.pathname.startsWith('/api/')) {
        const body = JSON.parse((await readBody(req)) || '{}');
        const recipe = body.recipe;
        if (!recipe) { sendJson(res, 400, { error: 'recipe is required' }); return; }
        if (url.pathname === '/api/validate') { sendJson(res, 200, validateRecipe(recipe)); return; }
        if (url.pathname === '/api/run') { sendJson(res, 200, runFixture(recipe, body.values || {})); return; }
        if (url.pathname === '/api/manifest') { sendJson(res, 200, manifest(recipe)); return; }
        if (url.pathname === '/api/export') { sendJson(res, 200, { html: exportHtml(recipe), pack: promptPack(recipe) }); return; }
      }
      sendJson(res, 404, { error: 'not found' });
    } catch (e) {
      sendJson(res, 400, { error: e.message });
    }
  });
}

function serve(port = 4179) {
  const server = createServer();
  return new Promise((resolve) => {
    server.listen(port, '127.0.0.1', () => resolve(server));
  });
}

module.exports = { createServer, serve };
