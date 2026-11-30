'use strict';
const assert = require('node:assert/strict');
const { once } = require('node:events');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { setTimeout: delay } = require('node:timers/promises');
const { test } = require('node:test');
const { assertLinuxSupervisor, spawnSupervised } = require('../lib/process-supervisor');
const deepTree = path.join(__dirname, 'linux-process-supervisor-deep-tree.py');

async function pidList(pidFile) {
  const deadline = Date.now() + 5000;
  while (Date.now() < deadline) {
    try { return JSON.parse(await fs.readFile(pidFile, 'utf8')); }
    catch (error) { if (error.code !== 'ENOENT') throw error; }
    await delay(10);
  }
  assert.fail('Linux diagnostic fixture did not publish its descendants');
}

function assertReaped(pids) {
  for (const pid of pids) assert.throws(() => process.kill(pid, 0), { code: 'ESRCH' });
}

async function workspace(t) {
  const cwd = await fs.mkdtemp(path.join(os.tmpdir(), 'bridge-supervision-ž-'));
  t.after(() => fs.rm(cwd, { force: true, recursive: true }));
  return cwd;
}

const exitStatus = (code, signal) => [code, signal];

test('Linux process supervisor requires a working trusted Python and kernel child list', () => {
  assert.equal(process.platform, 'linux');
  assert.doesNotThrow(assertLinuxSupervisor);
});

test('diagnostics reap adopted, detached descendants on success and cancellation under competing exits', { timeout: 15000 }, async t => {
  const cwd = await workspace(t);
  await Promise.all(Array.from({ length: 8 }, async (_, index) => {
    const cancelled = index % 2 === 0;
    const pidFile = path.join(cwd, `${index}.json`);
    const { child, stop, onClose } = spawnSupervised(process.execPath,
      [path.join(__dirname, 'linux-process-supervisor-fixture.js'), cancelled ? 'hold' : 'complete', pidFile],
      { cwd, env: {}, stdio: ['ignore', 'pipe', 'pipe'] });
    t.after(stop);
    let stdout = '';
    let stderr = '';
    child.stdout.setEncoding('utf8').on('data', chunk => { stdout += chunk; });
    child.stderr.setEncoding('utf8').on('data', chunk => { stderr += chunk; });
    const closed = onClose(exitStatus);
    const pids = await pidList(pidFile);
    if (cancelled) {
      stop();
      stop();
    }
    assert.deepEqual(await closed, [cancelled ? 143 : 0, null]);
    assert.equal(stdout, 'synthetic output\n');
    assert.equal(stderr, 'synthetic diagnostic\n');
    assertReaped(pids);
  }));
});

test('deep descendants in separate sessions are reaped before the five-second cleanup reply', { timeout: 15000 }, async t => {
  const cwd = await workspace(t);
  const pidFile = path.join(cwd, 'pids.json');
  const depth = 258;
  const run = spawnSupervised('/usr/bin/python3', [deepTree, String(depth), pidFile], { cwd, env: {}, stdio: ['ignore', 'pipe', 'pipe'] });
  t.after(run.stop);
  const pids = await pidList(pidFile);
  assert.equal(pids.length, depth);
  for (const pid of pids) assert.doesNotThrow(() => process.kill(pid, 0));
  run.stop();
  assert.deepEqual(await run.onClose(exitStatus), [143, null]);
  assertReaped(pids);
});

test('a late cleanup releases the client once and continues reaping adopted processes', { timeout: 15000 }, async t => {
  const cwd = await workspace(t);
  await fs.copyFile(require.resolve('../lib/process-supervisor'), path.join(cwd, 'process-supervisor.js'));
  const helper = 'linux-process-supervisor.py';
  const source = await fs.readFile(path.join(__dirname, '..', 'lib', helper), 'utf8');
  const loweredDeadline = source.replace('CLEANUP_SECONDS = 5', 'CLEANUP_SECONDS = 0');
  assert.notEqual(source, loweredDeadline);
  await fs.writeFile(path.join(cwd, helper), loweredDeadline);
  const { spawnSupervised: supervisorWithImmediateDeadline } = require(path.join(cwd, 'process-supervisor.js'));
  const pidFile = path.join(cwd, 'pids.json');
  const run = supervisorWithImmediateDeadline('/usr/bin/python3', [deepTree, '16', pidFile], { cwd, env: {}, stdio: ['ignore', 'pipe', 'pipe'] });
  t.after(run.stop);
  const processExit = once(run.child, 'close');
  let completed = 0;
  const clientResult = run.onClose((code, signal) => {
    completed++;
    return exitStatus(code, signal);
  });
  const pids = await pidList(pidFile);
  run.stop();
  assert.deepEqual(await clientResult, [125, null]);
  run.child.ref();
  assert.deepEqual(await processExit, [143, null]);
  assert.equal(completed, 1);
  assertReaped(pids);
});

test('missing native commands return a sanitized spawn status without forwarding launch details', async () => {
  const supervised = spawnSupervised('/nonexistent/synthetic native', [], {
    cwd: __dirname, env: {}, stdio: ['ignore', 'pipe', 'pipe'],
  });
  let stderr = '';
  supervised.child.stderr.setEncoding('utf8').on('data', chunk => { stderr += chunk; });
  assert.deepEqual(await once(supervised.child, 'close'), [125, null]);
  assert.equal(supervised.spawnFailed, true);
  assert.equal(stderr, '');
});
