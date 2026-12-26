import { test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import fs from 'node:fs';
import os from 'node:os';
import { validateChange, validateCoverage } from '../src/validate.mjs';
import { writeTestPlan } from '../src/testplan.mjs';

const SPEC = `### Requirement: Theme
The system SHALL allow toggling.

#### Scenario: S1 - toggles
- GIVEN light
- WHEN click
- THEN dark

#### Scenario: S2 - persists
- GIVEN saved
- WHEN load
- THEN applied
`;
const TASKS_OK = `# Tasks
- [ ] 1. toggle
  - _Scenarios: S1, S2_
`;

function makeChange({ spec = SPEC, tasks = TASKS_OK, plan } = {}) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'sdd-validate-'));
  const dir = path.join(root, 'openspec', 'changes', 'c1');
  fs.mkdirSync(path.join(dir, 'specs', 'theme'), { recursive: true });
  fs.mkdirSync(path.join(dir, '.sdd'), { recursive: true });
  fs.writeFileSync(path.join(dir, 'specs', 'theme', 'spec.md'), spec);
  fs.writeFileSync(path.join(dir, 'tasks.md'), tasks);
  if (plan) writeTestPlan(root, 'c1', plan);
  return root;
}

test('valid spec + tasks passes', () => {
  const root = makeChange();
  const r = validateChange(root, 'c1');
  assert.equal(r.ok, true);
  assert.deepEqual(r.errors, []);
});

test('scenario not referenced by tasks fails', () => {
  const root = makeChange({ tasks: '# Tasks\n- [ ] 1. x\n  - _Scenarios: S1_\n' });
  const r = validateChange(root, 'c1');
  assert.equal(r.ok, false);
  assert.ok(r.errors.some((e) => e.code === 'scenario_not_in_tasks' && e.scenario === 'S2'));
});

test('duplicate scenario id fails', () => {
  const spec = SPEC + '\n#### Scenario: S1 - dup\n- GIVEN a\n- WHEN b\n- THEN c\n';
  const root = makeChange({ spec });
  const r = validateChange(root, 'c1');
  assert.ok(r.errors.some((e) => e.code === 'duplicate_scenario'));
});

test('scenario missing GWT fails', () => {
  const spec = '### Requirement: X\n#### Scenario: S1 - broken\n- WHEN only\n';
  const root = makeChange({ spec, tasks: '# Tasks\n- [ ] 1. x\n  - _Scenarios: S1_\n' });
  const r = validateChange(root, 'c1');
  assert.ok(r.errors.some((e) => e.code === 'scenario_no_gwt'));
});

test('coverage requires tagged test names', () => {
  const root = makeChange({
    plan: {
      scenarios: [
        { id: 'S1', type: 'unit', tests: [{ file: 'a.test.js', name: '[S1] toggles' }] },
        { id: 'S2', type: 'unit', tests: [{ file: 'a.test.js', name: 'persists without tag' }] },
      ],
    },
  });
  const errs = validateCoverage(root, 'c1');
  assert.ok(errs.some((e) => e.code === 'test_missing_tag' && e.scenario === 'S2'));
  assert.equal(errs.some((e) => e.scenario === 'S1'), false);
});

test('manual requires reason', () => {
  const root = makeChange({
    plan: {
      scenarios: [
        { id: 'S1', type: 'manual', manualReason: '' },
        { id: 'S2', type: 'manual', manualReason: '需要真实硬件' },
      ],
    },
  });
  const errs = validateCoverage(root, 'c1');
  assert.equal(errs.filter((e) => e.scenario === 'S1').length, 1);
  assert.equal(errs.filter((e) => e.scenario === 'S2').length, 0);
});

test('missing scenario in test-plan fails', () => {
  const root = makeChange({
    plan: { scenarios: [{ id: 'S1', type: 'unit', tests: [{ file: 'a', name: '[S1] x' }] }] },
  });
  const errs = validateCoverage(root, 'c1');
  assert.ok(errs.some((e) => e.code === 'scenario_uncovered' && e.scenario === 'S2'));
});
