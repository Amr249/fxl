// Generated from ciketo-clone/design-system/build-icons.py (FXL Design System, board "07 Icons"). Do not edit by hand.
// 24 x 24 grid, 1.5px line, butt caps, miter joins, no fills, colour = currentColor. Directional icons mirror in RTL.
import type { ReactNode, SVGProps } from 'react';

const PATHS = {
  'dashboard': <><rect x="4" y="4" width="7" height="7"/><rect x="13" y="4" width="7" height="7"/><rect x="4" y="13" width="7" height="7"/><rect x="13" y="13" width="7" height="7"/></>,
  'store': <><path d="M4 10V20H20V10M3 10L5 4H19L21 10ZM10 20V14H14V20"/></>,
  'team': <><circle cx="9" cy="8.5" r="3"/><path d="M3 20C3 16.5 5.5 14 9 14C12.5 14 15 16.5 15 20M15.5 5.8C17 6.2 18 7.2 18 8.6C18 10 17 11 15.5 11.4M17 14.4C19.5 15.2 21 17.2 21 20"/></>,
  'arrow-up-left': <><path d="M17 17L7 7M7 15V7H15"/></>,
  'arrow-up-right': <><path d="M7 17L17 7M9 7H17V15"/></>,
  'arrow-left': <><path d="M19 12H5M11 6L5 12L11 18"/></>,
  'arrow-right': <><path d="M5 12H19M13 6L19 12L13 18"/></>,
  'chevron-down': <><path d="M6 9L12 15L18 9"/></>,
  'chevron-up': <><path d="M6 15L12 9L18 15"/></>,
  'chevron-left': <><path d="M15 6L9 12L15 18"/></>,
  'chevron-right': <><path d="M9 6L15 12L9 18"/></>,
  'plus': <><path d="M12 5V19M5 12H19"/></>,
  'minus': <><path d="M5 12H19"/></>,
  'close': <><path d="M6 6L18 18M18 6L6 18"/></>,
  'check': <><path d="M5 12.5L10 17L19 7"/></>,
  'menu': <><path d="M4 7H20M4 12H20M10 17H20"/></>,
  'search': <><circle cx="11" cy="11" r="6"/><path d="M15.5 15.5L20 20"/></>,
  'external-link': <><path d="M14 5H19V10M19 5L11 13M17 14V19H5V7H10"/></>,
  'download': <><path d="M12 4V15M7 10L12 15L17 10M5 19H19"/></>,
  'share': <><circle cx="18" cy="5" r="2.5"/><circle cx="6" cy="12" r="2.5"/><circle cx="18" cy="19" r="2.5"/><path d="M8.2 10.8L15.8 6.2M8.2 13.2L15.8 17.8"/></>,
  'upload': <><path d="M12 15V4M7 9L12 4L17 9M5 19H19"/></>,
  'filter': <><path d="M4 6H20M7 12H17M10 18H14"/></>,
  'globe': <><circle cx="12" cy="12" r="8"/><path d="M4 12H20M12 4C9 6.5 9 17.5 12 20C15 17.5 15 6.5 12 4"/></>,
  'phone': <><path d="M6.5 4H9.5L11 8L9 9.5C10 11.8 12.2 14 14.5 15L16 13L20 14.5V17.5C20 18.9 18.9 20 17.5 20C10.6 19.6 4.4 13.4 4 6.5C4 5.1 5.1 4 6.5 4Z"/></>,
  'mail': <><rect x="3" y="5" width="18" height="14"/><path d="M3 6L12 13L21 6"/></>,
  'chat': <><path d="M4 20L5.3 16.2C4.5 15 4 13.5 4 12C4 7.6 7.6 4 12 4C16.4 4 20 7.6 20 12C20 16.4 16.4 20 12 20C10.5 20 9 19.6 7.8 18.8Z"/><path d="M9 10.5H15M9 13.5H13"/></>,
  'send': <><path d="M20 4L3 11L10 13.5L12.5 21Z"/><path d="M10 13.5L20 4"/></>,
  'location': <><path d="M12 21C12 21 18.5 14.8 18.5 9.5C18.5 5.9 15.6 3 12 3C8.4 3 5.5 5.9 5.5 9.5C5.5 14.8 12 21 12 21Z"/><circle cx="12" cy="9.5" r="2.3"/></>,
  'clock': <><circle cx="12" cy="12" r="8"/><path d="M12 8V12L15 14"/></>,
  'calendar': <><rect x="4" y="6" width="16" height="14"/><path d="M4 10H20M8 4V8M16 4V8"/></>,
  'user': <><circle cx="12" cy="8.5" r="3.5"/><path d="M5 20C5.8 16.4 8.6 14.5 12 14.5C15.4 14.5 18.2 16.4 19 20"/></>,
  'bell': <><path d="M6 16V11C6 7.7 8.7 5 12 5C15.3 5 18 7.7 18 11V16L19.5 18H4.5Z"/><path d="M10 20.5H14"/></>,
  'ship': <><path d="M3 14H21L18.5 19H5.5Z"/><rect x="6" y="9" width="5" height="5"/><rect x="11" y="9" width="5" height="5"/><path d="M13.5 5V9"/></>,
  'plane': <><path d="M12 3C12.8 3 13.3 3.8 13.3 4.8V9.5L20 13.5V15.5L13.3 13.4V18L15.5 19.6V21L12 20L8.5 21V19.6L10.7 18V13.4L4 15.5V13.5L10.7 9.5V4.8C10.7 3.8 11.2 3 12 3Z"/></>,
  'truck': <><rect x="2" y="6" width="12" height="10"/><path d="M14 9H18L21 12.5V16H14"/><circle cx="7" cy="17.5" r="1.8"/><circle cx="17" cy="17.5" r="1.8"/></>,
  'container': <><rect x="3" y="6" width="18" height="12"/><path d="M7 8.5V15.5M11 8.5V15.5M15 8.5V15.5"/></>,
  'package': <><path d="M12 3L20 7.5V16.5L12 21L4 16.5V7.5Z"/><path d="M4 7.5L12 12L20 7.5M12 12V21"/></>,
  'warehouse': <><path d="M3 20V9L12 4L21 9V20"/><rect x="7" y="12" width="10" height="8"/><path d="M7 15H17"/></>,
  'factory': <><path d="M3 20V11L8 8V11L13 8V11L18 8V4H21V20Z"/><path d="M7 15H9M12 15H14"/></>,
  'car': <><path d="M4 16V12.5L6 8H18L20 12.5V16Z"/><path d="M4 12.5H20"/><circle cx="7.5" cy="16.5" r="1.8"/><circle cx="16.5" cy="16.5" r="1.8"/></>,
  'route': <><circle cx="6" cy="18" r="2"/><circle cx="18" cy="6" r="2"/><path d="M8 18H15C16.7 18 18 16.7 18 15C18 13.3 16.7 12 15 12H9C7.3 12 6 10.7 6 9C6 7.3 7.3 6 9 6H16"/></>,
  'customs': <><path d="M12 3L19 6V11.5C19 15.8 16 19.3 12 21C8 19.3 5 15.8 5 11.5V6Z"/><path d="M9 12L11.2 14.2L15.2 10"/></>,
  'inspection': <><rect x="6" y="4" width="12" height="17"/><rect x="9" y="2.5" width="6" height="3"/><path d="M9 13L11 15L15 11"/></>,
  'weight': <><circle cx="12" cy="6.5" r="2.5"/><path d="M6.5 20L8 10H16L17.5 20Z"/></>,
  'calculator': <><rect x="5" y="3" width="14" height="18"/><rect x="8" y="6" width="8" height="4"/><path d="M8 14H10M14 14H16M8 17.5H10M14 17.5H16"/></>,
  'document': <><path d="M6 3H14L19 8V21H6Z"/><path d="M14 3V8H19M9 13H16M9 16.5H16"/></>,
  'invoice': <><path d="M6 3H18V21L15.5 19.5L13 21L10.5 19.5L8 21L6 19.5Z"/><path d="M9 8H15M9 11.5H15M9 15H13"/></>,
  'contract': <><path d="M6 3H14L19 8V21H6Z"/><path d="M14 3V8H19M9 17C10 15 11 18 12 16.5C13 15 14 17.5 15.5 16.5"/></>,
  'card': <><rect x="3" y="6" width="18" height="12"/><path d="M3 10H21M6 14.5H10"/></>,
  'cash': <><rect x="3" y="6" width="18" height="12"/><circle cx="12" cy="12" r="2.5"/><path d="M6 9V15M18 9V15"/></>,
  'percent': <><path d="M6 18L18 6"/><circle cx="7.5" cy="7.5" r="1.8"/><circle cx="16.5" cy="16.5" r="1.8"/></>,
  'lock': <><rect x="5" y="11" width="14" height="10"/><path d="M8 11V8C8 5.8 9.8 4 12 4C14.2 4 16 5.8 16 8V11"/></>,
  'info': <><circle cx="12" cy="12" r="9"/><path d="M12 11V16.5M12 7.6V8.4"/></>,
  'warning': <><path d="M12 4L21 19.5H3Z"/><path d="M12 10V14M12 16.6V17.4"/></>,
  'success': <><circle cx="12" cy="12" r="9"/><path d="M8 12.3L10.8 15L16 9.5"/></>,
  'error': <><circle cx="12" cy="12" r="9"/><path d="M9 9L15 15M15 9L9 15"/></>,
  'star': <><path d="M12 3.5L14.6 9L20.5 9.6L16 13.6L17.3 19.5L12 16.5L6.7 19.5L8 13.6L3.5 9.6L9.4 9Z"/></>,
  'quote': <><path d="M10 7H6V12H9C9 14.5 8 15.8 6 16.5M18 7H14V12H17C17 14.5 16 15.8 14 16.5"/></>,
  'sidebar': <><path d="M3 4H21V20H3Z"/><path d="M9 4V20"/></>,
  'eye': <><path d="M2.5 12C5 7.5 8.3 5.5 12 5.5C15.7 5.5 19 7.5 21.5 12C19 16.5 15.7 18.5 12 18.5C8.3 18.5 5 16.5 2.5 12Z"/><circle cx="12" cy="12" r="3"/></>,
  'eye-off': <><path d="M2.5 12C5 7.5 8.3 5.5 12 5.5C15.7 5.5 19 7.5 21.5 12C19 16.5 15.7 18.5 12 18.5C8.3 18.5 5 16.5 2.5 12Z"/><circle cx="12" cy="12" r="3"/><path d="M4 20L20 4"/></>,
  'assistant': <><path d="M5.5 13V11.5C5.5 7.5 8.2 4.5 12 4.5C15.8 4.5 18.5 7.5 18.5 11.5V13"/><rect x="3.5" y="13" width="4" height="6"/><rect x="16.5" y="13" width="4" height="6"/><path d="M18.5 19V21H13"/></>,
  'expand': <><path d="M14 4H20V10M20 4L13.5 10.5M10 20H4V14M4 20L10.5 13.5"/></>,
  'edit': <><path d="M4 20H8L18.5 9.5C19.3 8.7 19.3 7.3 18.5 6.5L17.5 5.5C16.7 4.7 15.3 4.7 14.5 5.5L4 16V20Z"/><path d="M13 7L17 11"/></>,
  'trash': <><path d="M4 7H20M10 11V17M14 11V17M6 7L7 19C7.1 19.6 7.5 20 8 20H16C16.5 20 16.9 19.6 17 19L18 7M9 7V4.5C9 4.2 9.2 4 9.5 4H14.5C14.8 4 15 4.2 15 4.5V7"/></>,
} satisfies Record<string, ReactNode>;

export type IconName = keyof typeof PATHS;
const MIRROR = new Set<IconName>(['arrow-up-left', 'arrow-up-right', 'arrow-left', 'arrow-right', 'chevron-left', 'chevron-right', 'menu', 'external-link', 'send', 'truck', 'sidebar']);

export function Icon({ name, size = 20, className, ...p }: { name: IconName; size?: number } & SVGProps<SVGSVGElement>) {
  return (
    <svg
      viewBox="0 0 24 24" width={size} height={size} fill="none" stroke="currentColor" strokeWidth={1.5}
      strokeLinecap="butt" strokeLinejoin="miter" aria-hidden="true" focusable="false"
      className={[MIRROR.has(name) ? 'rtl:-scale-x-100' : '', 'shrink-0', className].filter(Boolean).join(' ')}
      {...p}
    >
      {PATHS[name]}
    </svg>
  );
}
