import path from 'node:path';
import { runValidate } from './validate.mjs';
import { initChange } from './init.mjs';
import { approve } from './approve.mjs';
import { runStatus } from './status.mjs';
import { runTest } from './testrun.mjs';
import { runGates } from './gates.mjs';
import { recordEvidence, markManual } from './evidence.mjs';
import { runReport } from './report.mjs';
import { runArchive } from './archive.mjs';
import { runDoctor } from './doctor.mjs';

const USAGE = `sdd <command> [args] [--flags]
commands: init | validate | approve | test | gates | report | archive | status | evidence | mark-manual | doctor | version`;

function parseArgs(argv) {
  const positional = [];
  const flags = {};
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a.startsWith('--')) {
      const key = a.slice(2);
      const next = argv[i + 1];
      if (next === undefined || next.startsWith('--')) {
        flags[key] = true;
      } else {
        flags[key] = next;
        i++;
      }
    } else {
      positional.push(a);
    }
  }
  return { positional, flags };
}

function output(payload) {
  process.stdout.write(JSON.stringify(payload) + '\n');
}

const HANDLERS = {
  init: (args, flags, root) => initChange(root, args[0], flags),
  validate: (args, flags, root) => runValidate(root, flags),
  approve: (args, flags, root) => approve(root, flags),
  status: (args, flags, root) => runStatus(root, flags),
  test: (args, flags, root) => runTest(root, flags),
  gates: (args, flags, root) => runGates(root, flags),
  evidence: (args, flags, root) => recordEvidence(root, args[0], flags),
  'mark-manual': (args, flags, root) => markManual(root, args[0], flags),
  report: (args, flags, root) => runReport(root, flags),
  archive: (args, flags, root) => runArchive(root, flags),
  doctor: (args, flags, root) => runDoctor(root, flags),
};

async function dispatch(sub, args, flags, root) {
  const handler = HANDLERS[sub];
  if (!handler) throw Object.assign(new Error(`未知命令: ${sub}`), { code: 'unknown_command' });
  return handler(args, flags, root);
}

export async function main(argv) {
  const { positional, flags } = parseArgs(argv);
  const sub = positional[0];
  const root = path.resolve(flags.root && flags.root !== true ? flags.root : process.cwd());
  try {
    if (!sub || sub === 'help') {
      output({ ok: true, usage: USAGE });
      return 0;
    }
    if (sub === 'version') {
      output({ ok: true, version: '0.1.0' });
      return 0;
    }
    const result = await dispatch(sub, positional.slice(1), flags, root);
    output(result);
    return result?.ok === false ? 1 : 0;
  } catch (err) {
    output({ ok: false, error: err.code ?? 'error', message: err.message ?? String(err), ...(err.stage ? { stage: err.stage } : {}) });
    return 1;
  }
}
