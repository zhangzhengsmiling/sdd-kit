import { test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';

const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

const checks = [
  ['skills/sdd-flow/SKILL.md', ['name: sdd-flow', 'prd.md', '待确认问题', 'awaiting_prd_approval', 'sdd validate --submit', 'sdd approve', 'sdd test', 'sdd gates', 'sdd report', 'sdd archive', 'sdd-testing', 'sdd doctor', '--approved-by-user', 'git commit']],
  ['skills/sdd-testing/SKILL.md', ['name: sdd-testing', '[S1]', 'chrome-devtools-mcp', 'sdd evidence', 'sdd mark-manual', '--approved-by-user', 'GIVEN', 'sdd-flow']],
  ['commands/sdd.md', ['description:', '$ARGUMENTS', 'sdd-flow']],
  ['commands/sdd-status.md', ['description:', '$ARGUMENTS', 'sdd-flow']],
];

for (const [file, needles] of checks) {
  test(`${file} contains required content`, () => {
    const text = fs.readFileSync(path.join(repo, file), 'utf8');
    for (const n of needles) assert.ok(text.includes(n), `${file} missing ${n}`);
  });
}
