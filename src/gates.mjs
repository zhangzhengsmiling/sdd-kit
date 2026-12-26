import fs from 'node:fs';
import path from 'node:path';
import { requireConfig } from './config.mjs';
import { resolveChange } from './change.mjs';
import { readState, setStage } from './state.mjs';
import { runCommand } from './runner.mjs';
import { sddMetaDir } from './paths.mjs';

export async function runGates(root, flags = {}) {
  const config = requireConfig(root);
  const name = resolveChange(root, flags.change);
  const state = readState(root, name);
  if (!['gates', 'reported'].includes(state.stage)) {
    throw Object.assign(new Error(`当前阶段 ${state.stage} 不可运行 gates，请先让 sdd test 通过`), { code: 'invalid_stage' });
  }
  const results = [];
  for (const key of ['lint', 'typecheck', 'build']) {
    const command = config.commands?.[key];
    if (!command) continue;
    const exec = await runCommand(command, { cwd: root, timeoutMs: config.commandTimeoutMs ?? 600000 });
    results.push({
      name: key,
      command,
      ok: exec.ok,
      exitCode: exec.exitCode,
      timedOut: exec.timedOut,
      durationMs: exec.durationMs,
      stdout: exec.stdout,
      stderr: exec.stderr,
    });
    if (!exec.ok) break;
  }
  const ok = results.every((r) => r.ok);
  const record = { at: new Date().toISOString(), ok, results };
  fs.writeFileSync(path.join(sddMetaDir(root, name), 'gates.json'), JSON.stringify(record, null, 2) + '\n');
  setStage(root, name, ok ? 'reported' : 'gates');
  return { ok, change: name, stage: readState(root, name).stage, results };
}
