import * as React from 'react';
import { api } from '../lib/api';
import { Button, Check, Dialog, Field, Input, Slider, Textarea } from '../lib/ui';

/* ============================================================
   水印设置（参照 WPS 的水印面板）
   ============================================================ */
export function WatermarkDialog({
  open,
  onClose,
  value,
  onSave
}: {
  open: boolean;
  onClose: () => void;
  value: any;
  onSave: (v: any) => void;
}) {
  const [draft, setDraft] = React.useState<any>(value || {});
  const [saving, setSaving] = React.useState(false);

  React.useEffect(() => {
    if (open) setDraft(value || {});
  }, [open, value]);

  const set = (k: string, v: any) => setDraft((d: any) => ({ ...d, [k]: v }));

  const save = async () => {
    setSaving(true);
    try {
      await api.saveSettings('watermark', JSON.stringify(draft));
      onSave(draft);
      onClose();
    } finally {
      setSaving(false);
    }
  };

  /* 预览：随参数实时变化 */
  const previewText = [
    draft.text,
    draft.showNickname ? 'admin' : '',
    draft.showId ? 'admin-XXXXXX' : '',
    draft.showTime ? '2026-12-15 12:00:00' : ''
  ].filter(Boolean);

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="水印设置"
      description="为页面加上可追溯标记，被截图外传时仍能定位来源"
      footer={
        <>
          <Button variant="ghost" size="md" onClick={onClose}>
            取消
          </Button>
          <Button variant="primary" size="md" onClick={save} disabled={saving}>
            {saving ? '保存中…' : '确定'}
          </Button>
        </>
      }
    >
      <Field label="水印内容" hint="文字水印，平铺在整个页面上">
        <Input
          value={draft.text || ''}
          onChange={(e) => set('text', e.target.value)}
          placeholder="内部数据，严禁外流"
        />
      </Field>

      <Field label="访客水印" hint="内容被截图和外传后可定位来源">
        <div className="flex flex-col gap-2">
          <Check
            checked={!!draft.showNickname}
            onChange={(v) => set('showNickname', v)}
            label="访客昵称"
          />
          <Check
            checked={!!draft.showId}
            onChange={(v) => set('showId', v)}
            label="访问标识"
          />
          <Check
            checked={!!draft.showTime}
            onChange={(v) => set('showTime', v)}
            label="访问时间"
          />
        </div>
      </Field>

      <Field label="水印效果">
        <div
          className="relative h-[150px] overflow-hidden rounded-lg border border-[var(--color-line)] bg-[var(--color-surface)]"
        >
          <div className="absolute inset-0 p-4">
            <div className="h-[18px] w-[62%] rounded bg-[var(--color-line-soft)]" />
            <div className="mt-2 h-[6px] w-[86%] rounded bg-[var(--color-line-soft)]" />
            <div className="mt-1.5 h-[6px] w-[72%] rounded bg-[var(--color-line-soft)]" />
            <div className="mt-1.5 h-[6px] w-[44%] rounded bg-[var(--color-line-soft)]" />
          </div>
          {draft.enabled !== false && previewText.length > 0 && (
            <div
              className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center gap-1"
              style={{ opacity: draft.opacity ?? 0.3 }}
            >
              {previewText.map((t: string, i: number) => (
                <div
                  key={i}
                  className="text-[13px] font-semibold text-[#8a94a6]"
                  style={{ transform: 'rotate(-22deg)' }}
                >
                  {t}
                </div>
              ))}
            </div>
          )}
        </div>
        <div className="mt-3 flex items-center gap-3">
          <span className="shrink-0 text-[12px] text-[var(--color-ink-3)]">透明度</span>
          <Slider
            value={Math.round((draft.opacity ?? 0.3) * 100)}
            onChange={(v) => set('opacity', v / 100)}
          />
          <span className="num w-[42px] shrink-0 text-right text-[12px] text-[var(--color-ink-3)]">
            {Math.round((draft.opacity ?? 0.3) * 100)}%
          </span>
        </div>
      </Field>

      <Field label="其他设置">
        <div className="flex flex-col gap-2">
          <Check
            checked={draft.enabled !== false}
            onChange={(v) => set('enabled', v)}
            label="启用水印"
          />
          <Check
            checked={!!draft.hideForSelf}
            onChange={(v) => set('hideForSelf', v)}
            label="对自己隐藏水印"
          />
        </div>
        <div className="mt-2 text-[11.5px] leading-relaxed text-[var(--color-ink-4)]">
          开启后仅你本人看不到；其他人打开仍会看到水印。
        </div>
      </Field>
    </Dialog>
  );
}

/* ============================================================
   账户设置：改管理密码 / 改查看密码
   ============================================================ */
export function AccountDialog({
  open,
  onClose
}: {
  open: boolean;
  onClose: () => void;
}) {
  const [info, setInfo] = React.useState<any>(null);
  const [cur, setCur] = React.useState('');
  const [next, setNext] = React.useState('');
  const [vnext, setVnext] = React.useState('');
  const [msg, setMsg] = React.useState('');
  const [err, setErr] = React.useState('');
  const [sharePw, setSharePw] = React.useState('');
  const [shareUrl, setShareUrl] = React.useState('');

  React.useEffect(() => {
    if (!open) return;
    api.account().then(setInfo).catch(() => {});
    setCur(''); setNext(''); setVnext(''); setMsg(''); setErr(''); setSharePw(''); setShareUrl('');
  }, [open]);

  const saveAdmin = async () => {
    setErr(''); setMsg('');
    try {
      await api.changePassword(cur, next);
      setMsg('管理密码已更新');
      setCur(''); setNext('');
    } catch (e: any) { setErr(e.message); }
  };

  const saveView = async () => {
    setErr(''); setMsg('');
    const pw = vnext;
    try {
      const res = await api.changeViewPassword(pw);
      setMsg(
        res.passwordRequired
          ? '访问密码已更新，旧密码立即失效'
          : '已取消访问密码 —— 现在拿到链接的人可直接只读查看'
      );
      setVnext('');
      /* 密码刚输入过，顺手把分享链接也生成好，省得再输一遍 */
      if (res.passwordRequired && pw){
        try {
          const link = await api.shareLink(pw);
          setShareUrl(link.url);
          setSharePw('');
          try {
            await navigator.clipboard.writeText(link.url);
            setMsg('访问密码已更新，分享链接已生成并复制到剪贴板');
          } catch (_) {
            setMsg('访问密码已更新，分享链接已生成，请手动复制');
          }
        } catch (_) {
          /* 生成链接失败不影响密码已改成功 */
        }
      } else {
        setShareUrl('');
      }
    } catch (e: any) { setErr(e.message); }
  };

  const makeShare = async () => {
    setErr(''); setMsg('');
    try {
      const res = await api.shareLink(sharePw);
      setShareUrl(res.url);
      try {
        await navigator.clipboard.writeText(res.url);
        setMsg('分享链接已生成并复制到剪贴板');
      } catch (_) {
        setMsg('分享链接已生成，请手动复制');
      }
    } catch (e: any) { setErr(e.message); }
  };

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="账户设置"
      description={info ? '当前账户：' + info.username : undefined}
      footer={
        <Button variant="ghost" size="md" onClick={onClose}>
          关闭
        </Button>
      }
    >
      {msg ? (
        <div className="mb-3 rounded-md bg-[var(--color-g-soft)] px-3 py-2 text-[12px] text-[var(--color-g-ink)]">
          {msg}
        </div>
      ) : null}
      {err ? (
        <div className="mb-3 rounded-md bg-[var(--color-r-soft)] px-3 py-2 text-[12px] text-[var(--color-r-ink)]">
          {err}
        </div>
      ) : null}

      <div className="border-b border-[var(--color-line-soft)] pb-4">
        <div className="mb-2.5 text-[12.5px] font-semibold text-[var(--color-ink)]">
          修改管理密码
        </div>
        <div className="grid grid-cols-2 gap-2">
          <Input
            type="password"
            placeholder="当前密码"
            value={cur}
            onChange={(e) => setCur(e.target.value)}
          />
          <Input
            type="password"
            placeholder="新密码（至少 4 位）"
            value={next}
            onChange={(e) => setNext(e.target.value)}
          />
        </div>
        <Button variant="default" size="sm" className="mt-2" onClick={saveAdmin}>
          更新管理密码
        </Button>
      </div>

      <div className="pt-4">
        <div className="mb-2.5 text-[12.5px] font-semibold text-[var(--color-ink)]">
          修改查看密码
        </div>
        <div className="mb-2 text-[11.5px] text-[var(--color-ink-4)]">
          访问密码用于只读访问，给领导或协同方看。改完立即生效，旧密码同时失效。
          <br />
          留空保存 = 取消密码，拿到链接的人可直接只读查看。
        </div>
        <Input
          type="password"
          placeholder="新访问密码（至少 4 位，留空表示取消密码）"
          value={vnext}
          onChange={(e) => setVnext(e.target.value)}
        />
        <Button variant="default" size="sm" className="mt-2" onClick={saveView}>
          更新访问密码
        </Button>

        <div className='mt-4 border-t border-[var(--color-line-soft)] pt-4'>
          <div className='mb-1 text-[12.5px] font-semibold text-[var(--color-ink)]'>
            生成分享链接
          </div>
          <div className='mb-2 text-[11.5px] leading-relaxed text-[var(--color-ink-4)]'>
            链接里自带访问密码，收到的人点开就能看（只读），不用再输密码 ——
            相当于把「密码 + 地址」合成一条链接转出去。
          </div>
          <div className='flex gap-2'>
            <Input
              type='password'
              placeholder='输入当前访问密码'
              value={sharePw}
              onChange={(e) => setSharePw(e.target.value)}
              className='flex-1'
            />
            <Button variant='default' size='md' onClick={makeShare}>
              生成
            </Button>
          </div>
          {shareUrl ? (
            <div className='mt-2'>
              <div className='rounded-md bg-[var(--color-surface-2)] px-2.5 py-2 text-[11.5px] break-all text-[var(--color-ink-2)]'>
                {shareUrl}
              </div>
              <Button
                variant='ghost'
                size='sm'
                className='mt-1'
                onClick={() => {
                  navigator.clipboard.writeText(shareUrl).catch(() => {});
                }}
              >
                复制链接
              </Button>
            </div>
          ) : null}
        </div>
      </div>
    </Dialog>
  );
}
