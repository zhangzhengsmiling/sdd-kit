import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { readConfig } from './config.mjs';
import { listChanges } from './change.mjs';
import { readState } from './state.mjs';

const REPO_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

function findInPath(binName, env) {
  const dirs = (env.PATH ?? '').split(path.delimiter).filter(Boolean);
  for (const dir of dirs) {
    const p = path.join(dir, binName);
    try {
      fs.accessSync(p, fs.constants.X_OK);
      return p;
    } catch {
      // keep searching
    }
  }
  return null;
}

function checkSkillLinks(env) {
  const home = env.HOME ?? '';
  const expected = path.join(REPO_DIR, 'skills', 'sdd-flow');
  const targets = [
    ['claude', path.join(home, '.claude', 'skills', 'sdd-flow')],
    ['opencode', path.join(home, '.config', 'opencode', 'skills', 'sdd-flow')],
  ];
  const issues = [];
  for (const [host, link] of targets) {
    if (!fs.existsSync(link)) {
      issues.push(`${host}: 未安装 ${link}，请运行 bash ${path.join(REPO_DIR, 'install.sh')}`);
      continue;
    }
    let real = null;
    try {
      real = fs.realpathSync(link);
    } catch {
      real = null;
    }
    if (real !== expected) {
      issues.push(`${host}: ${link} 未指向当前仓库（${real ?? 'broken'}），请重新运行 install.sh`);
    }
  }
  return issues;
}

export function runDoctor(root, flags = {}, env = process.env) {
  const checks = [];
  const add = (name, level, ok, detail) => checks.push({ name, level, ok, detail });

  const nodeMajor = Number(process.versions.node.split('.')[0]);
  add('node', 'error', nodeMajor >= 18, `node ${process.version}`);

  const config = readConfig(root);
  if (!config) {
    add('config', 'error', false, '未找到 sdd.config.json，请先运行 sdd init "<需求>"');
  } else {
    const cmds = config.commands ?? {};
    add('config.test', 'error', Boolean(cmds.test), cmds.test ? `test: ${cmds.test}` : 'commands.test 未配置');
    const optional = ['lint', 'typecheck', 'build'].map((k) => `${k}: ${cmds[k] ?? '(未配置)'}`).join('; ');
    add('config.gates', 'info', true, optional);
  }

  const openspec = findInPath('openspec', env);
  add(
    'openspec-cli',
    'warn',
    Boolean(openspec),
    openspec ? `找到 openspec: ${openspec}` : '未找到 openspec CLI；归档时不会自动合并 delta specs',
  );

  const chrome = findInPath('chrome-devtools-mcp', env);
  add(
    'chrome-devtools-mcp',
    'info',
    Boolean(chrome),
    chrome ? `找到 chrome-devtools-mcp: ${chrome}` : '未找到 chrome-devtools-mcp；前端 E2E 将降级到项目测试框架或 manual',
  );

  const linkIssues = checkSkillLinks(env);
  add(
    'skill-links',
    'warn',
    linkIssues.length === 0,
    linkIssues.length === 0 ? 'opencode 与 Claude Code 的 sdd-flow 软链均指向当前仓库' : linkIssues.join(' | '),
  );

  const active = listChanges(root);
  add(
    'changes',
    'info',
    true,
    active.length === 0 ? '没有活跃 change' : active.map((n) => `${n}@${readState(root, n)?.stage ?? '?'}`).join(', '),
  );

  const problems = checks.filter((c) => !c.ok).map((c) => `${c.name}: ${c.detail}`);
  const ok = checks.every((c) => c.ok || c.level !== 'error');
  return { ok, repo: REPO_DIR, checks, problems };
}
