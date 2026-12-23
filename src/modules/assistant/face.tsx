import { cx } from '@/ui';

export function Face({ size = 40, moving, className }: { size?: number; moving?: boolean; className?: string }) {
  return (
    <span
      aria-hidden="true"
      className={cx('block shrink-0', moving && 'motion-safe:animate-[fxl-nod_5s_ease-in-out_infinite]', className)}
      style={{
        width: size,
        height: size,
        // Clip the black margin outside the rounded gradient of the original portrait.
        background: 'url("/brand/fxl-assistant-portrait.webp") center / 112% no-repeat',
        borderRadius: '24%',
      }}
    />
  );
}
