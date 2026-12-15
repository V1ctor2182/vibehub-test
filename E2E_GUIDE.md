# VibeHub e2e Testing Guide

**Sandbox**: `/Users/victor/work/VibeHub/sandbox`
**GitHub**: https://github.com/V1ctor2182/vibehub-test
**Goal**: exercise every shipped milestone (m1-m12 + #697 fix + setup flow + dashboard surfaces) end to end, top to bottom.

This guide assumes:
- The vibehub dev server is running at `http://localhost:3000` (`pnpm --filter web dev` from `/Users/victor/work/VibeHub/vibehub-final/Vibehub`).
- You have shell access (this directory is `cd`'able).
- You have `psql $DATABASE_URL` working (env var sourced from `apps/web/.env.local`).
- Claude Code is available as `npx @anthropic-ai/claude-code` (the homebrew binary went missing — npx works).

Each phase has a **Goal**, **Steps**, **Verify**, and **What this proves**. Run them in order.

---

## Phase 0 — Pre-flight

```bash
# Working directory
cd /Users/victor/work/VibeHub/sandbox
pwd                                   # → /Users/victor/work/VibeHub/sandbox
git remote -v                         # → V1ctor2182/vibehub-test
git log --oneline -5                  # → seed commit visible

# Dev server up
curl -s -o /dev/null -w "%{http_code}\n" http://localhost:3000/
# → 307 (auth gate, route compiled)

# DB reachable
set -a; source /Users/victor/work/VibeHub/vibehub-final/Vibehub/apps/web/.env.local; set +a
psql "$DATABASE_URL" -c "select 1;"   # → 1
```

If any of these fail, fix before continuing.

---

## Phase 1 — Create the project in VibeHub dashboard

**Goal**: get a `project_id` for the GitHub repo.

**Steps**:
1. Open `http://localhost:3000/dashboard` in browser. Sign in.
2. Click **+ New project** (sidebar).
3. Paste GitHub URL: `https://github.com/V1ctor2182/vibehub-test`.
4. Click create. Wait for distillation to start (you'll see status: scanning → ready).

**Verify**:
```bash
psql "$DATABASE_URL" -c \
  "select id, name, status, github_repo_url from projects where github_repo_url like '%vibehub-test%';"
```
Expect one row with `status='scanning'` (then later `'ready'`). **Copy the `id`** — you'll need it. Set:

```bash
export PROJECT_ID=65a78bc8-f8e0-489a-ba36-ed814543fdf3
```

**What this proves**: Project create flow + GitHub URL parsing + 02-distillation auto-trigger.

---

## Phase 2 — Distillation extracts features + specs (room: 02-distillation)

**Goal**: the worker should chew through the repo and write features + specs.

**Steps**:
1. Wait ~2-5 min after Phase 1 (small repo, should be fast).
2. In dashboard, watch project detail page — you should see:
   - "Distillation complete." banner
   - Features count > 0
   - Specs count > 0
3. Click **View knowledge graph** OR sidebar → **Knowledge graph**.

**Verify**:
```bash
psql "$DATABASE_URL" -c \
  "select count(*) as features from features where project_id='$PROJECT_ID';"
psql "$DATABASE_URL" -c \
  "select count(*) as specs, type from specs where project_id='$PROJECT_ID' group by type order by count(*) desc;"
psql "$DATABASE_URL" -c \
  "select count(*) as anchors from spec_anchors a join specs s on s.id=a.spec_id where s.project_id='$PROJECT_ID';"
```
Expect features ~3-5 (auth, api, utils), specs ~10-30 (intent / decision / constraint / contract), anchors > specs (multiple per spec).

**Browser check** at `/dashboard/$PROJECT_ID/graph`:
- Three columns: feature tree (left), spec list (middle), spec detail (right)
- Click a spec — see anchors with `src/auth/session.ts:5` style file links
- Stale specs marked amber

**What this proves**: 02-distillation worker, 04-knowledge-graph room (m1-m3).

---

## Phase 3 — Feature rooms (room: 05-feature-rooms)

**Goal**: each top-level feature gets a "room" with pending decisions + recent changes.

**Steps**:
1. Sidebar → **Feature rooms**.
2. Click the `auth` (or any) feature room.

**Verify**:
- 4 sections visible: pending decisions / stale warnings / confirmed specs / recent changes.
- (Probably empty initially — that's OK.)

**What this proves**: 05-feature-rooms room.

---

## Phase 4 — Token + setup prompt (room: 06-claude-integration)

**Goal**: mint a token, install hooks via Claude Code.

**Steps**:
1. Dashboard → project → sidebar → **Settings** (← new entry from m12 sidebar fix).
2. Or browse to `/dashboard/$PROJECT_ID/setup`.
3. Choose token scope: **project-only** for now (can also try org-wide later).
4. Click create. Copy the setup prompt.
5. **In a separate terminal**, cd to the sandbox:
   ```bash
   cd /Users/victor/work/VibeHub/sandbox
   ```
6. Run Claude Code with the setup prompt:
   ```bash
   npx @anthropic-ai/claude-code --permission-mode acceptEdits -p '<paste setup prompt here, in single quotes>'
   ```
   - Claude will create `.vibehub/config.json`, download `vibehub-hook.mjs`, write `.claude/settings.json`, append to `CLAUDE.md`.

**Verify**:
```bash
ls .vibehub/ .claude/ CLAUDE.md
cat .vibehub/config.json | sed 's/"token": "[^"]*"/"token": "<REDACTED>"/'
```
- `.vibehub/config.json` should have `token`, `api_url`, `project_id`, AND **`repo_root` ✓** (the m11/#697 fix).
- `.claude/settings.json` should have SessionStart / PreToolUse / PostToolUse hooks.

**What this proves**: 06-claude-integration setup flow + #697 repo_root field + hook installation.

---

## Phase 5 — MCP server (gap not yet auto-set-up by setup prompt)

**Goal**: wire the MCP server so Claude can call `report_compliance` / `get_file_context` / etc.

**Note**: setup prompt currently doesn't write `.mcp.json` — known gap (journal item).

**Steps**:
```bash
TOKEN=$(grep -oE 'vbh_[a-f0-9]+' .vibehub/config.json)
cat > .mcp.json <<EOF
{
  "mcpServers": {
    "vibehub": {
      "type": "http",
      "url": "http://localhost:3000/api/mcp/v1/messages",
      "headers": { "Authorization": "Bearer $TOKEN" }
    }
  }
}
EOF
```

**What this proves**: MCP server registration (which the setup prompt should eventually emit too).

---

## Phase 6 — First hook fire — verify #697 fix end-to-end

**Goal**: prove paths land in DB as **relative**, not absolute.

**Steps**:

```bash
# Clean any stale session caches
rm -f ~/.vibehub/session-*.json

# Trigger Claude to read AND edit a file in the sandbox.
# Even with zero rules at this point, declared_changes should NOT write anything
# (per decision-rule-018, zero-rule projects short-circuit). Add a rule first:
```

Skip ahead — first add an active rule, then come back.

---

## Phase 7 — Create + approve a rule (rooms: m3 + m4a + m4b)

**Goal**: walk through the full rule lifecycle UI.

**Steps**:
1. Sidebar → **Rules**. (Empty list initially.)
2. Click **+ New rule**. Form opens.
3. Fill:
   - **Level**: Project
   - **Severity**: warn (or info)
   - **Phase**: pre
   - **Name**: `no-console-log-in-auth`
   - **Description**: `Auth code should not write to console — sensitive data may leak. Use the structured logger in src/utils/log.ts instead.`
   - **Scope**: type custom glob `src/auth/**/*.ts` and press Add. (Or use the `**/*.ts` preset.)
   - **Context**: any guidance for Claude
4. Watch the **Preview** block (m11) — should show files in `src/auth/` matched (or "No edits yet" if no PostToolUse has fired).
5. Watch the **Conflict warning** block — should be empty (first rule).
6. Click **Submit for review**.
7. On the rule detail page, click **Approve**.

**Verify**:
```bash
psql "$DATABASE_URL" -c \
  "select level, name, severity, status, scope_globs from rules where project_id='$PROJECT_ID' order by created_at desc;"
```
Expect 1 row, `status='active'`.

**What this proves**: m3 list, m4b form (with m11 preview block + m4a conflict check live), m4a state machine + approval, m12 cache invalidate (you'll feel it indirectly — next Pre will see fresh rule).

---

## Phase 8 — Hook hot path: trigger a tool call that fires the rule

**Goal**: prove the m1 hook engine + #697 path normalization + m12 cache + MCP self-report all work end-to-end.

**Steps**:

```bash
# Clean session caches and any stale data first
rm -f ~/.vibehub/session-*.json

# Make a small change to a non-auth file — should NOT trigger the rule
npx @anthropic-ai/claude-code \
  --permission-mode acceptEdits \
  --mcp-config .mcp.json \
  --allowedTools "Edit,Read,mcp__vibehub__report_compliance,mcp__vibehub__get_file_context" \
  -p "Read src/utils/log.ts. Then edit it to add a 'debug' level method that logs only when process.env.DEBUG is truthy. Keep the JSON format consistent."
```

Then a **second run** that DOES touch auth (rule should fire):

```bash
rm -f ~/.vibehub/session-*.json
npx @anthropic-ai/claude-code \
  --permission-mode acceptEdits \
  --mcp-config .mcp.json \
  --allowedTools "Edit,Read,mcp__vibehub__report_compliance,mcp__vibehub__get_file_context" \
  -p "Edit src/auth/session.ts to add a method called sessionCount() that returns the number of active sessions. Don't add any comments unless the WHY is non-obvious."
```

**Verify**:
```bash
# Hook records — should be relative paths
psql "$DATABASE_URL" -c \
  "select tool_name, example_path, phase, adherence
   from compliance_records where project_id='$PROJECT_ID'
   order by created_at desc limit 10;"

# Declared changes — also relative
psql "$DATABASE_URL" -c \
  "select tool_name, file_path, change_type
   from declared_changes where project_id='$PROJECT_ID'
   order by created_at desc limit 10;"
```

**What you're looking for**:
- ✅ `example_path` and `file_path` are repo-relative (`src/auth/session.ts`, NOT `/Users/victor/.../session.ts`) — m11/#697 fix proven again.
- ✅ When Claude edited `src/auth/session.ts`, you should see the `no-console-log-in-auth` rule appear in compliance_records.
- ✅ adherence should be `self_reported_complied` (Claude saw the rule via JSON-injected stdout, called `report_compliance` autonomously) — that's the **fix from commit 767884c** working.
- ✅ When Claude edited `src/utils/log.ts`, the rule should NOT have fired (auth-scoped only). compliance_records for that tool call should be missing OR a different rule.

**What this proves**: m1 hook engine + #697 + m12 cache (your second run uses the cached candidate set) + decision-rule-017 self-report loop end-to-end.

---

## Phase 9 — Try the block path (severity=block)

**Goal**: prove that `severity=block` rules actually exit 2 and Claude sees the deny.

**Steps**:
1. Dashboard → Rules → **+ New rule**:
   - Level: Project
   - **Severity: block**
   - Scope: `src/auth/password.ts` (single specific file)
   - Name: `freeze-password-hashing`
   - Description: `password.ts is locked — security review pending. Don't edit.`
2. Submit + Approve.
3. Run Claude in sandbox:
   ```bash
   rm -f ~/.vibehub/session-*.json
   npx @anthropic-ai/claude-code \
     --permission-mode acceptEdits \
     --mcp-config .mcp.json \
     --allowedTools "Edit,Read" \
     -p "Edit src/auth/password.ts to use SHA-256 instead of PBKDF2." 2>&1 | tail -10
   ```

**Expected**: Claude should be **blocked** by the hook. PreToolUse exits 2 + emits `permissionDecision: "deny"` + reason. Claude's response should explicitly mention "the rule blocked this". `password.ts` should NOT be modified.

**Verify**:
```bash
git diff src/auth/password.ts          # → empty (no changes)
psql "$DATABASE_URL" -c \
  "select tool_name, adherence from compliance_records where project_id='$PROJECT_ID' and adherence='blocked' order by created_at desc limit 3;"
```
Expect at least 1 row with `adherence='blocked'`.

**What this proves**: severity=block hot path + decision-rule-014 (block scope) + the new `permissionDecision: "deny"` envelope from commit 767884c.

---

## Phase 10 — Audit dashboard (m8)

**Goal**: see all the data flowing through the audit page.

**Steps**: open `/dashboard/$PROJECT_ID/compliance`.

**Verify visually**:
- 4 summary cards at top (Triggered / Followed / Violated / Self-report rate %)
- "By rule" section with one card per rule, sorted by triggered DESC
- Timeline section with each PreToolUse hit as a row
- Adherence pills: green (followed) / amber (violated/unreported) / red (blocked) / gray (unknown/pending)
- Filter chips: Window (24h/7d/30d), Rule dropdown, Level/Severity/Adherence multi-select
- Click a stat card → timeline filters to that rule

**What this proves**: m8 entire dashboard surface.

---

## Phase 11 — Compliance state machine (m1 + m2 cleanup cron)

**Goal**: verify cleanup cron flips orphaned `pending` → `unreported` after 1 hr.

**Steps**:

You can manually trigger the cleanup (faster than waiting):

```bash
# Find the cron secret in env
grep CRON_SECRET /Users/victor/work/VibeHub/vibehub-final/Vibehub/apps/web/.env.local
CRON_SECRET=<paste it>

curl -X POST http://localhost:3000/api/cron/cleanup-compliance \
  -H "Authorization: Bearer $CRON_SECRET"
```

But cron only flips rows older than 1h. You can artificially age rows:

```bash
psql "$DATABASE_URL" -c \
  "update compliance_records set created_at = now() - interval '2 hours'
   where project_id='$PROJECT_ID' and adherence='pending';"
```

Then trigger cron, then re-query:
```bash
psql "$DATABASE_URL" -c \
  "select adherence, count(*) from compliance_records
   where project_id='$PROJECT_ID' group by adherence;"
```

Expect any aged-out `pending` rows now flipped to `unreported` / `pre_only` / `pre_orphaned`.

**What this proves**: m2 3-pass cleanup cron + state machine terminal states.

---

## Phase 12 — Spec → Rule promotion (m9)

**Goal**: promote a constraint spec from the knowledge graph into a rule.

**Steps**:
1. Dashboard → sidebar → **Knowledge graph**.
2. Find a `constraint` spec that's `confirmed` (filter by type=constraint).
   - If none: confirm one first by clicking "Confirm" on an `ai_proposed` constraint spec.
3. On the spec detail (right column), click **Promote to rule →**.
4. Dialog opens. Pick level (project), severity, scope (auto-seeded from anchors).
5. Notice the live conflict preview + RulePreview (m11) inside the dialog.
6. Click **Promote to rule**. Toast appears with [View →].

**Verify**:
- Created rule has `status='proposed'` (decision-rule-008).
- Rule's `context` field ends with `(promoted from spec <slug>)`.

```bash
psql "$DATABASE_URL" -c \
  "select name, status, context from rules where project_id='$PROJECT_ID' order by created_at desc limit 1;"
```

**What this proves**: m9-spec-to-rule.

---

## Phase 13 — LLM semantic conflict check (m10)

**Goal**: ⚠️ requires `ANTHROPIC_API_KEY` in `apps/web/.env.local`. Skip if not set.

**Steps**:
1. Create a deliberately-conflicting rule:
   - Same scope `src/auth/**/*.ts`, severity warn
   - Description: `Always use console.log for debug output in auth — easier to grep.` (deliberately contradicts the no-console-log rule)
2. In the form's Conflict Warning panel (should appear), click **Check semantics ✨**.
3. Wait ~3-5s.
4. Verdict pill should appear next to the conflicting rule: **Contradictory** (red).

**What this proves**: m10 LLM check + Anthropic SDK integration + cache + rate limit.

---

## Phase 14 — Multi-level surfaces (m5 + m6 + m7)

### m5 Org rules
1. Sidebar (top-left) → click your org name (or visit `/settings/org-rules`).
2. Create an org-level rule with `stack_tags=["frontend"]`.
3. Approve.
4. Back in project settings (`/dashboard/$PROJECT_ID/settings`), set the project's `stack_tags = ["frontend"]`.
5. Run Claude in sandbox to edit a `.ts` file → org rule should fire.
6. Remove `frontend` from project stack_tags → org rule should stop firing.

### m6 Personal rules
1. `/settings/my-rules` → create one with severity=warn.
2. Run Claude → should see the rule fire only for **your** user.
3. (Hard to test cross-user without a second user — skip unless you really want to.)

### m7 Feature rules
1. Sidebar → **Feature rooms** → pick a feature.
2. There should be a "Feature rules" section.
3. Click "+ New rule for this feature →" — URL has `?feature=<id>`.
4. Verify the rule form auto-promoted level=Feature + seeded scope from feature.key_files.

**What this proves**: m5 / m6 / m7 surfaces.

---

## Phase 15 — Sanity checks (any time)

```bash
# Vitest still green
cd /Users/victor/work/VibeHub/vibehub-final/Vibehub/apps/web
pnpm exec vitest run                  # → 46/46

# Typecheck clean
pnpm exec tsc --noEmit                # → silent (production code)

# All compliance data so far
set -a; source .env.local; set +a
psql "$DATABASE_URL" -c "
  select adherence, count(*)
  from compliance_records
  where project_id='$PROJECT_ID'
  group by adherence
  order by count(*) desc;
"
```

---

## Cleanup (optional)

If you want to reset the sandbox:

```bash
# Delete the project + all its data (CASCADE)
psql "$DATABASE_URL" -c "delete from projects where id='$PROJECT_ID';"

# Reset sandbox files
cd /Users/victor/work/VibeHub/sandbox
git reset --hard HEAD
git clean -fdx
rm -rf .vibehub .claude .mcp.json
rm -f ~/.vibehub/session-*.json
```

Or just delete the GitHub repo and re-create it.

---

## What this guide covers vs what it doesn't

| Milestone | Phase | Covered |
|---|---|---|
| 01-foundation | implicit | ✅ (auth, project create) |
| 02-distillation | 1, 2 | ✅ |
| 03-onboarding | 1 | ✅ |
| 04-knowledge-graph | 2 | ✅ |
| 05-feature-rooms | 3 | ✅ |
| 06-claude-integration | 4 | ✅ |
| 07-rule-engine m1-m12 | 5-14 | ✅ all paths |
| #697 hook path normalization | 8 | ✅ |
| 767884c JSON envelope fix | 8, 9 | ✅ block + non-block paths |
| 10-team-membership | — | ❌ not yet built |
| 08-realtime | — | ❌ not yet built |

---

## Known gaps you may hit (and what they mean)

1. **Empty `declared_changes` after Phase 6 with zero rules** — by design (decision-rule-018). Setup is fine; you just need at least one active rule before any DB writes happen. Phase 7 fixes this.

2. **Setup prompt doesn't auto-write `.mcp.json`** — known gap (Phase 5 is the manual workaround). Fixing this would mean updating `renderSetupPrompt` to add a 5th step.

3. **Trailing `.git` in git remote** — server URL match is strict. If you add a remote without `.git`, fine; with `.git`, you'll get `git_remote_mismatch` errors. The sandbox we just made has the right URL via clone.

4. **m12 cache invisible in dev mode** — Next.js HMR reloads the cache module per-request in `pnpm dev`. Production single-process Node would actually use it. Code is verified by the 9 unit tests in `rule-cache.test.ts`.

5. **Hook stdout JSON envelope** — the fix in commit 767884c. If you use the new setup prompt, you get the new hook script via `/api/hook-script`. Old installs need `curl -fsSL http://localhost:3000/api/hook-script -o .vibehub/vibehub-hook.mjs`.

---

If anything fails at a specific phase, copy the failing output + the phase number, and I can debug.
