import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { readConfig, writeConfig, DEFAULT_CONFIG } from './config.mjs';
import { detectStack } from './detect.mjs';
import { changeDir, sddMetaDir } from './paths.mjs';
import { readState, writeState } from './state.mjs';
import { testPlanPath, writeTestPlan } from './testplan.mjs';

const TEMPLATES_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'templates');

export function slugify(text, now = new Date()) {
  const ascii = (String(text).toLowerCase().match(/[a-z0-9]+/g) ?? []).join('-');
  if (ascii.length >= 3) return ascii.slice(0, 48);
  const pad = (n) => String(n).padStart(2, '0');
  return `change-${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}-${pad(now.getHours())}${pad(now.getMinutes())}${pad(now.getSeconds())}`;
}

function render(template, vars) {
  return Object.entries(vars).reduce((acc, [k, v]) => acc.replaceAll(`{{${k}}}`, v ?? ''), template);
}

export function initChange(root, requirement, flags = {}) {
  if (!requirement) {
    throw Object.assign(new Error('缺少需求描述，用法: sdd init "<需求>"'), { code: 'missing_requirement' });
  }
  const name = String(flags.name && flags.name !== true ? flags.name : slugify(requirement));
  let config = readConfig(root);
  if (!config) {
    const detected = detectStack(root);
    config = writeConfig(root, { ...DEFAULT_CONFIG, ...detected, commands: { ...detected.commands } });
  }
  const base = changeDir(root, name);
  const meta = sddMetaDir(root, name);
  fs.mkdirSync(path.join(base, 'specs'), { recursive: true });
  fs.mkdirSync(meta, { recursive: true });
  const now = new Date();
  const vars = { change: name, requirement, date: now.toISOString().slice(0, 10) };
  for (const file of ['prd.md']) {
    const dest = path.join(base, file);
    if (!fs.existsSync(dest)) {
      const tpl = fs.readFileSync(path.join(TEMPLATES_DIR, file), 'utf8');
      fs.writeFileSync(dest, render(tpl, vars));
    }
  }
  let state = readState(root, name);
  if (!state) {
    state = writeState(root, name, {
      change: name,
      requirement,
      stage: 'prd_draft',
      iteration: 0,
      maxIterations: config.maxIterations ?? 5,
      createdAt: now.toISOString(),
      updatedAt: now.toISOString(),
      history: [{ stage: 'prd_draft', at: now.toISOString() }],
    });
  }
  if (!fs.existsSync(testPlanPath(root, name))) writeTestPlan(root, name, { scenarios: [] });
  const ok = Boolean(config.commands?.test);
  const result = { ok, change: name, stage: state.stage, configPath: 'sdd.config.json', commands: config.commands ?? {} };
  if (!ok) {
    return { ...result, error: 'no_test_command', message: '未探测到 test 命令，请编辑 sdd.config.json 的 commands.test 后重试' };
  }
  return result;
}
