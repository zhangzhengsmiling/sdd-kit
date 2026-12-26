import { test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import fs from 'node:fs';
import os from 'node:os';
import { parseSpecText, parseSpecs } from '../src/spec.mjs';
import { scenarioRefsFromTasks } from '../src/tasks.mjs';

const SPEC = `# Spec
### Requirement: Theme toggling
The system SHALL allow toggling.

#### Scenario: S1 - toggles to dark mode
- GIVEN light mode
- WHEN user clicks toggle
- THEN theme becomes dark

#### Scenario: S2 - persists theme
- GIVEN a saved theme
- WHEN app loads
- THEN saved theme is applied
`;

test('parses scenarios with ids, titles, requirement and bodies', () => {
  const r = parseSpecText(SPEC, 'theme');
  assert.deepEqual(
    r.scenarios.map((s) => [s.id, s.title, s.requirement, s.hasBody]),
    [
      ['S1', 'toggles to dark mode', 'Theme toggling', true],
      ['S2', 'persists theme', 'Theme toggling', true],
    ],
  );
});

test('flags missing GIVEN/WHEN/THEN', () => {
  const r = parseSpecText('### Requirement: X\n#### Scenario: S9 - broken\n- WHEN only\n', 'x');
  assert.equal(r.scenarios[0].hasBody, false);
});

test('parseSpecs reads capability dirs', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'spec-'));
  const dir = path.join(root, 'openspec', 'changes', 'c1', 'specs', 'theme');
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'spec.md'), SPEC);
  const r = parseSpecs(root, 'c1');
  assert.equal(r.scenarios.length, 2);
  assert.equal(r.scenarios[0].capability, 'theme');
  assert.equal(r.errors.length, 0);
});

test('parseSpecs reports missing specs dir', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'spec-'));
  const r = parseSpecs(root, 'missing');
  assert.equal(r.errors[0].code, 'no_specs');
});

test('scenarioRefsFromTasks collects _Scenarios refs', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'spec-'));
  const dir = path.join(root, 'openspec', 'changes', 'c1');
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'tasks.md'), '- [ ] 1. a\n  - _Scenarios: S1, S2_\n- [ ] 2. b\n  - _Scenarios: S2_\n');
  const { refs, exists } = scenarioRefsFromTasks(root, 'c1');
  assert.equal(exists, true);
  assert.deepEqual([...refs].sort(), ['S1', 'S2']);
});
