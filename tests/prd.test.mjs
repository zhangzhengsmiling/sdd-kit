import { test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import fs from 'node:fs';
import os from 'node:os';
import { validatePrd } from '../src/prd.mjs';

const VALID_PRD = `# PRD: demo

## 需求原文
给 calc 增加 subtract

## 背景与目标
提供减法计算能力

## 功能需求与验收标准
- subtract(a, b) 返回 a - b

## 边界与异常场景
- 负数与 0

## 非目标
无

## 已确认问题与假设
- 只支持数字输入

## 待确认问题
无
`;

function makePrd(content) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'sdd-prd-'));
  const dir = path.join(root, 'openspec', 'changes', 'c1');
  fs.mkdirSync(dir, { recursive: true });
  if (content !== null) fs.writeFileSync(path.join(dir, 'prd.md'), content);
  return root;
}

test('valid prd passes', () => {
  const r = validatePrd(makePrd(VALID_PRD), 'c1');
  assert.equal(r.ok, true);
  assert.deepEqual(r.errors, []);
});

test('missing prd fails with no_prd', () => {
  const r = validatePrd(makePrd(null), 'c1');
  assert.equal(r.ok, false);
  assert.equal(r.errors[0].code, 'no_prd');
});

test('missing section fails', () => {
  const prd = VALID_PRD.replace('## 非目标\n无\n', '');
  const r = validatePrd(makePrd(prd), 'c1');
  assert.equal(r.ok, false);
  assert.ok(r.errors.some((e) => e.code === 'prd_missing_section' && e.section === '非目标'));
});

test('placeholder-only section counts as empty', () => {
  const prd = VALID_PRD.replace('## 边界与异常场景\n- 负数与 0\n', '## 边界与异常场景\n-\n');
  const r = validatePrd(makePrd(prd), 'c1');
  assert.equal(r.ok, false);
  assert.ok(r.errors.some((e) => e.code === 'prd_section_empty' && e.section === '边界与异常场景'));
});

test('unchecked question fails validation', () => {
  const prd = VALID_PRD.replace('## 待确认问题\n无\n', '## 待确认问题\n- [ ] 是否需要支持小数？\n');
  const r = validatePrd(makePrd(prd), 'c1');
  assert.equal(r.ok, false);
  assert.ok(r.errors.some((e) => e.code === 'prd_unresolved_questions'));
});

test('checked question passes validation', () => {
  const prd = VALID_PRD.replace('## 待确认问题\n无\n', '## 待确认问题\n- [x] 是否需要支持小数？已确认：不需要\n');
  const r = validatePrd(makePrd(prd), 'c1');
  assert.equal(r.ok, true);
});
