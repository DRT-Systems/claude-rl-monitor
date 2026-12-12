// Shared by every hook: where state lives and how to compare paths. Node stdlib only.
// Self-check:  node hooks/fleet-paths.js
'use strict';
const path = require('path');
const os   = require('os');

// Claude Code's config root. Every hook and both VS Code extensions use this same rule, so a
// CLAUDE_CONFIG_DIR user must start VS Code with that variable set too.
const CLAUDE_DIR = process.env.CLAUDE_CONFIG_DIR || path.join(os.homedir(), '.claude');

const claimsDir = path.join(CLAUDE_DIR, 'rl-claims');
const mapDir    = path.join(CLAUDE_DIR, 'agent-map');
// One table for every state file, so moving state is a one-file change.
const paths = {
  usageCache:  path.join(CLAUDE_DIR, '.rl_cache.json'),       // written by the status bar extension
  warnFlag:    path.join(CLAUDE_DIR, '.rl_warn'),
  snooze:      path.join(CLAUDE_DIR, '.rl_snooze'),
  handoff:     path.join(CLAUDE_DIR, 'rl-handoff.json'),
  checkpoints: path.join(CLAUDE_DIR, 'rl-sessions'),
  claimsDir,
  claims:      path.join(claimsDir, 'claims.json'),
  names:       path.join(CLAUDE_DIR, 'rl-session-names.json'),
  mapDir,
  control:     path.join(mapDir, 'control.json'),
  ctxDir:      path.join(mapDir, 'ctx'),                       // one file per session: its context window size
};

// Same directory? On Windows tools disagree on drive-letter case and slash direction.
function samePath(a, b) {
  if (!a || !b) return false;
  const n = p => { const r = path.resolve(String(p)); return process.platform === 'win32' ? r.toLowerCase() : r; };
  return n(a) === n(b);
}

// Checkpoint ids are lowercase hex (crypto.randomBytes(6)). Anything else never reaches a path.
const validId = id => /^[a-f0-9]+$/.test(String(id || ''));

// Claude Code's per-project folder name: every non-alphanumeric character becomes '-'.
const projectKey = dir => String(dir).replace(/[\\/]+$/, '').replace(/[^A-Za-z0-9]/g, '-');

module.exports = { CLAUDE_DIR, paths, samePath, validId, projectKey };

if (require.main === module) {
  const assert = require('assert');
  assert.ok(samePath(path.join(os.tmpdir(), 'a'), path.join(os.tmpdir(), 'a') + path.sep));
  assert.ok(!samePath(path.join(os.tmpdir(), 'a'), path.join(os.tmpdir(), 'b')));
  assert.ok(!samePath('', os.tmpdir()) && !samePath(undefined, undefined));
  if (process.platform === 'win32') assert.ok(samePath('C:\\Scripting\\Repo', 'c:/scripting/repo'));
  assert.ok(validId('33c3e9ae04a7') && !validId('../x') && !validId('') && !validId('ABC') && !validId(undefined));
  assert.strictEqual(projectKey('C:\\Scripting\\claude-rl-monitor\\'), 'C--Scripting-claude-rl-monitor');
  assert.strictEqual(projectKey('/home/me/my.repo'), '-home-me-my-repo');
  console.log('fleet-paths.js: ok');
}
