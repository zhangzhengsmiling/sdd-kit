# sdd-kit

在 **opencode** 与 **Claude Code** 中通用的 Spec-Driven Development（SDD）编排工具：用自然语言描述需求，由 agent 与你先澄清歧义并确认 PRD（唯一人工确认点），随后自动派生 OpenSpec 兼容的 `spec / design / tasks`，按 TDD 完成实现、自动化测试、门禁检查、报告与归档。

```
/sdd <一句话需求>
  → PRD_DRAFT：模型分析歧义并提问（2~5 个关键问题+推荐默认值）
  → 生成 prd.md → validate --submit → 展示 PRD 摘要等你确认（唯一人工 gate）
  → sdd approve
  → 自动派生 proposal / specs(Scenario S1..) / design / tasks / test-plan → validate
  → TDD 实现 → sdd test ⇄ 修复 → sdd gates → sdd report → sdd archive
```

## 特性

- **需求澄清前置**：模型先找不清晰点与边界条件，与你问答澄清后写出结构化 PRD；PRD 校验要求无未勾选的待确认项、各章节非空
- **唯一人工确认点**：确认 PRD 后，spec 生成与实现测试全自动推进，不再逐步打扰
- **场景强制映射**：spec 中每个 `#### Scenario: Sx` 必须映射到带 `[Sx]` 标记的可执行测试或显式 `manual`（附原因且需用户同意，`--approved-by-user`），脚本强制校验
- **TDD 闭环**：先写测试（红）→ 最小实现（绿）→ `sdd test` 循环修复（默认最多 5 轮，超限进入 blocked）→ lint/typecheck/build 门禁；门禁失败会退回 `testing` 强制重跑测试
- **阶段守卫与前置校验**：`sdd test` 仅允许在实现/测试阶段运行，先做 spec 结构与 coverage 校验（失败不消耗迭代）；`evidence`/`mark-manual` 同样有阶段限制
- **前端 E2E**：支持 chrome-devtools-mcp 实时走查并通过 `sdd evidence` 登记证据；不可用时降级到项目测试框架或 manual
- **确定性内核**：零依赖 Node CLI（Node >= 18），状态迁移、校验、完成判定只认脚本 JSON 输出；agent 不能自报"测试通过"
- **OpenSpec 兼容**：产物落在 `openspec/changes/<name>/`，归档优先调用 `openspec archive` 合并 delta specs
- **双宿主共用**：同一份 skill / command / CLI，通过软链同时安装到 opencode 与 Claude Code

## 前置要求

- Node.js >= 18（零运行时依赖）
- 可选：`openspec` CLI（归档时自动合并 delta specs；缺失时仅移动目录并提示）
- 可选：`chrome-devtools-mcp`（前端 E2E 实时走查；缺失时降级）
- 宿主：opencode 或 Claude Code

## 安装

```bash
git clone <repo-url> sdd-kit
cd sdd-kit
bash install.sh
```

`install.sh` 会把资产软链到：

| 资产 | opencode | Claude Code |
|---|---|---|
| skills | `~/.config/opencode/skills/sdd-flow`、`sdd-testing` | `~/.claude/skills/sdd-flow`、`sdd-testing` |
| commands | `~/.config/opencode/command/sdd.md`、`sdd-status.md` | `~/.claude/commands/sdd.md`、`sdd-status.md` |
| CLI | `~/.local/bin/sdd`（另有 `/usr/local/bin/sdd` 可选） | 同左 |

- 确保 `~/.local/bin` 在 PATH 中
- 重复执行安装幂等；卸载：`bash install.sh --uninstall`
- 更新技能内容后重开宿主会话即可生效

## 使用

在目标项目目录中打开 opencode 或 Claude Code：

```
/sdd 给 calculator 增加 subtract(a, b) 减法功能，并用测试覆盖负数
```

流程会依次：

1. 初始化 change 与 `sdd.config.json`（自动探测 test/lint/typecheck/build 命令，可手动修改）
2. 分析需求歧义并向你提问；整理 `prd.md`；`sdd validate --submit`
3. 展示 PRD 摘要，等你确认（**唯一人工确认点**）
4. 确认后自动派生 `proposal.md / specs/<capability>/spec.md / design.md / tasks.md / test-plan.json`
5. TDD 实现 → `sdd test` 循环 → `sdd gates` → `sdd report` → `sdd archive`

其他命令：

- `/sdd status`：查看当前阶段与结果
- `/sdd continue`：断点续跑
- `/sdd test`：只重跑测试闭环
- `/sdd abort`：中止当前流程

## 状态机与产物

```
prd_draft → awaiting_prd_approval ──人工确认──► implementing ⇄ testing → gates → reported → archived
                                                   └──超限/阻塞──► blocked → reported
```

项目内产物：

```
<project>/
├── sdd.config.json
└── openspec/
    ├── specs/<capability>/spec.md            # 归档合并后的长期 spec
    └── changes/
        ├── <name>/
        │   ├── prd.md
        │   ├── proposal.md
        │   ├── specs/<capability>/spec.md
        │   ├── design.md
        │   ├── tasks.md
        │   └── .sdd/
        │       ├── state.json                # 阶段/迭代（仅脚本写）
        │       ├── test-plan.json            # 场景 → 测试映射
        │       ├── last-run.json             # 最近一次测试结果
        │       ├── gates.json                # 门禁结果
        │       ├── evidence/                 # E2E 截图/日志等证据
        │       └── report.md
        └── archive/YYYY-MM-DD-<name>/
```

## CLI 速查

所有命令输出 JSON（stdout），`ok` 字段表示成功，失败时带 `error` 错误码；项目根目录缺省为 cwd，多 change 时用 `--change <name>`。

| 命令 | 说明 |
|---|---|
| `sdd init "<需求>" [--name slug]` | 探测技术栈、生成 `sdd.config.json`、创建 change 与 `prd.md` 模板 |
| `sdd validate` | 按阶段校验：PRD 阶段校验 `prd.md`；确认后校验 spec/tasks |
| `sdd validate --submit` | PRD 校验通过后进入 `awaiting_prd_approval` |
| `sdd approve` | 用户确认 PRD，进入 `implementing` |
| `sdd test [--iteration N] [--only e2e]` | 执行测试命令、解析 `[Sx]` 结果、更新场景状态；失败累计迭代 |
| `sdd gates` | 执行 lint / typecheck / build，成功后进入 `reported` |
| `sdd report` | 生成 `.sdd/report.md` |
| `sdd archive [--local]` | 归档 change（优先 `openspec archive` 合并 delta specs） |
| `sdd status` | 查看阶段、迭代、场景统计、最近测试/门禁/报告 |
| `sdd evidence <场景ID> --type e2e --result pass\|fail --artifact <文件> [--note ...]` | 登记 E2E 证据 |
| `sdd mark-manual <场景ID> --reason "<原因>" --approved-by-user` | 标记 manual 场景（需先征得用户同意，否则脚本拒绝） |
| `sdd doctor` | 环境自检：node 版本、config 命令、openspec CLI、chrome-devtools-mcp、双端软链、活跃 change |

### `sdd.config.json`

```json
{
  "packageManager": "pnpm",
  "commands": {
    "test": "pnpm test",
    "lint": "pnpm lint",
    "typecheck": "tsc --noEmit",
    "build": "pnpm build"
  },
  "e2e": { "tool": "chrome-devtools-mcp", "baseUrl": "http://localhost:5173", "startCommand": "pnpm dev" },
  "maxIterations": 5,
  "commandTimeoutMs": 600000
}
```

自动探测支持：Node（pnpm/yarn/npm/bun + scripts）、Java（maven/gradle）、Python（pytest）、Go（go test）；探测不到 `test` 命令时会中断并提示手动填写。

## 测试策略

1. **已有脚本层**：执行项目配置的 test 命令
2. **场景派生层**：测试只来源于 spec 的 `#### Scenario:`；测试名统一带场景标记（如 `[S1] subtracts negatives`），脚本据此把 runner 输出映射回场景；TDD 先红后绿
3. **门禁与回修**：脚本汇总结果、校验覆盖完整性（场景 → 测试/证据/manual），失败回修并计入迭代上限，最后跑 lint/typecheck/build 并出报告

## 目录结构

```
sdd-kit/
├── bin/sdd.mjs                  # CLI 入口
├── src/                         # 确定性内核（零依赖）
├── templates/                   # prd / proposal / design / tasks 模板
├── skills/
│   ├── sdd-flow/SKILL.md        # 主编排流程（PRD 澄清、门禁协议）
│   └── sdd-testing/SKILL.md     # 测试生成与追溯规则
├── commands/                    # /sdd、/sdd-status slash命令
├── install.sh                   # 双宿主软链安装/卸载
├── tests/                       # node:test 单测 + fixtures（含全链路 e2e）
├── docs/design.md               # 设计与决策记录
└── package.json
```

## 开发

```bash
node --test tests/*.test.mjs     # 运行全部测试（或 npm test）
```

## 环境自检

```bash
sdd doctor
```

检查 node 版本、`sdd.config.json` 命令、openspec CLI、chrome-devtools-mcp、双端软链是否指向当前仓库、活跃 change 列表。error 级问题返回非零退出码；warn/info 不影响退出码。

## 已知限制

- 人工确认只在 PRD 阶段；PRD 之后 spec 派生与实现全自动，若需要中途干预可用 `/sdd abort`
- `[Sx]` 结果映射依赖常见测试输出格式（vitest/jest/pytest/go test 等），特殊 reporter 可能需要调整
- 复杂交互（拖拽、文件上传、iframe）的 E2E 建议标记 manual
- 不自动执行 git commit / push
