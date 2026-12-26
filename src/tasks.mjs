import fs from 'node:fs';
import path from 'node:path';
import { changeDir } from './paths.mjs';

export function scenarioRefsFromTasks(root, name) {
  const p = path.join(changeDir(root, name), 'tasks.md');
  if (!fs.existsSync(p)) return { refs: new Set(), exists: false };
  const text = fs.readFileSync(p, 'utf8');
  const refs = new Set();
  for (const m of text.matchAll(/_Scenarios:\s*([^_\n]+)_/g)) {
    for (const tok of m[1].split(/[,\s]+/)) {
      if (/^[A-Z]\d+$/.test(tok.trim())) refs.add(tok.trim());
    }
  }
  return { refs, exists: true };
}
