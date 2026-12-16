# PM Cockpit

多属地项目管理驾驶舱 —— 给海外属地负责人一个人用的工作台。

把「L0 简报 / L1 协同 / L2 我的」三层信息放在同一个系统里，
配多属地、版本历史、月度回顾、自动备份与水印，
目标是让负责人不必靠记忆碎片推进工作。

---

## 它解决什么

| 痛点 | 系统里的做法 |
|---|---|
| 每次汇报都要翻聊天记录找状态 | L0 领导简报：一屏看完当前状态、风险点、我需要他给我什么、我在做什么 |
| 同事之间不知道谁欠什么 | L1 同事协同：各协同方要做什么、卡点在哪、什么时候要 |
| 承诺过的事容易忘 | L2 我的清单：每行都有截止日与可验收的完成标准 |
| 多个属地内容混在一起 | 属地独立文档 + 跨属地只读总览 |
| 改错了找不回来 | 每次保存自动留档，可查看、可回滚 |
| 月底不知道这个月变了什么 | 月度回顾：语义 diff（谁改了什么字段）+ 状态分布 |
| 内容外流无法追责 | WPS 式水印（文字 + 访客昵称 + 访问标识 + 时间） |

---

## 三层架构

```
L0  简报    给直属领导      当前状态 · 风险点 · 我要他给我什么 · 我在做什么
L1  协同    给同事          各人要做什么 · 卡点 · 时点
L2  我的    给自己          动作清单 · 风险台账 · 关键节点
```

L0 是同一份内容在不同读者眼中的三个切面，不是三份数据。
改一处，三层同时变。

> L0 里的「风险点」与「我在做什么」不是另维护的文档，
> 而是从 L2 的风险台账与动作清单**实时派生**——所以永远不会与真实进度脱节。

---

## 快速开始

### 方式一：Cloudflare Workers（推荐，数据自持）

```bash
git clone <你的仓库> && cd <你的仓库>/cockpit

# 1. 构建前端
cd web-next && npm install && npx vite build && cd ..

# 2. 改部署配置
#    cockpit/deploy/wrangler.toml 里填 database_id、密码
npx wrangler d1 create pm-cockpit-db   # 把返回的 id 填进 wrangler.toml

# 3. 建表
npx wrangler d1 execute pm-cockpit-db --remote --config deploy/wrangler.toml --file=deploy/schema.sql

# 4. 部署
npx wrangler deploy --config deploy/wrangler.toml
```

首次启动会自动创建管理账户与查看密码（见 `wrangler.toml` 的 `[vars]`）。

### 方式二：Docker（自托管）

```bash
cd cockpit
docker compose up -d
```

默认监听 `http://localhost:8788`，数据落在 `cockpit/data/`。

---

## 双通道认证

| 通道 | 凭据 | 权限 |
|---|---|---|
| 管理账户 | 用户名 + 密码 | 全部读写 |
| 访客账户 | 访问密码 | **服务端强制只读**，写操作一律 403 |

访客账户用于把系统分享给领导或协同方 —— 对方能看能导出，但改不了任何内容。
只读是在服务端判定的，不是前端藏按钮。

- **访问密码可以直接改**，不需要先验证当前密码（改完立即生效，旧密码失效）
- **密码可以留空** = 取消密码，拿到链接的人直接只读查看
- **分享链接自带密码**（类百度网盘提取码）：在「账户设置」里输入当前访问密码即可生成一条含密码的链接，收到的人点开即以访客身份进入，用后地址栏里的密码会被清除

密码随时可在「账户设置」里改。

---

## 目录结构

```
cockpit/
├── server/              后端（双运行时，同一份 API 层）
│   ├── worker.js        Cloudflare Workers 入口（Workers + D1）
│   ├── node-server.js   Node 入口（node:sqlite，无 npm 依赖）
│   └── lib/
│       ├── api.js       路由与业务逻辑
│       ├── auth.js      scrypt 哈希 + 会话 cookie
│       ├── db.js        Repository 抽象（D1 / SQLite 两实现）
│       └── backup.js    每日备份到 GitHub
├── shared/model.js      文档模型与算法（前后端唯一真相源）
├── web-next/            前端（React + Vite + TS + Tailwind v4）
│   └── src/
│       ├── lib/         api · store · docops · fields · export · ui
│       ├── components/  看板 · 表格 · 日历 · 卡片编辑 · 历史/回顾/导出面板
│       └── views/       L0 / L1 / L2 三个视图
├── deploy/              wrangler.toml · Dockerfile · schema.sql
├── seed/seed.json       示例模板（首次启动内容）
└── scripts/             旧单文件导入 · schema 导出
```

### 前端为什么是 React

旧版是 vanilla JS 整页重建 —— 每次改动都把 DOM 推倒重来，卡片展开状态会丢。
现在改成不可变更新 + 增量渲染，状态不丢，交互才站得住。

关键依赖（刻意选少）：

- `dnd-kit` —— 拖拽排序，跨列即改状态
- `Tailwind v4` + `@theme` —— 设计令牌集中在一处
- `Radix` —— 无障碍原语（对话框、复选框等）
- `lucide-react` —— 图标

UI 基础组件（Button / Input / Dialog / Card…）的源码直接放在 `src/lib/ui.tsx`，
不依赖黑盒组件库 —— 想改成自己的样子随时改。

---

## 常用操作

| 操作 | 怎么做 |
|---|---|
| 切换视图 | 顶栏「简报 / 协同 / 我的」 |
| 切换属地 | 顶栏属地按钮；齿轮图标改工作日与节假日 |
| 快速跳转 | `⌘K` / `Ctrl+K` 打开命令面板 |
| 保存 | `⌘S` / `Ctrl+S`，或顶栏保存按钮（另有自动保存） |
| 编辑内容 | 点「编辑」进入编辑态：改文字、加行、加卡、加板块 |
| 改卡片详情 | 点卡片标题，展开九个字段（执行人/来源/说明/需求/卡点/影响/依据/完成标准/节点） |
| 调状态 | 把卡片拖到别的列 |
| 看历史 | 顶栏「历史」，可回滚到任意版本 |
| 月度回顾 | 顶栏「回顾」，可切月份 |
| 导出 | 顶栏「导出」：PNG 长图 / 单文件 HTML / JSON / 打印 PDF |

---

## 数据与备份

- 主存：D1（Cloudflare）或 SQLite（Docker）
- 备份：每日 UTC 03:00 自动推送到 GitHub 仓库的 `backups` 分支
  - `data/<属地>/<日期>.json` —— 每日快照
  - `data/MILESTONES.md` —— 关键节点台账
- 备份分支与代码 `main` 分支隔离，互不冲突
- 手动备份：`POST /api/backup`

代码与数据都在你自己的 GitHub 私有仓里 —— 平台跑路也不丢数据。

---

## 部署流水线

`.github/workflows/deploy.yml`：push 到 `main` 即自动

1. `npm install` + `vite build`
2. 把 `seed/seed.json` 放进静态资源目录
3. `wrangler d1 execute` 应用建表
4. `wrangler deploy`

需要的 Secrets：`CLOUDFLARE_API_TOKEN`、`CLOUDFLARE_ACCOUNT_ID`。

---

## 已知限制

- Docker 镜像未经实机验证（本机无 docker/podman），仅做配置层校验
- 总览视图是各属地的聚合，只读 —— 编辑请切到具体属地
- PNG 导出依赖浏览器对 SVG `foreignObject` 的支持，Chrome / Edge / Safari 正常

---

署名：Labib