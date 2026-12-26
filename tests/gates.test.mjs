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

#### Scenario: S1 - toggles theme
- GIVEN light
- WHEN click
- THEN dark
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
const TASKS = '# Tasks\n- [ ] 1. implement\n  - _Scenarios: S1_\n';
const PLAN = {
  scenarios: [
    { id: 'S1', requirement: 'Theme', capability: 'theme', type: 'unit', tests: [{ file: 'test/mock-test.mjs', name: '[S1] toggles theme' }], status: 'pending', iterations: 0 },
  ],
};

async function prepare({ configPatch } = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sdd-gates-'));
  fs.cpSync(path.join(fixtures, 'node-ts'), dir, { recursive: true });
  await run(['init', 'theme toggle'], dir);
  if (configPatch) {
    const p = path.join(dir, 'sdd.config.json');
    const cfg = JSON.parse(fs.readFileSync(p, 'utf8'));
    configPatch(cfg);
    fs.writeFileSync(p, JSON.stringify(cfg, null, 2));
  }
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

test('gates pass moves stage to reported', async () => {
  const { dir, base } = await prepare();
  await run(['test'], dir);
  const g = await run(['gates'], dir);
  assert.equal(g.code, 0);
  assert.equal(g.json.ok, true);
  assert.equal(g.json.stage, 'reported');
  assert.deepEqual(g.json.results.map((r) => r.name), ['lint', 'typecheck', 'build']);
  const gates = JSON.parse(fs.readFileSync(path.join(base, '.sdd', 'gates.json'), 'utf8'));
  assert.equal(gates.ok, true);
});

test('failing gate rolls stage back to testing and requires re-running tests', async () => {
  const { dir } = await prepare({ configPatch: (cfg) => { cfg.commands.lint = 'node -e "process.exit(1)"'; } });
  await run(['test'], dir);
  const g = await run(['gates'], dir);
  assert.equal(g.code, 1);
  assert.equal(g.json.ok, false);
  assert.equal(g.json.stage, 'testing');
  assert.equal(g.json.results[0].name, 'lint');
  assert.equal(g.json.results[0].ok, false);
  const again = await run(['gates'], dir);
  assert.equal(again.code, 1);
  assert.equal(again.json.error, 'invalid_stage');
});

test('gates requires tests to pass first', async () => {
  const { dir } = await prepare();
  const g = await run(['gates'], dir);
  assert.equal(g.code, 1);
  assert.equal(g.json.error, 'invalid_stage');
});
