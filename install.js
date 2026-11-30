'use strict';

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { parseArgs } = require('node:util');
const { reportInstallation } = require('./bridge/install-config');
const { findOnPath, resolveLinuxExecutable } = require('./bridge/lib/linux-executable');
const { LINUX_RELEASE, parseVersionOutput } = require('./bridge/lib/native-version');
const { assertLinuxSupervisor, spawnSupervised } = require('./bridge/lib/process-supervisor');

const help = `Usage: node install.js [options]

Install the bridge for the current Linux x64 or WSL2 user.
Requires native Claude Code ${LINUX_RELEASE} and /usr/bin/python3.
  --target codex|claude|both   MCP host to configure (default: codex)
  --codex-root PATH          Bridge install and Codex home (default: $CODEX_HOME or ~/.codex)
  --skill-root PATH          Codex skill directory (default: ~/.agents/skills)
  --claude-skill-root PATH   Claude skill directory (default: $CLAUDE_CONFIG_DIR/skills or ~/.claude/skills)
  --native-config-root PATH  Existing absolute Claude profile directory for child sessions
  --model MODEL              Bridge model alias (default: opus)
  --timeout-seconds N        Bridge timeout (10–86400, default: 900)
  --permission-mode MODE     Accepted for compatibility (default: bypassPermissions)
  --allowed-tool RULE        Accepted for compatibility, repeatable
  --skip-register            Install files and skills without changing MCP registration
  --help                     Show this help
`;

const flags = Object.fromEntries([
  'target', 'codex-root', 'skill-root', 'claude-skill-root', 'native-config-root',
  'model', 'timeout-seconds', 'permission-mode',
].map(name => [name, { type: 'string' }]));
flags['allowed-tool'] = { type: 'string', multiple: true };
flags['skip-register'] = { type: 'boolean' };
flags.help = { type: 'boolean' };

function options(args) {
  let values;
  try { ({ values } = parseArgs({ args, options: flags })); }
  catch { throw new Error('INSTALL_INVALID_OPTIONS (see --help)'); }
  return values;
}

function readClaudeVersion(executable, cwd, env) {
  const run = spawnSupervised(executable, ['--version'], { cwd, env, stdio: ['ignore', 'pipe', 'pipe'] });
  const { child } = run;
  const stdout = [];
  let bytes = 0;
  let stopped = false;
  const stop = () => {
    if (stopped) return;
    stopped = true;
    run.stop();
  };
  const timer = setTimeout(stop, 5000);
  const collect = chunk => {
    bytes += chunk.length;
    if (bytes > 65536) stop();
  };
  child.stdout.on('data', chunk => {
    collect(chunk);
    if (!stopped) stdout.push(chunk);
  });
  child.stderr.on('data', collect);
  child.on('error', stop);
  return run.onClose(code => {
    clearTimeout(timer);
    return stopped || run.spawnFailed || code !== 0 ? null : Buffer.concat(stdout).toString('utf8');
  });
}

async function checkClaudeVersion(executable) {
  // Query executable metadata in a disposable profile. Do not pass through the
  // user's working directory, environment, login, hooks, MCP or npm settings.
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'claude-bridge-version-'));
  try {
    const proxy = 'http://127.0.0.1:1';
    const version = await readClaudeVersion(executable, home, {
      HOME: home, TMPDIR: home, PATH: '/usr/bin:/bin',
      XDG_CONFIG_HOME: path.join(home, 'config'), XDG_CACHE_HOME: path.join(home, 'cache'),
      XDG_DATA_HOME: path.join(home, 'data'), XDG_STATE_HOME: path.join(home, 'state'),
      HTTP_PROXY: proxy, HTTPS_PROXY: proxy, ALL_PROXY: proxy,
      CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC: '1', DISABLE_AUTOUPDATER: '1',
    });
    if (parseVersionOutput(version) !== LINUX_RELEASE) {
      throw new Error(`INSTALL_CLAUDE_VERSION (requires native Claude Code ${LINUX_RELEASE} on Linux)`);
    }
  } finally { fs.rmSync(home, { recursive: true, force: true }); }
}

function linuxOptions(values) {
  if (process.platform !== 'linux' || process.arch !== 'x64') {
    throw new Error('INSTALL_PLATFORM (use Linux x64 or the Windows install.ps1)');
  }
  if (Number(process.versions.node.split('.')[0]) < 20) throw new Error('INSTALL_NODE (requires Node.js 20+)');
  const target = (values.target ?? 'codex').toLowerCase();
  const skipRegister = values['skip-register'] ?? false;
  if (!['claude', 'codex', 'both'].includes(target)) throw new Error('INSTALL_INVALID_OPTIONS (see --help)');
  const searchPath = process.env.PATH;
  const home = os.homedir();
  if (!path.isAbsolute(home)) throw new Error('INSTALL_HOME (requires an absolute Linux user home)');
  const npmCommand = findOnPath('npm', searchPath);
  if (!npmCommand) throw new Error('INSTALL_NPM_COMMAND (npm executable missing from PATH)');
  let claudeExe;
  try { claudeExe = resolveLinuxExecutable('claude', { home, path: searchPath }); }
  catch { throw new Error('INSTALL_CLAUDE_COMMAND (native Linux x64 Claude Code executable required)'); }
  let codexCommand = null;
  if (!skipRegister && target !== 'claude') {
    codexCommand = findOnPath('codex', searchPath);
    if (!codexCommand) throw new Error('INSTALL_CODEX_COMMAND (codex executable missing from PATH)');
  }
  try { assertLinuxSupervisor(); }
  catch { throw new Error('INSTALL_LINUX_SUPERVISOR (requires /usr/bin/python3 and Linux procfs child listing)'); }

  return {
    target, skipRegister,
    codexRoot: values['codex-root'] ?? (process.env.CODEX_HOME || path.join(home, '.codex')),
    skillRoot: values['skill-root'] ?? path.join(home, '.agents', 'skills'),
    claudeSkillRoot: values['claude-skill-root'],
    ...(values['native-config-root'] === undefined ? {} : { nativeConfigRoot: values['native-config-root'] }),
    permissionMode: values['permission-mode'] ?? 'bypassPermissions',
    allowedTools: values['allowed-tool'] ?? [],
    model: values.model ?? 'opus',
    timeoutSeconds: Number(values['timeout-seconds'] ?? '900'),
    cwd: process.cwd(), sourceRoot: __dirname, nodeExe: process.execPath, npmCommand, claudeExe, codexCommand,
  };
}

async function main(args = process.argv.slice(2)) {
  let installOptions;
  try {
    const values = options(args);
    if (values.help) { process.stdout.write(help); return 0; }
    installOptions = linuxOptions(values);
    await checkClaudeVersion(installOptions.claudeExe);
  } catch (error) { return reportInstallation(() => { throw error; }); }
  return reportInstallation(() => installOptions);
}

if (require.main === module) main().then(code => { process.exitCode = code; });
