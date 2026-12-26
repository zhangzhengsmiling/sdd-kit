import fs from 'node:fs';
import path from 'node:path';
import { changeDir } from './paths.mjs';

export const PRD_SECTIONS = [
  '背景与目标',
  '功能需求与验收标准',
  '边界与异常场景',
  '非目标',
  '已确认问题与假设',
  '待确认问题',
];

export function prdPath(root, name) {
  return path.join(changeDir(root, name), 'prd.md');
}

export function parsePrdSections(text) {
  const sections = new Map();
  let current = null;
  for (const line of text.split(/\r?\n/)) {
    const m = line.match(/^##\s+(.+?)\s*$/);
    if (m) {
      current = m[1];
      sections.set(current, []);
      continue;
    }
    if (/^#\s+/.test(line)) {
      current = null;
      continue;
    }
    if (current) sections.get(current).push(line);
  }
  return sections;
}

function meaningfulLines(lines) {
  return lines.map((l) => l.trim()).filter((l) => l && !/^[-*]\s*$/.test(l));
}

export function validatePrd(root, name) {
  const errors = [];
  const p = prdPath(root, name);
  if (!fs.existsSync(p)) {
    return { ok: false, errors: [{ code: 'no_prd', message: 'prd.md 不存在' }] };
  }
  const sections = parsePrdSections(fs.readFileSync(p, 'utf8'));
  for (const sec of PRD_SECTIONS) {
    if (!sections.has(sec)) {
      errors.push({ code: 'prd_missing_section', section: sec, message: `prd.md 缺少章节: ## ${sec}` });
      continue;
    }
    const lines = sections.get(sec);
    if (sec === '待确认问题') {
      for (const l of lines) {
        if (/^\s*[-*]\s*\[\s\]/.test(l)) {
          errors.push({ code: 'prd_unresolved_questions', message: `存在未澄清问题: ${l.trim()}` });
        }
      }
    } else if (meaningfulLines(lines).length === 0) {
      errors.push({ code: 'prd_section_empty', section: sec, message: `prd.md 章节为空: ## ${sec}` });
    }
  }
  return { ok: errors.length === 0, errors };
}
