'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { setTimeout: delay } = require('node:timers/promises');
const { config } = require('../lib/config');
const { internals } = require('./native-runtime-fixture');
const { TEAM_DOCTOR, TEAM_DEBUG, REMOTE, POLICY } = require('./team-fixture');

const PERSONAL_DOCTOR = 'Managed settings (remote): not fetched — requires an Enterprise or Team subscription\n'
  + 'Organization policy: not applicable to individual subscription plans\n';
const personalContract = 'native-linux-personal/2.1.322/v1';
const teamContract = 'native-linux-team/304-policy-snapshot/v1';

async function fixture(t) {
  assert.equal(process.platform, 'linux', 'Linux runtime tests require Linux');
  const root = await fs.realpath(await fs.mkdtemp(path.join(os.tmpdir(), 'bridge-linux-runtime-')));
  t.after(() => fs.rm(root, { force: true, recursive: true }));
  const home = path.join(root, 'Home');
  const project = path.join(root, 'Project');
  const profile = path.join(home, '.claude');
  const bin = path.join(root, 'bin');
  const managed = path.join(root, 'managed');
  const wslWindowsRoot = path.join(root, 'Windows', 'Program Files', 'ClaudeCode');
  const xdg = path.join(home, 'custom-config');
  const executable = await fs.realpath(process.execPath);
  for (const dir of [profile, project, bin, managed, wslWindowsRoot, xdg]) await fs.mkdir(dir, { recursive: true });
  await fs.symlink(executable, path.join(bin, 'claude'));
  await fs.writeFile(path.join(home, '.claude.json'), '{}');
  await fs.writeFile(path.join(profile, '.claude.json'), '{}');
  await fs.writeFile(path.join(profile, '.credentials.json'), 'credential fixture must remain opaque', { mode: 0o600 });
  const parentEnv = { HOME: home, USERPROFILE: 'C:\\separate-windows-profile', PATH: bin, PaTh: '/test-not-the-PATH',
    testName: 'mixed casing', TESTNAME: 'capital casing' };
  const calls = [];
  const auth = { loggedIn: true, authMethod: 'claude.ai', apiProvider: 'firstParty', subscriptionType: 'max',
    configDirectory: profile, email: 'linux@example.invalid', orgId: 'synthetic' };
  const filters = { version: '2.1.322', stdout: PERSONAL_DOCTOR, stderr: '' };
  const api = internals();
  const deps = { ...api.private.production, ancestorBoundary: root, descriptorRoot: path.join(root, 'remote-fallback'),
    linuxSystemRoots: () => [managed], isWsl: () => false, wslWindowsRoot,
    readWslRegistry: async () => { throw new Error('Unexpected WSL registry access'); },
    registry: async () => { throw new Error('Unexpected Windows registry access'); },
    fs: { ...fs, async readFile(file, ...args) {
      assert.notEqual(path.basename(file), '.credentials.json', 'credentials remain unread');
      return fs.readFile(file, ...args);
    } },
    async execute(command, args, options) {
      calls.push({ command, args, options });
      if (args.includes('--version')) return { stdout: `${filters.version} (Claude Code)`, stderr: '' };
      if (args.includes('--help')) return { stdout: api.private.FLAGS.join(' '), stderr: '' };
      if (args.includes('doctor')) return { stdout: filters.stdout, stderr: filters.stderr };
      return { stdout: JSON.stringify(auth), stderr: '' };
    },
  };
  const runtime = (overrides = {}) => api.private.createRuntime({ executable: 'claude', parentEnv, ...overrides }, deps);
  const json = (filename, value) => fs.writeFile(filename, JSON.stringify(value));
  return { home, project, profile, bin, managed, wslWindowsRoot, xdg, executable, parentEnv, calls, auth, filters, deps, runtime, json };
}

test('Linux selects a native binary and profile while preserving literal environment key casing', async t => {
  const f = await fixture(t);
  f.parentEnv.http_proxy = 'http://synthetic.invalid';
  f.parentEnv.LD_PRELOAD = '/synthetic-loading-control.so';
  f.parentEnv.SSL_CERT_FILE = '/synthetic-certificate';
  const prepared = await f.runtime().preflight({ cwd: f.project });
  assert.equal(prepared.identity.contract, personalContract);
  assert.equal(prepared.identity.executable, f.executable);
  assert.equal(prepared.identity.configRootMode, 'default');
  assert.equal(prepared.identity.home, f.home);
  assert.equal(config(f.parentEnv).stateDir, path.join(f.home, '.codex/state/claude-bridge'));
  await prepared.launch(launch => {
    assert.equal(launch.env.PATH, f.bin);
    assert.equal(launch.env.PaTh, f.parentEnv.PaTh);
    assert.equal(launch.env.testName, f.parentEnv.testName);
    assert.equal(launch.env.TESTNAME, f.parentEnv.TESTNAME);
    assert.equal(launch.env.ANTHROPIC_CONFIG_DIR, path.join(f.home, '.config/anthropic'));
    assert.equal(launch.env.http_proxy, '');
    assert.equal(launch.env.LD_PRELOAD, undefined);
    assert.equal(launch.env.SSL_CERT_FILE, undefined);
    assert.equal(launch.env.CLAUDE_CONFIG_DIR, undefined);
    assert.equal(JSON.parse(launch.args.at(-1)).env.CLAUDE_CONFIG_DIR, f.profile);
  });
});

test('Linux explicit profile binds native auth evidence and rejects lowercase symlink aliases and alternate credential stores', async t => {
  const f = await fixture(t);
  const explicit = await f.runtime({ configRoot: `${f.profile}/` }).preflight({ cwd: f.project });
  assert.equal(explicit.identity.nativeConfigRoot, `${f.profile}/`);
  assert.equal(explicit.identity.configRootMode, 'explicit');
  await explicit.launch(launch => assert.equal(launch.env.CLAUDE_CONFIG_DIR, `${f.profile}/`));

  const alias = path.join(path.dirname(f.home), 'home');
  await fs.symlink(f.home, alias, 'dir');
  await assert.rejects(f.runtime({ configRoot: path.join(alias, '.claude') }).preflight({ cwd: f.project }), { code: 'NATIVE_ROOT' });
  f.auth.configDirectory = path.join(alias, '.claude');
  await assert.rejects(f.runtime().preflight({ cwd: f.project }), { code: 'NATIVE_AUTH' });
  f.auth.configDirectory = f.profile;
  f.parentEnv.XDG_CONFIG_HOME = f.xdg;
  const xdg = await f.runtime().preflight({ cwd: f.project });
  await xdg.launch(launch => assert.equal(launch.env.ANTHROPIC_CONFIG_DIR, path.join(f.xdg, 'anthropic')));
  await fs.mkdir(path.join(f.xdg, 'anthropic'));
  await assert.rejects(f.runtime().preflight({ cwd: f.project }), { code: 'NATIVE_CONFLICT', reason: 'UNSUPPORTED_AUTH_STORE' });
});

test('Linux refuses non-ELF shims and uncharacterized versions before login or policy diagnostics', async t => {
  const f = await fixture(t);
  const shim = path.join(f.bin, 'shim');
  await fs.writeFile(shim, '#!/bin/sh\nexit 0\n', { mode: 0o700 });
  await assert.rejects(f.runtime({ executable: shim }).preflight({ cwd: f.project }),
    { code: 'NATIVE_COMPATIBILITY', reason: 'LINUX_EXECUTABLE' });
  assert.deepEqual(f.calls, []);
  f.filters.version = '2.1.332';
  await assert.rejects(f.runtime().preflight({ cwd: f.project }),
    { code: 'NATIVE_COMPATIBILITY', reason: 'LINUX_VERSION_UNVERIFIED' });
  assert.deepEqual(f.calls.map(({ args }) => args.at(-1)), ['--version']);
});

test('Linux inventories managed drop-ins and requires fresh attestation for both Team caches', async t => {
  const f = await fixture(t);
  const dir = path.join(f.managed, 'managed-settings.d');
  await fs.mkdir(dir);
  const file = path.join(dir, '01-deny.json');
  await f.json(file, { permissions: { deny: ['Read(./local-denial.txt)'] } });
  f.auth.subscriptionType = 'team';
  f.filters.stdout = TEAM_DOCTOR;
  f.filters.stderr = TEAM_DEBUG;
  await assert.rejects(f.runtime().preflight({ cwd: f.project }), { code: 'NATIVE_POLICY', reason: 'POLICY_CACHE_MISSING' });
  await f.json(path.join(f.profile, 'remote-settings.json'), REMOTE);
  await f.json(path.join(f.profile, 'policy-limits.json'), POLICY);
  const prepared = await f.runtime().preflight({ cwd: f.project });
  assert.equal(prepared.identity.contract, teamContract);
  await prepared.launch(() => {});
  f.filters.stderr = TEAM_DEBUG.replace('Policy limits: Cache still valid (304 Not Modified)', '');
  await assert.rejects(prepared.recheck(), { code: 'NATIVE_POLICY', reason: 'POLICY_UNATTESTED' });
  f.filters.stderr = TEAM_DEBUG;
  await f.json(file, { permissions: { deny: ['Read'] } });
  await assert.rejects(prepared.recheck(), { code: 'NATIVE_DRIFT', reason: 'SETTINGS_CHANGED' });
});

test('WSL permits disarmed administrator sources and refuses inherited or unreadable Windows policy', async t => {
  const f = await fixture(t);
  f.deps.isWsl = () => true;
  let registry = null;
  f.deps.readWslRegistry = async () => registry;
  const windowsSettings = path.join(f.wslWindowsRoot, 'managed-settings.json');
  await f.json(windowsSettings, { wslInheritsWindowsSettings: false, WindowsOnlySetting: 'ignored in WSL' });
  await f.runtime().preflight({ cwd: f.project });

  const dropins = path.join(f.wslWindowsRoot, 'managed-settings.d');
  await fs.mkdir(dropins);
  await f.json(path.join(dropins, 'rule.json'), { wslInheritsWindowsSettings: true });
  f.calls.length = 0;
  await assert.rejects(f.runtime().preflight({ cwd: f.project }), { code: 'NATIVE_POLICY', reason: 'WSL_POLICY_INHERITED' });
  assert.deepEqual(f.calls, []);
  await fs.unlink(path.join(dropins, 'rule.json'));

  registry = '{"wslInheritsWindowsSettings":"true"}';
  await assert.rejects(f.runtime().preflight({ cwd: f.project }), { code: 'NATIVE_POLICY', reason: 'WSL_POLICY_INHERITED' });
  registry = '{"wslInheritsWindowsSettings":null}';
  await f.runtime().preflight({ cwd: f.project });
  registry = '{"wslInheritsWindowsSettings":"unknown"}';
  await assert.rejects(f.runtime().preflight({ cwd: f.project }), { code: 'NATIVE_POLICY', reason: 'WSL_POLICY_UNVERIFIED' });
  f.deps.readWslRegistry = async () => { throw new Error('private diagnostic detail'); };
  await assert.rejects(f.runtime().preflight({ cwd: f.project }), error => error.code === 'NATIVE_POLICY'
    && error.reason === 'WSL_POLICY_UNVERIFIED' && !error.message.includes('private diagnostic detail'));
});

test('WSL kernel build metadata triggers policy checks even when its release and environment are neutral', async t => {
  const f = await fixture(t);
  const versionFile = path.join(f.project, 'kernel-version');
  const { isWsl } = internals().private.production;
  f.deps.isWsl = env => isWsl(env, { release: '6.18.0', versionFile });
  f.deps.readWslRegistry = async () => '{"wslInheritsWindowsSettings":true}';
  await fs.writeFile(versionFile, 'Linux version 6.18.0 (builder@Microsoft) #1 SMP\n');
  await assert.rejects(f.runtime().preflight({ cwd: f.project }), { code: 'NATIVE_POLICY', reason: 'WSL_POLICY_INHERITED' });
  assert.deepEqual(f.calls, []);

  await fs.writeFile(versionFile, 'Linux version 6.18.0 (builder@linux) #1 SMP\n');
  await f.runtime().preflight({ cwd: f.project });
  f.calls.length = 0;
  for (const value of ['', `Linux version ${'x'.repeat(4097)}`]) {
    await fs.writeFile(versionFile, value);
    await assert.rejects(f.runtime().preflight({ cwd: f.project }), { code: 'NATIVE_POLICY', reason: 'WSL_DETECTION_UNVERIFIED' });
  }
  await fs.unlink(versionFile);
  await assert.rejects(f.runtime().preflight({ cwd: f.project }), { code: 'NATIVE_POLICY', reason: 'WSL_DETECTION_UNVERIFIED' });
  assert.deepEqual(f.calls, []);
});

test('cancelling a Linux diagnostic stops the spawned process and reports CANCELLED', { timeout: 10000 }, async t => {
  const f = await fixture(t);
  const controller = new AbortController();
  t.after(() => controller.abort());
  const pidFile = path.join(f.project, 'diagnostic.pid');
  const script = 'require("node:fs").writeFileSync(process.argv[1], String(process.pid)); setInterval(() => {}, 1000);';
  const { execute } = internals().private.production;
  const command = execute(process.execPath, ['-e', script, pidFile], { cwd: f.project,
    env: { HOME: f.home }, signal: controller.signal });
  const outcome = assert.rejects(command, { code: 'CANCELLED' });
  let pid;
  for (let i = 0; i < 100 && pid === undefined; i++) {
    try { pid = Number(await fs.readFile(pidFile, 'utf8')); }
    catch (error) { if (error.code !== 'ENOENT') throw error; await delay(20); }
  }
  controller.abort(new Error('private client cancellation'));
  await outcome;
  assert.ok(Number.isSafeInteger(pid) && pid > 0);
  assert.throws(() => process.kill(pid, 0), { code: 'ESRCH' });
});
