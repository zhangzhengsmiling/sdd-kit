import fs from 'node:fs';
import path from 'node:path';
import { sddMetaDir } from './paths.mjs';

export function statePath(root, name) {
  return path.join(sddMetaDir(root, name), 'state.json');
}

export function readState(root, name) {
  const p = statePath(root, name);
  if (!fs.existsSync(p)) return null;
  return JSON.parse(fs.readFileSync(p, 'utf8'));
}

export function writeState(root, name, state) {
  state.updatedAt = new Date().toISOString();
  fs.mkdirSync(sddMetaDir(root, name), { recursive: true });
  fs.writeFileSync(statePath(root, name), JSON.stringify(state, null, 2) + '\n');
  return state;
}

export function setStage(root, name, stage, extra = {}) {
  const state = readState(root, name);
  if (!state) throw Object.assign(new Error(`state 不存在: ${name}`), { code: 'state_missing' });
  Object.assign(state, extra, { stage });
  state.history = [...(state.history ?? []), { stage, at: new Date().toISOString() }];
  return writeState(root, name, state);
}
