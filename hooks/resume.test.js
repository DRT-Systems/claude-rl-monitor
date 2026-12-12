#!/usr/bin/env node
// Self-check for the checkpoint flow: project filter, id validation, case-insensitive project
// match on Windows, cron nudge. Runs against a temp home.   node hooks/resume.test.js
'use strict';
const fs = require('fs'), path = require('path'), os = require('os'), assert = require('assert');
const { spawnSync } = require('child_process');

const home = fs.mkdtempSync(path.join(os.tmpdir(), 'rl-resume-'));
const env = { ...process.env, HOME: home, USERPROFILE: home };
for (const k of Object.keys(env)) if (/^CLAUDE_(RL|FLEET)_|^CLAUDE_CONFIG_DIR$/.test(k)) delete env[k];
const projA = path.join(home, 'ProjA'), projB = path.join(home, 'ProjB');
fs.mkdirSync(projA); fs.mkdirSync(projB);
const run = (script, args, cwd, input = '') => spawnSync(process.execPath, [path.join(__dirname, script), ...args],
  { input, env, cwd, encoding: 'utf8' });
const save = (cwd, task) => JSON.parse(run('rl-checkpoint.js', ['save'], cwd, JSON.stringify({ task_description: task })).stdout).id;
const list = cwd => JSON.parse(run('rl-checkpoint.js', ['list'], cwd).stdout);

// 1. list shows only the current project's checkpoints
const idA = save(projA, 'task A');
save(projB, 'task B');
assert.match(idA, /^[a-f0-9]{12}$/);
assert.deepStrictEqual(list(projA).items.map(i => i.task_description), ['task A']);

// 2. same project, different spelling (Windows: case and slashes)
if (process.platform === 'win32') {
  assert.strictEqual(list(projA.toUpperCase()).count, 1);
  assert.strictEqual(list(projA.toLowerCase().replace(/\\/g, '/')).count, 1);
}

// 3. ids that are not lowercase hex never reach the file system
for (const cmd of ['show', 'consume']) {
  const r = run('rl-checkpoint.js', [cmd, '../rl-claims/claims'], projA);
  assert.strictEqual(r.status, 1);
  assert.match(r.stderr, /bad checkpoint id/);
}
assert.strictEqual(run('rl-checkpoint.js', ['show', idA], projA).status, 0);

// 4. SessionStart lists the project's checkpoint, also from a differently spelled cwd
const start = cwd => run('rl-session-start.js', [], cwd, JSON.stringify({ source: 'startup' })).stdout;
assert.match(start(projA), /PENDING CHECKPOINTS \(1\)/);
if (process.platform === 'win32') assert.match(start(projA.toUpperCase()), /PENDING CHECKPOINTS \(1\)/);

// 5. schedule-resume accepts the checkpoint from a differently spelled cwd, rejects another project's
const prep = cwd => run('rl-schedule-resume.js', ['prepare'], cwd,
  JSON.stringify({ checkpoint_id: idA, resume_prompt: 'resume', delay_seconds: 600 }));
assert.strictEqual(prep(process.platform === 'win32' ? projA.toUpperCase() : projA).status, 0);
assert.match(prep(projB).stderr, /different project/);

// 6. the cron minute is never earlier than the requested time, and never :00 or :30
assert.strictEqual(run('rl-schedule-resume.js', ['--test'], projA).stdout.trim(), 'ok');

fs.rmSync(home, { recursive: true, force: true });
console.log('resume.test.js: ok');
