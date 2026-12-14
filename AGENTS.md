# AGENTS.md — 《试剂纪元》项目宪法

> 这份文件是给**两个人和他们各自的 AI** 看的。任何 AI 助手在改这个仓库之前，
> 先读完这一页。人和 AI 的上下文不会自动同步，仓库是唯一的真相源。

## 一句话

回合制化学对战游戏：选两种试剂 → 判断能否反应 → 配平 → 结算伤害。
面向中学化学教学，内容严格对齐人教版教材。

## 四条铁律

1. **化学正确性 > 一切。** 任何方程式必须通过 `pnpm validate`（原子守恒、电荷守恒、
   最简整数比）。不要为了好玩编造反应，也不要把教材范围外的物质塞进低学段关卡。
2. **教材版本要用最新的人教版。** 初中按 2024 新版（11 单元），高中按 2019 版。
   特别注意：铝相关一律写 `Na[Al(OH)4]`（四羟基合铝酸钠），**不要写 NaAlO₂**。
3. **玩法优先于知识点密度。** 一关打 4–9 回合就要结束。不要往关卡里堆题。
4. **一关至少 8 条可打出的反应。** 同一个反应重复使用会衰减（×1.1 → ×0.95 → ×0.75 →
   ×0.55），反应太少的关卡会逼玩家反复出同一招，体验会崩。详见 `docs/HANDOFF.md` 4.4，
   `pnpm check:chem` 会拦截。

## 技术栈与命令

- React 18 + TypeScript + Vite 6。单人战役和离线包无需联网。好友对战在 `worker/` 使用独立 Cloudflare Worker 与 Durable Objects，免注册。
- 数据全部在 `data/*.json`，运行时只读
- 页面固定 1600×900 画布等比缩放（横屏优先）

```bash
pnpm dev           # 开发
pnpm build         # 生产构建
pnpm build:single  # 单文件离线包
pnpm validate      # 化学数据校验（改过 data/ 必跑）
pnpm test          # 化学式解析测试
```

> 本机没有全局 Node，用 DSH 自带运行时：
> `C:\Users\张峻搏\.dsh\dsh-runtimes\dsh-primary-runtime\dependencies\node\bin\node.exe`
> `...\dependencies\pnpm\bin\pnpm.mjs`
> 构建需要完全权限（编译子进程在受限沙箱下会被拒绝）。

## 目录职责（改之前先看边界）

| 目录 | 谁负责 | 规则 |
|---|---|---|
| `data/` | 两人都可改 | 只加数据，不加逻辑。改完必须 `pnpm validate` |
| `src/engine/` | 一人主责 | 纯函数、不碰 DOM、不读 localStorage。改动要有模拟验证 |
| `src/ui/` | 一人主责 | 只做展示与交互，业务判定一律调 engine |
| `docs/` | 共同 | 设计变更先改文档，再改代码 |

## 代码约定

- 引擎函数一律**纯函数**：`(state, ...args) => newState`，不改入参
- 状态里不放 React 对象；`BattleState` 必须可序列化（以后要做回放/联机）
- 所有面向玩家的文案用中文；变量名、类型名用英文
- 伤害与系数集中在 `battle.ts` 顶部常量，不要散落在组件里

## 数据格式速查

```jsonc
// reactions.json
"r01": {
  "levels": [1, 11],                                  // 归属关卡
  "reactants": [["Zn", 1], ["HCl", 2]],               // [物质id, 系数]
  "products":  [["ZnCl2", 1], ["H2", 1]],
  "type": "置换",                                      // 置换|中和|沉淀|产气|分解|化合|燃烧|氧化还原|复分解
  "condition": "常温",                                 // 常温|点燃|加热|高温|催化|通电
  "phenomenon": "锌粒溶解，产生大量气泡",
  "gas": ["H2"],
  "precipitate": [],
  "stars": 3,                                          // 1–3 高频度
  "trap": "铁与稀酸生成 Fe²⁺，不是 Fe³⁺"               // 可选，关卡里作为提示展示
}
```

## 协作流程

- 一个任务 = 一个 Issue = 一个分支 = 一个 PR
- 合并前必须通过 `pnpm check` 和 `pnpm build`
- 每次验证通过的改动同步 GitHub 和现有 Cloudflare Pages 正式站。涉及发行文件时，同步离线包和 GitHub Release 中的 Windows 运行包。
- 每天在 `docs/devlog/YYYY-MM-DD.md` 写 3 行：做了什么 / 明天做什么 / 卡在哪
  （**这是留给对方 AI 的上下文**，比聊天记录可靠）
- 设计决策写进 `docs/GDD.md`，不要只存在于对话里

## 禁止

- 不提交任何密钥、`.dev.vars`、Cloudflare token
- 单人战役不得依赖对战后端。对战端沿用现有 Wrangler 和 Cloudflare 运行时，无需引入服务端框架。
- 不为了让测试通过而放宽校验器
- 不在 `data/` 里写注释性假数据（校验器会把它当真实内容）
