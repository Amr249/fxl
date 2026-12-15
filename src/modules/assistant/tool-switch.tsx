'use client';
// The tool switches under the message box. Switched on, a tool fills with colour, opens its name and its picture acts once:
// the analyst's bars grow, the dashboard's tiles settle, the support bubble answers.
import type { ReactNode } from 'react';
import { cx } from '@/ui';
import { MODES, type Mode } from './modes';

const CSS = `
.fxl-tool svg * { transform-box: fill-box; transition: transform .38s cubic-bezier(.23,1,.32,1), opacity .25s; }
.fxl-tool .tb { transform-origin: 50% 100%; }
.fxl-tool[aria-pressed="false"] .tb1 { transform: scaleY(.5); } .fxl-tool[aria-pressed="false"] .tb2 { transform: scaleY(.75); } .fxl-tool[aria-pressed="false"] .tb3 { transform: scaleY(.4); }
.fxl-tool .tt { transform-origin: 50% 50%; }
.fxl-tool[aria-pressed="true"] .tt1 { transform: translateY(0) scaleY(1.45); transform-origin: 50% 0; } .fxl-tool[aria-pressed="true"] .tt2 { transform: scaleY(.55); transform-origin: 50% 100%; }
.fxl-tool .td { transform-origin: 50% 50%; }
.fxl-tool[aria-pressed="false"] .td { transform: scale(.6); opacity: .55; }
.fxl-tool[aria-pressed="true"] .td2 { transition-delay: .07s; } .fxl-tool[aria-pressed="true"] .td3 { transition-delay: .14s; }
@media (prefers-reduced-motion: reduce) { .fxl-tool svg * { transition: none; } }
`;

const PICTURE: Record<Mode, ReactNode> = {
  analyst: <><path d="M3.5 20.5H20.5" /><rect className="tb tb1" x="5" y="11" width="3" height="7" /><rect className="tb tb2" x="10.5" y="7" width="3" height="11" /><rect className="tb tb3" x="16" y="3.5" width="3" height="14.5" /></>,
  dashboard: <><rect className="tt tt1" x="4" y="4" width="7" height="7" /><rect className="tt" x="13.5" y="4" width="6.5" height="4.5" /><rect className="tt tt2" x="4" y="14" width="7" height="6" /><rect className="tt" x="13.5" y="11.5" width="6.5" height="8.5" /></>,
  support: <><path d="M4 4.5H20V16H11L7 20V16H4Z" /><circle className="td td1" cx="8.5" cy="10.2" r=".9" fill="currentColor" /><circle className="td td2" cx="12" cy="10.2" r=".9" fill="currentColor" /><circle className="td td3" cx="15.5" cy="10.2" r=".9" fill="currentColor" /></>,
};

export function ToolSwitches({ value, onChange, label, names }: { value: Mode | null; onChange: (m: Mode | null) => void; label: string; names: Record<Mode, { name: string; hint: string }> }) {
  return (
    <div role="group" aria-label={label} className="flex flex-wrap gap-[3px]">
      <style href="fxl-assistant-tools" precedence="medium">{CSS}</style>
      {MODES.map((m) => {
        const on = value === m;
        return (
          <button key={m} type="button" aria-pressed={on} aria-label={names[m].name} title={names[m].hint} onClick={() => onChange(on ? null : m)}
            className={cx('fxl-tool inline-flex h-9 items-center rounded-xs text-[13px] transition-[background-color,color,scale] duration-200 active:scale-[0.97]', on ? 'bg-primary text-white' : 'bg-bg text-body hover:bg-tint hover:text-primary')}>
            <span className="grid size-9 shrink-0 place-items-center">
              <svg aria-hidden="true" viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round" strokeLinecap="round">{PICTURE[m]}</svg>
            </span>
            {/* on a phone only the switched-on tool shows its name; there is room for all of them on a computer */}
            <span aria-hidden="true" className={cx('grid transition-[grid-template-columns,opacity] duration-200 motion-reduce:transition-none sm:grid-cols-[1fr] sm:opacity-100', on ? 'grid-cols-[1fr] opacity-100' : 'grid-cols-[0fr] opacity-0')}>
              <span className="overflow-hidden"><span className="block whitespace-nowrap pe-3">{names[m].name}</span></span>
            </span>
          </button>
        );
      })}
    </div>
  );
}
