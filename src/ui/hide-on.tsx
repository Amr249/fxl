'use client';
import { usePathname } from 'next/navigation';
import type { ReactNode } from 'react';

/** Renders its children except on pages whose path ends with one of `paths` (e.g. the floating WhatsApp button on the full assistant page, where it sat on the send button). */
export function HideOn({ paths, children }: { paths: string[]; children: ReactNode }) {
  const path = usePathname() ?? '';
  return paths.some((p) => path.endsWith(p)) ? null : <>{children}</>;
}
