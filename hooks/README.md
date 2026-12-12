# claude-rl-monitor — Claude Code hooks

Thirteen Node.js scripts for the Claude Code CLI, split across three responsibilities, plus the shared module `fleet-paths.js` (state paths, path comparison):

- **Visibility** (4 scripts) — show usage in the statusline, warn before the wall, save state when the wall is hit, replay state in the next session (now also surfaces pending checkpoints).
- **Orchestration** (6 scripts) — gate subagent dispatch on budget, release file claims, query budget for planning, persist suspended-execution state, manage a Cline-style memory bank, prepare a validated cron-resume payload.
- **Coordination** (3 scripts) — the file-claim board, session names, Agent Map controls.

## Install

```bash
mkdir -p ~/.claude/hooks
cp *.js ~/.claude/hooks/
```

Then merge [`../docs/settings-example.json`](../docs/settings-example.json) into `~/.claude/settings.json`.

## Files — visibility

| File | Hook event | Purpose |
|---|---|---|
| `rl-statusline.js` | `statusLine` | Renders `[CAVEMAN] │ 5h:38% 7d:33% ↺1h30m` and writes `~/.claude/.rl_warn` at ≥80%. |
| `rl-warn.js` | `UserPromptSubmit` | Injects a warning into the next message when the flag is set. 10-min auto-snooze. |
| `rl-stop-failure.js` | `StopFailure(rate_limit)` | Parses session JSONL → saves handoff JSON → sends a Windows balloon notification. |
| `rl-session-start.js` | `SessionStart(startup)` | Injects saved handoff if <8h old for the same project (one-shot, consumed on read), and lists every pending `rl-sessions/*.json` checkpoint for the current project (not consumed — surfaced so `/rl-resume` or the orchestrator can act). |

## Files — orchestration

| File | Hook event / invocation | Purpose |
|---|---|---|
| `rl-gate.js` | `PreToolUse(Task|Agent|Bash|Edit|Write|MultiEdit)` | Hard-blocks subagent spawn at 85% (5h, 7d, and the Sonnet/Fable weekly caps for dispatches on those models). Claims the files on a dispatch prompt's `FILES:` lines via `rl-claims.js` and blocks if another subagent holds one. Warns (no block) when a `worker`/`architect` dispatch has no `FILES:` line. In subagents, blocks work tools at the threshold so the subagent checkpoints. Fail-open if cache missing/stale. Override via `CLAUDE_RL_GATE_DISABLED=1`. |
| `rl-release.js` | `SubagentStop` | Releases the claim `rl-gate.js` made for this subagent (matched on the first 300 chars of the prompt). A subagent that returned `CHECKPOINTED <id>` keeps its claim. Never blocks. |
| `rl-budget.js` | CLI utility | Returns `{available, thresholds, current, headroom, max_subagents, resets_in, cache_age_minutes, stale, reasoning}` JSON. Used by the [`budget-check`](../skills/budget-check/SKILL.md) skill and the [`budget-orchestrator`](../agents/budget-orchestrator.md) agent for planning before any `Task` call. Fail-open with `available: true` if `~/.claude/.rl_cache.json` is missing. |
| `rl-checkpoint.js` | CLI utility | Suspended-execution ledger. Subcommands: `save` (stdin JSON), `list`, `show <id>`, `consume <id>`. Each record = `{id, created_at, project_dir, git: {branch, status}, payload}` where `payload` is the caller-supplied `{task_description, todos, files_modified, next_steps, blocked_reason, context, resume_after}`. `list` filters to the current `cwd`. Stored under `~/.claude/rl-sessions/<id>.json`. |
| `rl-memory-bank.js` | CLI utility | Cline-style 6-file memory bank. Subcommands: `init [path]`, `read [--all]`, `append <file>`. Files: `projectbrief.md`, `productContext.md`, `systemPatterns.md`, `techContext.md`, `activeContext.md`, `progress.md` (the last two are "hot"; reload first on resume). |
| `rl-schedule-resume.js` | CLI utility | Atomic resume-prep for both schedulers. Validates a checkpoint exists, lazy-inits + appends a fallback note to `memory-bank/progress.md`, and emits payloads bounded per scheduler: `wakeup` (`{delaySeconds, prompt, reason}`, delay ≤ 3600) for `ScheduleWakeup`, `cron` (`{cron, prompt, recurring:false, durable}`, delay ≤ 604800, off-minute jitter) for `CronCreate`. When `mode` is omitted, emits both shapes plus a `recommendation` so the orchestrator surfaces the choice to the user. Does not call any Claude tool itself; the on-disk side effects make the resume recoverable via the SessionStart auto-surface even if no scheduler fires. Subcommand: `prepare` (reads stdin JSON). |

## Files — coordination

| File | Hook event / invocation | Purpose |
|---|---|---|
| `rl-claims.js` | CLI utility | The machine-wide file-claim board: `claim`, `release`, `list`, `ask`, `inbox`, `reply`. Used by `rl-gate.js` (claims the `FILES:` lines of a dispatch), `rl-release.js` and the `budget-orchestrator`. See [ADR-0001](../docs/adr/0001-advisory-file-claims.md). |
| `rl-session-name.js` | `SessionStart` | Gives each session a first name that no other live session holds and tells the session its name. `who <Name>` prints the SendMessage address of the live session with that name. |
| `agent-control.js` | `PreToolUse(*)`, timeout 600 | Lets the Agent Map pause, resume, stop or ping a subagent. Reads `agent-map/control.json`; holds a paused subagent's tool call for up to 9 minutes, denies it for stop and status requests. Never touches main-session tool calls. |

Self-checks: `node hooks/fleet-paths.js`, `node hooks/rl-session-name.js --test`, and every `hooks/*.test.js` (`for f in hooks/*.test.js; do node "$f" || break; done`).

## State files

All under `~/.claude/`:

| File / dir | Written by | Read by | TTL |
|---|---|---|---|
| `.rl_warn` | `rl-statusline.js` | `rl-warn.js` | until usage drops below 80% |
| `.rl_snooze` | `rl-warn.js` | `rl-warn.js` | 10 min |
| `rl-handoff.json` | `rl-stop-failure.js` | `rl-session-start.js` | 8 hours, one-shot, project-scoped |
| `.rl_cache.json` | VS Code extension | `rl-gate.js`, `rl-budget.js` | 1 hour (15 min stale threshold for the gate) |
| `rl-sessions/<id>.json` | subagent (via `rl-checkpoint.js save`) | `rl-session-start.js` (lists for cwd), `budget-orchestrator` (via `rl-checkpoint.js list/show/consume`), `rl-schedule-resume.js prepare` (validates) | until consumed |
| `<project>/memory-bank/*.md` | `rl-memory-bank.js append`, `rl-schedule-resume.js prepare` (lazy-inits + appends `progress.md`) | `rl-memory-bank.js read` | persistent in repo |
| `rl-claims/claims.json` | `rl-claims.js` | `rl-gate.js`, `rl-release.js`, `rl-statusline.js`, `rl-session-start.js`, Agent Map | claims and messages expire after 24 hours |
| `rl-session-names.json` | `rl-session-name.js` | `rl-gate.js` (claim owner), Agent Map | one week after the session ended |
| `agent-map/control.json` | Agent Map | `agent-control.js` | until the action is resumed or answered |
| `agent-map/ctx/<session id>` | `rl-statusline.js` | Agent Map | one week without a write |

All of these live under `CLAUDE_CONFIG_DIR` when it is set. The VS Code extensions use the same rule, so start VS Code with the same variable.

## Override knobs (env vars)

| Variable | Default | Used by |
|---|---|---|
| `CLAUDE_RL_THRESHOLD_5H` | 85 | `rl-gate.js`, `rl-budget.js` |
| `CLAUDE_RL_THRESHOLD_7D` | 85 | `rl-gate.js`, `rl-budget.js` |
| `CLAUDE_RL_THRESHOLD_SONNET` | 85 | `rl-gate.js`, `rl-budget.js` |
| `CLAUDE_RL_THRESHOLD_FABLE` | 85 | `rl-gate.js`, `rl-budget.js` |
| `CLAUDE_RL_PER_AGENT_5H_PCT` | 5 | `rl-budget.js` (used to compute `max_subagents`) |
| `CLAUDE_RL_GATE_DISABLED` | (unset) | `rl-gate.js` — set to `1` to bypass the gate entirely |
| `CLAUDE_CONFIG_DIR` | `~/.claude` | all hooks (overrides Claude Code config root) |

## Sonnet field limitation (CLI only)

Claude Code's `statusLine` JSON input exposes `rate_limits.five_hour` and `rate_limits.seven_day` but **not** `rate_limits.seven_day_sonnet` as of v2.1.119 (verified 2026-04-29). The hook is forward-compatible — it reads `seven_day_sonnet.used_percentage` and renders `Sonnet:NN%` when present. Until Claude Code emits that field, the CLI bar will only show 5h + 7d.

The VS Code extension does not have this limitation — it polls the OAuth usage endpoint directly which always returns Sonnet utilization. The orchestrator gate also has access to Sonnet headroom because the VS Code extension's cache is the data source.

## Caveman compatibility

`rl-statusline.js` inlines the [caveman](https://github.com/JuliusBrussee/caveman) plugin's mode indicator by reading `~/.claude/.caveman-active` directly — no PowerShell subprocess needed. If you don't use caveman, the indicator is silently skipped.

## Attribution

Patterns adapted from:
- [`elb-pr/claudikins-automatic-context-manager`](https://github.com/elb-pr/claudikins-automatic-context-manager) — flag-file bridge, handoff capture
- [`cline/cline`](https://github.com/cline/cline) — 6-file memory bank hierarchy (`rl-memory-bank.js`)
- [`GreatScottyMac/context-portal`](https://github.com/GreatScottyMac/context-portal) — strategy-file pattern (referenced by the orchestrator agent)

See repo root [README.md](../README.md) for the full credits table.
