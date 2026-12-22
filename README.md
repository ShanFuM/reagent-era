# 试剂纪元 · Reagent Era

[![check](https://github.com/ShanFuM/reagent-era/actions/workflows/ci.yml/badge.svg)](https://github.com/ShanFuM/reagent-era/actions/workflows/ci.yml)

> 用化学反应对战。选两种试剂，判断它们能不能反应，配平，然后看它炸开。

> ⚠️ **本仓库为参赛作品，保留所有权利。未经许可请勿搬运、复制、商用或用于其他比赛。**
> 详见 [NOTICE.md](NOTICE.md)。

《试剂纪元》是一款回合制化学对战游戏。元素灾变之后，幸存的配方师重建实验站，靠化学知识深入裂谷远征，并继承真实化学家的研究祝福，与同伴进行模拟演练。玩家从随机发放的试剂中发现反应，配平方程式、获得更高伤害，运用反应类型和战术赢得对决。

- 参赛：2026 波克 AI 游戏创作大赛 · 寓教于游赛道
- 团队：**化出界限**（邹梓轩、张峻搏）
- 形态：横屏 16:9 网页和 Windows EXE，离线闯关、联网好友对战
- 内容：28 关（四条年级线各 12 关），541 条手写方程式、191 种物质，8 位化学家祝福

<table>
  <tr>
    <td><img src="docs/screenshots/title.png" width="420" alt="标题" /></td>
    <td><img src="docs/screenshots/levels.png" width="420" alt="选关" /></td>
  </tr>
  <tr>
    <td align="center"><sub>标题</sub></td>
    <td align="center"><sub>关卡选择</sub></td>
  </tr>
  <tr>
    <td colspan="2"><img src="docs/screenshots/battle.png" width="860" alt="战斗" /></td>
  </tr>
  <tr>
    <td colspan="2" align="center"><sub>战斗界面：选两种试剂出招，弱点 ×2，护甲减伤 24%</sub></td>
  </tr>
</table>

---

## 快速开始

```bash
# 依赖（本机 pnpm 符号链接被系统限制，已用 .npmrc 改成扁平 node_modules）
pnpm install

pnpm dev          # 开发服务器 http://localhost:5173
pnpm build        # 生产构建 → dist/
pnpm build:single # 单文件离线包 → dist-single/index.html（双击即玩）
pnpm check:data   # 化学数据校验（原子守恒 / 电荷守恒 / 最简整数比 / 关卡可解性）
pnpm check:chem   # 方程式产物、反应条件和规则判定回归
pnpm test         # 化学式解析单元测试
```

> Node 版本用 DSH 自带运行时：
> `C:\Users\张峻搏\.dsh\dsh-runtimes\dsh-primary-runtime\dependencies\node\bin\node.exe`
> 构建需要启动编译子进程，在当前沙箱下需以完全权限执行一次。

## 目录结构

```
data/            游戏内容（纯 JSON，两个人可以同时改不冲突）
  substances.json  物质表：id / 中文名 / 化学式 / 类别
  reactions.json   反应表：反应物 / 生成物 / 类型 / 条件 / 现象 / 教材出处
  levels.json      关卡表：敌人 / 试剂架 / 手牌 / 能量 / 配平时限
src/engine/      纯逻辑，不碰 DOM，可被无头脚本直接调用
  formula.js       化学式解析与配平判定（JS + JSDoc，Node 与浏览器共用）
  chem.ts          反应规则引擎：离子表、溶解性表、7 条反应规则、通用配平器
  data.ts          加载 JSON、手写反应表优先、规则引擎兜底
  battle.ts        战斗状态机：出招 / 判定 / 伤害 / 敌方回合 / 胜负
src/ui/          界面
scripts/         validate-data.mjs（数据校验）、chem-check.ts（反应判定回归）、
                 sim.ts（无头对战模拟）、formula.test.mjs
docs/GDD.md      玩法与数值设计文档
docs/teach-design.md  教学设计（赛道强制项，可导出 docx）
AGENTS.md        给「两个人的 AI」看的项目宪法
```

## 怎么加内容

**加一条方程式**：在 `data/reactions.json` 里按现有格式加一条，
然后运行 `pnpm check:data` 和 `pnpm check:chem`。校验器会拒绝原子或电荷不守恒、
系数没有化成最简整数比，以及同一组反应物对应多条判定的记录。
教材特例记录册次和章节，并按条目标明条件、产物状态和可逆符号。内容参考人教版
九年级化学 2024 年版及高中化学 2019 年版。

**加一个物质**：`data/substances.json`，`id` 必须就是化学式本身（如 `Na[Al(OH)4]`）。

**改关卡**：`data/levels.json`。`shelf` 是这一关的试剂架，
`check:data` 检查手写发牌池，`check:chem` 检查试剂架的可打组合（至少 8 组，其中至少 2 组可命中弱点）。

## 部署

**线上地址：https://reagent-era.pages.dev**（Cloudflare Pages，项目名 `reagent-era`）

三种产物都来自同一份代码：

| 目标 | 命令 | 产物 |
|---|---|---|
| 网页（主） | `pnpm build` | `dist/`，静态托管即可 |
| 离线单文件 | `pnpm build:single` | `dist-single/index.html`，双击即玩 |
| Windows x64 | `pnpm build`、`pnpm build:single` 后运行 `python scripts/windows/package_exe.py` | 内置闯关及好友对战，[GitHub Releases](https://github.com/ShanFuM/reagent-era/releases) |

更新线上版本：

```bash
pnpm ship     # build + build:single + 部署到 Cloudflare Pages
```

> 部署需要 Cloudflare 登录态（`wrangler login`），凭证存在本机 `~/.wrangler`。
> 首次部署若报网络超时，重跑一次即可。

每次验证通过的改动同步 GitHub 主分支和现有 Cloudflare 正式站。更新比赛材料时一并同步离线包和 GitHub Release。嘉年华 KV 的原始场景在 `artwork/carnival/`，Windows 上安装 Pillow 和 psd-tools 后运行 `python scripts/render-carnival-kv.py` 可导出 PNG 和分层 PSD。

静态托管选型（国内访问 + 备案成本已在 `docs/GDD.md` 讨论过）：

- **Cloudflare Pages**：已采用，使用 Wrangler 更新现有正式站，自带 HTTPS
- **阿里云 OSS 香港节点 + 自有域名**：无需备案，国内速度更好，约 10 元/月
- **阿里云大陆节点**：必须 ICP 备案，2–4 周，赶不上 12-01

## 参赛材料

`submit/` 严格按赛事 5.3 的两段式结构组织，可直接打包成
`化出界限_试剂纪元_v1.0_YYYYMMDD.zip`：

```
submit/
├─ 策划案/
│  ├─ 作品说明.pdf          # 名称、团队、赛道、目标玩家、玩法、亮点、完成度、AI 使用
│  ├─ 教学设计.pdf          # 寓教于游赛道必交
│  └─ 展示图片/             # 6 张实机截图 + 图片说明.txt
└─ 运行包/
   ├─ 试剂纪元.html         # 离线单文件，双击即玩
   └─ 运行与玩法说明.txt    # 怎么打开 / 怎么玩 / 能体验什么 / 测试需要什么
```

文档源文件在 `docs/`（`作品说明.md`、`运行与玩法说明.md`、`教学设计.md`），
改完用脚本重新生成 PDF：

```bash
python scripts/md2pdf.py docs/教学设计.md submit/策划案/教学设计.pdf
python scripts/md2txt.py docs/运行与玩法说明.md submit/运行包/运行与玩法说明.txt
```

## 现状

- [x] 28 关全部可玩（四条年级线各 12 关），168 条手写方程式，112 种物质
- [x] **四条年级线**：初三 / 高一 / 高二 / 高三各 12 关，前 4 关共用（新手教程）
- [x] **反应判定**：手写方程式优先，已支持的两试剂类型可用化学规则推断。需要特定实验条件或多种反应物的组合按教材条目收录。
- [x] 配平系统（16–22 秒倒计时，完美配平加成）
- [x] 弱点 / 抗性 / 护甲 / 灼烧 / 窒息 / 护盾 / 腐蚀
- [x] 化学数据自动校验 + 无头对战模拟
- [x] 第 12 关三阶段 Boss（工业流程 / 推断链 / 综合）
- [x] 通关限定条件：7–12 关必须完成一次完美配平或使用一次强化
- [x] 每关「通关提示」：按数据推导标准答案，不额外维护清单
- [x] 角色与特效：SVG 敌人 / 玩家形象、出招飞行与冲击波、发牌动画、血条刻度
- [ ] 离子方程式模式（高一学段）
- [ ] 音效与打击反馈
- [ ] 存档导出 / 排行榜
- [x] 教学设计文档（赛道强制项）→ [docs/教学设计.md](docs/教学设计.md)
