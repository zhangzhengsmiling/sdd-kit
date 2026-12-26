import fs from 'node:fs';
import path from 'node:path';
import { requireConfig } from './config.mjs';
import { resolveChange } from './change.mjs';
import { readState } from './state.mjs';
import { readTestPlan } from './testplan.mjs';
import { parseSpecs } from './spec.mjs';
import { sddMetaDir } from './paths.mjs';

function readJson(p) {
  if (!fs.existsSync(p)) return null;
  try {
    return JSON.parse(fs.readFileSync(p, 'utf8'));
  } catch {
    return null;
  }
}

function esc(s) {
  return String(s ?? '').replaceAll('|', '\\|').replaceAll('\n', ' ');
}

export function runReport(root, flags = {}) {
  requireConfig(root);
  const name = resolveChange(root, flags.change);
  const state = readState(root, name);
  if (!['reported', 'blocked'].includes(state.stage)) {
    throw Object.assign(new Error(`当前阶段 ${state.stage} 不可生成报告`), { code: 'invalid_stage' });
  }
  const plan = readTestPlan(root, name);
  const spec = parseSpecs(root, name);
  const scenarioInfo = new Map(spec.scenarios.map((s) => [s.id, s]));
  const gates = readJson(path.join(sddMetaDir(root, name), 'gates.json'));
  const counts = { green: 0, failed: 0, manual: 0, pending: 0, red: 0 };
  for (const s of plan.scenarios) counts[s.status] = (counts[s.status] ?? 0) + 1;
  const at = new Date().toISOString();
  const lines = [];
  lines.push(`# SDD Report: ${name}`, '');
  lines.push(`- Requirement: ${esc(state.requirement)}`);
  lines.push(`- Stage: ${state.stage}`);
  lines.push(`- Iterations: ${state.iteration ?? 0}/${state.maxIterations ?? 5}`);
  lines.push(`- Generated: ${at}`);
  lines.push(`- Scenarios: total ${plan.scenarios.length}, green ${counts.green}, manual ${counts.manual}, failed ${counts.failed}, pending ${counts.pending}`);
  if (counts.manual > 0) lines.push(`- ⚠️ Manual scenarios: ${counts.manual} 个，需用户确认其无法自动化的原因后再接受`);
  lines.push('', '## Scenarios', '', '| Scenario | Capability | Type | Tests | Status | Iterations |', '|---|---|---|---|---|---|');
  for (const s of plan.scenarios) {
    const info = scenarioInfo.get(s.id);
    const tests = (s.tests ?? []).map((t) => `${t.file}: ${t.name}`).join('; ');
    lines.push(`| ${s.id} | ${esc(s.capability ?? info?.capability)} | ${s.type} | ${esc(tests)} | ${s.status} | ${s.iterations ?? 0} |`);
  }
  lines.push('', '## Gates', '');
  if (gates) {
    lines.push('| Gate | Command | Result |', '|---|---|---|');
    for (const r of gates.results) lines.push(`| ${r.name} | ${esc(r.command)} | ${r.ok ? 'pass' : 'fail'} |`);
  } else {
    lines.push('（未运行）');
  }
  const manuals = plan.scenarios.filter((s) => s.type === 'manual');
  lines.push('', '## Manual scenarios', '');
  if (manuals.length === 0) lines.push('无');
  else for (const s of manuals) lines.push(`- ${s.id}: ${esc(s.manualReason)}`);
  if (state.stage === 'blocked') {
    lines.push('', '## Blocked', '', `达到最大迭代次数或存在未通过场景，迭代 ${state.iteration}/${state.maxIterations}。`);
  }
  const dest = path.join(sddMetaDir(root, name), 'report.md');
  fs.writeFileSync(dest, lines.join('\n') + '\n');
  return { ok: true, change: name, stage: state.stage, report: `openspec/changes/${name}/.sdd/report.md`, counts };
}
