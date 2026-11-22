// Sidebar preference cookies, shared by the client sidebar (writes) and the server layouts (read).
export const RAIL_COOKIE = 'fxl_sb_rail';
export const closedCookie = (scope: string) => `fxl_sb_closed_${scope}`;
