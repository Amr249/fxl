import 'server-only';
import { mkdir, readFile, unlink, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { AwsClient } from 'aws4fetch';

// Storage adapter: on Cloudflare Workers the bound R2 bucket FILES (database table if not bound); elsewhere
// Cloudflare R2 (S3 API) when R2_* variables are set; in a deployment without R2 (DATABASE_URL set),
// the database table file_blobs; else the local folder .data/uploads (development).
export interface Storage {
  put(key: string, body: Uint8Array, mime: string): Promise<void>;
  get(key: string): Promise<Uint8Array | null>;
  remove(key: string): Promise<void>;
}

class LocalStorage implements Storage {
  private dir = path.join(process.cwd(), '.data', 'uploads');
  private file(key: string) {
    const f = path.join(this.dir, key);
    if (!f.startsWith(this.dir)) throw new Error('bad key');
    return f;
  }
  async put(key: string, body: Uint8Array) {
    const f = this.file(key);
    await mkdir(path.dirname(f), { recursive: true });
    await writeFile(f, body);
  }
  async get(key: string) {
    try { return new Uint8Array(await readFile(this.file(key))); } catch { return null; }
  }
  async remove(key: string) {
    await unlink(this.file(key)).catch(() => {});
  }
}

class R2Storage implements Storage {
  private aws = new AwsClient({ accessKeyId: process.env.R2_ACCESS_KEY_ID!, secretAccessKey: process.env.R2_SECRET_ACCESS_KEY!, service: 's3', region: 'auto' });
  private base = `https://${process.env.R2_ACCOUNT_ID}.r2.cloudflarestorage.com/${process.env.R2_BUCKET}`;
  private url(key: string) { return `${this.base}/${key.split('/').map(encodeURIComponent).join('/')}`; }
  async put(key: string, body: Uint8Array, mime: string) {
    const r = await this.aws.fetch(this.url(key), { method: 'PUT', body: body as BodyInit, headers: { 'content-type': mime } });
    if (!r.ok) throw new Error(`R2 put ${r.status}`);
  }
  async get(key: string) {
    const r = await this.aws.fetch(this.url(key));
    if (r.status === 404) return null;
    if (!r.ok) throw new Error(`R2 get ${r.status}`);
    return new Uint8Array(await r.arrayBuffer());
  }
  async remove(key: string) {
    await this.aws.fetch(this.url(key), { method: 'DELETE' });
  }
}

class DbStorage implements Storage {
  private async db() {
    const { getDb, schema } = await import('@/db');
    const open = (globalThis as { __fxlOpenDb?: Awaited<ReturnType<typeof getDb>> }).__fxlOpenDb;
    return { db: open ?? (await getDb()), t: schema.fileBlobs };
  }
  async put(key: string, body: Uint8Array, mime: string) {
    const { db, t } = await this.db();
    const data = Buffer.from(body);
    await db.insert(t).values({ key, mime, data }).onConflictDoUpdate({ target: t.key, set: { mime, data } });
  }
  async get(key: string) {
    const { db, t } = await this.db();
    const { eq } = await import('drizzle-orm');
    const [r] = await db.select({ data: t.data }).from(t).where(eq(t.key, key)).limit(1);
    return r ? new Uint8Array(r.data) : null;
  }
  async remove(key: string) {
    const { db, t } = await this.db();
    const { eq } = await import('drizzle-orm');
    await db.delete(t).where(eq(t.key, key));
  }
}

// On Cloudflare Workers the bucket is bound to the Worker as FILES: no keys, no network hop.
type Bucket = {
  put(key: string, body: Uint8Array, o?: { httpMetadata?: { contentType?: string } }): Promise<unknown>;
  get(key: string): Promise<{ arrayBuffer(): Promise<ArrayBuffer> } | null>;
  delete(key: string): Promise<void>;
};
const onWorkers = typeof navigator !== 'undefined' && navigator.userAgent === 'Cloudflare-Workers';
async function boundBucket(): Promise<Bucket | null> {
  if (!onWorkers) return null;
  const spec = 'cloudflare:workers';
  const { env } = (await import(/* @vite-ignore */ spec)) as { env: { FILES?: Bucket } };
  return env.FILES ?? null;
}

// Uses the bound bucket when there is one, else the database table.
class WorkerStorage implements Storage {
  private fallback = new DbStorage();
  async put(key: string, body: Uint8Array, mime: string) {
    const b = await boundBucket();
    if (b) await b.put(key, body, { httpMetadata: { contentType: mime } });
    else await this.fallback.put(key, body, mime);
  }
  async get(key: string) {
    const b = await boundBucket();
    if (!b) return this.fallback.get(key);
    const o = await b.get(key);
    return o ? new Uint8Array(await o.arrayBuffer()) : null;
  }
  async remove(key: string) {
    const b = await boundBucket();
    if (b) await b.delete(key);
    else await this.fallback.remove(key);
  }
}

let storage: Storage | null = null;
export function getStorage(): Storage {
  storage ??= onWorkers ? new WorkerStorage()
    : process.env.R2_BUCKET && process.env.R2_ACCESS_KEY_ID ? new R2Storage()
    : process.env.DATABASE_URL ? new DbStorage() : new LocalStorage();
  return storage;
}
