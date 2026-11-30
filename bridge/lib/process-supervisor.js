'use strict';
const { spawn, spawnSync } = require('node:child_process');
const path = require('node:path');

const LINUX_PYTHON = '/usr/bin/python3';
const LINUX_HELPER = ['-I', '-S', '-X', 'utf8', path.join(__dirname, 'linux-process-supervisor.py')];

function assertLinuxSupervisor() {
  const probe = spawnSync(LINUX_PYTHON, [...LINUX_HELPER, '--check'], { env: {}, stdio: 'ignore', timeout: 5000 });
  if (probe.status !== 0) throw new Error('Linux supervision requires Python 3.7+ and Linux procfs child process support.');
}

function completion(child) {
  let finish;
  const closed = new Promise(resolve => { finish = (code, signal) => resolve([code, signal]); });
  child.once('close', finish);
  return { finish, onClose: callback => closed.then(([code, signal]) => callback(code, signal)) };
}

function spawnSupervised(command, args, { cwd, env, stdio, windowsExecutionPolicyBypass = false }) {
  if (process.platform === 'win32') {
    const launch = Buffer.from(JSON.stringify({ command, args, cwd, parentPid: process.pid })).toString('base64');
    const systemRoot = windowsExecutionPolicyBypass
      ? Object.entries(env).find(([key]) => key.toUpperCase() === 'SYSTEMROOT')?.[1]
      : env.SYSTEMROOT || env.SystemRoot;
    const powershell = path.join(systemRoot || 'C:/Windows', 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
    const policy = windowsExecutionPolicyBypass ? ['-ExecutionPolicy', 'Bypass'] : [];
    const child = spawn(powershell, ['-NoProfile', '-NonInteractive', ...policy,
      '-File', path.join(__dirname, 'windows-job-runner.ps1'), '-LaunchBase64', launch], { cwd, env, shell: false, windowsHide: true, stdio });
    const stop = () => {
      if (!child.pid) return;
      try { child.kill(); }
      catch { /* The process can exit while cleanup is requested. */ }
    };
    return { child, stop, onClose: completion(child).onClose, spawnFailed: false };
  }
  if (process.platform !== 'linux') throw new Error('Process supervision is unavailable on this platform.');

  // Start Python independently of the Claude environment. Pass the native descriptor over
  // a private control stream, and forward stdin/stdout/stderr directly to the native child.
  const descriptor = JSON.stringify({ command, args, env }) + '\n';
  const child = spawn(LINUX_PYTHON, LINUX_HELPER, { cwd, env: {}, shell: false, detached: true, stdio: [...stdio, 'pipe'] });
  const { finish, onClose } = completion(child);
  const control = child.stdio[3];
  let spawnFailed = false;
  control?.on('error', () => { /* A failed or exited supervisor closes its control stream. */ });
  control?.on('data', status => {
    if (status.includes('E')) spawnFailed = true; // The native process could not start.
    if (status.includes('C')) {
      // The request can settle while the detached helper continues reaping.
      // Native descendants may still hold their end of these streams.
      child.stdin?.destroy();
      child.stdout?.destroy();
      child.stderr?.destroy();
      control.destroy();
      child.unref();
      finish(125, null);
    }
  });
  control?.write(descriptor);
  return { child, stop: () => control?.end(), onClose, get spawnFailed() { return spawnFailed; } };
}

module.exports = { assertLinuxSupervisor, spawnSupervised };
