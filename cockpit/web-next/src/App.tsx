import * as React from 'react';
import { useApp, type ViewKey } from './lib/store';
import { api } from './lib/api';
import {
  Badge, Button, Card, CardBody, Check, Dialog, Empty, Field, Input, Slider
} from './lib/ui';
import { CommandPalette, type CmdItem } from './components/CommandPalette';
import { WatermarkLayer } from './components/Watermark';
import { WatermarkDialog, AccountDialog } from './components/Dialogs';
import { RegionDialog } from './components/RegionDialog';
import { CardEditor } from './components/CardEditor';
import { HistoryPanel } from './components/HistoryPanel';
import { ReviewPanel } from './components/ReviewPanel';
import { ExportDialog } from './components/ExportDialog';
import { Overview } from './views/Overview';
import { Decisions } from './views/Decisions';
import { Execution } from './views/Execution';
import { cn } from './lib/utils';
import './styles.css';

/* ============================================================
   主应用外壳
   ============================================================ */
const VIEWS: { key: ViewKey; label: string; desc: string }[] = [
  { key: 'L0', label: '简报', desc: '给直属领导：状态 · 风险 · 要什么 · 在做什么' },
  { key: 'L1', label: '协同', desc: '给同事：各人要做什么 · 卡点 · 时点' },
  { key: 'L2', label: '我的', desc: '我的动作 · 完成标准 · 风险台账' }
];

function Login({ sharePw = '' }: { sharePw?: string }) {
  const { actions } = useApp();
  const [mode, setMode] = React.useState<'admin' | 'viewer'>('admin');
  const [username, setUsername] = React.useState('admin');
  const [password, setPassword] = React.useState('');
  const [err, setErr] = React.useState('');
  const [busy, setBusy] = React.useState(false);

  const submit = async () => {
    setErr('');
    if (!password && mode === 'admin') { setErr('请输入密码'); return; }
    setBusy(true);
    try {
      await api.login(mode, username, password);
      location.reload();
    } catch (e: any) {
      setErr(e.message || '登录失败');
      setBusy(false);
    }
  };

  /* 分享链接带 pw → 直接以访客身份进入（类百度网盘提取码） */
  React.useEffect(() => {
    if (!sharePw) return;
    setMode('viewer');
    setPassword(sharePw);
    (async () => {
      try {
        await api.login('viewer', '', sharePw);
        location.reload();
      } catch (e: any) {
        setErr(e.message || '链接无效或密码已变更');
      }
    })();
  }, []);

  return (
    <div className="flex min-h-screen items-center justify-center p-6">
      <div className="w-full max-w-[380px]">
        <div className="mb-6 text-center">
          <img
            src="/halbyte-logo.png"
            alt="halbyte"
            className="mx-auto mb-3 h-[38px] w-[38px] rounded-[10px] object-contain"
          />
          <div className="text-[15px] font-semibold tracking-tight text-[var(--color-ink)]">
            PM Cockpit
          </div>
          <div className="mt-1 text-[12.5px] text-[var(--color-ink-4)]">
            项目管理驾驶舱
          </div>
          <div className="mt-1.5 text-[11px] text-[var(--color-ink-4)]">
            出品：halbyte
          </div>
        </div>

        <div className="panel p-5">
          <div className="mb-4 flex gap-1 rounded-lg bg-[var(--color-line-soft)] p-1">
            {([
              { k: 'admin', label: '管理账户' },
              { k: 'viewer', label: '访客账户' }
            ] as const).map((t) => (
              <button
                key={t.k}
                type="button"
                onClick={() => setMode(t.k)}
                className={cn(
                  'flex-1 rounded-md py-1.5 text-[12.5px] font-medium transition-colors',
                  mode === t.k
                    ? 'bg-[var(--color-surface)] text-[var(--color-ink)] shadow-[var(--shadow-xs)]'
                    : 'text-[var(--color-ink-3)]'
                )}
              >
                {t.label}
              </button>
            ))}
          </div>

          {mode === 'admin' ? (
            <Field label="用户名">
              <Input
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && submit()}
              />
            </Field>
          ) : (
            <Field hint="只读访问：看领导简报与同事协同，无法修改任何内容">
              <Input
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="访问密码"
                onKeyDown={(e) => e.key === 'Enter' && submit()}
              />
            </Field>
          )}

          {mode === 'admin' && (
            <Field label="密码">
              <Input
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && submit()}
              />
            </Field>
          )}

          {err ? (
            <div className="mb-3 text-[12px] text-[var(--color-r-ink)]">{err}</div>
          ) : null}

          <Button variant="primary" className="w-full" onClick={submit} disabled={busy}>
            {busy ? '进入中…' : '进入'}
          </Button>
        </div>
      </div>
    </div>
  );
}

function App() {
  const app = useApp();

  /* 分享链接的密码：首次渲染时就抓住 ——
     应用挂载后会立刻把地址栏里的 pw 清掉，
     等登录页挂载时 URL 里已经没有密码了。 */
  const [sharePw] = React.useState(() =>
    new URLSearchParams(location.search).get('pw') || ''
  );

  /* 地址栏里的 pw 一律清掉 ——
     密码不该留在地址栏、浏览器历史与 Referer 里。 */
  React.useEffect(() => {
    const q = new URLSearchParams(location.search);
    if (!q.has('pw')) return;
    q.delete('pw');
    const rest = q.toString();
    history.replaceState(null, '', location.pathname + (rest ? '?' + rest : '') + location.hash);
  }, []);
  const { doc, regions, regionId, view, actions, editing, role, dirty, saving } = app;
  const [paletteOpen, setPaletteOpen] = React.useState(false);
  const [wmOpen, setWmOpen] = React.useState(false);
  const [acctOpen, setAcctOpen] = React.useState(false);
  const [menuOpen, setMenuOpen] = React.useState(false);
  const [rgOpen, setRgOpen] = React.useState(false);
  const [histOpen, setHistOpen] = React.useState(false);
  const [reviewOpen, setReviewOpen] = React.useState(false);
  const [exportOpen, setExportOpen] = React.useState(false);
  const [watermark, setWatermark] = React.useState<any>(null);
  const [wmSession, setWmSession] = React.useState<any>(null);

  /* 水印设置从服务端读 */
  React.useEffect(() => {
    if (!app.authed) return;
    api.settings('watermark').then((r) => {
      let w: any = {};
      try { w = r.value ? JSON.parse(r.value) : {}; } catch {}
      setWatermark(w);
      const now = new Date();
      const pad = (v: number) => (v < 10 ? '0' : '') + v;
      setWmSession({
        nickname: app.username,
        id: (app.username || 'v') + '-' + Math.random().toString(36).slice(2, 8).toUpperCase(),
        time:
          now.getFullYear() + '-' + pad(now.getMonth() + 1) + '-' + pad(now.getDate()) +
          ' ' + pad(now.getHours()) + ':' + pad(now.getMinutes()) + ':' + pad(now.getSeconds())
      });
    });
  }, [app.authed, app.username]);

  /* 命令面板快捷键 */
  React.useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setPaletteOpen((v) => !v);
      }
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 's') {
        e.preventDefault();
        actions.save();
      }
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [actions]);

  /* 当前打开的卡片（跨板块查找） —— 必须位于所有 early return 之前 */
  const activeCard = React.useMemo(() => {
    if (!doc || !app.cardEditor) return null;
    for (const t of doc.tiers) {
      for (const b of t.blocks) {
        if (b.id !== app.cardEditor!.blockId) continue;
        if (b.type === 'kanban') {
          const c = b.cards.find((x) => x.id === app.cardEditor!.cardId);
          if (c) return c;
        }
      }
    }
    return null;
  }, [doc, app.cardEditor]);

  /* 命令面板条目 */
  const cmdItems: CmdItem[] = React.useMemo(() => {
    const items: CmdItem[] = [];
    VIEWS.forEach((v) =>
      items.push({
        id: 'view-' + v.key,
        label: v.label,
        hint: v.desc,
        group: '视图',
        run: () => actions.setView(v.key)
      })
    );
    items.push({
      id: 'edit',
      label: editing ? '结束编辑' : '进入编辑',
      hint: 'Cmd/Ctrl + S 保存',
      group: '操作',
      run: () => actions.toggleEdit()
    });
    items.push({
      id: 'save',
      label: '立即保存',
      group: '操作',
      run: () => actions.save()
    });
    items.push({
      id: 'history',
      label: '版本历史',
      hint: '查看与回滚历史版本',
      group: '操作',
      run: () => setHistOpen(true)
    });
    items.push({
      id: 'review',
      label: '月度回顾',
      hint: '这个月变了什么',
      group: '操作',
      run: () => setReviewOpen(true)
    });
    items.push({
      id: 'export',
      label: '导出',
      hint: 'PNG / HTML / JSON / 打印',
      group: '操作',
      run: () => setExportOpen(true)
    });
    items.push({
      id: 'wm',
      label: '水印设置',
      group: '设置',
      run: () => setWmOpen(true)
    });
    items.push({
      id: 'acct',
      label: '账户设置',
      group: '设置',
      run: () => setAcctOpen(true)
    });
    regions.forEach((r) =>
      items.push({
        id: 'rg-' + r.id,
        label: r.name,
        hint: '切换属地',
        group: '属地',
        run: () => actions.setRegion(r.id)
      })
    );
    (doc?.tiers || []).forEach((t) =>
      t.blocks.forEach((b) => {
        if (b.type === 'kanban') {
          b.cards.forEach((c) =>
            items.push({
              id: 'card-' + c.id,
              label: c.title || '未命名卡片',
              hint: t.title,
              group: '卡片',
              run: () => {
                actions.setView(t.level as ViewKey);
              }
            })
          );
        }
        if (b.type === 'table') {
          items.push({
            id: 'tbl-' + b.id,
            label: b.title || '表格',
            hint: b.rows.length + ' 行',
            group: '板块',
            run: () => actions.setView(t.level as ViewKey)
          });
        }
      })
    );
    return items;
  }, [doc, regions, editing, actions]);


  if (!app.booted) {
    return (
      <div className="flex min-h-screen items-center justify-center">
        <div className="text-[13px] text-[var(--color-ink-4)]">载入中…</div>
      </div>
    );
  }
  if (!app.authed) return <Login sharePw={sharePw} />;

  const currentRegion = regions.find((r) => r.id === regionId);
  const isOverview = regionId === '';
  const viewMeta = VIEWS.find((v) => v.key === view)!;

  return (
    <div className="min-h-screen">
      {/* ---------- 顶栏 ---------- */}
      <header className="sticky top-0 z-[9000] border-b border-[var(--color-line)] bg-[rgba(255,255,255,.92)] backdrop-blur-xl">
        <div className="mx-auto flex max-w-[1500px] items-center gap-3 px-6 py-2.5">
          {/* 品牌 + 视图切换 */}
          <div className="flex items-center gap-3">
            <div className="flex items-center gap-2">
              <img
                src="/halbyte-logo.png"
                alt="halbyte"
                className="h-[22px] w-[22px] rounded-[6px] object-contain"
              />
              <span className="text-[13.5px] font-semibold tracking-tight text-[var(--color-ink)]">
                PM Cockpit
              </span>
              <span className="text-[11px] font-medium text-[var(--color-ink-4)]">
                by halbyte
              </span>
            </div>
            <div className="flex gap-0.5 rounded-lg bg-[var(--color-line-soft)] p-0.5">
              {VIEWS.map((v) => (
                <button
                  key={v.key}
                  type="button"
                  onClick={() => actions.setView(v.key)}
                  title={v.desc}
                  className={cn(
                    'rounded-md px-2.5 py-1 text-[12.5px] font-medium transition-colors',
                    view === v.key
                      ? 'bg-[var(--color-surface)] text-[var(--color-ink)] shadow-[var(--shadow-xs)]'
                      : 'text-[var(--color-ink-3)] hover:text-[var(--color-ink-2)]'
                  )}
                >
                  {v.label}
                </button>
              ))}
            </div>
          </div>

          <div className="flex-1" />

          {/* 属地切换 */}
          <div className="flex items-center gap-1.5">
            <span className="text-[11.5px] text-[var(--color-ink-4)]">属地</span>
            <div className="flex items-center gap-1">
              <div className="flex gap-0.5 rounded-lg bg-[var(--color-line-soft)] p-0.5">
              <button
                type="button"
                onClick={() => actions.setRegion('')}
                className={cn(
                  'rounded-md px-2.5 py-1 text-[12.5px] font-medium transition-colors',
                  regionId === ''
                    ? 'bg-[var(--color-surface)] text-[var(--color-ink)] shadow-[var(--shadow-xs)]'
                    : 'text-[var(--color-ink-3)]'
                )}
              >
                总览
              </button>
              {regions.map((r) => (
                <button
                  key={r.id}
                  type="button"
                  onClick={() => actions.setRegion(r.id)}
                  className={cn(
                    'flex items-center gap-1.5 rounded-md px-2.5 py-1 text-[12.5px] font-medium transition-colors',
                    regionId === r.id
                      ? 'bg-[var(--color-surface)] text-[var(--color-ink)] shadow-[var(--shadow-xs)]'
                      : 'text-[var(--color-ink-3)]'
                  )}
                >
                  <span className="h-[6px] w-[6px] rounded-full" style={{ background: r.color }} />
                  {r.name}
                </button>
              ))}
              </div>
              <button
                type="button"
                onClick={() => setRgOpen(true)}
                title="属地设置（工作日 / 节假日）"
                className="h-7 w-7 rounded-md text-[13px] text-[var(--color-ink-4)] transition-colors hover:bg-[var(--color-line-soft)] hover:text-[var(--color-ink-2)]"
              >
                ⚙
              </button>
            </div>
          </div>

          {/* 工具 */}
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => setPaletteOpen(true)}
              className="flex h-7 items-center gap-1.5 rounded-md border border-[var(--color-line)] bg-[var(--color-surface)] px-2 text-[12px] text-[var(--color-ink-4)] transition-colors hover:border-[var(--color-line-strong)] hover:text-[var(--color-ink-3)]"
            >
              <svg width="12" height="12" viewBox="0 0 16 16" fill="none">
                <circle cx="7" cy="7" r="4.5" stroke="currentColor" strokeWidth="1.4" />
                <path d="M10.5 10.5 14 14" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
              </svg>
              搜索
              <kbd className="ml-1 rounded border border-[var(--color-line)] bg-[var(--color-surface-2)] px-1 text-[10px]">
                ⌘K
              </kbd>
            </button>

            <div className="flex items-center gap-0.5">
              <Button variant="ghost" size="sm" onClick={() => setHistOpen(true)} title="版本历史">
                历史
              </Button>
              <Button variant="ghost" size="sm" onClick={() => setReviewOpen(true)} title="月度回顾">
                回顾
              </Button>
              <Button variant="ghost" size="sm" onClick={() => setExportOpen(true)} title="导出">
                导出
              </Button>
            </div>

            {role === 'admin' && (
              isOverview ? (
                <span
                  className="rounded-md bg-[var(--color-line-soft)] px-2 py-1 text-[11.5px] text-[var(--color-ink-4)]"
                  title="总览是各属地的聚合视图，只读；切到具体属地即可编辑"
                >
                  总览只读
                </span>
              ) : (
                <Button
                  variant={editing ? 'subtle' : 'default'}
                  size="sm"
                  onClick={() => actions.toggleEdit()}
                >
                  {editing ? '完成编辑' : '编辑'}
                </Button>
              )
            )}

            <Button
              variant={dirty ? 'primary' : 'default'}
              size="sm"
              onClick={() => actions.save()}
              disabled={!dirty || saving}
            >
              {saving ? '保存中' : dirty ? '保存 ●' : '已保存'}
            </Button>

            <div className="relative">
              <button
                type="button"
                onClick={() => setMenuOpen((v) => !v)}
                className="flex h-7 items-center gap-1.5 rounded-md px-1.5 text-[12.5px] font-medium text-[var(--color-ink-2)] transition-colors hover:bg-[var(--color-line-soft)]"
              >
                <span className="flex h-[18px] w-[18px] items-center justify-center rounded-full bg-[var(--color-brand)] text-[10px] font-bold text-white">
                  {app.username.slice(0, 1).toUpperCase()}
                </span>
                {app.username}
              </button>
              {menuOpen && (
                <>
                  <div className="fixed inset-0 z-[9500]" onClick={() => setMenuOpen(false)} />
                  <div className="absolute right-0 top-[34px] z-[9501] w-[190px] overflow-hidden rounded-lg border border-[var(--color-line)] bg-[var(--color-surface)] py-1 shadow-[var(--shadow-lg)]">
                    {[
                      { l: '水印设置', r: () => { setMenuOpen(false); setWmOpen(true); } },
                      { l: '账户设置', r: () => { setMenuOpen(false); setAcctOpen(true); } },
                      { l: '退出登录', r: () => { setMenuOpen(false); actions.logout(); } }
                    ].map((x) => (
                      <button
                        key={x.l}
                        type="button"
                        onClick={x.r}
                        className="block w-full px-3 py-1.5 text-left text-[12.5px] text-[var(--color-ink-2)] transition-colors hover:bg-[var(--color-line-soft)]"
                      >
                        {x.l}
                      </button>
                    ))}
                  </div>
                </>
              )}
            </div>
          </div>
        </div>
      </header>

      {/* ---------- 主体 ---------- */}
      <main className="mx-auto max-w-[1500px] px-6 py-5">
        <div className="mb-4 flex items-baseline gap-3">
          <h1 className="text-[17px] font-semibold tracking-tight text-[var(--color-ink)]">
            {doc?.workspace?.title || '驾驶舱'}
          </h1>
          {currentRegion ? (
            <span className="flex items-center gap-1.5 text-[12px] text-[var(--color-ink-3)]">
              <span className="h-[6px] w-[6px] rounded-full" style={{ background: currentRegion.color }} />
              {currentRegion.name}
            </span>
          ) : (
            <Badge tone="neutral">总览 · 全部属地</Badge>
          )}
          <span className="text-[12px] text-[var(--color-ink-4)]">{viewMeta.desc}</span>
        </div>

        {!doc ? (
          <Empty title="尚未载入内容" />
        ) : view === 'L0' ? (
          <Overview region={currentRegion} />
        ) : view === 'L1' ? (
          <Decisions />
        ) : (
          <Execution />
        )}
      </main>

      {/* 导出用的整页容器：三层内容都在，导出得到的是一张完整长图。
          inert 让这��副本不可聚焦 —— 否则 Tab 会走进看不见的重复内容里。 */}
      <div className="export-capture" aria-hidden inert>
        <div className="mx-auto max-w-[1500px] px-6 py-5">
          <div className="mb-4 flex items-baseline gap-3">
            <h1 className="text-[17px] font-semibold tracking-tight text-[var(--color-ink)]">
              {doc?.workspace?.title || '驾驶舱'}
            </h1>
            <Badge tone="neutral">
              {currentRegion ? currentRegion.name : '总览 · 全部属地'}
            </Badge>
          </div>
          <Overview region={currentRegion} />
          <div className="mt-5">
            <Decisions />
          </div>
          <div className="mt-5">
            <Execution />
          </div>
        </div>
        {/* 导出专用水印：铺满整页内容高度，导出时可选保留 */}
        <WatermarkLayer
          watermark={watermark}
          wmSession={wmSession}
          role={role}
          variant="export"
        />
      </div>

      <WatermarkLayer watermark={watermark} wmSession={wmSession} role={role} />
      <CommandPalette
        open={paletteOpen}
        onClose={() => setPaletteOpen(false)}
        items={cmdItems}
      />
      <WatermarkDialog open={wmOpen} onClose={() => setWmOpen(false)} value={watermark} onSave={setWatermark} />
      <AccountDialog open={acctOpen} onClose={() => setAcctOpen(false)} />
      <RegionDialog open={rgOpen} onClose={() => setRgOpen(false)} region={currentRegion} />
      <HistoryPanel open={histOpen} onClose={() => setHistOpen(false)} />
      <ReviewPanel open={reviewOpen} onClose={() => setReviewOpen(false)} />
      <ExportDialog open={exportOpen} onClose={() => setExportOpen(false)} />
      <CardEditor
        open={!!app.cardEditor}
        card={activeCard}
        onClose={() => actions.closeCard()}
        onChange={(patch) => actions.updateCard(patch)}
        onDelete={() => actions.deleteCard()}
      />
    </div>
  );
}

export default App;
