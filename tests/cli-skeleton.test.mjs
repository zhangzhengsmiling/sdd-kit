import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const exec = promisify(execFile);
const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const bin = path.join(repo, 'bin', 'sdd.mjs');

async function run(args, opts = {}) {
  try {
    const { stdout } = await exec(process.execPath, [bin, ...args], { cwd: repo, ...opts });
    return { code: 0, json: JSON.parse(stdout) };
  } catch (e) {
    return { code: e.code, json: JSON.parse(e.stdout) };
  }
}

test('version returns json ok', async () => {
  const r = await run(['version']);
  assert.equal(r.code, 0);
  assert.equal(r.json.ok, true);
  assert.equal(r.json.version, '0.1.0');
});

test('unknown command exits 1 with error code', async () => {
  const r = await run(['nope']);
  assert.equal(r.code, 1);
  assert.equal(r.json.ok, false);
  assert.equal(r.json.error, 'unknown_command');
});
