import { spawn } from 'node:child_process';

function clip(s, max = 20000) {
  return s.length > max ? s.slice(0, max) + '\n...[truncated]' : s;
}

export function runCommand(command, { cwd, timeoutMs = 600000 } = {}) {
  return new Promise((resolve) => {
    const started = Date.now();
    const child = spawn(command, { cwd, shell: true, stdio: ['ignore', 'pipe', 'pipe'] });
    let stdout = '';
    let stderr = '';
    let timedOut = false;
    const timer = setTimeout(() => {
      timedOut = true;
      child.kill('SIGKILL');
    }, timeoutMs);
    child.stdout.on('data', (d) => {
      stdout += d;
    });
    child.stderr.on('data', (d) => {
      stderr += d;
    });
    child.on('close', (code) => {
      clearTimeout(timer);
      resolve({
        command,
        exitCode: code,
        ok: !timedOut && code === 0,
        timedOut,
        durationMs: Date.now() - started,
        stdout: clip(stdout),
        stderr: clip(stderr),
      });
    });
    child.on('error', (err) => {
      clearTimeout(timer);
      resolve({
        command,
        exitCode: -1,
        ok: false,
        timedOut,
        durationMs: Date.now() - started,
        stdout: clip(stdout),
        stderr: clip(stderr + String(err)),
      });
    });
  });
}
