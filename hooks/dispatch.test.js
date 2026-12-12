#!/usr/bin/env node
// Self-check for rl-gate.js claims + rl-release.js. Runs against a temp home,
// never touches the real ~/.claude.   node hooks/dispatch.test.js
'use strict';
const fs = require('fs'), path = require('path'), os = require('os'), assert = require('assert');
const { spawnSync } = require('child_process');

const home = fs.mkdtempSync(path.join(os.tmpdir(), 'rl-dispatch-'));
const env = { ...process.env, HOME: home, USERPROFILE: home };
// the developer's own overrides must not leak into the run
for (const k of Object.keys(env)) if (/^CLAUDE_(RL|FLEET)_|^CLAUDE_CONFIG_DIR$/.test(k)) delete env[k];
const run = (script, input) => spawnSync(process.execPath, [path.join(__dirname, script)],
  { input: JSON.stringify(input), env, encoding: 'utf8' });
const store = () => JSON.parse(fs.readFileSync(path.join(home, '.claude', 'rl-claims', 'claims.json'), 'utf8'));

const file = path.join(home, 'src', 'a.js');
const prompt = `Fix the bug in a.js.\nFILES: ${file}\nOnly edit FILES.`;
const dispatch = sid => ({ session_id: sid, cwd: home, tool_name: 'Agent',
  tool_input: { subagent_type: 'worker', description: 'fix a', prompt } });

// 1. no FILES → pass, no claim
let r = run('rl-gate.js', { ...dispatch('s1'), tool_input: { subagent_type: 'explorer', prompt: 'look around' } });
assert.strictEqual(r.status, 0, r.stderr);

// 2. FILES → claimed under session s1, with prompt key
r = run('rl-gate.js', dispatch('s1'));
assert.strictEqual(r.status, 0, r.stderr);
assert.strictEqual(store().claims.length, 1);
assert.strictEqual(store().claims[0].session, 's1');

// 3. other session, same file → blocked with ask command
r = run('rl-gate.js', dispatch('s2'));
assert.strictEqual(r.status, 2);
assert.match(r.stderr, /File claim conflict/);
assert.match(r.stderr, /rl-claims\.js ask/);

// 3b. same session, unreleased earlier claim → blocked with release hint, not ask
r = run('rl-gate.js', dispatch('s1'));
assert.strictEqual(r.status, 2);
assert.match(r.stderr, /THIS session/);

// 4. subagent that checkpointed keeps the claim
const tdir = path.join(home, 'proj', 's1', 'subagents');
fs.mkdirSync(tdir, { recursive: true });
const tx = (id, last) => fs.writeFileSync(path.join(tdir, `agent-${id}.jsonl`),
  [{ type: 'user', message: { role: 'user', content: prompt } },
   { type: 'assistant', message: { content: [{ type: 'text', text: last }] } }].map(JSON.stringify).join('\n'));
const stop = (id, extra = {}) => run('rl-release.js', { session_id: 's1', agent_id: id,
  transcript_path: path.join(home, 'proj', 's1.jsonl'), ...extra });
tx('x1', 'CHECKPOINTED abc123 — orchestrator: resume after reset.');
assert.strictEqual(stop('x1').status, 0);
assert.strictEqual(store().claims.length, 1);

// 4b. last_assistant_message from the hook input wins over the transcript
tx('x3', 'Done. Tests pass.');
assert.strictEqual(stop('x3', { last_assistant_message: 'CHECKPOINTED abc123 — orchestrator: resume after reset.' }).status, 0);
assert.strictEqual(store().claims.length, 1);

// 4c. SubagentHandback: the report is in the tool_use input, not in a text block
const handback = (id, msg) => fs.writeFileSync(path.join(tdir, `agent-${id}.jsonl`), [
  { type: 'user', message: { role: 'user', content: prompt } },
  { type: 'assistant', message: { content: [{ type: 'tool_use', name: 'SubagentHandback', input: { message: msg } }] } },
  { type: 'user', message: { role: 'user', content: [{ type: 'tool_result', content: 'ok' }] } },
].map(JSON.stringify).join('\n') + '\n');
handback('x4', 'CHECKPOINTED abc123 — orchestrator: resume after reset.');
assert.strictEqual(stop('x4', { last_assistant_message: 'Handed back.' }).status, 0);
assert.strictEqual(store().claims.length, 1);

// 5. normal finish → released; only the head and the tail of a large transcript are read
const filler = JSON.stringify({ type: 'assistant', message: { content: [{ type: 'text', text: 'CHECKPOINTED mid-run noise ' + 'x'.repeat(4000) }] } });
fs.writeFileSync(path.join(tdir, 'agent-x2.jsonl'), [
  JSON.stringify({ type: 'user', message: { role: 'user', content: prompt } }),
  ...Array(600).fill(filler), // ~2.4 MB between the prompt and the last reply
  JSON.stringify({ type: 'assistant', message: { content: [{ type: 'text', text: 'Done. Tests pass.' }] } }),
].join('\n') + '\n');
assert.strictEqual(stop('x2').status, 0);
assert.strictEqual(store().claims.length, 0);

// 5b. handback without the marker → released
r = run('rl-gate.js', dispatch('s1'));
assert.strictEqual(r.status, 0, r.stderr);
assert.strictEqual(store().claims.length, 1);
handback('x5', 'Done. Tests pass.');
assert.strictEqual(stop('x5').status, 0);
assert.strictEqual(store().claims.length, 0);

fs.rmSync(home, { recursive: true, force: true });
console.log('dispatch.test.js: ok');
