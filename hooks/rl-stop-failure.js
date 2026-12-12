#!/usr/bin/env node
// StopFailure hook — fires when Claude hits a rate limit.
// Side effects only (StopFailure cannot block):
//   1. Parses current session JSONL → extracts todos + modified files
//   2. Writes ~/.claude/rl-handoff.json for next SessionStart to pick up
//   3. Sends Windows balloon notification
//
// Adapted from: elb-pr/claudikins-automatic-context-manager (MIT)
//   https://github.com/elb-pr/claudikins-automatic-context-manager
//   - Session JSONL parsing for TodoWrite calls and Write/Edit tool_use blocks
//   - Handoff-state JSON schema (objective, active_todos, modified_files, git)
//   - Path encoding for ~/.claude/projects/<encoded-cwd>/<session>.jsonl

'use strict';
const fs   = require('fs');
const path = require('path');
const { execFileSync, spawn } = require('child_process');
const { CLAUDE_DIR, paths, projectKey } = require('./fleet-paths.js');

const HANDOFF_FILE = paths.handoff;

// This session's transcript: the hook input names it. Fallback: the newest .jsonl in the folder
// Claude Code keeps for exactly this cwd (compared case-insensitively), never a look-alike project.
function findTranscript(data) {
  if (data.transcript_path && fs.existsSync(data.transcript_path)) return data.transcript_path;
  const projectsDir = path.join(CLAUDE_DIR, 'projects');
  const want = projectKey(process.cwd()).toLowerCase();
  let best = null;
  let bestMtime = 0;
  try {
    for (const dir of fs.readdirSync(projectsDir)) {
      if (dir.toLowerCase() !== want) continue;
      for (const f of fs.readdirSync(path.join(projectsDir, dir))) {
        if (!f.endsWith('.jsonl')) continue;
        const fp = path.join(projectsDir, dir, f);
        const mt = fs.statSync(fp).mtimeMs;
        if (mt > bestMtime) { bestMtime = mt; best = fp; }
      }
    }
  } catch {}
  return best;
}

function parseJsonl(jsonlPath) {
  if (!jsonlPath || !fs.existsSync(jsonlPath)) return null;

  const lines = fs.readFileSync(jsonlPath, 'utf8').split('\n').filter(Boolean);
  let firstUserMessage = '';
  let latestTodos = [];
  const modifiedFiles = new Set();

  for (const line of lines) {
    let entry;
    try { entry = JSON.parse(line); } catch { continue; }

    // Capture first user message as objective
    if (!firstUserMessage && entry.type === 'user') {
      const content = entry.message?.content;
      const text = Array.isArray(content)
        ? content.find(c => c.type === 'text')?.text
        : (typeof content === 'string' ? content : '');
      if (text) firstUserMessage = text.slice(0, 300);
    }

    // Track latest TodoWrite state and modified files
    if (entry.type === 'assistant' && Array.isArray(entry.message?.content)) {
      for (const block of entry.message.content) {
        if (block.type !== 'tool_use') continue;
        if (block.name === 'TodoWrite' && Array.isArray(block.input?.todos)) {
          latestTodos = block.input.todos
            .filter(t => t.status !== 'completed')
            .map(t => ({ status: t.status, content: t.content }));
        }
        if (['Write', 'Edit', 'MultiEdit'].includes(block.name) && block.input?.file_path) {
          modifiedFiles.add(block.input.file_path);
        }
      }
    }
  }

  return {
    objective: firstUserMessage,
    todos: latestTodos,
    modifiedFiles: [...modifiedFiles].slice(-10),
  };
}

function sendWindowsToast(title, body) {
  const ps = `
$ErrorActionPreference = 'SilentlyContinue'
Add-Type -AssemblyName System.Windows.Forms
$n = New-Object System.Windows.Forms.NotifyIcon
$n.Icon = [System.Drawing.SystemIcons]::Warning
$n.Visible = $true
$n.ShowBalloonTip(6000, '${title.replace(/'/g, "''")}', '${body.replace(/'/g, "''")}', [System.Windows.Forms.ToolTipIcon]::Warning)
Start-Sleep -Milliseconds 6500
$n.Dispose()
`.trim();
  if (process.platform !== 'win32') return;
  try {
    // detached + unref: the balloon stays up 6.5 s and the hook must not wait for it
    spawn('powershell', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-Command', ps],
      { detached: true, stdio: 'ignore', windowsHide: true }).on('error', () => {}).unref();
  } catch {}
}

let raw = '';
process.stdin.on('data', chunk => { raw += chunk; });
process.stdin.on('end', () => {
  let data = {};
  try { data = JSON.parse(raw); } catch {}

  // Collect git context
  let gitBranch = '';
  let gitStatus = '';
  try { gitBranch = execFileSync('git', ['branch', '--show-current'], { encoding: 'utf8', timeout: 3000 }).trim(); } catch {}
  try { gitStatus = execFileSync('git', ['status', '--short'], { encoding: 'utf8', timeout: 3000 }).trim().slice(0, 500); } catch {}

  // Parse session for handoff data
  const jsonlPath  = findTranscript(data);
  const session    = parseJsonl(jsonlPath);

  const handoff = {
    version:    '1.0',
    created_at: new Date().toISOString(),
    project_dir: process.cwd(),
    reason:     'rate_limit',
    context: {
      objective:     session?.objective || '',
      active_todos:  session?.todos || [],
      modified_files: session?.modifiedFiles || [],
    },
    git: { branch: gitBranch, status: gitStatus },
  };

  try { fs.writeFileSync(HANDOFF_FILE, JSON.stringify(handoff, null, 2)); } catch {}

  sendWindowsToast(
    'Claude Code — Rate Limit Hit',
    'Session paused. Handoff state saved. Open a new chat to resume.'
  );

  process.exit(0);
});
