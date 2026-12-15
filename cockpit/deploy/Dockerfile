# PM Cockpit Cloud · 自托管镜像
# 前端由 Vite 构建为静态产物；后端零 npm 依赖（Node 内置 node:sqlite）
FROM node:24-alpine AS builder

WORKDIR /build
COPY web-next/package.json ./web-next/package-lock.json* ./web-next/
RUN cd web-next && npm install

COPY shared ./shared
COPY web-next ./web-next
WORKDIR /build/web-next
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
