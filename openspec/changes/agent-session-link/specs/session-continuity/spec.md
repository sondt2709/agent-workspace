## MODIFIED Requirements

### Requirement: Usage limits
awd SHALL read the usage windows of the statusline (`rate_limits.five_hour` and `rate_limits.seven_day`, `used_percentage` and `resets_at` in Unix seconds) from `usage.json` of the session, which `aw-statusline` writes. A StopFailure with the error `rate_limit` SHALL pause the task: `usage_limit_weekly` when the 7-day window is at 100 % or the reset is more than 24 h away, else `usage_limit`, with `resumes_at` = the reset time when known. When Claude Code continues by itself (the Notification `quota_auto_resume_fired`, or the next prompt or tool event), AW SHALL write `task.resumed`. AW SHALL send no text and no key to the session for a usage limit: no continue notice and no Enter. At `resumes_at`, the owner device SHALL send one push "Usage limit reset: <key>" and the task SHALL show "Resume session". The gate "Continue after usage limit" and the pause `continue_cap` SHALL NOT be opened any more.

#### Scenario: 5-hour limit
- **WHEN** the statusline has `five_hour.used_percentage` 100 and `resets_at` in 2 h, and a StopFailure `rate_limit` arrives
- **THEN** the task has the pause `usage_limit` with `resumes_at` at the reset, and AW sends no text at the reset

#### Scenario: Weekly limit
- **WHEN** the 7-day window is at 100 % with a reset in 3 days, and a StopFailure `rate_limit` arrives
- **THEN** the pause is `usage_limit_weekly`, at the reset the person gets one push, and the session gets no input until the person selects "Resume session"

#### Scenario: Stale auto resume
- **WHEN** Claude Code sends the Notification `quota_auto_resume_stale` in tmux
- **THEN** AW presses no key

### Requirement: Agent errors
A StopFailure with another error SHALL pause the task `agent_error` with `needs_human` true and SHALL send one push. AW SHALL send no retry notice. The task SHALL show "Resume session"; the resume SHALL deliver the continue notice of "Resume of a stopped session".

#### Scenario: Server error
- **WHEN** a StopFailure `server_error` arrives
- **THEN** the task has the pause `agent_error` with `needs_human` true, and no notice reaches the session before the person selects "Resume session"
