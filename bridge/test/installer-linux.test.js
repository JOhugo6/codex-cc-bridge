'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const test = require('node:test');
const { findOnPath, resolveLinuxExecutable } = require('../lib/linux-executable');
const { LINUX_RELEASE } = require('../lib/native-version');

const repo = path.resolve(__dirname, '..', '..');
const fixtures = path.join(__dirname, 'installer-fixtures');
const linuxOnly = { skip: process.platform !== 'linux' };

function write(file, value, mode = 0o600) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, value, { mode });
}

const read = file => fs.readFileSync(file, 'utf8');
const json = file => JSON.parse(read(file));

function run(command, args, cwd, env) {
  const result = spawnSync(command, args, { cwd, env, encoding: 'utf8', timeout: 30000 });
  assert.ifError(result.error);
  return { status: result.status, output: result.stdout + result.stderr };
}

function fixture(t, { codex = true } = {}) {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'bridge-installer-linux-'));
  t.after(() => fs.rmSync(base, { recursive: true, force: true }));
  const home = path.join(base, 'User Home é 日本');
  const bin = path.join(base, 'Programs with Spaces');
  const cwd = path.join(base, 'Working Directory');
  const source = path.join(base, 'Checkout');
  const codexRoot = path.join(base, 'Codex Config');
  const nativeRoot = path.join(base, 'Native Profile 日本');
  const unrelatedHome = path.join(base, 'Unused Windows Profile');
  for (const directory of [home, bin, cwd, source, codexRoot, nativeRoot, unrelatedHome]) fs.mkdirSync(directory);

  const npm = findOnPath('npm', process.env.PATH);
  assert.ok(npm, 'npm is required for the Linux installer suite');
  fs.symlinkSync(process.execPath, path.join(bin, 'node'));
  fs.symlinkSync(npm, path.join(bin, 'npm'));
  fs.symlinkSync(process.execPath, path.join(bin, 'claude'));
  const env = { PATH: bin, HOME: home, USERPROFILE: unrelatedHome, CODEX_HOME: codexRoot,
    TMPDIR: base, INSTALLER_FIXTURE_CLAUDE_VERSION: LINUX_RELEASE,
    NPM_CONFIG_CACHE: path.join(base, 'npm-cache'), NPM_CONFIG_OFFLINE: 'true',
    NPM_CONFIG_USERCONFIG: path.join(base, 'isolated-npmrc'), NPM_CONFIG_GLOBALCONFIG: path.join(base, 'isolated-global-npmrc'),
    NO_COLOR: '1', ANTHROPIC_AUTH_TOKEN: 'SYNTHETIC_SECRET_DO_NOT_LOG' };

  // Node is a real Linux ELF. Its `mcp` argv entry runs this disposable script,
  // which implements the same registration protocol as the Windows fixture.
  const cli = JSON.stringify(path.join(fixtures, 'external-cli.js'));
  write(path.join(cwd, 'mcp'), `process.env.USERPROFILE = process.env.HOME;\nprocess.argv.splice(2, 0, 'claude', 'mcp');\nrequire(${cli});\n`);
  if (codex) write(path.join(bin, 'codex'), `#!/usr/bin/env node\nprocess.argv.splice(2, 0, 'codex');\nrequire(${cli});\n`, 0o700);

  for (const relative of ['install.js', 'LICENSE', 'NOTICE', 'skills', 'bridge/install-config.js', 'bridge/configure-timeout.js', 'bridge/lib']) {
    fs.cpSync(path.join(repo, relative), path.join(source, relative), { recursive: true });
  }
  const app = path.join(source, 'bridge');
  fs.copyFileSync(path.join(fixtures, 'doctor.js'), path.join(app, 'doctor.js'));
  write(path.join(app, 'index.js'), '// Offline installer fixture.\n');
  const dependency = path.join(base, 'Dependency Source');
  write(path.join(dependency, 'package.json'), JSON.stringify({ name: 'fixture-with-bin', version: '1.0.0', bin: { 'test-bin': 'cli.js' } }));
  write(path.join(dependency, 'cli.js'), '#!/usr/bin/env node\n', 0o700);
  // An actual package with a bin entry exercises npm's default symlink behavior,
  // while a local tarball makes both lock creation and installation offline.
  let result = run(path.join(bin, 'npm'), ['pack', '--ignore-scripts', '--pack-destination', app], dependency, env);
  assert.equal(result.status, 0, result.output);
  write(path.join(app, 'package.json'), JSON.stringify({ name: 'codex-cc-bridge', version: '1.0.0', private: true,
    dependencies: { 'fixture-with-bin': 'file:fixture-with-bin-1.0.0.tgz' } }));
  result = run(path.join(bin, 'npm'), ['install', '--package-lock-only', '--ignore-scripts', '--no-audit', '--no-fund'], app, env);
  assert.equal(result.status, 0, result.output);

  const claudeConfig = path.join(home, '.claude.json');
  const codexConfig = path.join(codexRoot, 'config.toml');
  const destination = path.join(codexRoot, 'bridges', 'claude-bridge');
  const state = path.join(codexRoot, 'state', 'claude-bridge', 'preserve.json');
  const control = path.join(base, 'fixture-control.json');
  const log = path.join(base, 'calls.json');
  write(claudeConfig, '{"mcpServers":{"other":{"command":"keep"}}}');
  write(codexConfig, '[mcp_servers.other]\ncommand = "keep"\n');
  write(state, '{"existing_state":true}');
  write(log, '[]');
  write(control, JSON.stringify({ claudeConfig, codexConfig, log }));
  env.INSTALLER_FIXTURE_CONTROL = control;

  function install(...args) {
    const result = run(process.execPath, ['--require', path.join(__dirname, 'installer-linux-version-fixture.js'),
      path.join(source, 'install.js'), ...args], cwd, env);
    assert.doesNotMatch(result.output, /SYNTHETIC_SECRET_DO_NOT_LOG/);
    assert.ok(fs.readdirSync(base).every(name => !name.startsWith('claude-bridge-version-')));
    return result;
  }

  return { home, bin, source, cwd, env, nativeRoot, unrelatedHome, destination, state, claudeConfig, codexConfig, control, log, install };
}

test('Linux installs locked dependencies, registers both hosts and preserves state across reinstall', linuxOnly, t => {
  const pc = fixture(t);
  const options = ['--target', 'both', '--native-config-root', pc.nativeRoot, '--timeout-seconds', '45',
    '--allowed-tool', 'Bash(npm test)', '--allowed-tool', 'Read'];

  for (let attempt = 0; attempt < 2; attempt++) {
    const result = pc.install(...options);
    assert.equal(result.status, 0, result.output);
    assert.match(result.output, /Installed bridge:/);
    const entry = json(pc.claudeConfig).mcpServers.claude_bridge;
    assert.deepEqual(entry.args, [path.join(pc.destination, 'index.js')]);
    assert.equal(entry.env.CLAUDE_BRIDGE_COMMAND, fs.realpathSync(process.execPath));
    assert.equal(entry.env.CLAUDE_BRIDGE_CONFIG_DIR, pc.nativeRoot);
    assert.equal(entry.env.CLAUDE_BRIDGE_ALLOWED_TOOLS, '["Bash(npm test)","Read"]');
    assert.equal(entry.env.CLAUDE_BRIDGE_TIMEOUT_MS, '45000');
    assert.equal(json(pc.claudeConfig).mcpServers.other.command, 'keep');
    assert.match(read(pc.codexConfig), /\[mcp_servers\.other\]\ncommand = "keep"/);
    assert.match(read(pc.codexConfig), /\[mcp_servers\.claude_bridge\]\nstartup_timeout_sec = 30\ntool_timeout_sec = 105/);
    assert.equal(read(pc.state), '{"existing_state":true}');
  }

  const dependency = path.join(pc.destination, 'node_modules', 'fixture-with-bin');
  assert.equal(json(path.join(dependency, 'package.json')).name, 'fixture-with-bin');
  assert.equal(fs.existsSync(path.join(pc.destination, 'node_modules', '.bin')), false);
  assert.equal(fs.readdirSync(pc.unrelatedHome).length, 0);
  for (const skill of ['.agents', '.claude']) {
    assert.equal(read(path.join(pc.home, skill, 'skills', 'claude-peer', 'SKILL.md')), read(path.join(repo, 'skills', 'claude-peer', 'SKILL.md')));
  }
  assert.equal(json(pc.log).filter(call => call.actor === 'doctor').length, 2);
});

test('Linux rolls back its files and registrations while preserving concurrent unrelated changes', linuxOnly, t => {
  const pc = fixture(t);
  write(pc.control, JSON.stringify({ ...json(pc.control), fail: 'codex-add', failAfterWrite: true, mutateOn: 'codex-add' }));
  const result = pc.install('--target', 'both');
  assert.notEqual(result.status, 0);
  assert.match(result.output, /INSTALL_CODEX_ADD \(owned changes rolled back\)/);
  assert.equal(json(pc.claudeConfig).mcpServers.claude_bridge, undefined);
  assert.equal(json(pc.claudeConfig).concurrent.marker, 'unrelated-late-change');
  assert.doesNotMatch(read(pc.codexConfig), /\[mcp_servers\.claude_bridge\]/);
  assert.match(read(pc.codexConfig), /\[late_change\]\nvalue = "unrelated-late-change"/);
  assert.equal(fs.existsSync(path.join(pc.destination, 'index.js')), false);
  assert.equal(fs.existsSync(path.join(pc.home, '.agents', 'skills', 'claude-peer', 'SKILL.md')), false);
  assert.equal(read(pc.state), '{"existing_state":true}');
});

test('Linux Claude-only and skip-register targets do not require Codex; source symlinks fail closed', linuxOnly, t => {
  const pc = fixture(t, { codex: false });
  const linked = path.join(pc.source, 'bridge', 'outside-link');
  fs.symlinkSync(pc.claudeConfig, linked);
  const denied = pc.install('--target', 'claude');
  assert.notEqual(denied.status, 0);
  assert.match(denied.output, /INSTALL_SOURCE_LINK/);
  assert.equal(fs.existsSync(pc.destination), false);
  fs.unlinkSync(linked);

  const unregistered = pc.install('--skip-register');
  assert.equal(unregistered.status, 0, unregistered.output);
  assert.equal(json(pc.claudeConfig).mcpServers.claude_bridge, undefined);
  assert.doesNotMatch(read(pc.codexConfig), /\[mcp_servers\.claude_bridge\]/);

  const claudeOnly = pc.install('--target', 'claude');
  assert.equal(claudeOnly.status, 0, claudeOnly.output);
  assert.ok(json(pc.claudeConfig).mcpServers.claude_bridge);
  assert.doesNotMatch(read(pc.codexConfig), /\[mcp_servers\.claude_bridge\]/);
});

test('Linux rejects symlinked managed directories even if they resolve inside the install root', linuxOnly, async t => {
  for (const placement of ['outside', 'inside', 'bridges', 'skill']) {
    await t.test(placement, scenario => {
      const pc = fixture(scenario);
      const target = placement === 'inside' ? path.join(pc.destination, 'unmanaged') : path.join(pc.home, 'unmanaged');
      const link = placement === 'bridges' ? path.dirname(pc.destination)
        : placement === 'skill' ? path.join(pc.home, '.agents', 'skills', 'claude-peer') : path.join(pc.destination, 'lib');
      const sentinel = path.join(target, 'unrelated.txt');
      write(sentinel, 'keep this file');
      fs.mkdirSync(path.dirname(link), { recursive: true });
      fs.symlinkSync(target, link);

      const result = pc.install('--skip-register');
      assert.notEqual(result.status, 0);
      assert.match(result.output, /INSTALL_TARGET_LINK/);
      assert.equal(fs.readlinkSync(link), target);
      assert.deepEqual(fs.readdirSync(target), ['unrelated.txt']);
      assert.equal(read(sentinel), 'keep this file');
      assert.equal(fs.existsSync(path.join(pc.destination, 'index.js')), false);
    });
  }
});

test('Linux accepts an intentionally selected install or skill root alias', linuxOnly, t => {
  const pc = fixture(t);
  const codexAlias = path.join(pc.home, 'Selected Codex Alias');
  fs.symlinkSync(path.dirname(path.dirname(pc.destination)), codexAlias);
  const selected = path.join(pc.home, 'Shared Skills');
  const alias = path.join(pc.home, 'Selected Skill Alias');
  fs.mkdirSync(selected);
  fs.symlinkSync(selected, alias);

  const result = pc.install('--target', 'both', '--skip-register', '--codex-root', codexAlias,
    '--skill-root', alias, '--claude-skill-root', selected);
  assert.equal(result.status, 0, result.output);
  assert.equal((result.output.match(/Installed skill:/g) || []).length, 1);
  assert.ok(fs.statSync(path.join(pc.destination, 'index.js')).isFile());
  assert.ok(fs.statSync(path.join(selected, 'claude-peer', 'SKILL.md')).isFile());
});

test('Linux rollback refuses an ancestor replaced by a symlink during registration', linuxOnly, t => {
  const pc = fixture(t);
  const library = path.join(pc.destination, 'lib');
  const moved = path.join(pc.destination, 'concurrently-moved-library');
  const outside = path.join(pc.home, 'Unrelated Library');
  const installedName = 'linux-executable.js';
  const untouched = read(path.join(pc.source, 'bridge', 'lib', installedName));
  write(path.join(outside, installedName), untouched);
  const codex = path.join(pc.bin, 'codex');
  const original = read(codex);
  const [shebang, body] = original.split(/\n(.*)/s);
  fs.writeFileSync(codex, `${shebang}\nif (process.argv[3] === 'add') {
    const fs = require('node:fs');
    fs.renameSync(${JSON.stringify(library)}, ${JSON.stringify(moved)});
    fs.symlinkSync(${JSON.stringify(outside)}, ${JSON.stringify(library)});
    process.exit(42);
  }\n${body}`);

  const result = pc.install('--target', 'codex');
  assert.notEqual(result.status, 0);
  assert.match(result.output, /INSTALL_CODEX_ADD \(automatic rollback incomplete/);
  assert.equal(fs.readlinkSync(library), outside);
  assert.equal(read(path.join(outside, installedName)), untouched);
  assert.equal(read(path.join(moved, installedName)), untouched);
  assert.equal(fs.existsSync(path.join(pc.destination, 'index.js')), false);
  assert.doesNotMatch(read(pc.codexConfig), /\[mcp_servers\.claude_bridge\]/);
  const backup = result.output.match(/Recovery backup: (.*)/)?.[1];
  assert.ok(backup);
  assert.ok(json(path.join(backup, 'recovery.json')).pending.includes('managed file'));
});

test('Linux does not remove obsolete manifest files through a symlink', linuxOnly, t => {
  const pc = fixture(t);
  const obsolete = path.join(pc.source, 'bridge', 'obsolete', 'old.txt');
  write(obsolete, 'matching original contents');
  const first = pc.install('--skip-register');
  assert.equal(first.status, 0, first.output);
  fs.unlinkSync(obsolete);

  const original = path.join(pc.destination, 'obsolete');
  const moved = path.join(pc.home, 'moved original');
  fs.renameSync(original, moved);
  fs.symlinkSync(moved, original);
  const result = pc.install('--skip-register');
  assert.notEqual(result.status, 0);
  assert.match(result.output, /INSTALL_TARGET_LINK/);
  assert.equal(fs.readlinkSync(original), moved);
  assert.equal(read(path.join(moved, 'old.txt')), 'matching original contents');
});

test('Linux executable discovery resolves native symlinks and rejects executable shell shims', linuxOnly, t => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'bridge-linux-executable-'));
  t.after(() => fs.rmSync(home, { recursive: true, force: true }));
  const fallback = path.join(home, '.local', 'bin', 'claude');
  fs.mkdirSync(path.dirname(fallback), { recursive: true });
  fs.symlinkSync(process.execPath, fallback);
  assert.equal(resolveLinuxExecutable('claude', { home, path: '' }), fs.realpathSync(process.execPath));

  const shim = path.join(home, 'shim', 'claude');
  write(shim, '#!/bin/sh\nexit 0\n', 0o700);
  assert.throws(() => resolveLinuxExecutable('claude', { home, path: path.dirname(shim) }), /Linux x64 ELF/);
});

test('Linux rejects an unsupported Claude release before making any installation changes', linuxOnly, t => {
  const pc = fixture(t);
  pc.env.INSTALLER_FIXTURE_CLAUDE_VERSION = '99.0.0';
  const result = pc.install('--target', 'both');
  assert.notEqual(result.status, 0);
  assert.match(result.output, /INSTALL_CLAUDE_VERSION/);
  assert.equal(fs.existsSync(pc.destination), false);
  assert.equal(fs.existsSync(path.join(pc.home, '.agents')), false);
  assert.equal(json(pc.claudeConfig).mcpServers.claude_bridge, undefined);
  assert.doesNotMatch(read(pc.codexConfig), /\[mcp_servers\.claude_bridge\]/);
  assert.deepEqual(json(pc.log), []);
});

test('Linux installer version timeout reaps detached descendants before returning', linuxOnly, t => {
  const pc = fixture(t);
  const pidFile = path.join(pc.cwd, 'version-probe-pids.json');
  pc.env.INSTALLER_FIXTURE_VERSION_PIDS = pidFile;
  const result = pc.install('--skip-register');
  const pids = json(pidFile);
  assert.equal(pids.length, 5);
  try {
    assert.notEqual(result.status, 0);
    assert.match(result.output, /INSTALL_CLAUDE_VERSION/);
    assert.equal(fs.existsSync(pc.destination), false);
    assert.deepEqual(json(pc.log), []);
    for (const pid of pids) assert.throws(() => process.kill(pid, 0), { code: 'ESRCH' });
  } finally {
    // Retain no runaway fixture even if an earlier assertion fails.
    for (const pid of pids) {
      try {
        const command = read(`/proc/${pid}/cmdline`);
        if (/linux-process-supervisor-fixture\.js|setInterval\(\(\) => \{\}, 1000\)/.test(command)) process.kill(pid, 'SIGKILL');
      } catch (error) { if (!['ENOENT', 'ESRCH'].includes(error.code)) throw error; }
    }
  }
});
