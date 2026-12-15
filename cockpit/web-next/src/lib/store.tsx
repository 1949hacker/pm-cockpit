import * as React from 'react';
import { api, type Bootstrap } from './api';
import type { Doc, Region } from './types';

/* ============================================================
   状态层
   关键设计：文档变更走「不可变更新」，React 只重渲染受影响的板块，
   不再整页重建 —— 卡片展开/收起状态因此不会丢。
   ============================================================ */

export type ViewKey = 'L0' | 'L1' | 'L2';

interface AppState {
  booted: boolean;
  authed: boolean;
  username: string;
  role: 'admin' | 'viewer';
  regions: Region[];
  regionId: string;
  view: ViewKey;
  doc: Doc | null;
  rev: number;
  dirty: boolean;
  editing: boolean;
  readOnly: boolean;
  saving: boolean;
  error: string | null;
}

interface AppActions {
  setView: (v: ViewKey) => void;
  setRegion: (id: string) => Promise<void>;
  toggleEdit: () => void;
  save: () => Promise<void>;
  /* 文档变更：接收修改后的 doc，落盘并标记脏 */
  patch: (updater: (d: Doc) => Doc) => void;
  /** 局部即时更新（拖拽等高频操作）：先改内存，不触发文档级保存 */
  patchLocal: (updater: (d: Doc) => Doc) => void;
  logout: () => Promise<void>;
  reload: () => Promise<void>;
  setError: (e: string | null) => void;
}

const Ctx = React.createContext<(AppState & { actions: AppActions }) | null>(null);

export function useApp() {
  const v = React.useContext(Ctx);
  if (!v) throw new Error('useApp 必须在 AppProvider 内使用');
  return v;
}

export function AppProvider({ children }: { children: React.ReactNode }) {
  const [state, setState] = React.useState<AppState>({
    booted: false,
    authed: false,
    username: '',
    role: 'admin',
    regions: [],
    regionId: '',
    view: 'L0',
    doc: null,
    rev: 0,
    dirty: false,
    editing: false,
    readOnly: false,
    saving: false,
    error: null
  });

  const saveTimer = React.useRef<number | null>(null);

  const loadDoc = React.useCallback(async (regionId: string) => {
    const res = await api.doc(regionId);
    setState((s) => ({
      ...s,
      doc: res.doc,
      rev: res.rev,
      dirty: false,
      readOnly: !!res.readOnly || s.role === 'viewer'
    }));
  }, []);

  React.useEffect(() => {
    (async () => {
      try {
        const b: Bootstrap = await api.bootstrap();
        if (!b.authenticated) {
          setState((s) => ({ ...s, booted: true, authed: false }));
          return;
        }
        setState((s) => ({
          ...s,
          booted: true,
          authed: true,
          username: b.user?.username || '',
          role: (b.user?.role as any) || 'admin',
          regions: b.regions || []
        }));
        await loadDoc('');
      } catch (e: any) {
        setState((s) => ({ ...s, booted: true, error: e.message }));
      }
    })();
  }, [loadDoc]);

  const persist = React.useCallback(async (regionId: string, doc: Doc) => {
    setState((s) => ({ ...s, saving: true }));
    try {
      const res = await api.saveDoc(regionId, doc);
      setState((s) => ({ ...s, rev: res.rev, saving: false }));
    } catch (e: any) {
      setState((s) => ({ ...s, saving: false, error: e.message }));
    }
  }, []);

  const actions = React.useMemo<AppActions>(() => {
    const scheduleSave = (regionId: string, doc: Doc) => {
      if (saveTimer.current) window.clearTimeout(saveTimer.current);
      saveTimer.current = window.setTimeout(() => persist(regionId, doc), 1200);
    };

    return {
      setView: (v) => setState((s) => ({ ...s, view: v })),

      setRegion: async (id) => {
        const s = state;
        if (s.dirty && s.doc) await persist(s.regionId, s.doc);
        setState((prev) => ({ ...prev, regionId: id }));
        await loadDoc(id);
      },

      toggleEdit: () =>
        setState((s) => {
          if (s.role === 'viewer' || s.readOnly) return s;
          return { ...s, editing: !s.editing };
        }),

      save: async () => {
        const s = state;
        if (!s.doc) return;
        await persist(s.regionId, s.doc);
        setState((prev) => ({ ...prev, dirty: false }));
      },

      patch: (updater) => {
        setState((s) => {
          if (!s.doc) return s;
          const next = updater(s.doc);
          scheduleSave(s.regionId, next);
          return { ...s, doc: next, dirty: true };
        });
      },

      patchLocal: (updater) => {
        setState((s) => (s.doc ? { ...s, doc: updater(s.doc), dirty: true } : s));
      },

      logout: async () => {
        await api.logout();
        location.reload();
      },

      reload: async () => {
        await loadDoc(state.regionId);
      },

      setError: (e) => setState((s) => ({ ...s, error: e }))
    };
  }, [state, loadDoc, persist]);

  const value = { ...state, actions };
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
