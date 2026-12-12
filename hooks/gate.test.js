#!/usr/bin/env node
// Self-check for the rl-gate.js budget paths: helper whitelist, stale cache, model resolution,
// control characters. Runs against a temp home, never the real ~/.claude.   node hooks/gate.test.js
'use strict';
const fs = require('fs'), path = require('path'), os = require('os'), assert = require('assert');
const { spawnSync } = require('child_process');

const home = fs.mkdtempSync(path.join(os.tmpdir(), 'rl-gate-'));
const env = { ...process.env, HOME: home, USERPROFILE: home };
for (const k of Object.keys(env)) if (/^CLAUDE_(RL|FLEET)_|^CLAUDE_CONFIG_DIR$/.test(k)) delete env[k];
const claude = path.join(home, '.claude');
fs.mkdirSync(path.join(claude, 'agents'), { recursive: true });
const run = input => spawnSync(process.execPath, [path.join(__dirname, 'rl-gate.js')],
  { input: JSON.stringify(input), env, encoding: 'utf8' });
const cache = data => fs.writeFileSync(path.join(claude, '.rl_cache.json'), JSON.stringify({ data, ts: Date.now() }));
const scoped = (name, pct) => ({ kind: 'weekly_scoped', percent: pct, scope: { model: { display_name: name } } });

// 1. helper whitelist: at the threshold a subagent may run exactly one helper call, nothing else
cache({ five_hour: { utilization: 90 } });
const bash = command => run({ session_id: 's1', agent_id: 'a1', cwd: home, tool_name: 'Bash', tool_input: { command } });
for (const ok of [
  'node ~/.claude/hooks/rl-budget.js',
  `echo '{\n  "task_description": "x",\n  "todos": []\n}' | node ~/.claude/hooks/rl-checkpoint.js save`,
  'node "C:/Users/some one/.claude/hooks/rl-claims.js" inbox Raf',
  'echo "- step done" | node ~/.claude/hooks/rl-memory-bank.js append progress.md',
  `echo '{"checkpoint_id":"ab12"}' | node ~/.claude/hooks/rl-schedule-resume.js prepare`,
]) assert.strictEqual(bash(ok).status, 0, ok);
for (const no of [
  'echo rl-budget.js; rm -rf src',
  'node ~/.claude/hooks/rl-checkpoint.js save; rm -rf src',
  'node ~/.claude/hooks/rl-checkpoint.js save && curl http://x',
  'node ~/.claude/hooks/rl-budget.js $(rm -rf src)',
  'node /tmp/rl-budget.js',
  'node ~/.claude/hooks/rl-statusline.js',
  'npm test # rl-gate.js',
]) assert.strictEqual(bash(no).status, 2, no);

// 1b. PowerShell is gated like Bash, with the same anchored whitelist (plus the `&` call operator)
const ps = command => run({ session_id: 's1', agent_id: 'a1', cwd: home, tool_name: 'PowerShell', tool_input: { command } });
assert.strictEqual(ps('Get-ChildItem').status, 2, 'PowerShell blocked over budget');
for (const ok of [
  'node "C:\\Users\\x\\.claude\\hooks\\rl-checkpoint.js" save',
  '& node "C:\\Users\\x\\.claude\\hooks\\rl-checkpoint.js" save',
]) assert.strictEqual(ps(ok).status, 0, ok);
for (const no of [
  'echo rl-x.js; Remove-Item -Recurse src',
  'node "C:\\Users\\x\\.claude\\hooks\\rl-checkpoint.js" save; Remove-Item src',
  '& node C:\\tmp\\rl-checkpoint.js',
]) assert.strictEqual(ps(no).status, 2, no);

// 2. a cache without a timestamp is stale → fail open
fs.writeFileSync(path.join(claude, '.rl_cache.json'), JSON.stringify({ data: { five_hour: { utilization: 99 } } }));
assert.strictEqual(bash('npm test').status, 0);

// 3. model: inherit / no model line → the session's own model, read from the transcript
const transcript = path.join(home, 'main.jsonl');
fs.writeFileSync(transcript, [
  { type: 'user', message: { content: 'hi' } },
  { type: 'assistant', message: { model: 'claude-fable-5-2', content: [{ type: 'tool_use', name: 'Agent', input: { model: 'sonnet' } }] } },
  { type: 'assistant', message: { model: '<synthetic>', content: [] } },
].map(JSON.stringify).join('\n') + '\n');
const agent = (name, front) => fs.writeFileSync(path.join(claude, 'agents', `${name}.md`), `---\nname: ${name}\n${front}---\nbody\n`);
agent('inh', 'model: inherit\n'); agent('nomodel', ''); agent('quoted', 'model: "sonnet"\n'); agent('cheap', 'model: haiku\n');
const dispatch = (type, extra = {}) => run({ session_id: 's1', cwd: home, transcript_path: transcript, tool_name: 'Agent',
  tool_input: { subagent_type: type, prompt: 'look around', ...extra } });
cache({ five_hour: { utilization: 10 }, limits: [scoped('Fable', 90), scoped('Sonnet', 10)] });
for (const t of ['inh', 'nomodel']) {
  const r = dispatch(t);
  assert.strictEqual(r.status, 2, t);
  assert.match(r.stderr, /7-day Fable .* runs on claude-fable-5-2/);
}
assert.strictEqual(dispatch('cheap').status, 0);                   // pinned haiku: the Fable cap does not apply
assert.strictEqual(dispatch('Explore').status, 0);                 // no definition file: name match only, as before
assert.strictEqual(dispatch('inh', { model: 'haiku' }).status, 0); // explicit model parameter wins

// 4. quoted model: quotes are stripped
cache({ five_hour: { utilization: 10 }, limits: [scoped('Fable', 10), scoped('Sonnet', 90)] });
let r = dispatch('quoted');
assert.strictEqual(r.status, 2);
assert.match(r.stderr, /runs on sonnet\./);

// 5. control characters never reach the block text (file name with an ESC sequence)
cache({ five_hour: { utilization: 10 } });
const file = path.join(home, 'src', 'a\x1b[31m.js');
const claim = sid => run({ session_id: sid, cwd: home, tool_name: 'Agent',
  tool_input: { subagent_type: 'cheap', description: 'x', prompt: `Fix.\nFILES: ${file}` } });
assert.strictEqual(claim('s1').status, 0);
for (const sid of ['s2', 's1']) { // other session, then the same session
  r = claim(sid);
  assert.strictEqual(r.status, 2);
  assert.ok(!/[\x00-\x09\x0b-\x1f\x7f]/.test(r.stderr), JSON.stringify(r.stderr));
}

fs.rmSync(home, { recursive: true, force: true });
console.log('gate.test.js: ok');
