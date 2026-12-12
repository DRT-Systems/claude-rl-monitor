#!/usr/bin/env node
// Self-check for rl-statusline.js side effects: per-session context-window files and their pruning.
// Runs against a temp home.   node hooks/statusline.test.js
'use strict';
const fs = require('fs'), path = require('path'), os = require('os'), assert = require('assert');
const { spawnSync } = require('child_process');

const home = fs.mkdtempSync(path.join(os.tmpdir(), 'rl-status-'));
const env = { ...process.env, HOME: home, USERPROFILE: home };
for (const k of Object.keys(env)) if (/^CLAUDE_(RL|FLEET)_|^CLAUDE_CONFIG_DIR$/.test(k)) delete env[k];
const claude = path.join(home, '.claude');
const ctx = path.join(claude, 'agent-map', 'ctx');
const run = input => spawnSync(process.execPath, [path.join(__dirname, 'rl-statusline.js')],
  { input: JSON.stringify(input), env, encoding: 'utf8' });
const tick = (id, size) => run({ session_id: id, context_window: { context_window_size: size },
  rate_limits: { five_hour: { used_percentage: 12 }, seven_day: { used_percentage: 34 } } });

// 1. one file per session, holding the number
let r = tick('sess-1', 1000000);
assert.strictEqual(r.status, 0, r.stderr);
assert.match(r.stdout, /5h:12%/);
assert.strictEqual(fs.readFileSync(path.join(ctx, 'sess-1'), 'utf8'), '1000000');

// 2. an unchanged value is not rewritten
const old = new Date(Date.now() - 3600 * 1000);
fs.utimesSync(path.join(ctx, 'sess-1'), old, old);
tick('sess-1', 1000000);
assert.ok(Date.now() - fs.statSync(path.join(ctx, 'sess-1')).mtimeMs > 3000 * 1000);

// 3. a session id that is not a plain name writes nothing
tick('../evil', 200000);
assert.deepStrictEqual(fs.readdirSync(ctx), ['sess-1']);
assert.ok(!fs.existsSync(path.join(claude, 'agent-map', 'evil')));

// 4. files of sessions gone for more than a week are pruned on the next write
const ancient = new Date(Date.now() - 8 * 24 * 3600 * 1000);
fs.writeFileSync(path.join(ctx, 'sess-old'), '200000');
fs.utimesSync(path.join(ctx, 'sess-old'), ancient, ancient);
tick('sess-2', 200000);
assert.deepStrictEqual(fs.readdirSync(ctx).sort(), ['sess-1', 'sess-2']);

// 5. the old shared file is no longer written
assert.ok(!fs.existsSync(path.join(claude, 'agent-map', 'context-window.json')));

fs.rmSync(home, { recursive: true, force: true });
console.log('statusline.test.js: ok');
