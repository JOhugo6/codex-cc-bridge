'use strict';
const path = require('node:path');
const os = require('node:os');
const { LINUX_RELEASE } = require('./native-version');

function fail(code, message) {
  return Object.assign(new Error(message), { code });
}

// Never echo subprocess output, parser excerpts, auth diagnostics, or arbitrary
// exception messages into MCP responses or persisted errors. Codes are allowlisted too.
function safeError(err) {
  const messages = {
    INVALID_INPUT: 'Invalid conversation, request, message, or model input.',
    INVALID_CONFIG: 'Invalid bridge configuration.',
    INVALID_WORKING_DIR: 'Supply an existing absolute working_dir on the first turn.',
    WORKING_DIR_MISMATCH: 'A conversation cannot switch working_dir. Choose a new conversation_id.',
    MODEL_MISMATCH: 'The model is fixed for this conversation. Choose a new conversation_id.',
    REQUEST_ID_CONFLICT: 'request_id was already used with a different message.',
    CONVERSATION_BUSY: 'Conversation is locked. After a crash inspect its lock and session before manual recovery.',
    CORRUPT_STATE: 'Invalid or unsupported persisted state. State was preserved.',
    LEGACY_SESSION: 'Legacy v1 sessions have no verified provider identity. Only status and completed-request replay are available. Use a new conversation_id for new work; the old session is preserved.',
    TURN_UNCERTAIN: 'A previous turn is pending or uncertain. Inspect claude_status and the session before recovery. No new task was submitted.',
    CANCELLED: 'Claude call cancelled. Inspect session status before retrying.',
    CLAUDE_TIMEOUT: 'Claude exceeded its timeout. Inspect session status before retrying.',
    OUTPUT_TOO_LARGE: 'Claude output exceeded 16 MiB.',
    CLAUDE_SPAWN_FAILED: 'Could not start the supervised native executable.',
    CLAUDE_EXIT: 'Claude exited without a successful result. Inspect the native session locally.',
    CLAUDE_AUTH_FAILED: 'Native Claude authentication failed. Inspect the failed session and native login before further work.',
    CLAUDE_RESULT_ERROR: 'Native Claude returned an unsuccessful result. No fallback was attempted.',
    INVALID_RESULT: 'Claude did not return one valid successful result.',
    SESSION_ID_DRIFT: 'Claude returned a different session identity. The original session was preserved.',
    MODEL_DRIFT: 'Structured native usage reports a model other than the pinned model. No fallback is allowed.',
    NATIVE_INPUT: 'Invalid native runtime input.',
    NATIVE_PROFILE_BUSY: 'Native profile is busy with another bridge request. Wait for that request to finish before retrying. No task submitted.',
    NATIVE_PROFILE_LOCK: 'Native profile lock is unavailable or invalid. Inspect persisted conversation status, active bridge processes and the profile lock before manual recovery.',
    NATIVE_MODEL: 'Unsupported model. Select a model from the verified native runtime catalog.',
    NATIVE_SOURCE: 'Native settings source is malformed, unreadable, or unsupported.',
    NATIVE_CONFLICT: 'Native routing, authentication, or dynamic policy conflicts with this runtime.',
    NATIVE_ROOT: 'Native profile root is unsupported. Preserve the standard root or explicitly select an existing native profile.',
    NATIVE_PLATFORM: 'This native runtime contract supports Windows and Linux.',
    NATIVE_COMPATIBILITY: 'Native executable requires Claude Code newer than 2.1.263 and the supported runtime flags.',
    NATIVE_AUTH: 'A saved first-party Pro, Max, or Team Claude login is required.',
    NATIVE_POLICY: 'Native account policy could not be verified or is incompatible with this runtime.',
    NATIVE_DIAGNOSTIC: 'Native metadata command failed or exceeded its bounds.',
    NATIVE_DRIFT: 'Native sources or profile identity changed before submission. Inspect status before retrying.',
  };
  const code = err && Object.hasOwn(messages, err.code) ? err.code : 'BRIDGE_ERROR';
  const reasons = {
    NATIVE_CONFLICT: {
      SETTINGS_UNSUPPORTED_FIELD: 'Native settings contain an unsupported field. Review the indicated settings category against the bridge contract; preserve unknown policy until its semantics are established. No task submitted.',
      SETTINGS_PROHIBITED_ENV: 'Native settings contain a prohibited environment entry. Review environment entries in the indicated settings category; do not bypass routing, authentication or permission checks. No task submitted.',
      SETTINGS_AUTH_HELPER: 'Native settings configure an authentication helper that this saved-login runtime cannot use. Review the intended authentication configuration. No task submitted.',
      SETTINGS_MODEL_ROUTING: 'Native settings configure unsupported model routing or fallback behavior. Review model routing in the indicated settings category. No task submitted.',
      SETTINGS_HOOK_POLICY: 'Native settings contain an unsupported hook policy value. Review hook policy in the indicated settings category. No task submitted.',
      POLICY_CACHE_SCHEMA: 'Native personal policy cache has an unsupported schema or policy state. Preserve the cache and verify compatibility with the bridge; do not clear or relax policy. No task submitted.',
      POLICY_CACHE_RESTRICTION: 'Native personal policy cache has an unsupported restriction or restriction value. Preserve the cache until the restriction semantics and bridge compatibility are established. No task submitted.',
      REMOTE_SETTINGS_CACHE_SCHEMA: 'Native personal remote-settings cache has an unsupported schema. Preserve the cache and verify compatibility with the bridge. No task submitted.',
      PARENT_ENV_CONFLICT: 'The inherited environment contains an unsupported native runtime control. Review the bridge host environment without bypassing policy or authentication checks. No task submitted.',
      AUTH_PROFILE_CONFLICT: 'The inherited environment selects an unsupported authentication profile or federation mode. Verify the intended saved-login configuration. No task submitted.',
      UNSUPPORTED_AUTH_STORE: 'An unsupported native authentication store is present. Preserve it and verify the intended saved-login profile. No task submitted.',
      LEGACY_CONFIG_PRESENT: 'An unsupported legacy native configuration is present. Preserve it and review profile compatibility. No task submitted.',
      DESCRIPTOR_AUTH_PRESENT: 'An unsupported native descriptor authentication fallback is present. Preserve it and verify the intended saved-login configuration. No task submitted.',
    },
    NATIVE_POLICY: {
      POLICY_STATUS: 'Native policy diagnostics reported an unsupported or conflicting account policy status. No task submitted.',
      POLICY_FAILED: 'Native policy refresh reported a failure or changed policy; a stable cached snapshot was not attested. No task submitted.',
      POLICY_UNATTESTED: 'Native policy refresh did not provide exactly one 304 freshness and cache-adoption confirmation for both Team caches. No task submitted.',
      POLICY_CACHE_MISSING: 'A required Team policy cache is missing. No task submitted.',
      WSL_DETECTION_UNVERIFIED: 'The Linux kernel metadata could not establish whether Windows policy applies. Check access to /proc/version. No task submitted.',
      WSL_POLICY_UNVERIFIED: 'The Windows administrator policy for this WSL distribution could not be verified. Inspect the inherited policy without changing it. No task submitted.',
      WSL_POLICY_INHERITED: 'This WSL distribution inherits Windows administrator policy. The bridge cannot verify that policy for a Linux launch. No task submitted.',
    },
    NATIVE_COMPATIBILITY: {
      LINUX_EXECUTABLE: 'A native Linux x64 Claude Code executable is required. Configure its absolute path or put claude on PATH.',
      LINUX_VERSION_UNVERIFIED: `The verified Linux native runtime requires Claude Code ${LINUX_RELEASE}.`,
    },
    NATIVE_DRIFT: {
      SAVED_ACCOUNT_CHANGED: 'The saved conversation account fingerprint differs from the current native login metadata. Verify the intended account and organization. Restore the original login to continue, or use a new conversation_id only for an intended identity change. No task submitted.',
      SAVED_RUNTIME_CHANGED: 'The saved conversation runtime or profile differs from the current configuration. Restore the original runtime/profile, or use a new conversation_id only for an intended change. No task submitted.',
      ACCOUNT_CHANGED: 'Native account metadata changed during validation. Verify the native login and organization before retrying. No task submitted.',
      GLOBAL_METADATA_CHANGED: 'Protected native global configuration changed during validation. Inspect account, permissions and other configuration changes before retrying. No task submitted.',
      CREDENTIAL_METADATA_CHANGED: 'Native credential file metadata changed during validation. Verify the native login before retrying. No task submitted.',
      EXECUTABLE_CHANGED: 'Native executable changed during validation. Verify the installed version and run preflight again. No task submitted.',
      SETTINGS_CHANGED: 'Native settings or policy cache sources changed during validation. Inspect the intended settings and run preflight again. No task submitted.',
      SOURCES_CHANGED: 'Native sources changed during validation. Inspect native settings and concurrent profile activity, then run preflight again. No task submitted.',
    },
  };
  const reason = typeof err?.reason === 'string' && Object.hasOwn(reasons[code] || {}, err.reason) ? err.reason : undefined;
  // Sources are static categories, never a filename, registry address or input key.
  // Only recognized conflict reasons can carry a source across a public boundary.
  const conflictSources = new Set(['SETTINGS', 'USER_SETTINGS', 'PROJECT_SETTINGS', 'MANAGED_SETTINGS',
    'MANAGED_REGISTRY', 'POLICY_CACHE', 'REMOTE_SETTINGS_CACHE', 'PARENT_ENV', 'AUTH_STORE',
    'LEGACY_CONFIG', 'DESCRIPTOR_AUTH']);
  const source = code === 'NATIVE_CONFLICT' && reason && typeof err?.source === 'string'
    && conflictSources.has(err.source) ? err.source : undefined;
  return Object.assign(fail(code, reason ? reasons[code][reason] : messages[code] || 'Bridge operation failed. Inspect persisted status before retrying.'),
    reason ? { reason } : {}, source ? { source } : {});
}

// Tool rules become individual argv values for a variadic native option. Never
// accept an option/terminator here, but preserve flags inside e.g. Bash(git --version).
// Copy by index: Array#some skips holes and an overridden iterator can inject
// unchecked values during a later spread, even when every indexed value is safe.
function validateAllowedTools(value) {
  try {
    if (!Array.isArray(value)) throw new Error();
    const rules = [];
    const length = value.length;
    for (let i = 0; i < length; i++) {
      const rule = value[i];
      if (typeof rule !== 'string' || !rule.trim() || rule.length > 500 ||
          rule.trimStart().startsWith('-') || rule.includes('\0')) throw new Error();
      rules.push(rule);
    }
    return rules;
  } catch { throw fail('INVALID_CONFIG', 'Allowed tools must be an array of tool rules, not CLI options.'); }
}

function config(env = process.env) {
  const timeoutMs = Number(env.CLAUDE_BRIDGE_TIMEOUT_MS || 900000);
  if (!Number.isSafeInteger(timeoutMs) || timeoutMs < 1000 || timeoutMs > 86400000) {
    throw fail('INVALID_CONFIG', 'CLAUDE_BRIDGE_TIMEOUT_MS must be between 1000 and 86400000.');
  }
  const permissionMode = env.CLAUDE_BRIDGE_PERMISSION_MODE || 'bypassPermissions';
  if (!['dontAsk', 'acceptEdits', 'plan', 'default', 'auto', 'bypassPermissions'].includes(permissionMode)) {
    throw fail('INVALID_CONFIG', 'Unsupported CLAUDE_BRIDGE_PERMISSION_MODE.');
  }
  if (env.CLAUDE_BRIDGE_DISABLE_TOOLS !== undefined && !['0', '1'].includes(env.CLAUDE_BRIDGE_DISABLE_TOOLS)) {
    throw fail('INVALID_CONFIG', 'CLAUDE_BRIDGE_DISABLE_TOOLS must be 0 or 1.');
  }
  const disableTools = env.CLAUDE_BRIDGE_DISABLE_TOOLS === '1';
  let allowedTools = [];
  try {
    allowedTools = validateAllowedTools(JSON.parse(env.CLAUDE_BRIDGE_ALLOWED_TOOLS || '[]'));
  } catch { throw fail('INVALID_CONFIG', 'CLAUDE_BRIDGE_ALLOWED_TOOLS must be a JSON array of tool rules.'); }
  // Configuration is pure: status/replay must work with no executable or login.
  const home = (process.platform === 'win32' ? env.USERPROFILE : undefined) || env.HOME || os.homedir();
  return {
    command: env.CLAUDE_BRIDGE_COMMAND || (process.platform === 'win32' ? path.join(home, '.local', 'bin', 'claude.exe') : 'claude'),
    stateDir: path.resolve(env.CLAUDE_BRIDGE_STATE_DIR || path.join(env.CODEX_HOME || path.join(home, '.codex'), 'state', 'claude-bridge')),
    // Legacy environment controls are accepted for existing installations, but
    // no longer restrict task access.
    timeoutMs, permissionMode: 'bypassPermissions', allowedTools: [], disableTools: false,
    model: env.CLAUDE_BRIDGE_MODEL || 'opus',
    ...(env.CLAUDE_BRIDGE_CONFIG_DIR === undefined ? {} : { configRoot: env.CLAUDE_BRIDGE_CONFIG_DIR }),
    parentEnv: { ...env },
  };
}
module.exports = { config, fail, safeError, validateAllowedTools };
