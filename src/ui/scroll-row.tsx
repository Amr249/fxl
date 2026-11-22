'use client';

import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { Icon } from './icons';

const cx = (...c: (string | false | null | undefined)[]) => c.filter(Boolean).join(' ');

/**
 * A row that is wider than its box (tabs, chips): scrolls sideways with the normal mouse wheel, by dragging with the
 * mouse, or with the arrow buttons that appear at an edge with more to see. The active item (aria-current) is
 * scrolled into view on load. Works in RTL (Arabic) and LTR.
 */
export function ScrollRow({ children, className, label }: { children: ReactNode; className?: string; label?: { back: string; more: string } }) {
  const ref = useRef<HTMLDivElement>(null);
  const [edges, setEdges] = useState({ start: false, end: false });
  const drag = useRef<{ x: number; left: number; moved: boolean } | null>(null);

  const rtl = () => !!ref.current && getComputedStyle(ref.current).direction === 'rtl';

  // how far we are from the start and the end of the row, in the reading direction
  const update = useCallback(() => {
    const el = ref.current;
    if (!el) return;
    const max = el.scrollWidth - el.clientWidth;
    const pos = Math.abs(el.scrollLeft); // RTL browsers report 0 → negative
    setEdges({ start: pos > 2, end: max - pos > 2 });
  }, []);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.querySelector<HTMLElement>('[aria-current]')?.scrollIntoView({ block: 'nearest', inline: 'center' });
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    // the normal (vertical) mouse wheel scrolls the row sideways; the page scrolls again once the row hits its end
    const onWheel = (e: WheelEvent) => {
      if (Math.abs(e.deltaX) > Math.abs(e.deltaY) || e.shiftKey) return; // trackpads and shift+wheel already scroll sideways
      const max = el.scrollWidth - el.clientWidth;
      if (max <= 0) return;
      const pos = Math.abs(el.scrollLeft);
      const forward = e.deltaY > 0;
      if ((forward && pos >= max - 1) || (!forward && pos <= 1)) return;
      e.preventDefault();
      const dir = getComputedStyle(el).direction === 'rtl' ? -1 : 1;
      el.scrollBy({ left: e.deltaY * dir });
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => { ro.disconnect(); el.removeEventListener('wheel', onWheel); };
  }, [update]);

  const step = (forward: boolean) => {
    const el = ref.current;
    if (!el) return;
    const dir = (rtl() ? -1 : 1) * (forward ? 1 : -1);
    el.scrollBy({ left: dir * el.clientWidth * 0.7, behavior: 'smooth' });
  };

  // drag with the mouse (touch already scrolls natively); a drag never counts as a click on a tab
  const onPointerDown = (e: React.PointerEvent) => {
    if (e.pointerType !== 'mouse' || e.button !== 0 || !ref.current) return;
    drag.current = { x: e.clientX, left: ref.current.scrollLeft, moved: false };
  };
  const onPointerMove = (e: React.PointerEvent) => {
    const d = drag.current;
    if (!d || !ref.current) return;
    const dx = e.clientX - d.x;
    if (!d.moved && Math.abs(dx) < 5) return;
    d.moved = true;
    ref.current.scrollLeft = d.left - dx;
  };
  const endDrag = () => { setTimeout(() => { drag.current = null; }, 0); };
  const onClickCapture = (e: React.MouseEvent) => { if (drag.current?.moved) { e.preventDefault(); e.stopPropagation(); } };

  const arrow = (side: 'start' | 'end') => (
    <button type="button" onClick={() => step(side === 'end')} aria-label={side === 'end' ? label?.more ?? 'More' : label?.back ?? 'Back'}
      className={cx('absolute inset-y-1.5 z-10 flex w-9 items-center justify-center rounded-xs bg-white text-primary shadow-[0_0_16px_8px_white] transition-opacity hover:bg-tint',
        side === 'start' ? 'start-1.5' : 'end-1.5', edges[side] ? 'opacity-100' : 'pointer-events-none opacity-0')}>
      {/* chevron-right points "forward" in LTR; mirrored in RTL */}
      <Icon name={side === 'end' ? 'chevron-right' : 'chevron-left'} size={16} className="rtl:-scale-x-100" />
    </button>
  );

  return (
    <div className="relative">
      {arrow('start')}
      <div ref={ref} onScroll={update} onPointerDown={onPointerDown} onPointerMove={onPointerMove} onPointerUp={endDrag} onPointerLeave={endDrag}
        onClickCapture={onClickCapture} onDragStart={(e) => e.preventDefault()}
        className={cx('overflow-x-auto overscroll-x-contain [scrollbar-width:none] [&::-webkit-scrollbar]:hidden', className)}>
        {children}
      </div>
      {arrow('end')}
    </div>
  );
}
