import path from 'node:path';
import fs from 'node:fs';

export function openspecDir(root) {
  return path.join(root, 'openspec');
}

export function changesDir(root) {
  return path.join(openspecDir(root), 'changes');
}

export function changeDir(root, name) {
  return path.join(changesDir(root), name);
}

export function sddMetaDir(root, name) {
  return path.join(changeDir(root, name), '.sdd');
}

export function configPath(root) {
  return path.join(root, 'sdd.config.json');
}

export function exists(p) {
  return fs.existsSync(p);
}
