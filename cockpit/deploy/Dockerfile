# PM Cockpit Cloud · 自托管镜像
# 前端由 Vite 构建为静态产物；后端零 npm 依赖（Node 内置 node:sqlite）
FROM node:24-alpine AS builder

WORKDIR /build

# ---------- 1. 先只拷依赖清单 ----------
# 这一层只在依赖变化时失效，缓存友好。
COPY web-next/package.json web-next/package-lock.json ./web-next/

# 用 npm ci 而非 npm install：严格按 lockfile 安装，
# 不改写 lockfile，也不受宿主机已存在的 node_modules 影响。
RUN cd web-next && npm ci --no-audit --no-fund

# ---------- 2. 再拷构建所需的前端源文件 ----------
# 注意：这里刻意「逐个文件/目录」COPY，不整目录 COPY web-next。
# 整目录 COPY 会把宿主机的 node_modules 一起带进来，
# 其中的 darwin-arm64 原生模块（lightningcss、@rolldown/binding）
# 会覆盖上面 npm ci 装好的 linux-musl 版本，vite build 在 alpine 里直接失败。
# .dockerignore 已排除 node_modules，这里再加一道保险。
COPY web-next/index.html web-next/vite.config.ts web-next/tsconfig.json ./web-next/
COPY web-next/src ./web-next/src

# 共享文档模型：前后端唯一真相源。当前前端未直接引用，
# 但保留在构建上下文中，前端一旦改为直接 import 即可用，无需改 Dockerfile。
COPY shared ./shared

WORKDIR /build/web-next

# vite.config.ts 的 outDir 指向 web-next 的同级目录，即 /build/web-next-dist
RUN npx vite build

# ---------- 运行时 ----------
FROM node:24-alpine

WORKDIR /app
COPY server ./server
COPY shared ./shared
COPY seed ./seed
COPY --from=builder /build/web-next-dist ./web-next-dist

ENV NODE_ENV=production
ENV PORT=8788
ENV HOST=0.0.0.0
ENV DATA_DIR=/data
ENV WEB_DIR=/app/web-next-dist

VOLUME ["/data"]
EXPOSE 8788

HEALTHCHECK --interval=30s --timeout=4s --start-period=8s --retries=3 \
  CMD wget -qO- http://127.0.0.1:8788/api/health || exit 1

CMD ["node", "server/node-server.js"]