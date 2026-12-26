import fs from 'node:fs';
import path from 'node:path';
import { requireConfig } from './config.mjs';
import { resolveChange } from './change.mjs';
import { readState } from './state.mjs';
import { readTestPlan } from './testplan.mjs';
import { sddMetaDir } from './paths.mjs';

function readJsonIfExists(p) {
  if (!fs.existsSync(p)) return null;
  try {
    return JSON.parse(fs.readFileSync(p, 'utf8'));
  } catch {
    return null;
  }
}

export function runStatus(root, flags = {}) {
  requireConfig(root);
  const name = resolveChange(root, flags.change);
  const state = readState(root, name);
  const plan = readTestPlan(root, name);
  const counts = { green: 0, failed: 0, manual: 0, pending: 0, red: 0 };
  for (const s of plan.scenarios) counts[s.status] = (counts[s.status] ?? 0) + 1;
  const meta = sddMetaDir(root, name);
  const lastRun = readJsonIfExists(path.join(meta, 'last-run.json'));
  const gates = readJsonIfExists(path.join(meta, 'gates.json'));
  const reportExists = fs.existsSync(path.join(meta, 'report.md'));
  return {
    ok: true,
    change: name,
    stage: state.stage,
    iteration: state.iteration ?? 0,
    maxIterations: state.maxIterations ?? 5,
    scenarios: { total: plan.scenarios.length, ...counts },
    lastRun: lastRun ? { at: lastRun.at, ok: lastRun.ok, iteration: lastRun.iteration } : null,
    gates: gates ? { at: gates.at, ok: gates.ok } : null,
    report: reportExists ? `openspec/changes/${name}/.sdd/report.md` : null,
  };
}
