// Non-security identifier for matching a rendered label to a compiled UI string.
export function labelId(s: string) {
  let n = 2166136261;
  for (const ch of s.replace(/\s+/g, ' ').trim()) n = Math.imul(n ^ ch.charCodeAt(0), 16777619);
  return n >>> 0;
}

export function screenControls() {
  const ids = new Map<number, number>();
  for (const el of document.querySelectorAll<HTMLElement>('main [data-guide-action], main button, main [data-guide-section]')) {
    if (!el.getClientRects().length || el.closest('[hidden],[aria-hidden="true"],[inert]') || el.matches(':disabled') ||
        el.querySelector('input,textarea,select,[data-guide-action]')) continue;
    const text = el.innerText.trim();
    if (!text || text.length > 78 || /[\d@]/.test(text)) continue;
    const section = el.closest('section')?.querySelector<HTMLElement>('[data-guide-section]');
    ids.set(labelId(text), section ? labelId(section.innerText) : 0);
    if (ids.size >= 80) break;
  }
  return [...ids];
}
