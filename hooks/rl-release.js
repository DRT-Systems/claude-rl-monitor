#!/usr/bin/env node
// SubagentStop hook: releases the file claim rl-gate.js made when this
// subagent was dispatched. The claim is matched by prompt key (first 300
// chars of the dispatch prompt, whitespace-collapsed). A subagent that
// returned "CHECKPOINTED <id>" keeps its claim so the resumed run still owns
// its files. Never blocks: always exits 0.

'use strict';
const fs   = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');
const { paths } = require('./fleet-paths.js');

const STORE     = paths.claims;
const CLAIMS_JS = path.join(__dirname, 'rl-claims.js');
// Same as rl-gate.js.
const promptKey = p => String(p || '').replace(/\s+/g, ' ').trim().slice(0, 300);
const text = c => typeof c === 'string' ? c
  : Array.isArray(c) ? c.filter(b => b && b.type === 'text').map(b => b.text).join('\n') : '';

// A subagent ends by calling SubagentHandback: its report is that tool_use's input.message
// (in the last assistant line), not a text block.
const reply = c => [text(c), ...(Array.isArray(c) ? c.filter(b => b && b.type === 'tool_use' && b.name === 'SubagentHandback')
  .map(b => b.input && b.input.message) : [])].filter(Boolean).join('\n');
const userText = line => { try { const d = JSON.parse(line); return d.type === 'user' ? text(d.message && d.message.content) : null; } catch { return null; } };

// Dispatch prompt = first user entry, at the top of the transcript. Read 64 KB blocks from the
// start until that line is complete, not the whole file.
function firstPrompt(fd) {
  const chunk = Buffer.alloc(65536);
  let pending = Buffer.alloc(0), pos = 0;
  // ponytail: gives up after 1 MB; a longer prompt keeps its claim until the 24 h expiry
  while (pos < 1048576) {
    const n = fs.readSync(fd, chunk, 0, chunk.length, pos);
    if (!n) break;
    pos += n;
    pending = Buffer.concat([pending, chunk.subarray(0, n)]);
    for (let nl; (nl = pending.indexOf(10)) !== -1; pending = pending.subarray(nl + 1)) {
      const t = userText(pending.subarray(0, nl).toString('utf8'));
      if (t !== null) return t;
    }
  }
  return userText(pending.toString('utf8')) || ''; // file without a trailing newline
}

// Final reply = last assistant text or handback report in the final 64 KB.
function lastReply(fd) {
  const size = fs.fstatSync(fd).size, n = Math.min(size, 65536), buf = Buffer.alloc(n);
  fs.readSync(fd, buf, 0, n, size - n);
  const lines = buf.toString('utf8').split('\n');
  for (let i = lines.length - 1; i >= 0; i--) {
    try { const d = JSON.parse(lines[i]); const t = d.type === 'assistant' && reply(d.message && d.message.content); if (t) return t; } catch {}
  }
  return '';
}

function transcriptPath(input) {
  if (input.agent_transcript_path) return input.agent_transcript_path;
  if (!input.transcript_path || !input.agent_id) return null;
  const dir = input.transcript_path.replace(/\.jsonl$/, '');
  return path.join(dir, 'subagents', `agent-${input.agent_id}.jsonl`);
}

function main(raw) {
  const input = JSON.parse(raw);
  const file = transcriptPath(input);
  if (!file || !fs.existsSync(file)) return;
  const fd = fs.openSync(file, 'r');
  let prompt, tail;
  try {
    prompt = firstPrompt(fd);
    tail = lastReply(fd);
  } finally { fs.closeSync(fd); }
  // the hook input carries the final reply, but not always the handback report: check both
  if (/^\s*CHECKPOINTED\b/m.test(input.last_assistant_message || '') || /^\s*CHECKPOINTED\b/m.test(tail)) return;
  const key = promptKey(prompt);
  if (!key) return;
  let claims = [];
  try { claims = JSON.parse(fs.readFileSync(STORE, 'utf8')).claims || []; } catch { return; }
  for (const c of claims.filter(c => c.key === key)) {
    spawnSync(process.execPath, [CLAIMS_JS, 'release', c.id], { encoding: 'utf8', timeout: 4000 });
  }
}

let raw = '';
process.stdin.on('data', d => { raw += d; });
process.stdin.on('end', () => { try { main(raw); } catch {} process.exit(0); });
