import { test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import fs from 'node:fs';
import os from 'node:os';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { fileURLToPath } from 'node:url';

const exec = promisify(execFile);
const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const bin = path.join(repo, 'bin', 'sdd.mjs');
const fixtures = path.join(repo, 'tests', 'fixtures');

async function run(args, cwd) {
  try {
    const { stdout } = await exec(process.execPath, [bin, ...args], { cwd });
    return { code: 0, json: JSON.parse(stdout) };
  } catch (e) {
    return { code: e.code, json: JSON.parse(e.stdout) };
  }
}

function copyFixture(name) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sdd-init-'));
  fs.cpSync(path.join(fixtures, name), dir, { recursive: true });
  return dir;
}

test('init scaffolds change, config, state and templates', async () => {
  const dir = copyFixture('node-ts');
  const r = await run(['init', 'add theme toggle'], dir);
  assert.equal(r.code, 0);
  assert.equal(r.json.ok, true);
  assert.equal(r.json.change, 'add-theme-toggle');
  assert.equal(r.json.stage, 'prd_draft');
  const cfg = JSON.parse(fs.readFileSync(path.join(dir, 'sdd.config.json'), 'utf8'));
  assert.equal(cfg.commands.test, 'pnpm test');
  assert.equal(cfg.maxIterations, 5);
  const base = path.join(dir, 'openspec', 'changes', 'add-theme-toggle');
  for (const f of ['prd.md', '.sdd/state.json', '.sdd/test-plan.json']) {
    assert.ok(fs.existsSync(path.join(base, f)), f);
  }
  const prd = fs.readFileSync(path.join(base, 'prd.md'), 'utf8');
  assert.ok(prd.includes('## 待确认问题'));
  const state = JSON.parse(fs.readFileSync(path.join(base, '.sdd/state.json'), 'utf8'));
  assert.equal(state.stage, 'prd_draft');
  assert.equal(state.maxIterations, 5);
});

test('init without test command writes config and returns no_test_command', async () => {
  const dir = copyFixture('no-scripts');
  const r = await run(['init', 'do something'], dir);
  assert.equal(r.code, 1);
  assert.equal(r.json.error, 'no_test_command');
  assert.ok(fs.existsSync(path.join(dir, 'sdd.config.json')));
  assert.ok(fs.existsSync(path.join(dir, 'openspec', 'changes', 'do-something', '.sdd', 'state.json')));
});

test('init does not overwrite existing config', async () => {
  const dir = copyFixture('node-ts');
  await run(['init', 'first change'], dir);
  const cfgPath = path.join(dir, 'sdd.config.json');
  const cfg = JSON.parse(fs.readFileSync(cfgPath, 'utf8'));
  cfg.commands.test = 'echo custom';
  fs.writeFileSync(cfgPath, JSON.stringify(cfg, null, 2));
  const r = await run(['init', 'second change', '--name', 'second'], dir);
  assert.equal(r.json.ok, true);
  assert.equal(JSON.parse(fs.readFileSync(cfgPath, 'utf8')).commands.test, 'echo custom');
});
