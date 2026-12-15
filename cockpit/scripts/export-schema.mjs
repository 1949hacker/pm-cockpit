#!/usr/bin/env node
/* 导出建表 SQL，供 CI 的 wrangler d1 execute 使用 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const { SCHEMA } = await import(path.join(__dirname, '..', 'server', 'lib', 'db.js'));

const out = process.argv[2] || path.join(__dirname, '..', 'deploy', 'schema.sql');
const sql = '-- PM Cockpit Cloud · 数据库结构\n-- 由 server/lib/db.js 自动导出，勿手改\n\n' +
  SCHEMA.join(';\n\n') + ';\n';
fs.mkdirSync(path.dirname(out), { recursive: true });
fs.writeFileSync(out, sql);
console.log('已生成 ' + out + '（' + SCHEMA.length + ' 张表）');
