import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { requireConfig } from './config.mjs';
import { resolveChange } from './change.mjs';
import { readState, setStage } from './state.mjs';
import { readTestPlan } from './testplan.mjs';
import { parseSpecs } from './spec.mjs';
import { validateCoverage } from './validate.mjs';
import { changeDir } from './paths.mjs';

function tryOpenspec(root, name) {
  return new Promise((resolve) => {
    const child = spawn('openspec', ['archive', name, '--yes'], { cwd: root, stdio: ['ignore', 'pipe', 'pipe'] });
    let stdout = '';
    let stderr = '';
    child.stdout.on('data', (d) => {
      stdout += d;
    });
    child.stderr.on('data', (d) => {
      stderr += d;
    });
    child.on('error', () => resolve({ found: false }));
    child.on('close', (code) => resolve({ found: true, ok: code === 0, stdout, stderr }));
  });
}

function markArchivedInArchive(root, name) {
  try {
    const archiveBase = path.join(root, 'openspec', 'changes', 'archive');
    if (!fs.existsSync(archiveBase)) return;
    const matches = fs.readdirSync(archiveBase).filter((n) => n.endsWith(`-${name}`));
    if (matches.length !== 1) return;
    const stateFile = path.join(archiveBase, matches[0], '.sdd', 'state.json');
    if (!fs.existsSync(stateFile)) return;
    const state = JSON.parse(fs.readFileSync(stateFile, 'utf8'));
    const at = new Date().toISOString();
    state.stage = 'archived';
    state.updatedAt = at;
    state.history = [...(state.history ?? []), { stage: 'archived', at }];
    fs.writeFileSync(stateFile, JSON.stringify(state, null, 2) + '\n');
  } catch {
    // best-effort only
  }
}

export async function runArchive(root, flags = {}) {
  requireConfig(root);
  const name = resolveChange(root, flags.change);
  const state = readState(root, name);
  if (state.stage !== 'reported') {
    throw Object.assign(new Error(`当前阶段 ${state.stage} 不可归档，需报告阶段且全部门禁通过`), { code: 'invalid_stage' });
  }
  const coverageErrors = validateCoverage(root, name, new Set(parseSpecs(root, name).scenarios.map((s) => s.id)));
  const incomplete = readTestPlan(root, name).scenarios.filter((s) => !['green', 'manual'].includes(s.status)).map((s) => s.id);
  if (coverageErrors.length || incomplete.length) {
    return { ok: false, change: name, error: 'not_all_green', coverageErrors, incompleteScenarios: incomplete };
  }
  if (!flags.local) {
    const cli = await tryOpenspec(root, name);
    if (cli.found) {
      if (cli.ok) {
        markArchivedInArchive(root, name);
        return { ok: true, change: name, method: 'openspec-cli', message: '已通过 openspec archive 归档' };
      }
      return { ok: false, change: name, error: 'openspec_archive_failed', stdout: cli.stdout, stderr: cli.stderr };
    }
  }
  setStage(root, name, 'archived');
  const archiveBase = path.join(root, 'openspec', 'changes', 'archive');
  fs.mkdirSync(archiveBase, { recursive: true });
  const date = new Date().toISOString().slice(0, 10);
  const dest = path.join(archiveBase, `${date}-${name}`);
  fs.renameSync(changeDir(root, name), dest);
  return {
    ok: true,
    change: name,
    method: 'move',
    archivedTo: path.relative(root, dest).split(path.sep).join('/'),
    note: '未使用 openspec CLI，已移动目录；请手动把 delta specs 合并到 openspec/specs/',
  };
}
