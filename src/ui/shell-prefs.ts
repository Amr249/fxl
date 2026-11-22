import 'server-only';
import { cookies } from 'next/headers';
import { RAIL_COOKIE, closedCookie } from './shell-cookies';

/** The sidebar's saved state, so the first render already matches what the user chose. */
export async function sidebarPrefs(scope: string) {
  const jar = await cookies();
  return {
    rail: jar.get(RAIL_COOKIE)?.value === '1',
    closedGroups: decodeURIComponent(jar.get(closedCookie(scope))?.value ?? '').split(',').filter(Boolean),
  };
}
