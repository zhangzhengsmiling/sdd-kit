import fs from 'node:fs';
import path from 'node:path';

function readJson(p) {
  try {
    return JSON.parse(fs.readFileSync(p, 'utf8'));
  } catch {
    return null;
  }
}

function findPkgManager(root) {
  if (fs.existsSync(path.join(root, 'pnpm-lock.yaml'))) return 'pnpm';
  if (fs.existsSync(path.join(root, 'yarn.lock'))) return 'yarn';
  if (fs.existsSync(path.join(root, 'bun.lockb')) || fs.existsSync(path.join(root, 'bun.lock'))) return 'bun';
  return 'npm';
}

function scriptCmd(pm, script) {
  return pm === 'npm' ? `npm run ${script}` : `${pm} ${script}`;
}

export function detectStack(root) {
  const pkgPath = path.join(root, 'package.json');
  if (fs.existsSync(pkgPath)) {
    const pkg = readJson(pkgPath) ?? {};
    const pm = findPkgManager(root);
    const s = pkg.scripts ?? {};
    const commands = {};
    if (s.test) commands.test = scriptCmd(pm, 'test');
    if (s.lint) commands.lint = scriptCmd(pm, 'lint');
    if (s.typecheck) commands.typecheck = scriptCmd(pm, 'typecheck');
    else if (s['type-check']) commands.typecheck = scriptCmd(pm, 'type-check');
    if (s.build) commands.build = scriptCmd(pm, 'build');
    return { packageManager: pm, commands };
  }
  if (fs.existsSync(path.join(root, 'pom.xml'))) {
    return { packageManager: 'maven', commands: { test: 'mvn test', build: 'mvn -q -DskipTests package' } };
  }
  if (fs.existsSync(path.join(root, 'build.gradle')) || fs.existsSync(path.join(root, 'build.gradle.kts'))) {
    return { packageManager: 'gradle', commands: { test: './gradlew test', build: './gradlew build' } };
  }
  if (fs.existsSync(path.join(root, 'pyproject.toml')) || fs.existsSync(path.join(root, 'pytest.ini'))) {
    return { packageManager: 'pip', commands: { test: 'pytest -q' } };
  }
  if (fs.existsSync(path.join(root, 'go.mod'))) {
    return { packageManager: 'go', commands: { test: 'go test ./...' } };
  }
  return { packageManager: null, commands: {} };
}
