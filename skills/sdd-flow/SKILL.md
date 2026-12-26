---
name: sdd-flow
description: Spec-driven development orchestrator for opencode and Claude Code. Clarifies a natural-language requirement into a PRD with the user (single human approval), then automatically derives an OpenSpec-compatible spec, design, tasks and TDD test loop through the `sdd` CLI until tests, gates, report, and archive finish. Use when the user runs /sdd or asks for the full spec -> dev -> test workflow.
---

# SDD Orchestrator

## 硬规则
1. 所有状态迁移与完成判定只认 `sdd` 脚本输出（JSON），不要手改 `.sdd/state.json`、`.sdd/last-run.json`、`.sdd/gates.json`。
2. `.sdd/test-plan.json` 只允许编辑场景映射字段（`id / requirement / capability / type / tests / manualReason`）；`status`、`iterations`、`evidence` 只由 `sdd test`、`sdd evidence`、`sdd mark-manual` 写。
3. 唯一人工确认点是 PRD 阶段的 AWAITING_PRD_APPROVAL（需求澄清问答 + PRD 确认）。PRD 确认后 spec/design/tasks 的派生与实现测试全部自动推进，除非阻塞或达到迭代上限。
4. 没有 `sdd test` / `sdd gates` 返回 `ok: true` 之前，禁止宣称测试通过。
5. 不执行 `git commit` / `git push`。
6. `sdd` 命令不可用时，提示用户运行 `bash <sdd-kit>/install.sh` 后停止。
7. 测试细则遵循 `sdd-testing` skill（写测试前必读）。
8. 标记 manual 前必须先向用户说明原因并征得同意，再执行 `sdd mark-manual <场景ID> --reason "..." --approved-by-user`。

## CLI 速查
- `sdd init "<需求>" [--name slug]`（`--name` 用 2-4 个英文单词的简短 kebab-case，如 `add-multiply`）
- `sdd validate`（prd 阶段校验 `prd.md`；PRD 确认后校验 spec/tasks）
- `sdd validate --submit`（PRD 校验通过后进入 awaiting_prd_approval）
- `sdd approve`（用户确认 PRD 后调用）
- `sdd test [--iteration N] [--only e2e]`
- `sdd gates`
- `sdd report`
- `sdd archive`
- `sdd status`
- `sdd evidence <场景ID> --type e2e --result pass|fail --artifact <文件> [--note "说明"]`
- `sdd mark-manual <场景ID> --reason "原因" --approved-by-user`（需先征得用户同意）
- `sdd doctor`（环境自检：node/config/openspec CLI/chrome-devtools-mcp/双端软链）
- 多个活跃 change 时追加 `--change <name>`；所有命令返回 JSON，以 `ok` 字段为准。

## 阶段协议

### 进入时
运行 `sdd status`：
- 返回 `no_active_change`：进入 INIT/PRD_DRAFT，先根据需求定一个简短的英文 kebab-case change 名（如 `add-multiply`），运行 `sdd init "<需求>" --name <slug>`；若返回 `no_test_command`，告知用户编辑 `sdd.config.json` 的 `commands.test` 后重试，停止。
- 已有活跃 change：按其 `stage` 跳到对应阶段继续（断点续跑）。

### PRD_DRAFT（需求澄清 + PRD）
1. 阅读 `openspec/changes/<name>/prd.md` 模板与需求原文，并调研仓库（结构、技术栈、既有约定）。
2. 分析需求的不清晰点与边界，重点检查：输入/输出与类型、边界条件（0/负数/空/极值）、异常与错误处理、权限/鉴权、性能/容量、兼容性、数据持久化、UI 交互、非目标。
3. 若存在会改变实现或验收的关键歧义：提出 2~5 个最关键的问题，每题附推荐默认值，向用户提问并等待回答（opencode 优先使用 question 工具；其他环境在回复中列出问题等待用户回复）。需求已足够明确时可跳过提问，但假设必须写入 PRD。
4. 将结论写入 `prd.md`，六个章节都必须有实质内容：`## 背景与目标`、`## 功能需求与验收标准`、`## 边界与异常场景`、`## 非目标`、`## 已确认问题与假设`、`## 待确认问题`。已解决的问题在「待确认问题」中改为 `- [x]` 并写明结论，或写「无」。
5. 运行 `sdd validate`（校验 prd.md），按 `errors` 修正直至 `ok: true`。
6. 运行 `sdd validate --submit`（stage → awaiting_prd_approval）。
7. 向用户输出 PRD 摘要（目标、功能需求与验收标准、边界、非目标、假设），请用户确认。**等待用户明确确认**；用户要求修改则改 `prd.md` 后重新 `sdd validate` 与 `sdd validate --submit`。

### AWAITING_PRD_APPROVAL → 用户确认后
运行 `sdd approve`；`ok: false` 时按 `errors` 修正后重试。成功后 stage → implementing。

### 自动派生 spec（PRD 确认后，无需再向用户确认）
以 `prd.md` 为依据自动生成/更新 `openspec/changes/<name>/` 下：
- `proposal.md`（Why / What Changes / Capabilities / Impact）
- `specs/<capability>/spec.md`：需求用 `### Requirement: <名称>`；场景用 `#### Scenario: S1 - <标题>`，场景体必须包含 `- GIVEN`、`- WHEN`、`- THEN` 三行；场景ID形如 `S1`，全局唯一，并与 PRD 验收标准对齐
- `design.md`
- `tasks.md`：每个任务行后带 `_Scenarios: S1, S2_`，覆盖 spec 中全部场景
- `.sdd/test-plan.json`：为每个场景写映射条目（`type` 选 unit/integration/api/e2e/manual；`tests` 为 `[{ "file": "...", "name": "[S1] <测试名>" }]`；无法自动化的写 `type: "manual"` + `manualReason`）

然后运行 `sdd validate`（此时校验 spec/tasks），按 `errors` 修正直至 `ok: true`。**不要向用户再次确认 spec**。

### IMPLEMENTING ⇄ TESTING
先阅读 `sdd-testing` skill。按 `tasks.md` 顺序 TDD 推进：
1. 每个任务先写带 `[Sx]` 标记的测试并更新 `test-plan.json` 映射，确认测试先失败（红）
2. 写最小实现使对应测试通过（绿）
3. 全部任务完成后运行 `sdd test`（自动递增 iteration）
4. `sdd test` 失败时：读返回 JSON 的 `failedScenarios`、`coverageErrors`、`stdout`/`stderr` 与 `.sdd/last-run.json`，修复后再次 `sdd test`
5. 返回 `max_iterations` 时停止：运行 `sdd report` 并向用户汇报阻塞场景与证据
6. `sdd test` 返回 `ok: true`（stage → gates）后运行 `sdd gates`
   - `ok: true`（stage → reported）→ `sdd report` → `sdd archive`
   - `ok: false`：修复门禁失败项，重跑 `sdd test` 与 `sdd gates`
7. `sdd archive` 返回 `note` 时在最终总结中明确告知用户需手动合并 delta specs

### 最终输出
汇报：change 名、场景统计、迭代次数、门禁结果、报告路径（`openspec/changes/<name>/.sdd/report.md`）、归档结果、变更文件列表（如可用 `git status --short`）、manual 场景清单。不执行 commit。
