# PM Cockpit Cloud · 在线项目管理驾驶舱

> 把原来的单文件看板搬上云端：**密码访问 · 多属地 · 版本历史 · 自动备份 · 拖拽排序**。
> 面向非程序员：Docker 一条命令，或 Cloudflare 一键部署，改完点保存即可。

---

## 一、这是什么

一个**在线的项目管理驾驶舱**，把你自己的项目内容组织成三层结构：

| 层 | 给谁看 | 放什么 |
|---|---|---|
| **L0** | 直属领导 | 领导简报：当前状态、风险点、要领导拍板的、我正在做的 |
| **L1** | 同事 / 协同方 | 同事协同：各人要做什么、卡点、时点、进展看板 |
| **L2** | 执行人（你） | 我的清单：动作清单、风险台账、关键节点 |

相比单文件版多了四件事：

1. **多属地** —— 马来西亚、泰国各自独立管理，顶栏一键切换；「总览」把所有属地汇总成一份只读视图
2. **版本历史** —— 每次保存自动留档，可查看、可回滚、可对比两个时点的差异
3. **月度回顾** —— 每月一个关键节点，自动统计本月完成/进行中/受阻/待启动，以及本月新增、移除、变更的条目
4. **自动备份** —— 每天把快照推送到你的 GitHub 私有仓（人可读的 JSON + Markdown）

---

## 二、快速开始（三种方式）

### 方式 A：Docker（推荐给有服务器的人）

```bash
cd cockpit
cp deploy/.env.example deploy/.env
# 编辑 deploy/.env，把两个密码都改掉

docker compose -f deploy/docker-compose.yml up -d
```

浏览器打开 `http://你的服务器IP:8788`，用管理账户登录（用户名密码见 `deploy/.env`）。

- 数据在 `cockpit-data` 卷里（SQLite 文件），备份直接拷这个目录
- 升级：改完代码后 `docker compose -f deploy/docker-compose.yml up -d --build`

### 方式 B：Cloudflare Workers（推荐给只有 GitHub 账号的人）

1. 新建 D1 数据库：
   ```bash
   npx wrangler d1 create pm-cockpit-db
   ```
   把返回的 `database_id` 填进 `deploy/wrangler.toml`
2. 建表：
   ```bash
   npx wrangler d1 execute pm-cockpit-db --remote --config deploy/wrangler.toml --file=deploy/schema.sql
   ```
3. 设访问密码：在 `deploy/wrangler.toml` 的 `[vars]` 里改 `INIT_ADMIN_PASSWORD` 与 `INIT_VIEW_PASSWORD`
4. 部署：
   ```bash
   npx wrangler deploy --config deploy/wrangler.toml
   ```
   得到 `https://pm-cockpit.<你的子域>.workers.dev`

> **更省事的做法**：用 GitHub Actions 自动部署。在仓库 Settings → Secrets 里加两个 Secret
> （`CLOUDFLARE_API_TOKEN`、`CLOUDFLARE_ACCOUNT_ID`），之后每次 push 到 main 就自动上线，
> 详见 `.github/workflows/deploy.yml`。

### 方式 C：本地先看看

```bash
cd cockpit
INIT_ADMIN_PASSWORD=你的管理密码 INIT_VIEW_PASSWORD=你的查看密码 npm start
# 打开 http://localhost:8788
```

---

## 三、怎么用（给非程序员）

### 登录与安全

登录页有两个通道：

| 通道 | 用途 | 权限 |
|---|---|---|
| **管理账户** | 你自己用 | 可编辑、可管理、可改密码 |
| **访客账户** | 给领导 / 协同方看 | **只读**，改不了任何内容 |

- 默认管理账户 `admin` / `admin`，默认访问密码 `123456`
- **两者都能在登录后修改**：顶栏点用户名 → 「账户设置」
- 密码错 8 次会锁 15 分钟，防止被人猜
- 数据存在你自己的服务器或 Cloudflare 账户里，不经过任何第三方
- 只读限制在**服务端强制**：访客即使绕过界面也写不进去（返回 403）
- **访问密码可直接改**，不用先验证当前密码；**留空 = 取消密码**，拿到链接即可只读查看
- **分享链接自带密码**（类百度网盘提取码）：「账户设置」里输入当前访问密码 → 生成一条含密码的链接，收到的人点开即以访客身份进入；密码用后即从地址栏清除

### 属地
- 顶栏「总览 / 马来西亚 / 泰国」切换
- **总览**是汇总视图，**只读**（不能编辑，避免误改）
- 点 ⚙ 设置属地：改名称、时区、每周工作日、节假日清单
- 日历上点任意一天 → 循环切换「工作日 → 休息日 → 节假日」，只影响那一天，不影响常规规则

### 编辑
1. 点顶栏「编辑」
2. **文字直接点着改**，标题、说明、建议、备注都能改
3. **状态 / 等级**列是下拉框
4. **看板卡片**：鼠标移到卡片右上角出现工具条
   - `⠿` 按住拖动 —— **拖动时卡片会自动折叠成紧凑形态**，长内容不再挡住视线
   - 拖到别的列 = 直接改状态（松手即生效）
   - `←` `→` 也能换列（键盘/触屏更稳）
5. **表格行**：行首 `⠿` 按住拖动排序
6. **板块**：右上角工具条可上移/下移/加行/加列/加卡/删除
7. 点顶栏「＋板块」可以在任意一层添加新板块
8. 停止输入 1.8 秒后**自动保存**，也可以点「保存」立即存
9. 忘了关浏览器也不怕，未保存离开会提醒

### 历史与回顾
- **历史**：顶栏「历史」，每次保存都有版本，可回滚到任意版本
- **回顾**：顶栏「回顾」，选月份 → 一页纸看清「本月完成/进行中/受阻/待启动」「本月新增/移除/变更了什么」
- **节点**：L2 我的清单层的「关键节点」板块，每月建一个可验收的关口，到期时回顾用

### 领导简报（L0）
L0 是给直属领导看的一页纸：当前状态灯、四个数字、最核心的一件事，
以及右侧两块**从 L2 实时派生**的内容 ——「风险点」与「我在做什么」。

这两块不是另维护的文档，而是直接读 L2 的风险台账与动作清单算出来的，
所以简报永远不会和真实进度脱节，也不需要你手动同步。

### 导出
顶栏「导出」提供五种去处：

- **高清长图 PNG** —— 整页长图（L0+L1+L2 全部内容），2 倍清晰度，可直接贴进汇报材料
- **矢量图 SVG** —— 真正的矢量图，放大不糊，PPT 与打印都适用
- **单文件 HTML** —— 样式内联，离线也能打开，转给他人照样看到排版
- **JSON** —— 纯数据备份，可用于迁移或自查
- **打印 / 另存为 PDF** —— 走浏览器打印，排版按纸张宽度自适应

### 水印

顶栏「水印」按钮打开设置（参考 WPS 文档水印）：

- **水印内容**：自定义文字，默认「内部数据，严禁外流」
- **访客水印**：可分别开关「访客昵称」「访问标识」「访问时间」——被截图外传后可定位来源
- **透明度**：滑块调节，默认 30%
- **对自己隐藏水印**：管理员本人看不到，但别人依然看得到（设置随内容一起保存）
- 水印平铺整页，导出 HTML 时可选择一并带上

---

## 四、GitHub 自动备份

配置三个环境变量即可：

| 变量 | 说明 |
|---|---|
| `GITHUB_TOKEN` | Fine-grained PAT，勾选该私有仓的 Contents 读写权限 |
| `GITHUB_REPO` | 形如 `my-org/my-private-repo` |
| `GITHUB_BRANCH` | 分支名，默认 `main` |

开启后每天自动写入：

```
data/马来西亚/2026-12-15.json   ← 当天快照
data/泰国/2026-12-15.json
data/MILESTONES.md               ← 全部关键节点（Markdown，可直接读）
```

Workers 侧在 `wrangler.toml` 的 `[triggers]` 里已配好每日 cron（UTC 03:00）。

---

## 五、技术结构

```
cockpit/
  server/
    worker.js          Cloudflare Workers 入口
    node-server.js     Node/Docker 入口
    lib/
      api.js           全部 API 路由
      db.js            存储抽象：D1 与 SQLite 两份实现
      auth.js          密码哈希、会话、登录限速
      backup.js        GitHub 自动备份
  web/
    index.html
    css/cockpit.css    视觉语言
    js/
      shared.js        共享文档模型（前后端唯一真相源）
      render.js        模型 → DOM
      editor.js        就地编辑、板块增删改排
      dnd.js           拖拽系统
      app.js           主程序
  deploy/              Dockerfile / compose / wrangler.toml / schema.sql
  scripts/
    import-legacy.mjs  旧版单文件 → 新版结构化数据
    export-schema.mjs  导出建表 SQL（供 CI 用）
  seed/seed.json       初始内容（由导入工具生成）
```

**零 npm 依赖**：只用 Node 内置模块和 Web 标准 API。
后端同一份代码跑在 Workers 和 Docker 上，靠存储适配器切换 D1 / SQLite。

---

## 六、从旧版单文件迁移

如果你的项目原先用的是旧版单文件看板，用导入工具转成结构化数据：

```bash
cd cockpit
node scripts/import-legacy.mjs /你的路径/旧版看板.html > seed/seed.json
```

会把旧版里的状态灯、KPI、核心事项、四张表、看板卡片全部转成结构化数据，条数与内容一一对应。

---

## 七、许可与署名

本作品由 **Labib** 设计并开发，采用 **GNU General Public License v3.0（GPL-3.0）**。

二次开发或派生项目必须保留署名与许可证，并在显著位置注明出处：「基于 PM Cockpit（作者 Labib / hackerbs.com）」。

个人主页 · 知识库：https://hackerbs.com ｜ 个人主页：https://halbyte.com
