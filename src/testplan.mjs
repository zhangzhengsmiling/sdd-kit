import fs from 'node:fs';
import path from 'node:path';
import { sddMetaDir } from './paths.mjs';

export const TYPES = ['unit', 'integration', 'api', 'e2e', 'manual'];

export function testPlanPath(root, name) {
  return path.join(sddMetaDir(root, name), 'test-plan.json');
}

export function readTestPlan(root, name) {
  const p = testPlanPath(root, name);
  if (!fs.existsSync(p)) return { scenarios: [] };
  return JSON.parse(fs.readFileSync(p, 'utf8'));
}

export function writeTestPlan(root, name, plan) {
  fs.mkdirSync(sddMetaDir(root, name), { recursive: true });
  fs.writeFileSync(testPlanPath(root, name), JSON.stringify(plan, null, 2) + '\n');
  return plan;
}
