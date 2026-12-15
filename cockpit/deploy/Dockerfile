# PM Cockpit Cloud · 自托管镜像
# 零 npm 依赖：仅需 Node 22+（内置 node:sqlite）
FROM node:24-alpine

WORKDIR /app

COPY package.json ./
COPY server ./server
COPY web ./web
COPY seed ./seed

ENV NODE_ENV=production
ENV PORT=8788
ENV HOST=0.0.0.0
ENV DATA_DIR=/data

VOLUME ["/data"]
EXPOSE 8788

HEALTHCHECK --interval=30s --timeout=4s --start-period=8s --retries=3 \
  CMD wget -qO- http://127.0.0.1:8788/api/health || exit 1

CMD ["node", "server/node-server.js"]
