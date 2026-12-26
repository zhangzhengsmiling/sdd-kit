import fs from 'node:fs';
import path from 'node:path';
import { requireConfig } from './config.mjs';
import { resolveChange } from './change.mjs';
import { readTestPlan, writeTestPlan } from './testplan.mjs';
import { readState, assertStage } from './state.mjs';
import { sddMetaDir } from './paths.mjs';

export function recordEvidence(root, scenarioId, flags = {}) {
  requireConfig(root);
  if (!scenarioId) throw Object.assign(new Error('缺少场景ID'), { code: 'missing_scenario' });
  const name = resolveChange(root, flags.change);
  assertStage(readState(root, name), ['implementing', 'testing', 'gates'], '当前阶段不允许登记证据，需先确认 PRD 并进入实现阶段');
  const plan = readTestPlan(root, name);
  const entry = plan.scenarios.find((s) => s.id === scenarioId);
  if (!entry) throw Object.assign(new Error(`test-plan 中没有场景 ${scenarioId}`), { code: 'scenario_not_in_plan' });
  const type = flags.type && flags.type !== true ? flags.type : 'e2e';
  const result = flags.result && flags.result !== true ? flags.result : 'pass';
  if (!['pass', 'fail'].includes(result)) {
    throw Object.assign(new Error('--result 必须是 pass 或 fail'), { code: 'bad_result' });
  }
  if (!['e2e', 'api', 'unit', 'integration'].includes(type)) {
    throw Object.assign(new Error(`未知证据类型: ${type}`), { code: 'bad_type' });
  }
  let artifactRel = null;
  if (flags.artifact && flags.artifact !== true) {
    const src = path.resolve(root, flags.artifact);
    if (!fs.existsSync(src)) {
      throw Object.assign(new Error(`证据文件不存在: ${flags.artifact}`), { code: 'artifact_missing' });
    }
    const destDir = path.join(sddMetaDir(root, name), 'evidence', scenarioId);
    fs.mkdirSync(destDir, { recursive: true });
    const base = path.basename(src);
    fs.copyFileSync(src, path.join(destDir, base));
    artifactRel = path.posix.join('evidence', scenarioId, base);
  }
  entry.type = type;
  entry.evidence = entry.evidence ?? {};
  entry.evidence.results = [
    ...(entry.evidence.results ?? []),
    { type, result, artifact: artifactRel, note: flags.note && flags.note !== true ? flags.note : '', at: new Date().toISOString() },
  ];
  if (artifactRel && /\.(png|jpe?g|webp|gif)$/i.test(artifactRel)) {
    entry.evidence.screenshots = [...(entry.evidence.screenshots ?? []), artifactRel];
  }
  entry.status = result === 'pass' ? 'green' : 'failed';
  writeTestPlan(root, name, plan);
  return { ok: result === 'pass', recorded: true, change: name, scenario: scenarioId, type, result, artifact: artifactRel, status: entry.status };
}

export function markManual(root, scenarioId, flags = {}) {
  requireConfig(root);
  if (!scenarioId) throw Object.assign(new Error('缺少场景ID'), { code: 'missing_scenario' });
  const reason = flags.reason && flags.reason !== true ? String(flags.reason) : '';
  if (!reason) throw Object.assign(new Error('mark-manual 必须提供 --reason'), { code: 'missing_reason' });
  if (!flags['approved-by-user']) {
    throw Object.assign(new Error('标记 manual 前必须先向用户说明并获得同意，然后传入 --approved-by-user'), { code: 'manual_not_approved' });
  }
  const name = resolveChange(root, flags.change);
  assertStage(readState(root, name), ['implementing', 'testing', 'gates'], '当前阶段不允许标记 manual，需先确认 PRD 并进入实现阶段');
  const plan = readTestPlan(root, name);
  const entry = plan.scenarios.find((s) => s.id === scenarioId);
  if (!entry) throw Object.assign(new Error(`test-plan 中没有场景 ${scenarioId}`), { code: 'scenario_not_in_plan' });
  entry.type = 'manual';
  entry.manualReason = reason;
  entry.status = 'manual';
  writeTestPlan(root, name, plan);
  return { ok: true, change: name, scenario: scenarioId, type: 'manual', status: 'manual', manualReason: reason };
}
