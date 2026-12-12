#!/usr/bin/env node
// Self-check for rl-stop-failure.js: the handoff comes from this session's transcript, not from a
// look-alike project. Runs against a temp home.   node hooks/stop-failure.test.js
'use strict';
const fs = require('fs'), path = require('path'), os = require('os'), assert = require('assert');
const { spawnSync } = require('child_process');

const home = fs.mkdtempSync(path.join(os.tmpdir(), 'rl-stop-'));
const env = { ...process.env, HOME: home, USERPROFILE: home };
for (const k of Object.keys(env)) if (/^CLAUDE_(RL|FLEET)_|^CLAUDE_CONFIG_DIR$|^path$/i.test(k)) delete env[k];
env.PATH = ''; // no powershell balloon, no git
const key = dir => dir.replace(/[^A-Za-z0-9]/g, '-');
const cwd = path.join(home, 'work', 'proj', 'app'), twin = path.join(home, 'other', 'proj', 'app');
fs.mkdirSync(cwd, { recursive: true });
const projects = path.join(home, '.claude', 'projects');
const transcript = (dir, name, objective, ageMs) => {
  const d = path.join(projects, key(dir));
  fs.mkdirSync(d, { recursive: true });
  const f = path.join(d, name);
  fs.writeFileSync(f, JSON.stringify({ type: 'user', message: { content: objective } }) + '\n');
  const t = new Date(Date.now() - ageMs);
  fs.utimesSync(f, t, t);
  return f;
};
const mine = transcript(cwd, 'mine.jsonl', 'my objective', 60000);
const older = transcript(cwd, 'older.jsonl', 'older session of this project', 120000);
transcript(twin, 'twin.jsonl', 'objective of a look-alike project', 0); // newest, last two segments equal
const run = input => {
  const r = spawnSync(process.execPath, [path.join(__dirname, 'rl-stop-failure.js')], { input: JSON.stringify(input), env, cwd, encoding: 'utf8' });
  assert.strictEqual(r.status, 0, r.stderr);
  return JSON.parse(fs.readFileSync(path.join(home, '.claude', 'rl-handoff.json'), 'utf8')).context.objective;
};

// 1. no transcript_path: newest transcript of exactly this project
const t0 = Date.now();
assert.strictEqual(run({}), 'my objective');
assert.ok(Date.now() - t0 < 5000, 'the hook waited for the balloon');

// 2. transcript_path from the hook input wins
assert.strictEqual(run({ transcript_path: older }), 'older session of this project');

// 3. a transcript_path that no longer exists falls back to the project folder
assert.strictEqual(run({ transcript_path: path.join(home, 'gone.jsonl') }), 'my objective');

fs.rmSync(home, { recursive: true, force: true });
console.log('stop-failure.test.js: ok');
