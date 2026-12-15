// The assistant's character: a support agent with a headset, line drawing in the FXL colours (deep purple lines, orange headset).
// <Face /> is a still picture (header). <Face moving /> blinks, looks around and nods, with CSS only (the empty chat).
// Still under prefers-reduced-motion.
import { cx } from '@/ui';

const CSS = `
.fxl-face { display: block; flex-shrink: 0; overflow: visible; }
.fxl-face * { transform-box: fill-box; transform-origin: center; }
.fxl-face .ff-all { transform-box: view-box; transform-origin: 50% 90%; }
.fxl-face .ff-set { transform-box: view-box; transform-origin: 80% 60%; }
.fxl-face[data-moving] .ff-all { animation: ff-nod 5s ease-in-out infinite; }
.fxl-face[data-moving] .ff-set { animation: ff-set 5s ease-in-out infinite; }
.fxl-face[data-moving] .ff-look { animation: ff-look 7s ease-in-out infinite; }
.fxl-face[data-moving] .ff-eye { animation: ff-blink 3.8s linear infinite; }
.fxl-face[data-moving] .ff-brow { animation: ff-brow 7s ease-in-out infinite; }
.fxl-face[data-moving] .ff-mic { animation: ff-mic 2.5s ease-in-out infinite; }
.fxl-face[data-moving] .ff-wave { animation: ff-wave 2.5s ease-out infinite; }
.fxl-face .ff-wave { opacity: 0; }
@keyframes ff-nod { 0%, 100% { transform: rotate(-3deg); } 50% { transform: translateY(-2px) rotate(4deg); } }
@keyframes ff-set { 0%, 100% { transform: rotate(1.5deg); } 50% { transform: rotate(-2deg); } }
@keyframes ff-look { 0%, 22%, 100% { transform: translate(0, 0); } 28%, 44% { transform: translate(3.5px, .5px); } 52%, 70% { transform: translate(-4px, 1px); } 78%, 90% { transform: translate(1px, -3px); } }
@keyframes ff-blink { 0%, 44%, 50%, 92%, 98%, 100% { transform: scaleY(1); } 47%, 95% { transform: scaleY(.08); } }
@keyframes ff-brow { 0%, 22%, 100% { transform: translateY(0); } 28%, 44% { transform: translateY(-2.5px) rotate(-4deg); } 78%, 90% { transform: translateY(-3.5px); } }
@keyframes ff-mic { 0%, 100% { transform: scale(1); } 50% { transform: scale(1.14); } }
@keyframes ff-wave { 0% { transform: scale(.9); opacity: .55; } 100% { transform: scale(2); opacity: 0; } }
@media (prefers-reduced-motion: reduce) { .fxl-face[data-moving] * { animation: none !important; } }
`;

export function Face({ size = 40, moving, className }: { size?: number; moving?: boolean; className?: string }) {
  const w = size < 48 ? 4.6 : 3.2; // heavier lines keep the drawing readable at header size
  const line = { stroke: 'var(--color-primary-deep)', strokeWidth: w, strokeLinecap: 'round', strokeLinejoin: 'round', fill: 'none' } as const;
  const pad = { ...line, fill: 'var(--color-accent)' };
  return (
    <>
      {/* React 19 hoists this to <head> and keeps a single copy however many faces are on the page. */}
      <style href="fxl-assistant-face" precedence="medium">{CSS}</style>
      <svg aria-hidden="true" width={size} height={size} viewBox="-3 0 126 126" data-moving={moving} className={cx('fxl-face', className)}>
        <g className="ff-all">
          <g className="ff-set"><path {...line} d="M25.5 33 L27.2 17.5 C28.2 8.5 35.5 3.6 43.5 4.8 L90 12 C100.5 13.7 107 22 106.4 32 L105 54" /></g>
          <circle cx="51" cy="71" r="44.5" fill="#fff" stroke="color-mix(in srgb, var(--color-primary) 28%, white)" strokeWidth={w} />
          <g className="ff-look">
            <ellipse className="ff-eye" cx="39.4" cy="58.4" rx={size < 48 ? 4.6 : 3.8} ry={size < 48 ? 5.4 : 4.6} fill="var(--color-primary-deep)" />
            <ellipse className="ff-eye" cx="60" cy="65.6" rx={size < 48 ? 4.6 : 3.8} ry={size < 48 ? 5.4 : 4.6} fill="var(--color-primary-deep)" />
          </g>
          <path className="ff-brow" {...line} d="M27.6 55.2 C32.6 46.4 42.6 44 46.8 50.4" />
          <path {...line} d="M71.4 60.6 C68 50 54.4 49 49.6 60.6 L35.6 93 L52 95.6" />
          <g className="ff-set">
            <path {...line} d="M93.4 96 L66 112" />
            <ellipse {...pad} cx="99.6" cy="74.4" rx="15" ry="21.6" transform="rotate(11)" />
            {moving && <circle className="ff-wave" cx="57.4" cy="113" r="8" fill="none" stroke="var(--color-accent)" strokeWidth="1.8" />}
            <circle className="ff-mic" {...pad} cx="57.4" cy="113" r="7.6" />
          </g>
        </g>
      </svg>
    </>
  );
}
