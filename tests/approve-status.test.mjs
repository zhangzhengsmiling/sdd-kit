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
The system SHALL allow toggling.

#### Scenario: S1 - toggles
- GIVEN light
- WHEN click
- THEN dark
`;
const TASKS = '# Tasks\n- [ ] 1. toggle\n  - _Scenarios: S1_\n';
const PRD = `# PRD: theme-toggle

## 需求原文
增加主题切换

## 背景与目标
支持亮色/暗色主题切换

## 功能需求与验收标准
- 点击按钮切换主题

## 边界与异常场景
- 首次加载默认浅色

## 非目标
无

## 已确认问题与假设
- 使用本地存储保存主题

## 待确认问题
无
`;

function writePrd(dir, change) {
  const base = path.join(dir, 'openspec', 'changes', change);
  fs.writeFileSync(path.join(base, 'prd.md'), PRD);
}

function writeSpecArtifacts(dir, change) {
  const base = path.join(dir, 'openspec', 'changes', change);
  fs.mkdirSync(path.join(base, 'specs', 'theme'), { recursive: true });
  fs.writeFileSync(path.join(base, 'specs', 'theme', 'spec.md'), SPEC);
  fs.writeFileSync(path.join(base, 'tasks.md'), TASKS);
}

async function setup(dir) {
  await run(['init', 'theme toggle'], dir);
  writePrd(dir, 'theme-toggle');
  writeSpecArtifacts(dir, 'theme-toggle');
}

function copyFixture(name = 'node-ts') {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sdd-approve-'));
  fs.cpSync(path.join(fixtures, name), dir, { recursive: true });
  return dir;
}

test('validate --submit -> approve -> status (PRD gate)', async () => {
  const dir = copyFixture();
  await setup(dir);
  const v = await run(['validate'], dir);
  assert.equal(v.code, 0);
  assert.equal(v.json.ok, true);
  assert.equal(v.json.mode, 'prd');
  const s = await run(['validate', '--submit'], dir);
  assert.equal(s.json.stage, 'awaiting_prd_approval');
  const a = await run(['approve'], dir);
  assert.equal(a.code, 0);
  assert.equal(a.json.stage, 'implementing');
  const st = await run(['status'], dir);
  assert.equal(st.json.ok, true);
  assert.equal(st.json.change, 'theme-toggle');
  assert.equal(st.json.stage, 'implementing');
  assert.equal(st.json.scenarios.total, 0);
});

test('validate then validates spec after PRD approval', async () => {
  const dir = copyFixture();
  await setup(dir);
  await run(['validate', '--submit'], dir);
  await run(['approve'], dir);
  const v = await run(['validate'], dir);
  assert.equal(v.code, 0);
  assert.equal(v.json.ok, true);
  assert.equal(v.json.mode, 'spec');
  assert.deepEqual(v.json.scenarios, ['S1']);
});

test('validate fails on unanswered PRD before submit', async () => {
  const dir = copyFixture();
  await run(['init', 'theme toggle'], dir);
  const base = path.join(dir, 'openspec', 'changes', 'theme-toggle');
  const prd = PRD.replace('## 待确认问题\n无\n', '## 待确认问题\n- [ ] 主题是否持久化？\n');
  fs.writeFileSync(path.join(base, 'prd.md'), prd);
  const v = await run(['validate'], dir);
  assert.equal(v.code, 1);
  assert.equal(v.json.ok, false);
  assert.ok(v.json.errors.some((e) => e.code === 'prd_unresolved_questions'));
  const s = await run(['validate', '--submit'], dir);
  assert.equal(s.json.stage, 'prd_draft');
});

test('approve rejected outside awaiting_prd_approval', async () => {
  const dir = copyFixture();
  await setup(dir);
  const a = await run(['approve'], dir);
  assert.equal(a.code, 1);
  assert.equal(a.json.error, 'invalid_stage');
});

test('approve fails when PRD invalid', async () => {
  const dir = copyFixture();
  await setup(dir);
  await run(['validate', '--submit'], dir);
  const base = path.join(dir, 'openspec', 'changes', 'theme-toggle');
  fs.writeFileSync(path.join(base, 'prd.md'), '# PRD\n## 背景与目标\n-\n');
  const a = await run(['approve'], dir);
  assert.equal(a.code, 1);
  assert.equal(a.json.error, 'validation_failed');
});
