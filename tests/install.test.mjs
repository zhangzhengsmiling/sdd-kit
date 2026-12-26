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

const LINKS = [
  '.config/opencode/skills/sdd-flow',
  '.config/opencode/skills/sdd-testing',
  '.claude/skills/sdd-flow',
  '.claude/skills/sdd-testing',
  '.config/opencode/command/sdd.md',
  '.config/opencode/command/sdd-status.md',
  '.claude/commands/sdd.md',
  '.claude/commands/sdd-status.md',
  '.local/bin/sdd',
];

test('install.sh links both hosts, is idempotent, and uninstalls', async () => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'sdd-home-'));
  const env = { ...process.env, HOME: home };
  fs.mkdirSync(path.join(home, '.claude/skills'), { recursive: true });
  fs.symlinkSync(path.join(repo, 'skills/sdd'), path.join(home, '.claude/skills/sdd'));
  await exec('/bin/bash', [path.join(repo, 'install.sh')], { env });
  for (const l of LINKS) {
    assert.ok(fs.lstatSync(path.join(home, l)).isSymbolicLink(), l);
  }
  assert.equal(fs.existsSync(path.join(home, '.claude/skills/sdd')), false);
  assert.equal(fs.realpathSync(path.join(home, '.local/bin/sdd')), fs.realpathSync(path.join(repo, 'bin/sdd.mjs')));
  assert.equal(fs.realpathSync(path.join(home, '.claude/skills/sdd-flow')), fs.realpathSync(path.join(repo, 'skills/sdd-flow')));
  await exec('/bin/bash', [path.join(repo, 'install.sh')], { env });
  assert.ok(fs.lstatSync(path.join(home, '.claude/skills/sdd-flow')).isSymbolicLink());
  await exec('/bin/bash', [path.join(repo, 'install.sh'), '--uninstall'], { env });
  for (const l of LINKS) {
    assert.equal(fs.existsSync(path.join(home, l)), false, l);
  }
});
