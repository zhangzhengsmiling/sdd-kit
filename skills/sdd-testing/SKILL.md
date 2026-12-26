---
name: sdd-testing
description: Test generation, execution, and traceability rules for the sdd-flow skill. Use during SPEC derivation (after PRD approval) and IMPLEMENTING/TESTING to map every spec Scenario to a tagged executable test or an explicit manual reason, write tests TDD-style, and register E2E evidence.
---

# SDD Testing Rules

## 核心约束
1. 每个 spec 场景（`#### Scenario: Sx`）必须在 `.sdd/test-plan.json` 有条目；非 manual 必须有测试引用或证据；manual 必须写 `manualReason` 且经用户同意（`--approved-by-user`）。`sdd test` 会强制校验。
2. 测试名必须带场景标记，如 `[S1] toggles dark mode`，脚本靠该标记把结果映射回场景。
3. TDD：先写测试并确认失败（红），再写实现让测试通过（绿）。禁止先写实现再补测试。
4. 禁止削弱断言、跳过测试、改测试以迁就错误实现；失败先定位根因。
5. 测试只来源于 spec 场景，不发明与场景无关的测试。

## 类型选择
| 场景性质 | type | 测试位置 |
|---|---|---|
| 业务逻辑 / 状态变化 / 纯函数 | unit | 项目已有测试框架（vitest、jest、pytest、junit、go test…） |
| 跨模块协作 / 持久化 / 服务集成 | integration | 同上 |
| 接口契约 / HTTP 错误分支 | api | 项目框架集成测试或真实 HTTP 请求测试脚本 |
| 浏览器交互流程 | e2e | chrome-devtools-mcp 走查 + `sdd evidence` 登记 |
| 确实无法自动化 | manual | `sdd mark-manual <ID> --reason "..." --approved-by-user`（需先征得用户同意） |

## 各类型做法
### 单元 / 集成 / API
- 沿用项目现有测试框架与目录约定，追加测试文件，不引入新框架。
- 测试名格式：`[<场景ID>] <行为描述>`，每条场景至少一条测试。
- `test-plan.json` 条目格式：
  `{ "id": "S1", "requirement": "<Requirement 名>", "capability": "<能力名>", "type": "unit", "tests": [{ "file": "<相对路径>", "name": "[S1] <行为描述>" }], "status": "pending", "iterations": 0 }`
- 红→绿：先单独运行新测试确认失败；实现后运行确认通过。
- API 实测：真实发起 HTTP 请求，断言状态码、响应结构（字段/类型）、错误分支与鉴权；不 mock 网络层。

### 前端 E2E（chrome-devtools-mcp）
- 前提：MCP 提供 chrome-devtools 工具（navigate_page / take_snapshot / click / fill / evaluate_script / take_screenshot / list_network_requests / get_console_message 等，以实际可用工具名为准）。
- 流程：启动应用（`sdd.config.json` 的 `e2e.startCommand` / `e2e.baseUrl`）→ 按场景 GIVEN/WHEN/THEN 逐步操作 → 截图落盘 → 检查 console 无报错、关键 network 请求成功 → `sdd evidence <ID> --type e2e --result pass --artifact <截图路径> --note "<步骤摘要>"`；失败则 `--result fail` 并附证据。
- 降级：chrome-devtools-mcp 不可用 → 用项目测试框架写带 `[Sx]` 标记的 E2E 测试；仍不可自动化 → 先向用户说明原因并征得同意，再执行 `sdd mark-manual <ID> --reason "<原因>" --approved-by-user`。
- **manual 滥用防护**：未经用户同意不得标记 manual；脚本要求必须传 `--approved-by-user`，否则返回 `manual_not_approved`。
- 证据文件必须先落盘为真实文件，`sdd evidence` 会校验存在并复制到 `.sdd/evidence/<ID>/`。

## 失败处理循环
`sdd test` 返回 `ok: false` 时按顺序排查：
1. `coverageErrors`：补齐 test-plan 映射 / 补 `[Sx]` 标记 / 补 manual 原因
2. `stdout` / `stderr` 与 `failedScenarios`：定位失败断言与根因
3. 修复后重跑 `sdd test`；禁止注释测试或跳过断言
4. 达到 `max_iterations`：停止，运行 `sdd report` 并向用户说明阻塞场景与证据
