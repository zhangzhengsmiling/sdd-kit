import { test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import fs from 'node:fs';
import os from 'node:os';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { fileURLToPath } from 'node:url';
import { runCommand } from '../src/runner.mjs';

const exec = promisify(execFile);
const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const bin = path.join(repo, 'bin', 'sdd.mjs');
const fixtures = path.join(repo, 'tests', 'fixtures');

async function run(args, cwd, envExtra = {}) {
  try {
    const { stdout } = await exec(process.execPath, [bin, ...args], { cwd, env: { ...process.env, ...envExtra } });
    return { code: 0, json: JSON.parse(stdout) };
  } catch (e) {
    return { code: e.code, json: JSON.parse(e.stdout) };
  }
}

const SPEC = `### Requirement: Theme
The system SHALL toggle.

#### Scenario: S1 - toggles theme
- GIVEN light
- WHEN click
- THEN dark

#### Scenario: S2 - persists theme
- GIVEN saved
- WHEN load
- THEN applied
`;
const PRD = `# PRD: theme-toggle

## 需求原文
theme toggle

## 背景与目标
支持主题切换

## 功能需求与验收标准
- 切换主题

## 边界与异常场景
- 默认浅色

## 非目标
无

## 已确认问题与假设
- 持久化到本地

## 待确认问题
无
`;
const TASKS = '# Tasks\n- [ ] 1. implement\n  - _Scenarios: S1, S2_\n';
const PLAN = {
  scenarios: [
    { id: 'S1', requirement: 'Theme', capability: 'theme', type: 'unit', tests: [{ file: 'test/mock-test.mjs', name: '[S1] toggles theme' }], status: 'pending', iterations: 0 },
    { id: 'S2', requirement: 'Theme', capability: 'theme', type: 'unit', tests: [{ file: 'test/mock-test.mjs', name: '[S2] persists theme' }], status: 'pending', iterations: 0 },
  ],
};

async function prepare({ plan = PLAN } = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sdd-test-'));
  fs.cpSync(path.join(fixtures, 'node-ts'), dir, { recursive: true });
  await run(['init', 'theme toggle'], dir);
  const base = path.join(dir, 'openspec', 'changes', 'theme-toggle');
  fs.writeFileSync(path.join(base, 'prd.md'), PRD);
  fs.mkdirSync(path.join(base, 'specs', 'theme'), { recursive: true });
  fs.writeFileSync(path.join(base, 'specs', 'theme', 'spec.md'), SPEC);
  fs.writeFileSync(path.join(base, 'tasks.md'), TASKS);
  fs.writeFileSync(path.join(base, '.sdd', 'test-plan.json'), JSON.stringify(plan, null, 2));
  const submitted = await run(['validate', '--submit'], dir);
  assert.equal(submitted.json.stage, 'awaiting_prd_approval');
  const approved = await run(['approve'], dir);
  assert.equal(approved.json.stage, 'implementing');
  return { dir, base };
}

test('passing tests move stage to gates and mark scenarios green', async () => {
  const { dir, base } = await prepare();
  const r = await run(['test'], dir);
  assert.equal(r.code, 0);
  assert.equal(r.json.ok, true);
  assert.equal(r.json.stage, 'gates');
  assert.equal(r.json.iteration, 1);
  const plan = JSON.parse(fs.readFileSync(path.join(base, '.sdd', 'test-plan.json'), 'utf8'));
  assert.deepEqual(plan.scenarios.map((s) => s.status), ['green', 'green']);
  assert.deepEqual(plan.scenarios.map((s) => s.iterations), [1, 1]);
  assert.ok(fs.existsSync(path.join(base, '.sdd', 'last-run.json')));
});

test('failing tests identify failed scenario and stay in testing', async () => {
  const { dir } = await prepare();
  const r = await run(['test'], dir, { FIXTURE_FAIL: '1' });
  assert.equal(r.code, 1);
  assert.equal(r.json.ok, false);
  assert.equal(r.json.stage, 'testing');
  assert.deepEqual(r.json.failedScenarios, ['S2']);
  const statuses = Object.fromEntries(r.json.scenarios.map((s) => [s.id, s.status]));
  assert.deepEqual(statuses, { S1: 'green', S2: 'failed' });
  const second = await run(['test'], dir, { FIXTURE_FAIL: '1' });
  assert.equal(second.json.iteration, 2);
});

test('coverage errors fail before running tests and do not burn iterations', async () => {
  const plan = { scenarios: [PLAN.scenarios[0]] };
  const { dir, base } = await prepare({ plan });
  const r = await run(['test'], dir);
  assert.equal(r.code, 1);
  assert.equal(r.json.ok, false);
  assert.equal(r.json.error, 'coverage_invalid');
  assert.equal(r.json.stage, 'implementing');
  assert.equal(r.json.iteration, 0);
  assert.ok(r.json.coverageErrors.some((e) => e.code === 'scenario_uncovered' && e.scenario === 'S2'));
  assert.equal(fs.existsSync(path.join(base, '.sdd', 'last-run.json')), false);
});

test('spec structural errors fail before running tests', async () => {
  const { dir, base } = await prepare();
  fs.writeFileSync(path.join(base, 'tasks.md'), '# Tasks\n- [ ] 1. broken\n');
  const r = await run(['test'], dir);
  assert.equal(r.code, 1);
  assert.equal(r.json.ok, false);
  assert.equal(r.json.error, 'spec_invalid');
  assert.equal(r.json.stage, 'implementing');
  assert.equal(r.json.iteration, 0);
  assert.ok(r.json.errors.some((e) => e.code === 'scenario_not_in_tasks'));
  assert.equal(fs.existsSync(path.join(base, '.sdd', 'last-run.json')), false);
});

test('test is rejected before PRD approval', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sdd-test-guard-'));
  fs.cpSync(path.join(fixtures, 'node-ts'), dir, { recursive: true });
  await run(['init', 'theme toggle'], dir);
  const r = await run(['test'], dir);
  assert.equal(r.code, 1);
  assert.equal(r.json.error, 'invalid_stage');
  assert.equal(r.json.stage, 'prd_draft');
});

test('exceeding max iterations blocks the change', async () => {
  const { dir } = await prepare();
  const r = await run(['test', '--iteration', '6'], dir);
  assert.equal(r.code, 1);
  assert.equal(r.json.error, 'max_iterations');
  assert.equal(r.json.stage, 'blocked');
});

test('runCommand times out long commands', async () => {
  const r = await runCommand('node -e "setTimeout(() => {}, 5000)"', { cwd: repo, timeoutMs: 150 });
  assert.equal(r.ok, false);
  assert.equal(r.timedOut, true);
});
