import NextLink from 'next/link';
import type { ComponentProps } from 'react';

/**
 * The app's link: next/link without prefetching. Every prefetch renders a whole page on the Worker, so a page with a
 * sidebar and a 20-row table fired dozens of renders at once and hit the Worker's CPU limit (error 1102).
 */
export default function Link(props: ComponentProps<typeof NextLink>) {
  return <NextLink prefetch={false} {...props} />;
}
