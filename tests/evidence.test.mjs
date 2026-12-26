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

const SPEC = `### Requirement: Theme
The system SHALL toggle.

#### Scenario: S1 - toggles in browser
- GIVEN app running
- WHEN click toggle
- THEN dark theme shown

#### Scenario: S2 - loud alarm
- GIVEN hardware
- WHEN alarm triggers
- THEN sound plays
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
    { id: 'S1', requirement: 'Theme', capability: 'theme', type: 'e2e', tests: [], status: 'pending', iterations: 0 },
    { id: 'S2', requirement: 'Theme', capability: 'alarm', type: 'unit', tests: [{ file: 'a.test.js', name: '[S2] sounds alarm' }], status: 'pending', iterations: 0 },
  ],
};

async function prepare() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sdd-evidence-'));
  fs.cpSync(path.join(fixtures, 'node-ts'), dir, { recursive: true });
  await run(['init', 'theme toggle'], dir);
  const base = path.join(dir, 'openspec', 'changes', 'theme-toggle');
  fs.writeFileSync(path.join(base, 'prd.md'), PRD);
  fs.mkdirSync(path.join(base, 'specs', 'theme'), { recursive: true });
  fs.writeFileSync(path.join(base, 'specs', 'theme', 'spec.md'), SPEC);
  fs.writeFileSync(path.join(base, 'tasks.md'), TASKS);
  fs.writeFileSync(path.join(base, '.sdd', 'test-plan.json'), JSON.stringify(PLAN, null, 2));
  await run(['validate', '--submit'], dir);
  await run(['approve'], dir);
  return { dir, base };
}

test('evidence pass copies artifact and marks scenario green', async () => {
  const { dir, base } = await prepare();
  fs.writeFileSync(path.join(dir, 'shot.png'), 'fake-png');
  const r = await run(['evidence', 'S1', '--type', 'e2e', '--result', 'pass', '--artifact', 'shot.png', '--note', 'clicked toggle'], dir);
  assert.equal(r.code, 0);
  assert.equal(r.json.ok, true);
  assert.equal(r.json.artifact, 'evidence/S1/shot.png');
  assert.ok(fs.existsSync(path.join(base, '.sdd', 'evidence', 'S1', 'shot.png')));
  const plan = JSON.parse(fs.readFileSync(path.join(base, '.sdd', 'test-plan.json'), 'utf8'));
  const s1 = plan.scenarios.find((s) => s.id === 'S1');
  assert.equal(s1.status, 'green');
  assert.equal(s1.evidence.results.length, 1);
  assert.ok(s1.evidence.screenshots.includes('evidence/S1/shot.png'));
});

test('evidence with missing artifact fails', async () => {
  const { dir } = await prepare();
  const r = await run(['evidence', 'S1', '--type', 'e2e', '--result', 'pass', '--artifact', 'missing.png'], dir);
  assert.equal(r.code, 1);
  assert.equal(r.json.error, 'artifact_missing');
});

test('evidence fail marks scenario failed', async () => {
  const { dir, base } = await prepare();
  fs.writeFileSync(path.join(dir, 'shot.png'), 'fake-png');
  const r = await run(['evidence', 'S1', '--type', 'e2e', '--result', 'fail', '--artifact', 'shot.png'], dir);
  assert.equal(r.code, 1);
  assert.equal(r.json.status, 'failed');
  const plan = JSON.parse(fs.readFileSync(path.join(base, '.sdd', 'test-plan.json'), 'utf8'));
  assert.equal(plan.scenarios.find((s) => s.id === 'S1').status, 'failed');
});

test('mark-manual requires reason and user approval and updates plan', async () => {
  const { dir, base } = await prepare();
  const bad = await run(['mark-manual', 'S2'], dir);
  assert.equal(bad.code, 1);
  assert.equal(bad.json.error, 'missing_reason');
  const noApprove = await run(['mark-manual', 'S2', '--reason', '需要真实硬件'], dir);
  assert.equal(noApprove.code, 1);
  assert.equal(noApprove.json.error, 'manual_not_approved');
  const r = await run(['mark-manual', 'S2', '--reason', '需要真实硬件', '--approved-by-user'], dir);
  assert.equal(r.code, 0);
  const plan = JSON.parse(fs.readFileSync(path.join(base, '.sdd', 'test-plan.json'), 'utf8'));
  const s2 = plan.scenarios.find((s) => s.id === 'S2');
  assert.equal(s2.type, 'manual');
  assert.equal(s2.status, 'manual');
  assert.equal(s2.manualReason, '需要真实硬件');
});

test('unknown scenario id is rejected', async () => {
  const { dir } = await prepare();
  const r = await run(['evidence', 'S9', '--type', 'e2e', '--result', 'pass'], dir);
  assert.equal(r.code, 1);
  assert.equal(r.json.error, 'scenario_not_in_plan');
});
