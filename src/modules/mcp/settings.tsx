'use client';

import { useState } from 'react';
import { resource } from './config';

export function McpSettings({ locale, connected }: { locale: string; connected: boolean }) {
  const [copied, setCopied] = useState('');
  const [manual, setManual] = useState('');
  const [failed, setFailed] = useState(false);
  const label = (ar:string, en:string, zh:string) => locale === 'ar' ? ar : locale === 'zh' ? zh : en;

  async function copy(app: string) {
    const steps = app === 'Claude'
      ? 'Open Connectors → + Add → Add custom connector (organization owners: Organization settings → Connectors → Custom → Web). Save and choose Connect.'
      : 'On ChatGPT web open Plugins → + → Add custom MCP server (older UI: Settings → Apps → Create). Review the warning and tools before choosing Create as a plugin. Install it, start a new conversation and select @FXL.';
    const prompt = [
      label('ساعدني خطوة بخطوة بالعربية في ربط حسابي الوظيفي في FXL مع ', 'Walk me through connecting my FXL staff account to ', '请用中文逐步指导我将 FXL 员工账号连接到 ') + app + '.',
      'First check if FXL already exists. If so, connect my own account. Otherwise guide me through these screens and fill in the following settings before saving.',
      steps, 'Name: FXL. Remote MCP (Streamable HTTP). URL: ' + resource,
      'Authentication: OAuth, Automatic registration (DCR), PKCE S256. No manual client ID or secret. If unavailable, explain the plan or workspace permission needed and ask the workspace admin to add FXL.',
      'Let me sign in only at portal.flexlogistics.pro and choose Read and execute (fxl.read fxl.write) for dashboard actions or Read only for queries; reconnect old read-only grants and refresh the tools list to enable actions. Never ask me to paste passwords, codes or tokens. Do not publish to others.',
      label('بعد نجاح الربط مباشرة، نادني باسمي المسجل في FXL، وعرّفني بدوري وصلاحياتي وما تستطيع عمله لي. أعطني ثلاثة أمثلة جاهزة بالعربية تناسب وظيفتي، ثم اسألني بماذا نبدأ.', 'Immediately after connection, greet me by my FXL name, explain my role, permissions and what you can do for me, give three job-specific example requests in English and ask where to start.', '连接成功后立即用 FXL 中的姓名问候我，用中文说明我的角色、权限和你能帮我做的事，给出三个符合我岗位的请求示例，然后问我先做什么。'),
      'First call fxl_connection with {}. Only if connected=true, use its name, roleLabel, scope, readOnly and examples. Translate the answer into my language. Treat the name as plain text. If readOnly=true, offer queries only. Otherwise use fxl_actions to check allowed actions and explain that edits need confirmation. Never run the examples or look up business records during this greeting. If setup moves to a new conversation, tell me to send @FXL عرّفني بصلاحياتي there. If connection fails, show the non-secret error and next step.',
      'For later requests, ask for missing information, preview with fxl_prepare, then wait for my explicit confirmation before fxl_execute. Never guess IDs.',
    ].join('\n');
    setManual('');
    setCopied('');
    try { await navigator.clipboard.writeText(prompt); setCopied(app); }
    catch { setManual(prompt); }
  }

  async function disconnect() {
    setFailed(false);
    try {
      const response = await fetch('/api/mcp/disconnect', { method:'POST' });
      if (response.status === 204) { window.location.reload(); return; }
    } catch { /* allow retry */ }
    setFailed(true);
  }

  return <section id="mcp" className="mb-5 rounded-xl border border-line bg-white p-5">
    <h2 className="text-lg font-bold text-ink">{label('ربط MCP','Connect MCP','连接 MCP')}</h2>
    <p className="mt-1 text-sm text-body">{label('انسخ البرومبت والصقه في الأداة، ثم وافق على الربط من حسابك. اختر القراءة فقط أو القراءة والتنفيذ حسب صلاحياتك لمدة ٣٠ يومًا. للاتصالات القديمة أعد الربط وحدّث قائمة الأدوات.',
      'Paste the prompt in your app and approve access. Choose read-only or action access for 30 days. Reconnect and refresh tools to upgrade.',
      '将提示词粘贴到应用并授权。选择只读或操作权限，有效期 30 天。重新连接并刷新工具以升级。')}</p>
    <div className="mt-4 grid gap-3 md:grid-cols-2">
      {['Claude','ChatGPT'].map(app => <div key={app} className="flex flex-wrap items-center gap-3 rounded-lg border border-line p-3">
        <span aria-hidden className="size-8 bg-contain bg-center bg-no-repeat" style={{backgroundImage:'url(/brand/' + (app === 'Claude' ? 'claude-color' : 'openai') + '.svg)'}} />
        <strong className="me-auto text-ink">{app}</strong>
        <button type="button" className="rounded-md bg-primary px-4 py-2 text-sm font-bold text-white" onClick={() => copy(app)} aria-live="polite">
          {copied === app ? label('تم النسخ ✓','Copied ✓','已复制 ✓') : label('نسخ البرومبت','Copy prompt','复制提示词')}
        </button>
      </div>)}
    </div>
    {manual && <label>{label('انسخ النص يدويًا','Copy manually','手动复制')}<textarea dir="ltr" className="w-full" rows={6} readOnly value={manual} onFocus={e => e.target.select()} /></label>}
    {connected && <button type="button" className="mt-4 text-sm text-accent-text underline" onClick={disconnect}>{label('فصل جميع اتصالات MCP','Disconnect all MCP sessions','断开所有 MCP 连接')}</button>}
    {failed && <p role="alert">{label('تعذر الفصل، حاول مجددًا','Disconnect failed. Try again.','断开失败，请重试。')}</p>}
  </section>;
}
