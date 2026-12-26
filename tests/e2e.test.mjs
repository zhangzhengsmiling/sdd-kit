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
const SPEC = `### Requirement: Theme toggling
The system SHALL allow toggling theme.

#### Scenario: S1 - toggles theme
- GIVEN light mode
- WHEN user clicks toggle
- THEN theme becomes dark

#### Scenario: S2 - persists theme
- GIVEN a saved theme
- WHEN app loads
- THEN saved theme is applied
`;

test('end-to-end: init -> spec -> approve -> test -> gates -> report -> archive', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sdd-e2e-'));
  fs.cpSync(path.join(fixtures, 'node-ts'), dir, { recursive: true });
  const init = await run(['init', 'add theme toggle'], dir);
  assert.equal(init.json.ok, true);
  const base = path.join(dir, 'openspec', 'changes', 'add-theme-toggle');
  fs.writeFileSync(path.join(base, 'prd.md'), PRD);
  const vPrd = await run(['validate'], dir);
  assert.equal(vPrd.json.ok, true);
  assert.equal(vPrd.json.mode, 'prd');
  assert.equal((await run(['validate', '--submit'], dir)).json.stage, 'awaiting_prd_approval');
  assert.equal((await run(['approve'], dir)).json.stage, 'implementing');
  fs.mkdirSync(path.join(base, 'specs', 'theme'), { recursive: true });
  fs.writeFileSync(path.join(base, 'specs', 'theme', 'spec.md'), SPEC);
  fs.writeFileSync(path.join(base, 'tasks.md'), '# Tasks\n- [ ] 1. implement toggle\n  - _Scenarios: S1, S2_\n');
  fs.writeFileSync(
    path.join(base, '.sdd', 'test-plan.json'),
    JSON.stringify(
      {
        scenarios: [
          { id: 'S1', requirement: 'Theme toggling', capability: 'theme', type: 'unit', tests: [{ file: 'test/mock-test.mjs', name: '[S1] toggles theme' }], status: 'pending', iterations: 0 },
          { id: 'S2', requirement: 'Theme toggling', capability: 'theme', type: 'unit', tests: [{ file: 'test/mock-test.mjs', name: '[S2] persists theme' }], status: 'pending', iterations: 0 },
        ],
      },
      null,
      2,
    ),
  );
  const vSpec = await run(['validate'], dir);
  assert.equal(vSpec.json.ok, true);
  assert.equal(vSpec.json.mode, 'spec');
  const t = await run(['test'], dir);
  assert.equal(t.json.ok, true);
  assert.equal(t.json.stage, 'gates');
  const g = await run(['gates'], dir);
  assert.equal(g.json.ok, true);
  assert.equal(g.json.stage, 'reported');
  const rep = await run(['report'], dir);
  assert.equal(rep.json.ok, true);
  const md = fs.readFileSync(path.join(base, '.sdd', 'report.md'), 'utf8');
  assert.ok(md.includes('| S1 |') && md.includes('green'));
  const arc = await run(['archive', '--local'], dir);
  assert.equal(arc.json.ok, true);
  assert.equal(arc.json.method, 'move');
  assert.ok(!fs.existsSync(base));
  const archived = fs.readdirSync(path.join(dir, 'openspec', 'changes', 'archive'));
  assert.ok(archived.some((n) => n.endsWith('-add-theme-toggle')));
});
