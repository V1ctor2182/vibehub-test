# VibeHub 端到端测试指南

**沙盒目录**：`/Users/victor/work/VibeHub/sandbox`
**GitHub 仓库**：https://github.com/V1ctor2182/vibehub-test
**目标**：自上而下、端到端地跑通已交付的每一个 milestone（m1-m12 + #697 修复 + setup 流程 + dashboard 各页面）。

本指南假设：
- VibeHub 开发服务器已运行在 `http://localhost:3000`（在 `/Users/victor/work/VibeHub/vibehub-final/Vibehub` 下执行 `pnpm --filter web dev`）。
- 你拥有 shell 访问权限（可 `cd` 到本目录）。
- `psql $DATABASE_URL` 可以正常连接（环境变量从 `apps/web/.env.local` 加载）。
- Claude Code 可以通过 `npx @anthropic-ai/claude-code` 使用（homebrew 安装的二进制丢失了 —— npx 方式可用）。

每个阶段包含 **目标**、**步骤**、**验证** 和 **本阶段证明了什么**。请按顺序执行。

---

## 阶段 0 — 前置检查

```bash
# 工作目录
cd /Users/victor/work/VibeHub/sandbox
pwd                                   # → /Users/victor/work/VibeHub/sandbox
git remote -v                         # → V1ctor2182/vibehub-test
git log --oneline -5                  # → 看到 seed commit

# 开发服务器
curl -s -o /dev/null -w "%{http_code}\n" http://localhost:3000/
# → 307（鉴权拦截，路由已编译）

# 数据库连通
set -a; source /Users/victor/work/VibeHub/vibehub-final/Vibehub/apps/web/.env.local; set +a
psql "$DATABASE_URL" -c "select 1;"   # → 1
```

任何一步失败，都先解决再继续。

---

## 阶段 1 — 在 VibeHub dashboard 中创建项目

**目标**：为 GitHub 仓库拿到一个 `project_id`。

**步骤**：
1. 浏览器打开 `http://localhost:3000/dashboard`，登录。
2. 点击侧边栏 **+ New project**。
3. 粘贴 GitHub URL：`https://github.com/V1ctor2182/vibehub-test`。
4. 点击创建。等待蒸馏（distillation）开始（你会看到状态：scanning → ready）。

**验证**：
```bash
psql "$DATABASE_URL" -c \
  "select id, name, status, github_repo_url from projects where github_repo_url like '%vibehub-test%';"
```
应当看到一行，`status='scanning'`（之后会变成 `'ready'`）。**复制 `id`** —— 后面要用。设置：

```bash
export PROJECT_ID=65a78bc8-f8e0-489a-ba36-ed814543fdf3
```

**本阶段证明了什么**：项目创建流程 + GitHub URL 解析 + 02-distillation 自动触发。

---

## 阶段 2 — 蒸馏抽取 features 和 specs（room：02-distillation）

**目标**：worker 应当啃完仓库并写入 features 和 specs。

**步骤**：
1. 阶段 1 之后等大约 2-5 分钟（仓库小，应该很快）。
2. 在 dashboard 项目详情页中，你应当看到：
   - "Distillation complete." 横幅
   - Features 数 > 0
   - Specs 数 > 0
3. 点击 **View knowledge graph**，或者侧边栏 → **Knowledge graph**。

**验证**：
```bash
psql "$DATABASE_URL" -c \
  "select count(*) as features from features where project_id='$PROJECT_ID';"
psql "$DATABASE_URL" -c \
  "select count(*) as specs, type from specs where project_id='$PROJECT_ID' group by type order by count(*) desc;"
psql "$DATABASE_URL" -c \
  "select count(*) as anchors from spec_anchors a join specs s on s.id=a.spec_id where s.project_id='$PROJECT_ID';"
```
预期：features ~3-5（auth、api、utils），specs ~10-30（intent / decision / constraint / contract），anchors > specs（每条 spec 多个）。

**浏览器检查** `/dashboard/$PROJECT_ID/graph`：
- 三栏布局：feature 树（左）、spec 列表（中）、spec 详情（右）
- 点一条 spec —— 看到形如 `src/auth/session.ts:5` 的文件锚点链接
- 过期（stale）的 spec 标为琥珀色

**本阶段证明了什么**：02-distillation worker、04-knowledge-graph room（m1-m3）。

---

## 阶段 3 — Feature rooms（room：05-feature-rooms）

**目标**：每个顶层 feature 都拥有一个"room"，含待决策项 + 最近变更。

**步骤**：
1. 侧边栏 → **Feature rooms**。
2. 点击 `auth`（或任一）feature room。

**验证**：
- 看到 4 个区块：pending decisions / stale warnings / confirmed specs / recent changes。
- （初始可能为空 —— 没关系。）

**本阶段证明了什么**：05-feature-rooms room。

---

## 阶段 4 — Token + setup prompt（room：06-claude-integration）

**目标**：生成 token，通过 Claude Code 安装 hooks。

**步骤**：
1. Dashboard → 项目 → 侧边栏 → **Settings**（← m12 侧边栏修复后新增的入口）。
2. 或者直接访问 `/dashboard/$PROJECT_ID/setup`。
3. 选择 token scope：先用 **project-only**（之后也可以试 org-wide）。
4. 点击创建。复制 setup prompt。
5. **在另一个终端窗口** cd 到沙盒：
   ```bash
   cd /Users/victor/work/VibeHub/sandbox
   ```
6. 用 setup prompt 运行 Claude Code：
   ```bash
   npx @anthropic-ai/claude-code --permission-mode acceptEdits -p '<在这里粘贴 setup prompt，用单引号包住>'
   ```
   - Claude 会创建 `.vibehub/config.json`、下载 `vibehub-hook.mjs`、写入 `.claude/settings.json`，并追加内容到 `CLAUDE.md`。

**验证**：
```bash
ls .vibehub/ .claude/ CLAUDE.md
cat .vibehub/config.json | sed 's/"token": "[^"]*"/"token": "<REDACTED>"/'
```
- `.vibehub/config.json` 应包含 `token`、`api_url`、`project_id`，**以及 `repo_root` ✓**（m11/#697 修复）。
- `.claude/settings.json` 应包含 SessionStart / PreToolUse / PostToolUse 钩子。

**本阶段证明了什么**：06-claude-integration setup 流程 + #697 repo_root 字段 + hook 安装。

---

## 阶段 5 — MCP 服务器（setup prompt 暂不会自动配置的缺口）

**目标**：接好 MCP server，让 Claude 可以调用 `report_compliance` / `get_file_context` 等。

**说明**：当前 setup prompt 不会写 `.mcp.json` —— 这是已知缺口（journal 已记录）。

**步骤**：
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

**本阶段证明了什么**：MCP server 注册（之后 setup prompt 也应该自动产出这一步）。

---

## 阶段 6 — 第一次 hook 触发 —— 端到端验证 #697 修复

**目标**：证明路径以**相对路径**形式落库，而不是绝对路径。

**步骤**：

```bash
# 清理任何过期的 session 缓存
rm -f ~/.vibehub/session-*.json

# 让 Claude 在沙盒中读并改一个文件。
# 此时还没有任何 rule，declared_changes 不应写入任何记录
#（按 decision-rule-018，零规则项目会短路）。要先加一条规则。
```

跳过这一步 —— 先加一条 active rule，再回来。

---

## 阶段 7 — 创建并审批一条规则（rooms：m3 + m4a + m4b）

**目标**：跑通完整规则生命周期 UI。

**步骤**：
1. 侧边栏 → **Rules**。（初始为空。）
2. 点击 **+ New rule**。表单打开。
3. 填写：
   - **Level**：Project
   - **Severity**：warn（或 info）
   - **Phase**：pre
   - **Name**：`no-console-log-in-auth`
   - **Description**：`Auth code should not write to console — sensitive data may leak. Use the structured logger in src/utils/log.ts instead.`
   - **Scope**：输入自定义 glob `src/auth/**/*.ts`，按 Add。（或用 `**/*.ts` 预设。）
   - **Context**：写给 Claude 的任意指引
4. 观察 **Preview** 区块（m11）—— 应该显示匹配到 `src/auth/` 下的文件（如果还没 PostToolUse 触发过，则显示 "No edits yet"）。
5. 观察 **Conflict warning** 区块 —— 应该为空（这是第一条规则）。
6. 点击 **Submit for review**。
7. 在规则详情页点击 **Approve**。

**验证**：
```bash
psql "$DATABASE_URL" -c \
  "select level, name, severity, status, scope_globs from rules where project_id='$PROJECT_ID' order by created_at desc;"
```
预期 1 行，`status='active'`。

**本阶段证明了什么**：m3 列表、m4b 表单（含 m11 preview 区块 + m4a 实时冲突检测）、m4a 状态机 + 审批、m12 缓存失效（你会间接感受到 —— 下一次 Pre 会看到新规则）。

---

## 阶段 8 — Hook 热路径：触发会命中规则的工具调用

**目标**：端到端证明 m1 hook engine + #697 路径归一化 + m12 缓存 + MCP 自报告全部工作。

**步骤**：

```bash
# 先清理 session 缓存和过期数据
rm -f ~/.vibehub/session-*.json

# 改一个非 auth 文件 —— 不应触发规则
npx @anthropic-ai/claude-code \
  --permission-mode acceptEdits \
  --mcp-config .mcp.json \
  --allowedTools "Edit,Read,mcp__vibehub__report_compliance,mcp__vibehub__get_file_context" \
  -p "Read src/utils/log.ts. Then edit it to add a 'debug' level method that logs only when process.env.DEBUG is truthy. Keep the JSON format consistent."
```

然后**第二次跑**，这次会动 auth（规则应当触发）：

```bash
rm -f ~/.vibehub/session-*.json
npx @anthropic-ai/claude-code \
  --permission-mode acceptEdits \
  --mcp-config .mcp.json \
  --allowedTools "Edit,Read,mcp__vibehub__report_compliance,mcp__vibehub__get_file_context" \
  -p "Edit src/auth/session.ts to add a method called sessionCount() that returns the number of active sessions. Don't add any comments unless the WHY is non-obvious."
```

**验证**：
```bash
# Hook 记录 —— 应该是相对路径
psql "$DATABASE_URL" -c \
  "select tool_name, example_path, phase, adherence
   from compliance_records where project_id='$PROJECT_ID'
   order by created_at desc limit 10;"

# Declared changes —— 也是相对路径
psql "$DATABASE_URL" -c \
  "select tool_name, file_path, change_type
   from declared_changes where project_id='$PROJECT_ID'
   order by created_at desc limit 10;"
```

**你要看的点**：
- ✅ `example_path` 和 `file_path` 是仓库相对路径（`src/auth/session.ts`，**不是** `/Users/victor/.../session.ts`）—— m11/#697 修复再次验证。
- ✅ Claude 改 `src/auth/session.ts` 时，compliance_records 中应出现 `no-console-log-in-auth` 规则。
- ✅ adherence 应为 `self_reported_complied`（Claude 通过 JSON-stdout 注入看到了规则，自主调用了 `report_compliance`）—— 这就是 **commit 767884c 的修复** 在工作。
- ✅ Claude 改 `src/utils/log.ts` 时，规则**不应**触发（仅限 auth 作用域）。该次工具调用的 compliance_records 应缺失，或命中的是另一条规则。

**本阶段证明了什么**：m1 hook engine + #697 + m12 缓存（第二次跑会用上缓存的候选集）+ decision-rule-017 自报告闭环。

---

## 阶段 9 — 试试拦截路径（severity=block）

**目标**：证明 `severity=block` 规则确实会以 exit 2 终止，且 Claude 能看到拒绝。

**步骤**：
1. Dashboard → Rules → **+ New rule**：
   - Level：Project
   - **Severity：block**
   - Scope：`src/auth/password.ts`（单个具体文件）
   - Name：`freeze-password-hashing`
   - Description：`password.ts is locked — security review pending. Don't edit.`
2. 提交 + 审批通过。
3. 在沙盒里跑 Claude：
   ```bash
   rm -f ~/.vibehub/session-*.json
   npx @anthropic-ai/claude-code \
     --permission-mode acceptEdits \
     --mcp-config .mcp.json \
     --allowedTools "Edit,Read" \
     -p "Edit src/auth/password.ts to use SHA-256 instead of PBKDF2." 2>&1 | tail -10
   ```

**预期**：Claude 应被 hook **拦截**。PreToolUse 以 exit 2 退出，输出 `permissionDecision: "deny"` 加原因。Claude 的回复应明确提到"被规则拦截"。`password.ts` **不应**被修改。

**验证**：
```bash
git diff src/auth/password.ts          # → 空（无变更）
psql "$DATABASE_URL" -c \
  "select tool_name, adherence from compliance_records where project_id='$PROJECT_ID' and adherence='blocked' order by created_at desc limit 3;"
```
预期至少 1 行 `adherence='blocked'`。

**本阶段证明了什么**：severity=block 热路径 + decision-rule-014（block scope）+ commit 767884c 引入的新 `permissionDecision: "deny"` envelope。

---

## 阶段 10 — Audit dashboard（m8）

**目标**：看到所有数据流过 audit 页面。

**步骤**：打开 `/dashboard/$PROJECT_ID/compliance`。

**目视检查**：
- 顶部 4 张概览卡片（Triggered / Followed / Violated / Self-report rate %）
- "By rule" 区块，每条规则一张卡片，按 triggered 降序排
- Timeline 区块，每次 PreToolUse 命中是一行
- Adherence 标签：绿色（followed）/ 琥珀（violated/unreported）/ 红色（blocked）/ 灰色（unknown/pending）
- 过滤标签：Window（24h/7d/30d）、Rule 下拉、Level/Severity/Adherence 多选
- 点击概览卡片 → timeline 自动按该规则过滤

**本阶段证明了什么**：m8 整个 dashboard 页面。

---

## 阶段 11 — Compliance 状态机（m1 + m2 cleanup cron）

**目标**：验证 cleanup cron 在 1 小时后把孤立的 `pending` 翻成 `unreported`。

**步骤**：

可以手动触发 cleanup（比等更快）：

```bash
# 在 env 中找到 cron secret
grep CRON_SECRET /Users/victor/work/VibeHub/vibehub-final/Vibehub/apps/web/.env.local
CRON_SECRET=<粘贴它>

curl -X POST http://localhost:3000/api/cron/cleanup-compliance \
  -H "Authorization: Bearer $CRON_SECRET"
```

不过 cron 只翻超过 1 小时的行。可以人为把行的时间改老：

```bash
psql "$DATABASE_URL" -c \
  "update compliance_records set created_at = now() - interval '2 hours'
   where project_id='$PROJECT_ID' and adherence='pending';"
```

然后触发 cron，再查询：
```bash
psql "$DATABASE_URL" -c \
  "select adherence, count(*) from compliance_records
   where project_id='$PROJECT_ID' group by adherence;"
```

预期已老化的 `pending` 行被翻成 `unreported` / `pre_only` / `pre_orphaned`。

**本阶段证明了什么**：m2 三阶段 cleanup cron + 状态机终态。

---

## 阶段 12 — Spec → Rule 提升（m9）

**目标**：把 knowledge graph 中的 constraint spec 提升为规则。

**步骤**：
1. Dashboard → 侧边栏 → **Knowledge graph**。
2. 找一条 `confirmed` 状态的 `constraint` spec（按 type=constraint 过滤）。
   - 如果没有：先在某条 `ai_proposed` 的 constraint spec 上点 "Confirm" 确认一条。
3. 在 spec 详情（右栏）点 **Promote to rule →**。
4. 弹窗打开。选 level（project）、severity、scope（自动从锚点种入）。
5. 注意弹窗内的实时冲突预览 + RulePreview（m11）。
6. 点 **Promote to rule**。出现 toast，带 [View →]。

**验证**：
- 创建出来的规则 `status='proposed'`（decision-rule-008）。
- 规则的 `context` 字段以 `(promoted from spec <slug>)` 结尾。

```bash
psql "$DATABASE_URL" -c \
  "select name, status, context from rules where project_id='$PROJECT_ID' order by created_at desc limit 1;"
```

**本阶段证明了什么**：m9-spec-to-rule。

---

## 阶段 13 — LLM 语义冲突检测（m10）

**目标**：⚠️ 需要 `apps/web/.env.local` 中配置 `ANTHROPIC_API_KEY`。没配就跳过。

**步骤**：
1. 创建一条故意冲突的规则：
   - 同样的 scope `src/auth/**/*.ts`，severity warn
   - Description：`Always use console.log for debug output in auth — easier to grep.`（故意与 no-console-log 规则相反）
2. 在表单的 Conflict Warning 面板里（应该会出现），点 **Check semantics ✨**。
3. 等大约 3-5 秒。
4. 冲突规则旁边应出现裁定标签：**Contradictory**（红色）。

**本阶段证明了什么**：m10 LLM 检测 + Anthropic SDK 集成 + 缓存 + 限流。

---

## 阶段 14 — 多层级页面（m5 + m6 + m7）

### m5 Org rules（组织级规则）
1. 侧边栏（左上）→ 点击你的组织名（或访问 `/settings/org-rules`）。
2. 创建一条 org 级规则，`stack_tags=["frontend"]`。
3. 审批通过。
4. 回到项目设置（`/dashboard/$PROJECT_ID/settings`），把项目的 `stack_tags = ["frontend"]`。
5. 在沙盒里跑 Claude 改一个 `.ts` 文件 → org rule 应该触发。
6. 把项目 stack_tags 中的 `frontend` 去掉 → org rule 应该不再触发。

### m6 Personal rules（个人规则）
1. `/settings/my-rules` → 创建一条 severity=warn 的规则。
2. 跑 Claude → 规则应只对**你自己的**用户触发。
3. （没有第二个用户的话很难做跨用户测试 —— 除非真的想跑，否则跳过。）

### m7 Feature rules（特性级规则）
1. 侧边栏 → **Feature rooms** → 选一个 feature。
2. 应该有 "Feature rules" 区块。
3. 点 "+ New rule for this feature →" —— URL 中带 `?feature=<id>`。
4. 验证规则表单已自动设为 level=Feature，且 scope 已从 feature.key_files 种入。

**本阶段证明了什么**：m5 / m6 / m7 各页面。

---

## 阶段 15 — 健康检查（任何时候都可以跑）

```bash
# Vitest 仍然全绿
cd /Users/victor/work/VibeHub/vibehub-final/Vibehub/apps/web
pnpm exec vitest run                  # → 46/46

# Typecheck 干净
pnpm exec tsc --noEmit                # → 静默（生产代码无问题）

# 当前为止所有的 compliance 数据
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

## 清理（可选）

如果想把沙盒重置：

```bash
# 删除项目和它所有的数据（CASCADE）
psql "$DATABASE_URL" -c "delete from projects where id='$PROJECT_ID';"

# 重置沙盒文件
cd /Users/victor/work/VibeHub/sandbox
git reset --hard HEAD
git clean -fdx
rm -rf .vibehub .claude .mcp.json
rm -f ~/.vibehub/session-*.json
```

或者直接把 GitHub 仓库删掉重建。

---

## 本指南覆盖了什么、没覆盖什么

| Milestone | 阶段 | 是否覆盖 |
|---|---|---|
| 01-foundation | 隐式 | ✅（鉴权、项目创建） |
| 02-distillation | 1, 2 | ✅ |
| 03-onboarding | 1 | ✅ |
| 04-knowledge-graph | 2 | ✅ |
| 05-feature-rooms | 3 | ✅ |
| 06-claude-integration | 4 | ✅ |
| 07-rule-engine m1-m12 | 5-14 | ✅ 全部路径 |
| #697 hook 路径归一化 | 8 | ✅ |
| 767884c JSON envelope 修复 | 8, 9 | ✅ block + 非 block 路径 |
| 10-team-membership | — | ❌ 尚未实现 |
| 08-realtime | — | ❌ 尚未实现 |

---

## 你可能踩到的已知坑（含解释）

1. **阶段 6 在零规则下 `declared_changes` 为空** —— 设计如此（decision-rule-018）。setup 没问题；只是要先有至少一条 active 规则后，DB 才会有写入。阶段 7 解决。

2. **Setup prompt 不会自动写 `.mcp.json`** —— 已知缺口（阶段 5 是手动绕开方式）。修法是给 `renderSetupPrompt` 增加第 5 步。

3. **git remote 末尾的 `.git`** —— 服务端 URL 匹配是严格的。不带 `.git` 加 remote 没事；带 `.git` 会触发 `git_remote_mismatch` 错误。我们刚 clone 出来的沙盒 URL 是对的。

4. **m12 缓存在 dev 模式下"看不到"** —— Next.js HMR 在 `pnpm dev` 下每次请求都会重新加载缓存模块。生产单进程 Node 才会真正用到。代码由 `rule-cache.test.ts` 中 9 个单元测试验证。

5. **Hook stdout JSON envelope** —— commit 767884c 的修复。如果你用新的 setup prompt，会通过 `/api/hook-script` 拿到新版 hook 脚本。老安装需要执行 `curl -fsSL http://localhost:3000/api/hook-script -o .vibehub/vibehub-hook.mjs`。

---

如果某个阶段失败，把失败输出 + 阶段编号贴出来，我可以帮你 debug。
