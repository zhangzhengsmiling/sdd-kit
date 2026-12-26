import fs from 'node:fs';
import path from 'node:path';
import { changeDir } from './paths.mjs';

const REQ_RE = /^###\s+Requirement:\s*(.+?)\s*$/;
const SCEN_RE = /^####\s+Scenario:\s*([A-Z]\d+)\s*(?:[-–:]\s*(.*))?$/;
const HEAD_RE = /^#{1,4}\s+/;

export function parseSpecText(text, capability) {
  const scenarios = [];
  const requirements = [];
  let currentReq = null;
  let current = null;

  const flush = () => {
    if (!current) return;
    current.hasBody = /GIVEN/i.test(current.body) && /WHEN/i.test(current.body) && /THEN/i.test(current.body);
    delete current.body;
    scenarios.push(current);
    current = null;
  };

  for (const line of text.split(/\r?\n/)) {
    const req = line.match(REQ_RE);
    if (req) {
      flush();
      currentReq = req[1];
      requirements.push({ name: currentReq, capability });
      continue;
    }
    const scen = line.match(SCEN_RE);
    if (scen) {
      flush();
      current = { id: scen[1], title: (scen[2] ?? '').trim(), requirement: currentReq, capability, hasBody: false, body: '' };
      continue;
    }
    if (HEAD_RE.test(line)) {
      flush();
      continue;
    }
    if (current) current.body += line + '\n';
  }
  flush();
  return { scenarios, requirements };
}

export function parseSpecs(root, name) {
  const specsRoot = path.join(changeDir(root, name), 'specs');
  const out = { scenarios: [], requirements: [], errors: [] };
  if (!fs.existsSync(specsRoot)) {
    out.errors.push({ code: 'no_specs', message: 'specs/ 目录不存在' });
    return out;
  }
  for (const cap of fs.readdirSync(specsRoot).sort()) {
    const dir = path.join(specsRoot, cap);
    if (!fs.statSync(dir).isDirectory()) continue;
    const file = path.join(dir, 'spec.md');
    if (!fs.existsSync(file)) continue;
    const parsed = parseSpecText(fs.readFileSync(file, 'utf8'), cap);
    out.scenarios.push(...parsed.scenarios);
    out.requirements.push(...parsed.requirements);
  }
  return out;
}
