import fs from 'node:fs';
import path from 'node:path';
import { changesDir, changeDir } from './paths.mjs';
import { readState } from './state.mjs';

export function listChanges(root) {
  const dir = changesDir(root);
  if (!fs.existsSync(dir)) return [];
  return fs
    .readdirSync(dir, { withFileTypes: true })
    .filter((d) => d.isDirectory() && d.name !== 'archive')
    .map((d) => d.name)
    .filter((name) => fs.existsSync(path.join(changeDir(root, name), '.sdd', 'state.json')))
    .sort();
}

export function resolveChange(root, flag) {
  if (flag && typeof flag === 'string') {
    if (!readState(root, flag)) {
      throw Object.assign(new Error(`change 不存在: ${flag}`), { code: 'change_not_found' });
    }
    return flag;
  }
  const active = listChanges(root);
  if (active.length === 0) {
    throw Object.assign(new Error('没有活跃的 change，请先运行 sdd init "<需求>"'), { code: 'no_active_change' });
  }
  if (active.length > 1) {
    throw Object.assign(new Error(`存在多个活跃 change: ${active.join(', ')}，请用 --change 指定`), { code: 'multiple_changes' });
  }
  return active[0];
}
