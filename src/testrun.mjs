import fs from 'node:fs';
import path from 'node:path';
import { requireConfig } from './config.mjs';
import { resolveChange } from './change.mjs';
import { readState, setStage, assertStage } from './state.mjs';
import { readTestPlan, writeTestPlan } from './testplan.mjs';
import { parseSpecs } from './spec.mjs';
import { validateCoverage, validateChange } from './validate.mjs';
import { runCommand } from './runner.mjs';
import { sddMetaDir } from './paths.mjs';

const FAIL_RE = /(?:✗|✘|×|✕|✖|\bFAIL\b|\bFAILED\b|\bfailed\b|not ok)/;
const PASS_RE = /(?:✓|✔|\bPASS\b|\bPASSED\b|\bpassed\b|\bok\b)/;

export function classifyLine(line) {
  if (FAIL_RE.test(line)) return 'failed';
  if (PASS_RE.test(line)) return 'green';
  return null;
}

export function mapResults(plan, output, overallOk) {
  const tags = new Map();
  for (const line of output.split(/\r?\n/)) {
    for (const m of line.matchAll(/\[([A-Z]\d+)\]/g)) {
      const cls = classifyLine(line);
      if (!cls) continue;
      if (cls === 'failed') tags.set(m[1], 'failed');
      else if (!tags.has(m[1])) tags.set(m[1], 'green');
    }
  }
  return plan.scenarios.map((s) => {
    if (s.type === 'manual') return { ...s, status: 'manual' };
    if (overallOk) return { ...s, status: 'green' };
    return { ...s, status: tags.get(s.id) === 'green' ? 'green' : 'failed' };
  });
}

function writeLastRun(root, name, run) {
  const p = path.join(sddMetaDir(root, name), 'last-run.json');
  fs.mkdirSync(path.dirname(p), { recursive: true });
  fs.writeFileSync(p, JSON.stringify(run, null, 2) + '\n');
}

export async function runTest(root, flags = {}) {
  const config = requireConfig(root);
  const name = resolveChange(root, flags.change);
  const state = readState(root, name);
  assertStage(state, ['implementing', 'testing', 'gates'], `当前阶段 ${state.stage} 不可运行 sdd test，需先确认 PRD（sdd approve）`);
  const specCheck = validateChange(root, name);
  if (!specCheck.ok) {
    return {
      ok: false,
      error: 'spec_invalid',
      message: 'spec/tasks 校验未通过，请先修正后再运行 sdd test',
      change: name,
      stage: state.stage,
      iteration: state.iteration ?? 0,
      errors: specCheck.errors,
    };
  }
  const plan = readTestPlan(root, name);
  const specIds = new Set(parseSpecs(root, name).scenarios.map((s) => s.id));
  const coverageErrors = validateCoverage(root, name, specIds);
  if (coverageErrors.length > 0) {
    return {
      ok: false,
      error: 'coverage_invalid',
      message: '场景到测试/证据的映射不完整，请先补齐 test-plan 或标记 manual',
      change: name,
      stage: state.stage,
      iteration: state.iteration ?? 0,
      coverageErrors,
    };
  }
  const only = flags.only ?? null;
  const iteration = flags.iteration ? Number(flags.iteration) : (state.iteration ?? 0) + 1;
  const maxIterations = state.maxIterations ?? config.maxIterations ?? 5;
  const at = new Date().toISOString();
  const base = { at, iteration, maxIterations, coverageErrors, only };

  if (only === 'e2e') {
    const ok = true;
    const run = {
      ...base,
      ok,
      command: null,
      exitCode: 0,
      durationMs: 0,
      stdout: '',
      stderr: '',
      scenarios: plan.scenarios.map((s) => ({ id: s.id, status: s.status })),
    };
    writeLastRun(root, name, run);
    setStage(root, name, ok ? 'gates' : 'testing', { iteration });
    return { ...run, change: name, stage: readState(root, name).stage };
  }

  if (iteration > maxIterations) {
    setStage(root, name, 'blocked', { iteration });
    return {
      ok: false,
      error: 'max_iterations',
      message: `已达到最大迭代次数 ${maxIterations}`,
      change: name,
      iteration,
      maxIterations,
      stage: 'blocked',
    };
  }

  const testCommand = config.commands?.test;
  if (!testCommand) {
    throw Object.assign(new Error('sdd.config.json 缺少 commands.test'), { code: 'no_test_command' });
  }

  const exec = await runCommand(testCommand, { cwd: root, timeoutMs: config.commandTimeoutMs ?? 600000 });
  const output = `${exec.stdout}\n${exec.stderr}`;
  const mapped = mapResults(plan, output, exec.ok).map((e) => ({
    ...e,
    iterations: e.type === 'manual' ? (e.iterations ?? 0) : exec.ok ? (e.iterations ?? 0) + 1 : (e.iterations ?? 0),
  }));
  writeTestPlan(root, name, { ...plan, scenarios: mapped });
  const ok = exec.ok && coverageErrors.length === 0;
  const run = {
    ...base,
    ok,
    command: testCommand,
    exitCode: exec.exitCode,
    timedOut: exec.timedOut,
    durationMs: exec.durationMs,
    stdout: exec.stdout,
    stderr: exec.stderr,
    scenarios: mapped.map((s) => ({ id: s.id, status: s.status })),
    failedScenarios: mapped.filter((s) => s.status === 'failed').map((s) => s.id),
  };
  writeLastRun(root, name, run);
  setStage(root, name, ok ? 'gates' : 'testing', { iteration });
  return { ...run, change: name, stage: readState(root, name).stage };
}
