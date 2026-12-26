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
    const { stdout } = await exec(process.execPath, [bin, ...args], { cwd, env });
    return { code: 0, json: JSON.parse(stdout) };
  } catch (e) {
    return { code: e.code, json: JSON.parse(e.stdout) };
  }
}

function makeHome({ links = true } = {}) {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'sdd-doctor-home-'));
  if (links) {
    for (const rel of ['.claude/skills', '.config/opencode/skills']) {
      fs.mkdirSync(path.join(home, rel), { recursive: true });
      fs.symlinkSync(path.join(repo, 'skills', 'sdd-flow'), path.join(home, rel, 'sdd-flow'));
    }
  }
  return home;
}

function makeBin({ openspec = true, chrome = true } = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sdd-doctor-bin-'));
  for (const name of ['openspec', 'chrome-devtools-mcp']) {
    const enabled = name === 'openspec' ? openspec : chrome;
    if (!enabled) continue;
    const p = path.join(dir, name);
    fs.writeFileSync(p, '#!/bin/sh\nexit 0\n');
    fs.chmodSync(p, 0o755);
  }
  return dir;
}

function makeProject(fixture = 'node-ts') {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sdd-doctor-proj-'));
  fs.cpSync(path.join(fixtures, fixture), dir, { recursive: true });
  return dir;
}

function checkMap(json) {
  return Object.fromEntries(json.checks.map((c) => [c.name, c]));
}

test('doctor passes healthy environment', async () => {
  const dir = makeProject();
  await run(['init', 'theme toggle'], dir, process.env);
  const home = makeHome();
  const binDir = makeBin();
  const env = { ...process.env, HOME: home, PATH: `${binDir}:/usr/bin:/bin` };
  const r = await run(['doctor'], dir, env);
  assert.equal(r.code, 0);
  assert.equal(r.json.ok, true);
  const checks = checkMap(r.json);
  assert.equal(checks['config.test'].ok, true);
  assert.equal(checks['openspec-cli'].ok, true);
  assert.equal(checks['chrome-devtools-mcp'].ok, true);
  assert.equal(checks['skill-links'].ok, true);
  assert.equal(checks['node'].ok, true);
  assert.ok(r.json.repo.endsWith('opencode'));
});

test('doctor fails when config is missing', async () => {
  const dir = makeProject();
  const home = makeHome();
  const binDir = makeBin();
  const env = { ...process.env, HOME: home, PATH: `${binDir}:/usr/bin:/bin` };
  const r = await run(['doctor'], dir, env);
  assert.equal(r.code, 1);
  assert.equal(r.json.ok, false);
  const checks = checkMap(r.json);
  assert.equal(checks.config.ok, false);
  assert.equal(checks.config.level, 'error');
});

test('doctor fails when commands.test missing', async () => {
  const dir = makeProject('no-scripts');
  await run(['init', 'theme toggle'], dir, process.env);
  const home = makeHome();
  const binDir = makeBin();
  const env = { ...process.env, HOME: home, PATH: `${binDir}:/usr/bin:/bin` };
  const r = await run(['doctor'], dir, env);
  assert.equal(r.code, 1);
  assert.equal(r.json.ok, false);
  const checks = checkMap(r.json);
  assert.equal(checks['config.test'].ok, false);
});

test('doctor warns on missing links and optional tools without failing', async () => {
  const dir = makeProject();
  await run(['init', 'theme toggle'], dir, process.env);
  const home = makeHome({ links: false });
  const binDir = makeBin({ openspec: false, chrome: false });
  const env = { ...process.env, HOME: home, PATH: `${binDir}:/usr/bin:/bin` };
  const r = await run(['doctor'], dir, env);
  assert.equal(r.code, 0);
  assert.equal(r.json.ok, true);
  const checks = checkMap(r.json);
  assert.equal(checks['skill-links'].ok, false);
  assert.equal(checks['skill-links'].level, 'warn');
  assert.equal(checks['openspec-cli'].ok, false);
  assert.equal(checks['chrome-devtools-mcp'].level, 'info');
  assert.ok(r.json.problems.some((p) => p.includes('skill-links')));
});
