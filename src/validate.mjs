import { requireConfig } from './config.mjs';
import { resolveChange } from './change.mjs';
import { parseSpecs } from './spec.mjs';
import { scenarioRefsFromTasks } from './tasks.mjs';
import { readTestPlan, TYPES } from './testplan.mjs';
import { readState, setStage } from './state.mjs';
import { validatePrd } from './prd.mjs';

export const PRD_STAGES = ['prd_draft', 'awaiting_prd_approval'];

export function validateChange(root, name) {
  const errors = [];
  const { scenarios, errors: specErrors } = parseSpecs(root, name);
  errors.push(...specErrors);
  const ids = new Set();
  for (const s of scenarios) {
    if (ids.has(s.id)) errors.push({ code: 'duplicate_scenario', scenario: s.id, message: `重复场景ID ${s.id}` });
    ids.add(s.id);
    if (!s.requirement) errors.push({ code: 'scenario_no_requirement', scenario: s.id, message: `场景 ${s.id} 不属于任何 Requirement` });
    if (!s.hasBody) errors.push({ code: 'scenario_no_gwt', scenario: s.id, message: `场景 ${s.id} 缺少 GIVEN/WHEN/THEN` });
  }
  if (scenarios.length === 0 && specErrors.length === 0) {
    errors.push({ code: 'no_scenarios', message: '未找到任何 #### Scenario' });
  }
  const { refs, exists } = scenarioRefsFromTasks(root, name);
  if (!exists) errors.push({ code: 'no_tasks', message: 'tasks.md 不存在' });
  for (const id of ids) {
    if (!refs.has(id)) {
      errors.push({ code: 'scenario_not_in_tasks', scenario: id, message: `场景 ${id} 未被 tasks.md 引用 (_Scenarios: ...)` });
    }
  }
  return { ok: errors.length === 0, errors, scenarios: [...ids] };
}

export function validateCoverage(root, name, scenarioIds = null) {
  const errors = [];
  const ids = scenarioIds ?? new Set(parseSpecs(root, name).scenarios.map((s) => s.id));
  const plan = readTestPlan(root, name);
  const byId = new Map(plan.scenarios.map((s) => [s.id, s]));
  for (const id of ids) {
    const e = byId.get(id);
    if (!e) {
      errors.push({ code: 'scenario_uncovered', scenario: id, message: `test-plan 缺少场景 ${id}` });
      continue;
    }
    if (!TYPES.includes(e.type)) {
      errors.push({ code: 'bad_type', scenario: id, message: `未知测试类型 ${e.type}` });
      continue;
    }
    if (e.type === 'manual') {
      if (!e.manualReason) errors.push({ code: 'manual_no_reason', scenario: id, message: `manual 场景 ${id} 缺少原因` });
    } else if (e.type === 'e2e') {
      const hasEvidence = (e.evidence?.results?.length ?? 0) > 0 || (e.evidence?.screenshots?.length ?? 0) > 0;
      if (!(e.tests?.length || hasEvidence)) {
        errors.push({ code: 'no_e2e_evidence', scenario: id, message: `e2e 场景 ${id} 缺少测试或证据` });
      }
    } else if (!e.tests?.length) {
      errors.push({ code: 'no_tests', scenario: id, message: `场景 ${id} 缺少测试引用` });
    } else if (!e.tests.some((t) => String(t.name ?? '').includes(`[${id}]`))) {
      errors.push({ code: 'test_missing_tag', scenario: id, message: `场景 ${id} 的测试名必须包含 [${id}] 标记` });
    }
  }
  for (const e of plan.scenarios) {
    if (!ids.has(e.id)) errors.push({ code: 'unknown_scenario', scenario: e.id, message: `test-plan 包含 spec 中不存在的场景 ${e.id}` });
  }
  return errors;
}

export function runValidate(root, flags = {}) {
  requireConfig(root);
  const name = resolveChange(root, flags.change);
  const state = readState(root, name);
  if (PRD_STAGES.includes(state.stage)) {
    const r = validatePrd(root, name);
    if (r.ok && flags.submit) setStage(root, name, 'awaiting_prd_approval');
    return { ok: r.ok, change: name, stage: readState(root, name).stage, mode: 'prd', errors: r.errors };
  }
  const result = validateChange(root, name);
  return { ok: result.ok, change: name, stage: state.stage, mode: 'spec', errors: result.errors, scenarios: result.scenarios };
}
