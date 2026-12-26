import fs from 'node:fs';
import { configPath } from './paths.mjs';

export const DEFAULT_CONFIG = {
  packageManager: null,
  commands: {},
  e2e: { tool: 'chrome-devtools-mcp', baseUrl: null, startCommand: null },
  maxIterations: 5,
  commandTimeoutMs: 600000,
};

export function readConfig(root) {
  const p = configPath(root);
  if (!fs.existsSync(p)) return null;
  return JSON.parse(fs.readFileSync(p, 'utf8'));
}

export function requireConfig(root) {
  const config = readConfig(root);
  if (!config) {
    throw Object.assign(new Error('未找到 sdd.config.json，请先运行 sdd init'), { code: 'config_missing' });
  }
  return config;
}

export function writeConfig(root, input) {
  const merged = {
    ...DEFAULT_CONFIG,
    ...input,
    commands: { ...(input.commands ?? {}) },
    e2e: { ...DEFAULT_CONFIG.e2e, ...(input.e2e ?? {}) },
  };
  fs.writeFileSync(configPath(root), JSON.stringify(merged, null, 2) + '\n');
  return merged;
}
