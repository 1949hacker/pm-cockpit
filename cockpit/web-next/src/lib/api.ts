import type { Doc, Region, Milestone, Revision, ReviewData } from './types';

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(path, {
    credentials: 'same-origin',
    ...init,
    headers: {
      ...(init?.body ? { 'content-type': 'application/json' } : {}),
      ...(init?.headers || {})
    }
  });
  const ct = res.headers.get('content-type') || '';
  const body = ct.includes('json') ? await res.json() : await res.text();
  if (!res.ok) {
    const msg = typeof body === 'object' && body && (body as any).error
      ? (body as any).error
      : '请求失败 ' + res.status;
    throw new Error(msg);
  }
  return body as T;
}

export interface Bootstrap {
  authenticated: boolean;
  needsSetup: boolean;
  user?: { username: string; role: string };
  workspace?: { id: string; name: string };
  regions: Region[];
}

export const api = {
  bootstrap: () => request<Bootstrap>('/api/bootstrap'),

  login: (mode: 'admin' | 'viewer', username: string, password: string) =>
    request<{ ok: boolean; username: string; role: string }>('/api/login', {
      method: 'POST',
      body: JSON.stringify({ mode, username, password })
    }),

  logout: () => request<{ ok: boolean }>('/api/logout', { method: 'POST' }),

  regions: () => request<{ regions: Region[] }>('/api/regions'),

  createRegion: (body: Partial<Region>) =>
    request<{ region: Region }>('/api/regions', {
      method: 'POST',
      body: JSON.stringify(body)
    }),

  updateRegion: (id: string, body: Partial<Region>) =>
    request<{ region: Region }>('/api/regions/' + encodeURIComponent(id), {
      method: 'PATCH',
      body: JSON.stringify(body)
    }),

  doc: (region: string) =>
    request<{ region: string; rev: number; updatedAt: string; readOnly?: boolean; doc: Doc }>(
      '/api/doc' + (region ? '?region=' + encodeURIComponent(region) : '')
    ),

  saveDoc: (region: string, doc: Doc) =>
    request<{ ok: boolean; rev: number; updatedAt: string }>('/api/doc', {
      method: 'PUT',
      body: JSON.stringify({ region, doc, kind: 'auto' })
    }),

  revisions: (region: string) =>
    request<{ revisions: Revision[] }>(
      '/api/revisions' + (region ? '?region=' + encodeURIComponent(region) : '')
    ),

  revision: (id: string) =>
    request<{ revision: Revision & { doc: Doc } }>('/api/revisions/' + encodeURIComponent(id)),

  restoreRevision: (id: string) =>
    request<{ ok: boolean; rev: number }>('/api/revisions/' + encodeURIComponent(id) + '/restore', {
      method: 'POST'
    }),

  milestones: (region: string) =>
    request<{ milestones: Milestone[] }>(
      '/api/milestones' + (region ? '?region=' + encodeURIComponent(region) : '')
    ),

  createMilestone: (body: Record<string, unknown>) =>
    request<{ ok: boolean; id: string }>('/api/milestones', {
      method: 'POST',
      body: JSON.stringify(body)
    }),

  updateMilestone: (id: string, body: Partial<Milestone>) =>
    request<{ milestone: Milestone }>('/api/milestones/' + encodeURIComponent(id), {
      method: 'PATCH',
      body: JSON.stringify(body)
    }),

  deleteMilestone: (id: string) =>
    request<{ ok: boolean }>('/api/milestones/' + encodeURIComponent(id), { method: 'DELETE' }),

  review: (region: string, period: string) =>
    request<ReviewData>(
      '/api/review?region=' + encodeURIComponent(region) + '&period=' + encodeURIComponent(period)
    ),

  settings: (key: string) =>
    request<{ value: string | null }>('/api/settings?key=' + encodeURIComponent(key)),

  saveSettings: (key: string, value: string) =>
    request<{ ok: boolean }>('/api/settings', {
      method: 'PUT',
      body: JSON.stringify({ key, value })
    }),

  account: () =>
    request<{ username: string; hasViewPassword: boolean }>('/api/account'),

  changePassword: (currentPassword: string, newPassword: string) =>
    request<{ ok: boolean }>('/api/account/password', {
      method: 'POST',
      body: JSON.stringify({ currentPassword, newPassword })
    }),

  changeViewPassword: (newPassword: string) =>
    request<{ ok: boolean; passwordRequired: boolean }>('/api/account/view-password', {
      method: 'POST',
      body: JSON.stringify({ newPassword })
    }),

  /** 生成分享链接：把访问密码写进 URL（类百度网盘提取码） */
  shareLink: (password: string) =>
    request<{ ok: boolean; url: string; password: string }>('/api/share-link', {
      method: 'POST',
      body: JSON.stringify({ password })
    }),

  backup: () => request<{ ok: boolean; written: string[] }>('/api/backup', { method: 'POST' })
};
