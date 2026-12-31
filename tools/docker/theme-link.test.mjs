// Pins the two theme sheets of the sign-in page and their order (hugmesh-host-shell #294).
//
//   node --test "tools/docker/*.test.mjs"      (npm run docker:test)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const html = readFileSync(new URL('../../src/index.html', import.meta.url), 'utf8');
const markup = html.replace(/<!--[\s\S]*?-->/g, '');

test('the saved domain theme is linked after the start-up theme, so it wins', () => {
  const sheets = [...markup.matchAll(/<link\b[^>]*\brel="stylesheet"[^>]*>/g)].map((m) => m[0].match(/\bhref="([^"]*)"/)[1]);
  // Root-absolute, and no domain in it: admin-bff picks the domain by the request's host.
  assert.deepEqual(sheets, ['hug-theme.css', '/bff/public/theme.css']);
});
