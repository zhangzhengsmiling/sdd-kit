import { test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { detectStack } from '../src/detect.mjs';

const fixtures = path.resolve(path.dirname(fileURLToPath(import.meta.url)), 'fixtures');

test('detects node project with pnpm and scripts', () => {
  const r = detectStack(path.join(fixtures, 'node-ts'));
  assert.equal(r.packageManager, 'pnpm');
  assert.equal(r.commands.test, 'pnpm test');
  assert.equal(r.commands.lint, 'pnpm lint');
  assert.equal(r.commands.typecheck, 'pnpm typecheck');
  assert.equal(r.commands.build, 'pnpm build');
});

test('detects python project', () => {
  const r = detectStack(path.join(fixtures, 'python'));
  assert.equal(r.packageManager, 'pip');
  assert.equal(r.commands.test, 'pytest -q');
});

test('returns empty commands when no scripts', () => {
  const r = detectStack(path.join(fixtures, 'no-scripts'));
  assert.deepEqual(r.commands, {});
  assert.equal(r.packageManager, 'npm');
});
