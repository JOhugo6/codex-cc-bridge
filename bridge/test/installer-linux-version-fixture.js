'use strict';

// The installer fixture uses a real Node ELF as its Claude CLI double. Route
// the version query to a synthetic script through the real Linux supervisor.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const supervisor = require(path.join(path.dirname(process.argv[1]), 'bridge', 'lib', 'process-supervisor.js'));
const { spawnSupervised } = supervisor;

supervisor.spawnSupervised = (command, args, settings) => {
  if (command !== fs.realpathSync(process.execPath) || args.length !== 1 || args[0] !== '--version') {
    return spawnSupervised(command, args, settings);
  }

  assert.ok(fs.statSync(settings.cwd).isDirectory());
  assert.notEqual(settings.cwd, process.cwd());
  assert.notEqual(settings.env.HOME, process.env.HOME);
  assert.equal(settings.env.HOME, settings.cwd);
  for (const name of ['ANTHROPIC_AUTH_TOKEN', 'CLAUDE_CONFIG_DIR', 'CODEX_HOME', 'NPM_CONFIG_CACHE']) {
    assert.equal(Object.hasOwn(settings.env, name), false);
  }
  assert.equal(settings.env.XDG_CONFIG_HOME, path.join(settings.cwd, 'config'));
  const pidFile = process.env.INSTALLER_FIXTURE_VERSION_PIDS;
  if (pidFile) {
    return spawnSupervised(command, [path.join(__dirname, 'linux-process-supervisor-fixture.js'), 'hold', pidFile], settings);
  }
  const version = process.env.INSTALLER_FIXTURE_CLAUDE_VERSION;
  return spawnSupervised(command, ['-e', `process.stdout.write(${JSON.stringify(`${version} (Claude Code)\n`)})`], settings);
};
