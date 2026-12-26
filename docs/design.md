# sdd-kit 设计文档

- 状态：已实现（当前版本）
- 目标宿主：opencode 与 Claude Code（同一份资产双端安装）

## 1. 定位

通过自然语言描述需求，由 AI 澄清需求并生成 PRD，人工确认一次后，AI 自动完成 spec 派生、开发、测试、门禁、报告与归档。

- 方案选型：混合架构（Skill/Command 交互层 + 零依赖 Node 脚本确定性内核）
  - 纯提示词方案过于依赖 agent 自律，流程易漂移
  - 独立 CLI 无头编排宿主过重，MCP/鉴权复杂
  - 混合方案：交互体验服从宿主，状态迁移与完成判定由脚本保证

## 2. 非目标

- 不内嵌 LLM：脚本层零 LLM 调用
- 不做独立 CLI 编排器（不在外部无头驱动宿主）
- 不追求 100% 测试覆盖率；复杂交互（拖拽、文件上传、iframe）可标 manual
- 不自动 git commit / push

## 3. 架构

```
sdd-kit/
├── bin/sdd.mjs                  # CLI 入口
├── src/                         # 确定性内核
├── templates/                   # prd / proposal / design / tasks 模板
├── skills/sdd-flow/SKILL.md     # 主流程编排（PRD 澄清、自动派生、门禁协议）
├── skills/sdd-testing/SKILL.md  # 测试生成与追溯规则
├── commands/*.md                # /sdd、/sdd-status slash 命令
├── install.sh                   # 双宿主软链安装/卸载
└── tests/                       # node:test 单测 + fixtures + 全链路 e2e
```

### 3.1 安装映射（install.sh，软链，幂等）

| 资产 | opencode | Claude Code |
|---|---|---|
| skills | `~/.config/opencode/skills/sdd-flow`、`sdd-testing` | `~/.claude/skills/sdd-flow`、`sdd-testing` |
| commands | `~/.config/opencode/command/sdd*.md` | `~/.claude/commands/sdd*.md` |
| CLI | `~/.local/bin/sdd` → `bin/sdd.mjs` | 同左 |

说明：

- skill 命名为 `sdd-flow`、命令命名为 `sdd`，避免 Claude Code 把同名 skill 与 command 同时展示为两个 `/sdd`
- install.sh 会自动清理指向本仓库的旧 `skills/sdd` 软链
- frontmatter 取两端公共最小字段（description、argument-hint），参数用 `$ARGUMENTS`

### 3.2 职责边界

- agent：调研代码库、需求澄清问答、写 PRD、派生 spec/design/tasks、写代码与测试、定位修复
- `sdd` 脚本：项目初始化/模板生成、PRD 与 spec 校验、测试执行与场景映射、状态迁移、证据登记、门禁、报告、归档
- 硬规则：agent 不能自报"测试通过"，完成判定只认脚本 JSON 输出

## 4. 流程与状态机

```
prd_draft → awaiting_prd_approval ──人工确认──► implementing ⇄ testing → gates → reported → archived
                                                   └──超限/阻塞──► blocked → reported
```

| 阶段 | 执行者 | 动作 |
|---|---|---|
| INIT/PRD_DRAFT | agent + 脚本 | `sdd init` 探测栈并生成 `sdd.config.json`、`prd.md` 模板；agent 分析歧义（输入输出、边界、异常、权限、性能、兼容、数据、UI、非目标）并提出 2~5 个关键问题（附推荐默认值），等待用户回答；补全 `prd.md` 六章节；`sdd validate` 校验 PRD，`sdd validate --submit` 进入待确认 |
| AWAITING_PRD_APPROVAL | 用户 | 展示 PRD 摘要，用户可修改 `prd.md`；确认后 `sdd approve`。**全流程唯一人工确认点** |
| 自动派生 spec | agent + 脚本 | 以 PRD 为依据自动生成 `proposal.md`、`specs/<cap>/spec.md`、`design.md`、`tasks.md`、`test-plan.json`；`sdd validate` 校验 spec/tasks，不再向用户确认 |
| IMPLEMENTING ⇄ TESTING | agent + 脚本 | TDD 循环：写带 `[Sx]` 标记测试（红）→ 实现（绿）→ `sdd test`；失败读取 `last-run.json` 修复；默认上限 5 轮 |
| GATES | 脚本 | 运行 lint / typecheck / build（存在才跑）；通过后进入 reported |
| REPORTED | 脚本 | `sdd report` 生成 `.sdd/report.md`（场景→测试→结果→迭代次数） |
| ARCHIVED | 脚本 | `sdd archive` 优先调用 `openspec archive <name> --yes` 合并 delta specs；无 CLI 时移动目录并提示 |

### 4.1 边界与错误处理

- 每阶段写 `.sdd/state.json`，上下文压缩后可断点续跑
- 状态迁移仅脚本可写；`.sdd/test-plan.json` 仅允许 agent 编辑映射字段，status/iterations/evidence 由脚本维护
- 测试命令带超时（默认 10 分钟）与输出截断
- 阶段守卫：`sdd test` 仅允许 `implementing / testing / gates`；`evidence`、`mark-manual` 同样限实现/测试阶段
- `sdd test` 前置校验 spec/tasks 结构与 coverage，失败直接返回 `spec_invalid` / `coverage_invalid`，不累计 iteration、不写 last-run
- `sdd gates` 失败将阶段退回 `testing`，必须重新 `sdd test → sdd gates`
- `sdd mark-manual` 必须带 `--approved-by-user`（需先征得用户同意），否则 `manual_not_approved`；报告中高亮 manual 数量与“需用户确认”提示
- 无测试命令时中断并提示手填 `sdd.config.json`
- archive：仅 `reported` 阶段可归档；openspec CLI 失败不改变状态

## 5. 产物结构

```
<project>/
├── sdd.config.json
└── openspec/
    ├── specs/<capability>/spec.md
    └── changes/
        ├── <name>/
        │   ├── prd.md
        │   ├── proposal.md
        │   ├── specs/<capability>/spec.md
        │   ├── design.md
        │   ├── tasks.md
        │   └── .sdd/{state.json,test-plan.json,last-run.json,gates.json,evidence/,report.md}
        └── archive/YYYY-MM-DD-<name>/
```

### PRD 格式（校验对象）

必需章节：`背景与目标`、`功能需求与验收标准`、`边界与异常场景`、`非目标`、`已确认问题与假设`、`待确认问题`。

校验规则：章节缺失报错；章节仅有占位符（`-`）视为空；`待确认问题` 不允许存在未勾选的 `- [ ]` 条目（已解决改为 `- [x]` 并写结论，或写「无」）。

## 6. 测试方案

1. **已有脚本层**：执行项目配置的 test 命令
2. **场景派生层**：测试只能来源于 `#### Scenario: Sx`（GIVEN/WHEN/THEN）；测试名必须包含 `[Sx]` 标记，脚本解析 runner 输出映射回场景；TDD 先红后绿
3. **门禁与回修**：`sdd test` 校验覆盖完整性（场景 → 测试 / E2E 证据 / manual+原因）并汇总结果；失败回修计入迭代上限；全绿后跑 lint/typecheck/build 并出报告

### 6.1 `test-plan.json`

```json
{ "scenarios": [{
    "id": "S1", "requirement": "1.2", "capability": "theme-toggle",
    "type": "unit | integration | api | e2e | manual",
    "tests": [{ "file": "src/theme.test.ts", "name": "[S1] toggles theme" }],
    "evidence": { "screenshots": [], "results": [] },
    "manualReason": "",
    "status": "pending | red | green | failed | manual", "iterations": 0
}]}
```

### 6.2 前端 E2E 降级链

chrome-devtools-mcp 可用 → agent 按 Scenario 走查并将截图/日志落盘，通过 `sdd evidence` 登记（脚本校验产物文件存在）；不可用 → 项目测试框架写带 `[Sx]` 标记的 E2E 测试；仍不可自动化 → `sdd mark-manual`。

### 6.3 栈探测规则

Node（package.json scripts + lockfile → pnpm/yarn/npm/bun）、Java（pom.xml / build.gradle）、Python（pyproject.toml / pytest.ini）、Go（go.mod）。

## 7. CLI 接口

子命令：`init` / `validate [--submit]` / `approve` / `test [--iteration N] [--only e2e]` / `gates` / `report` / `archive [--local]` / `status` / `evidence` / `mark-manual` / `doctor`。

`sdd doctor` 只读环境自检：node 版本、`sdd.config.json` 与 `commands.test`、openspec CLI、chrome-devtools-mcp、双端 skill 软链是否指向当前仓库、活跃 change 列表；仅 error 级问题导致 `ok:false` 与非零退出码。

所有命令输出 JSON 到 stdout，`ok` 为布尔结果；错误为 `{ ok: false, error: <code>, message }`，exit code 非 0。

## 8. 工具自身的验证

1. `node:test` 单测覆盖：路径/配置/栈探测、PRD 校验、spec/tasks 解析、spec 校验与 coverage、init、approve/status、runner/testrun、evidence、gates、report/archive、doctor、assets、install、全链路 e2e（60 个测试）
2. fixture 项目：Node/TS（含失败模式 mock 测试）、Python、无脚本项目
3. install.sh 在临时 HOME 验证幂等安装、旧软链清理与卸载
4. 真实双端 dogfood：opencode 与 Claude Code 各跑通一次完整闭环（PRD/spec 确认 → 实现 → 测试 → 门禁 → 报告 → openspec 归档）

## 9. 已知限制

- 结果映射依赖常见测试输出格式（vitest/jest/pytest/go test）；特殊 reporter 可能需适配
- `[S1]` 标记靠约定与脚本校验，绕过标记会被 coverage 校验拒绝
- opencode 若配置了不可达的远程 MCP，启动初始化变慢会推迟 `/` 命令列表就绪
- 未实现 `--only unit|api` 的真实过滤（仅 `e2e` 特殊处理）
- `sdd report` 在归档前生成，报告中 Stage 为 `reported`
