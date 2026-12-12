# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

Each version here is a GitHub release with the same tag (`v1.3.0` and later). Entries up to 0.4.1 predate that: 0.4.1 was tagged `v0.4.1` and released as `v1.2.3`. The VS Code extensions keep their own version numbers, named in the entries.

## [Unreleased]

## [1.5.0] — 2026-12-12

### Added

- **`vscode-agent-map`** (0.0.15 → 0.0.28) — background Bash/PowerShell/Monitor tasks show as rows nested under the agent that started them, only while they run; a session whose process is idle but has running tasks or agents shows as working. Task rows are selectable: the detail pane shows command, running time, owner, the last 15 output lines and the output path.
- **`vscode-agent-map`** — model column, per-model context window (1M for 5.x, statusline value when present via `hooks/rl-statusline.js`) and a token pill that fills green → red.

### Changed

- **`vscode-agent-map`** — agent completion uses the subagent `.meta.json` `finished` flag, `SubagentHandback`, multi-task notifications and the task output end marker (`[exited with code N]` / `[killed]`); agents last written before a session restart show "stopped (session restarted)". See ADR-0003.
- **`vscode-agent-map`** — transcripts are scanned incrementally (only appended bytes are read).
- **`vscode-agent-map`** — layout: aligned columns, equal pill sizes, responsive detail pane.
- **State location** — every hook and both extensions resolve state under `CLAUDE_CONFIG_DIR` when it is set, through one table in the new `hooks/fleet-paths.js`. Before, half of the hooks used `~/.claude` regardless, so checkpoints and claims were written in one place and read from another. Without `CLAUDE_CONFIG_DIR` nothing moves.
- **`hooks/rl-statusline.js`**, **`vscode-agent-map`** (0.0.29) — the context window size is kept in one small file per session (`agent-map/ctx/<session id>`), pruned after a week, instead of one shared JSON file that concurrent statuslines rewrote without a lock.

### Fixed

- **`vscode-agent-map`** — background tasks were dropped in 0.0.26–0.0.27 (a shadowed variable made every launch parse fail).
- **`vscode-agent-map`** — only real `<task-notification>` messages count; the same tags quoted in a tool result or reply no longer mark a task or agent done. TaskStop is read from the tool call input only.
- **`vscode-agent-map`** — `<synthetic>` turns after a restart no longer reset the model and token count.
- **`hooks/rl-checkpoint.js`** — `list` showed checkpoints of every project; it now shows the current project's only. `show` and `consume` reject ids that are not lowercase hex.
- **Project match** — `rl-checkpoint.js`, `rl-session-start.js` and `rl-schedule-resume.js` compare project folders case-insensitively on Windows (`C:\Repo` and `c:/repo` are the same project).
- **`hooks/rl-stop-failure.js`** — the handoff is built from the session's own transcript (`transcript_path`), with the exact project folder as fallback; before, a project with the same last two folder names could win. The balloon no longer holds the hook for up to 9 seconds.
- **`hooks/rl-gate.js`** — control characters are stripped from the whole block text, not only its last line. The helper whitelist only passes a command that is exactly one `rl-checkpoint` / `rl-schedule-resume` / `rl-claims` / `rl-memory-bank` / `rl-budget` call; before, any command containing `rl-<name>.js` passed. An agent with `model: inherit` or no `model:` line is checked against the session's own model for the Sonnet and Fable caps. A usage cache without a timestamp counts as stale (also in `rl-budget.js`).
- **`hooks/rl-claims.js`** — waiting for the store lock sleeps instead of spinning a CPU core, and a stale lock is taken over by rename so a freshly taken lock is not deleted.
- **`hooks/rl-release.js`** — reads the first line and the last 64 KB of the subagent transcript instead of the whole file.
- **`hooks/rl-schedule-resume.js`** — the cron minute is never earlier than the requested time: `:30` moves to `:32` (was `:28`) and seconds round up.
- **`vscode-extension`** (1.3.1) — the User-Agent follows the package version.
- **`docs/settings-example.json`** — hook commands use an absolute `<HOME>` path; `%USERPROFILE%` is not expanded by the shells Claude Code uses.
- **Docs** — `agent-control.js`, `rl-claims.js` and `rl-session-name.js` are documented in `hooks/README.md`; `budget-orchestrator.md` names the `architect` model correctly (Fable).

## [1.4.0] — 2026-11-10

### Added

- **`hooks/rl-gate.js`** — file claims on direct dispatch: each `FILES: <abs path>, ...` line in a Task/Agent prompt claims those files on the shared board under the session name. Another session holding one blocks the dispatch with the `ask` command to request it. A `worker` or `architect` dispatch without a `FILES:` line passes but gets an `additionalContext` reminder.
- **`hooks/rl-release.js`** — new `SubagentStop` hook that releases the dispatch's claim when the subagent ends; checkpointed subagents keep theirs.

### Changed

- **`agents/budget-orchestrator.md`** — dispatch-only: tools cut to `Agent` and `Bash` (only `rl-*.js`), Haiku pinned. It returns `SPLIT:` instead of running implement → review → fix loops, and passes a requested `MODEL:` as the Agent `model` parameter. Normal dispatches now go straight from the main session.
- **`hooks/rl-gate.js`** — a block on a file held by another subagent of the same session now says that subagent is probably still running, so wait for it, instead of suggesting the claim leaked.
- **`hooks/rl-claims.js`** — stores the prompt key on each claim so `rl-release.js` can find it.
- **`docs/settings-example.json`** — gate matcher covers `Agent` and the subagent work tools; adds the `SubagentStop` block.

## [1.3.2] — 2026-11-04

### Fixed

- **`hooks/rl-session-name.js`** — registry updates run under a lock file, so sessions starting at once get different names. A live session keeps its name entry past the one-week expiry. The name is taken from the hook's own result instead of being parsed back out of the message text, and names are JSON-quoted in the message.
- **`hooks/rl-statusline.js`** — reads the usage cache from `~/.claude`, where the extension writes it, also when `CLAUDE_CONFIG_DIR` is set.
- **`hooks/rl-gate.js`** — control characters (newlines, escape sequences) are stripped from the model name before it goes into a block message. The Fable block hint no longer mentions the orchestrator's `MODEL:` line.
- **Agent map** — a ` · ` separator between the status and the session name in the details header.

## [1.3.1] — 2026-11-04

### Added
- **`hooks/rl-session-name.js`** — auto-names each Claude session with a first name, unique across live sessions; `who <Name>` resolves a name to its SendMessage address. Names are shown in the agent map.
- **`hooks/rl-statusline.js`** — shows `Fable:NN%`, read from the usage cache (`limits[]`, `kind: "weekly_scoped"`); hidden when the cache is older than 15 minutes.

### Fixed
- **`hooks/rl-gate.js`** — only plain agent names (`^[A-Za-z0-9_-]+$`) are looked up in the agents directory, so a crafted `subagent_type` cannot steer the file read elsewhere. The agents directory follows `CLAUDE_CONFIG_DIR`. The Fable block message names the real field (`model: "opus"`).

## [1.3.0] — 2026-11-04

### Added — Fable weekly cap
- **`hooks/rl-budget.js`** — reports `fable` in `thresholds` / `current` / `headroom` / `resets_in`, read from the usage endpoint's `limits[]` (`kind: "weekly_scoped"`, `scope.model.display_name`). New env var `CLAUDE_RL_THRESHOLD_FABLE` (default 85).
- **`hooks/rl-gate.js`** — blocks `Task`/`Agent` dispatches that run on Fable once the Fable cap reaches its threshold.
- **`skills/budget-check/SKILL.md`** — per-model headroom rule covers Fable (fall back to `model: "opus"`).
- VS Code extension 1.3.0 — see `vscode-extension/CHANGELOG.md`.

### Fixed
- Sonnet headroom was always 0% used: the endpoint now returns `seven_day_sonnet: null`. `rl-budget.js` and `rl-gate.js` read Sonnet from `limits[]`, falling back to the legacy bucket.
- `rl-gate.js` resolved a dispatch's model by substring-matching `subagent_type`, so roles like `worker` (pinned to Sonnet) never matched. It now uses the dispatch `model` param, else the `model:` line of `~/.claude/agents/<type>.md`.

## [0.4.1] — 2026-05-03

### Documentation
- Top-level README: added `commands/` install step in Quickstart, added `commands/README.md` to the sub-README table, corrected hook count to 9, and documented `rl-schedule-resume.js` plus the `commands/` subtree in the repo layout.
- VS Code extension README: clarified local rebuild flow (`npm install` + `npx vsce package`), added a dedicated "Recompile only" section with a Windows PowerShell command block, and documented how scheduler-based resume (`ScheduleWakeup` / `CronCreate`) integrates through `rl-schedule-resume.js`, `budget-orchestrator`, and `/rl-resume`.
- VS Code extension changelog: recorded the documentation updates under the extension release notes.

## [0.4.0] — 2026-05-03

### Added — auto-resume integration with ScheduleWakeup + CronCreate
- **`hooks/rl-schedule-resume.js`** — new CLI utility. Atomic resume-prep that wires checkpoint + memory-bank + scheduler payload into one validated step. Supports both Claude Code core schedulers via `mode`:
  - `mode: "wakeup"` — emits `{delaySeconds, prompt, reason}` for `ScheduleWakeup`. Bounds `[60, 3600]` (matches the runtime clamp). Best for in-session re-pace ≤ 1h.
  - `mode: "cron"` — emits `{cron, prompt, recurring:false, durable}` for `CronCreate`, with the fire minute nudged off `:00` and `:30` to avoid fleet-spike marks. Bounds `[60, 604800]` (≤ 7 days). Set `durable:true` for cross-session persistence.
  - When `mode` is omitted, emits both feasible shapes plus a `recommendation {mode, why}` so the orchestrator surfaces a side-by-side choice and the user picks.
- **`commands/rl-resume.md`** + **`commands/README.md`** — new slash-command package. `/rl-resume [id]` lists pending checkpoints for the current project and routes the chosen one to the `budget-orchestrator` agent in **resume** mode. Manual counterpart to the SessionStart auto-surface.

### Changed
- **`hooks/rl-session-start.js`** — extended to also scan `~/.claude/rl-sessions/` for the current project on every fresh session start. Pending checkpoints are listed (not consumed) in the `additionalContext` block alongside any consumed handoff. This is the **fallback path** when `ScheduleWakeup` / non-durable `CronCreate` does not fire (e.g. Claude exited before the scheduled wakeup): the next session automatically surfaces the pending checkpoint, and `/rl-resume` or the orchestrator picks it up.
- **`agents/budget-orchestrator.md`** — DEFER mode rewritten to use `rl-schedule-resume.js prepare` as the atomic step, then surface both scheduler options to the user with the helper's recommendation. INIT step notes that the SessionStart hook already auto-surfaces pending checkpoints.
- **`hooks/README.md`** — updated for 9 scripts (was 8), new state-file row for `rl-schedule-resume.js`, expanded SessionStart description.

### Notes
- `memory-bank/progress.md` is a **soft dependency** of `rl-schedule-resume.js prepare`: lazy-created per-project on first use, never created at install time. The resume mechanism itself does not need it — the source of truth remains `~/.claude/rl-sessions/<id>.json`, which the SessionStart hook reads independently.

## [0.3.1] — 2026-04-30

### Documentation
- Top-level README: rewritten Quickstart that installs hooks + skill + agent + VS Code extension in one block. Replaced the two old "Install — VS Code" / "Install — Claude Code hooks" sections with a single "Sub-READMEs" pointer table.
- New `agents/README.md` covering the `budget-orchestrator` install, routing rule, protocol summary, hard rules, and customization knobs.
- New `skills/README.md` covering the `budget-check` skill, decision matrix, and pairing with the gate hook.
- `hooks/README.md` extended to cover all 8 hooks (4 visibility + 4 orchestration), the new state files (`.rl_cache.json`, `rl-sessions/`, `memory-bank/`), and the env-var override knobs.
- README clarifies that the `seven_day_sonnet` field is not in the statusLine input as of Claude Code v2.1.119 — only the VS Code extension sees it.

## [0.3.0] — 2026-04-29

### Added — budget-aware subagent orchestration
- **`hooks/rl-gate.js`** — new `PreToolUse(Task)` hook that hard-blocks subagent spawning when 5-hour or 7-day usage hits 85% (configurable). For Sonnet-typed subagents, also gates on the 7-day Sonnet bucket. Fail-open when the cache file is missing or stale (>15 min). Override via `CLAUDE_RL_THRESHOLD_5H`, `CLAUDE_RL_THRESHOLD_7D`, `CLAUDE_RL_THRESHOLD_SONNET`, `CLAUDE_RL_GATE_DISABLED` env vars.
- **`hooks/rl-budget.js`** — utility script that returns current usage, headroom, max-safe subagent count, reset countdowns, and a one-line reasoning string as JSON. Used by the budget-check skill and the orchestrator agent for planning.
- **`hooks/rl-checkpoint.js`** — suspended-execution ledger. `save` (stdin JSON), `list`, `show <id>`, `consume <id>`. Each checkpoint captures `task_description`, `todos`, `files_modified`, `next_steps`, `blocked_reason`, `resume_after`, plus repo branch and `git status --short`. Stored under `~/.claude/rl-sessions/`.
- **`hooks/rl-memory-bank.js`** — Cline-style 6-file memory bank (`projectbrief.md`, `productContext.md`, `systemPatterns.md`, `techContext.md`, `activeContext.md`, `progress.md`). Commands: `init [path]`, `read [--all]`, `append <file>`. Captures *project* state — pairs with the checkpoint ledger which captures *suspended-execution* state.
- **`skills/budget-check/SKILL.md`** — planning skill the orchestrator invokes before every `Task` call. Returns `{available, current, headroom, max_subagents, resets_in, ...}` and the recommended action. Decision matrix for green / yellow / red zones.
- **`agents/budget-orchestrator.md`** — strict init→plan→execute→checkpoint→resume protocol agent. Adopts the strategy-file pattern from `GreatScottyMac/context-portal` (system-prompt-mandated init+update sequences) and the Cline 6-file memory bank from `cline/cline`. Includes a subagent prompt template that instructs subagents to call `rl-checkpoint.js save` if the gate fires mid-flight.
- **`docs/settings-example.json`** — adds the `PreToolUse(Task) → rl-gate.js` wiring.

### Prior art added to credits
- [`cline/cline`](https://github.com/cline/cline) (Apache-2.0) — 6-file memory-bank hierarchy.
- [`GreatScottyMac/context-portal`](https://github.com/GreatScottyMac/context-portal) (MIT) — strategy-file pattern for forced init/update.

### Notes
- This is a strict superset of the existing rate-limit visibility features. The original 4 hooks (`rl-statusline`, `rl-warn`, `rl-stop-failure`, `rl-session-start`) and the VS Code extension are unchanged.
- Default per-agent budget cost is 5% of the 5-hour window — override via `CLAUDE_RL_PER_AGENT_5H_PCT`. Tune up if you observe agents costing more.
- The orchestrator agent is opt-in: invoke it explicitly via `Task` with `subagent_type: budget-orchestrator`. The gate hook fires for all `Task` calls regardless.

## [0.2.5] — 2026-04-29

### Documented
- Claude Code v2.1.119 statusLine JSON input exposes only `rate_limits.five_hour` and `rate_limits.seven_day` — no `seven_day_sonnet`. Verified by dumping the live input shape. The CLI `rl-statusline.js` hook code is forward-compatible (reads the field if present) but the bar will only render `Sonnet:NN%` once Claude Code starts emitting it. The VS Code extension is unaffected — it polls the OAuth endpoint directly which does return Sonnet data. See `hooks/README.md`.

## [0.2.4] — 2026-04-29

### CLI hooks

### Added
- `hooks/rl-statusline.js` now reads `rate_limits.seven_day_sonnet.used_percentage` from the statusLine input and displays `Sonnet:NN%` between the `7d` and the countdown. Mirrors the VS Code extension v1.2.2 change. Field is optional — older Claude Code versions that do not emit it just fall through.

## [0.2.3] — 2026-04-29

### VS Code extension — `1.2.2`

### Added
- Status bar text now displays `Sonnet:NN%` (7-day Claude Sonnet utilization) alongside `5h:NN%` and `7d:NN%`. The data was already retrieved and shown in the tooltip — this just promotes it to the bar so it matches the `Account & Usage` panel.

## [0.2.2] — 2026-04-29

### VS Code extension — `1.2.1` (no code change, packaging only)

### Added
- Bundled `README.md` and `CHANGELOG.md` inside the VSIX so VS Code's Extensions view shows them on the extension's detail page.
- `repository`, `homepage`, `bugs`, and `license` fields in `package.json` so the marketplace UI links resolve correctly.

## [0.2.1] — 2026-04-29

### VS Code extension — `1.2.1`

### Fixed
- **HTTP 401 from `/api/oauth/usage`** — Anthropic now requires the `anthropic-beta: oauth-2025-04-20` header in addition to `Authorization: Bearer <token>`. Without it, the endpoint returns `{"type":"authentication_error","message":"OAuth authentication is currently not supported."}`. Header is now sent on every request. The endpoint URL and response shape are unchanged.

### Notes
- The misleading 401 message ("OAuth authentication is currently not supported") really means "OAuth requires the beta header." Anthropic has not documented this.
- Source: research thread checked against `ohugonnot/claude-code-statusline`, `bartleby/claude-statusline`, `allthingsclaude/bar`, `taras-mrtn/ccbar` — all carry the same beta header.

## [0.2.0] — 2026-04-29

### VS Code extension — `1.2.0`

### Added
- **Disk cache** at `~/.claude/.rl_cache.json` (1-hour TTL) so the status bar shows last-known-good data immediately on activation, even if VS Code was reloaded or the endpoint is currently rate-limiting.
- **Staggered first poll** (5s after activation) to avoid all VS Code windows hitting the endpoint simultaneously when multiple windows are opened or restored.
- **Soft cooldown UI** when no cache exists and the endpoint returns HTTP 429 — shows `$(clock) Claude RL: cooling down (Nm)` with normal background instead of a hard error.

### Changed
- **Default backoff on HTTP 429** bumped from 5 minutes to 10 minutes when the endpoint does not provide a `Retry-After` header. The community usage endpoint appears to have aggressive throttling and 5 minutes was not long enough.
- Activation no longer shows "Loading…" if cached data is available; renders cached data instantly.

### Notes
The flag-file bridge for the Claude Code CLI hooks (`~/.claude/.rl_warn`) is unchanged in this release.

## [0.1.0] — 2026-04-29

### Added
- **VS Code extension** (`vscode-extension/`) — status bar item showing 5-hour, 7-day, and 7-day Sonnet usage with reset countdown. Polls `api.anthropic.com/api/oauth/usage` using the OAuth token from `~/.claude/.credentials.json`. Default poll 300s, configurable 120–1800s. HTTP 429 backoff honors `Retry-After`. Cache-on-failure prevents status bar flapping.
- **`hooks/rl-statusline.js`** — `statusLine` hook for the Claude Code CLI. Renders `5h:NN% 7d:NN% ↺countdown` and inlines the [caveman](https://github.com/JuliusBrussee/caveman) plugin's mode indicator. Writes `~/.claude/.rl_warn` flag at ≥80% usage.
- **`hooks/rl-warn.js`** — `UserPromptSubmit` hook. Injects a warning into Claude's context when the rate-limit flag is set. 10-minute auto-snooze between warnings.
- **`hooks/rl-stop-failure.js`** — `StopFailure(rate_limit)` hook. Parses the current session JSONL → extracts active todos and recently modified files → writes `~/.claude/rl-handoff.json` for the next session to pick up. Sends a Windows balloon notification.
- **`hooks/rl-session-start.js`** — `SessionStart(startup)` hook. Replays a saved handoff (<8h old, same project) into the new session via `additionalContext` injection, then deletes the handoff file (one-shot).
- **`docs/settings-example.json`** — snippet to merge into `~/.claude/settings.json` to wire all four hooks.
- README, LICENSE (MIT), `.gitignore`, sub-READMEs for `vscode-extension/` and `hooks/`.

### Attribution
Patterns and the OAuth usage endpoint discovery come from three upstream projects, all MIT-licensed:
- [`ohugonnot/claude-code-statusline`](https://github.com/ohugonnot/claude-code-statusline)
- [`elb-pr/claudikins-automatic-context-manager`](https://github.com/elb-pr/claudikins-automatic-context-manager)
- [`karthiknitt/smart_resume`](https://github.com/karthiknitt/smart_resume)

Per-file `// Adapted from:` headers and the README credits table identify which patterns came from which project.
