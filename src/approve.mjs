import { requireConfig } from './config.mjs';
import { resolveChange } from './change.mjs';
import { readState, setStage } from './state.mjs';
import { validatePrd } from './prd.mjs';

export function approve(root, flags = {}) {
  requireConfig(root);
  const name = resolveChange(root, flags.change);
  const state = readState(root, name);
  if (state.stage !== 'awaiting_prd_approval') {
    throw Object.assign(new Error(`当前阶段 ${state.stage} 不可确认，需先通过 sdd validate --submit 进入 PRD 确认阶段`), { code: 'invalid_stage' });
  }
  const result = validatePrd(root, name);
  if (!result.ok) return { ok: false, change: name, error: 'validation_failed', errors: result.errors };
  const approvedAt = new Date().toISOString();
  const s = setStage(root, name, 'implementing', { approvedAt });
  return { ok: true, change: name, stage: s.stage, approvedAt };
}
