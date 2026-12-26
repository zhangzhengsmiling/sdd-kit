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

async function run(args, cwd, env) {
  try {
    const { stdout } = await exec(process.execPath, [bin, ...args], { cwd, env: env ? { ...process.env, ...env } : undefined });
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

#### Scenario: S2 - hardware alarm
- GIVEN speaker
- WHEN alarm
- THEN sound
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
    { id: 'S2', requirement: 'Theme', capability: 'alarm', type: 'manual', manualReason: '需要真实扬声器', status: 'manual', iterations: 0 },
  ],
};

async function prepare() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sdd-report-'));
  fs.cpSync(path.join(fixtures, 'node-ts'), dir, { recursive: true });
  await run(['init', 'theme toggle'], dir);
  const base = path.join(dir, 'openspec', 'changes', 'theme-toggle');
  fs.writeFileSync(path.join(base, 'prd.md'), PRD);
  fs.mkdirSync(path.join(base, 'specs', 'theme'), { recursive: true });
  fs.writeFileSync(path.join(base, 'specs', 'theme', 'spec.md'), SPEC);
  fs.writeFileSync(path.join(base, 'tasks.md'), TASKS);
  fs.writeFileSync(path.join(base, '.sdd', 'test-plan.json'), JSON.stringify(PLAN, null, 2));
  const submitted = await run(['validate', '--submit'], dir);
  assert.equal(submitted.json.stage, 'awaiting_prd_approval');
  const approved = await run(['approve'], dir);
  assert.equal(approved.json.stage, 'implementing');
  return { dir, base };
}

test('report is rejected before gates', async () => {
  const { dir } = await prepare();
  const r = await run(['report'], dir);
  assert.equal(r.code, 1);
  assert.equal(r.json.error, 'invalid_stage');
});

test('report generates markdown and archive moves change locally', async () => {
  const { dir, base } = await prepare();
  await run(['test'], dir);
  await run(['gates'], dir);
  const rep = await run(['report'], dir);
  assert.equal(rep.json.ok, true);
  const md = fs.readFileSync(path.join(base, '.sdd', 'report.md'), 'utf8');
  assert.ok(md.includes('| S1 |'));
  assert.ok(md.includes('| S2 |'));
  assert.ok(md.includes('toggles theme'));
  assert.ok(md.includes('需要真实扬声器'));
  assert.ok(md.includes('green'));
  assert.ok(md.includes('需用户确认'));
  const arc = await run(['archive', '--local'], dir);
  assert.equal(arc.code, 0);
  assert.equal(arc.json.ok, true);
  assert.equal(arc.json.method, 'move');
  assert.ok(!fs.existsSync(base));
  const archived = fs.readdirSync(path.join(dir, 'openspec', 'changes', 'archive'));
  assert.ok(archived.some((n) => n.endsWith('-theme-toggle')));
});

test('archive rejects when scenarios not green/manual', async () => {
  const { dir, base } = await prepare();
  const p = path.join(base, '.sdd', 'test-plan.json');
  const plan = JSON.parse(fs.readFileSync(p, 'utf8'));
  plan.scenarios[0].status = 'failed';
  fs.writeFileSync(p, JSON.stringify(plan, null, 2));
  await run(['test', '--only', 'e2e'], dir);
  // 该命令会因 coverage 仅看 S1/S2 无错而置 gates；再手动置 reported 以测试 archive 守卫
  const statePath = path.join(base, '.sdd', 'state.json');
  const state = JSON.parse(fs.readFileSync(statePath, 'utf8'));
  state.stage = 'reported';
  fs.writeFileSync(statePath, JSON.stringify(state, null, 2));
  const arc = await run(['archive', '--local'], dir);
  assert.equal(arc.code, 1);
  assert.equal(arc.json.error, 'not_all_green');
  assert.deepEqual(arc.json.incompleteScenarios, ['S1']);
});

test('archive leaves state reported when openspec CLI fails', async () => {
  const { dir, base } = await prepare();
  await run(['test'], dir);
  await run(['gates'], dir);
  await run(['report'], dir);
  const binDir = fs.mkdtempSync(path.join(os.tmpdir(), 'sdd-openspec-bin-'));
  const stub = path.join(binDir, 'openspec');
  fs.writeFileSync(stub, '#!/bin/sh\nexit 1\n');
  fs.chmodSync(stub, 0o755);
  const env = { PATH: `${binDir}${path.delimiter}${process.env.PATH}` };
  const arc = await run(['archive'], dir, env);
  assert.equal(arc.code, 1);
  assert.equal(arc.json.error, 'openspec_archive_failed');
  const state = JSON.parse(fs.readFileSync(path.join(base, '.sdd', 'state.json'), 'utf8'));
  assert.equal(state.stage, 'reported');
});
