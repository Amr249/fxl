import 'server-only';
import { and, eq, gt, isNull, like } from 'drizzle-orm';
import { cookies } from 'next/headers';
import { getDb, schema } from '@/db';
import { hashOtp, newToken, sameHash, sha256 } from '@/lib/crypto';
import { currentStaff } from '@/modules/staff/session';
import { issuer, resource, scope, actionScope } from './config';

const { staffSessions: sessions, staffUsers: users } = schema;
const pending = '__Host-fxl_mcp';
const options = { httpOnly: true, secure: true, sameSite: 'lax' as const, path: '/' };
const headers = { 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer' };
const error = (error: string) => Response.json({ error }, { status: 400, headers });
const sign = (purpose: string, value: string) => hashOtp('fxl-mcp-' + purpose, value);
const provider = (url: string) => url === 'https://claude.ai/api/mcp/auth_callback' ? 'Claude'
  : /^https:\/\/chatgpt\.com\/(?:connector_platform_oauth_redirect|connector\/oauth\/[a-zA-Z0-9_-]+)$/.test(url) ? 'ChatGPT' : null;

// DCR for public PKCE clients. Bind each registration to its exact callback.
export async function register(req: Request) {
  const body = await req.json().catch(() => null);
  const list = body?.redirect_uris;
  if (!Array.isArray(list) || list.length !== 1 || typeof list[0] !== 'string' || list[0].length > 300 || !provider(list[0])) return error('invalid_redirect_uri');
  const nonce = newToken();
  return Response.json({
    client_id: nonce + '.' + sign('client', nonce + list[0]), redirect_uris: list,
    token_endpoint_auth_method: 'none', grant_types: ['authorization_code','refresh_token'], response_types: ['code'], scope: scope + ' ' + actionScope,
  }, { status: 201, headers });
}

function validScope(p: URLSearchParams) {
  return p.getAll('resource').every(r => r === resource) &&
    p.getAll('scope').every(s => s.split(/\s+/).every(v => !v || v === scope || v === actionScope || v === 'offline_access'));
}

export async function resumeMcp() {
  return (await cookies()).has(pending) ? '/api/mcp/authorize' : null;
}

export async function authorize(req: Request) {
  const jar = await cookies();
  const url = new URL(req.url);
  const post = req.method === 'POST';
  if (post && req.headers.get('origin') !== issuer) return error('invalid_request');
  const input = !post && url.search ? url.searchParams.toString() : jar.get(pending)?.value;
  if (!input || input.length > 2700 || (post && url.search.length > 0)) return error('invalid_request');
  const p = new URLSearchParams(input);
  const redirect = p.get('redirect_uri') ?? '';
  const app = provider(redirect);
  const client = p.get('client_id') ?? '';
  const nonce = client.split('.')[0];
  const challenge = p.get('code_challenge') ?? '';
  if (!app || client !== nonce + '.' + sign('client', nonce + redirect) || !validScope(p) ||
    p.get('response_type') !== 'code' || p.get('code_challenge_method') !== 'S256' ||
    !/^[A-Za-z0-9_-]{43}$/.test(challenge)) return error('invalid_request');
  const me = await currentStaff();
  if (!post) jar.set(pending, input, { ...options, maxAge: 600 });
  if (!me) return Response.redirect(issuer + '/ar/staff/sign-in', 303);
  const requested = p.get('scope')?.split(/\s+/);
  const canWrite = !requested?.[0] || requested.includes(actionScope);
  const csrf = sign('consent', me.id + input);
  if (!post) {
    const who = me.name.replace(/[<>&]/g, '');
    return new Response('<!doctype html><html lang="ar" dir="rtl"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>FXL · ربط MCP</title>' +
      '<body style="background:#f6f5fa;font:18px/1.8 system-ui;padding:5%"><main style="margin:auto;max-width:480px;padding:28px;background:white;border-radius:14px">' +
      '<b dir="ltr">FXL · MCP</b><h2>ربط ' + app + ' بحساب ' + who + '؟</h2><p>تسمح للتطبيق بقراءة بيانات العمل المتاحة لدورك عبر أدوات الربط وإرسال النتائج إليه. إذا سمحت بالتنفيذ، يمكن للتطبيق أيضًا إنشاء السجلات وتعديلها وحذفها وإرسالها واعتمادها ضمن صلاحياتك، بما فيها العمليات المالية. ينتهي الربط بعد 30 يومًا ويمكنك فصله من الإعدادات.</p>' +
      '<p>وافق فقط إذا بدأت الربط بنفسك من حسابك في ' + app + '.</p><form method="post" action="/api/mcp/authorize"><input type="hidden" name="csrf" value="' + csrf + '">' +
      (canWrite ? '<button style="background:#482979;color:white;padding:14px" name="allow" value="write">السماح بالقراءة والتنفيذ</button> ' : '') +
      '<button style="background:#482979;color:white;padding:14px 24px" name="allow" value="yes">السماح بالقراءة</button> <button style="padding:14px" name="allow" value="no">إلغاء</button></form></main></body></html>',
    { headers: { ...headers, 'Content-Type': 'text/html; charset=utf-8', 'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'" } });
  }
  const form = new URLSearchParams(await req.text());
  if (form.get('csrf') !== csrf) return error('invalid_request');
  jar.set(pending, '', { ...options, maxAge: 0 });
  const back = new URL(redirect);
  back.searchParams.set('iss', issuer);
  if (p.has('state')) back.searchParams.set('state', p.get('state')!);
  const write = canWrite && form.get('allow') === 'write';
  if (form.get('allow') === 'yes' || write) {
    const code = (write ? 'w.' : '') + newToken();
    const db = await getDb();
    await db.insert(sessions).values({ staffId: me.id, userAgent: 'MCP · ' + app,
      tokenHash: 'code:' + sha256(client + challenge + code), expiresAt: new Date(Date.now() + 90000) });
    back.searchParams.set('code', code);
  } else back.searchParams.set('error', 'access_denied');
  return new Response(null, { status: 303, headers: { ...headers, Location: back.href } });
}

// Prefixed hashes cannot be used as web sessions. Atomic swap consumes a code
// or refresh token once and preserves revocation and the original absolute expiry.
const live = () => and(isNull(sessions.revokedAt), gt(sessions.expiresAt, new Date()));
export async function exchange(req: Request) {
  const p = new URLSearchParams(await req.text());
  const client = p.get('client_id') ?? '';
  const initial = p.get('grant_type') === 'authorization_code';
  if (!initial && p.get('grant_type') !== 'refresh_token') return error('unsupported_grant_type');
  if (!validScope(p) || !/^[\w-]{43}\.[a-f0-9]{64}$/.test(client)) return error('invalid_grant');
  const verifier = p.get('code_verifier') ?? '';
  const redirect = p.get('redirect_uri') ?? '';
  const nonce = client.split('.')[0];
  if (initial && (!/^[\w.~-]{43,128}$/.test(verifier) || client !== nonce + '.' + sign('client', nonce + redirect))) return error('invalid_grant');
  const challenge = Buffer.from(sha256(verifier), 'hex').toString('base64url');
  const old = initial ? 'code:' + sha256(client + challenge + p.get('code')) : (p.get('refresh_token')?.startsWith('w.') ? 'mcp:w:' : 'mcp:') + sha256(client + p.get('refresh_token'));
  // The prefix is part of the single-use secret checked by the atomic swap.
  const write = p.get(initial ? 'code' : 'refresh_token')?.startsWith('w.') === true;
  const prefix = write ? 'mcp:w:' : 'mcp:';
  const refresh = (write ? 'w.' : '') + newToken();
  const db = await getDb();
  const [row] = await db.update(sessions).set({
    tokenHash: prefix + sha256(client + refresh), lastSeenAt: new Date(),
    ...(initial ? { expiresAt: new Date(Date.now() + 30 * 86400000) } : {}),
  }).where(and(eq(sessions.tokenHash, old), live())).returning({ id: sessions.id });
  if (!row) return error('invalid_grant');
  const value = row.id + '.' + (Date.now() + 3600000);
  return Response.json({ access_token: value + '.' + sign(resource, value), token_type: 'Bearer', expires_in: 3600, refresh_token: refresh, scope: write ? scope + ' ' + actionScope : scope }, { headers });
}

export async function authenticate(req: Request) {
  const m = /^Bearer ([\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12})\.(\d{13})\.([\da-f]{64})$/i.exec(req.headers.get('authorization') ?? '');
  if (!m || Number(m[2]) <= Date.now() || !sameHash(m[3], sign(resource, m[1] + '.' + m[2]))) return null;
  const db = await getDb();
  const [row] = await db.select({ staff: users, sessionId:sessions.id, tokenHash:sessions.tokenHash }).from(sessions).innerJoin(users, eq(users.id, sessions.staffId))
    .where(and(eq(sessions.id, m[1]), like(sessions.tokenHash, 'mcp:%'), live(), eq(users.status, 'active')));
  return row ? { staff:row.staff, sessionId:row.sessionId, write:row.tokenHash.startsWith('mcp:w:') } : null;
}

export async function disconnect(req: Request) {
  const me = await currentStaff();
  if (!me || req.headers.get('origin') !== issuer) return error('invalid_request');
  const db = await getDb();
  await db.update(sessions).set({ revokedAt: new Date() }).where(and(eq(sessions.staffId, me.id), like(sessions.tokenHash, 'mcp:%'), live()));
  return new Response(null, { status: 204, headers });
}
