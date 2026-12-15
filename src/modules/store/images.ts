import 'server-only';
import { randomUUID } from 'node:crypto';
import { getStorage } from '@/modules/files/storage';
import { STORE_IMAGE_BASE, STORE_IMAGE_ID, STORE_IMAGE_RULES } from './admin-schema';

// Store pictures live in the files bucket under "store/", apart from customer documents: the public image route reads
// this prefix and nothing else, so no other file can ever be served without sign-in. The id is "<uuid>.<ext>".
const PREFIX = 'store/';
const MIME = { jpg: 'image/jpeg', png: 'image/png', webp: 'image/webp' } as const;
type Ext = keyof typeof MIME;

/** The real type, read from the file's first bytes (the name and the browser's type are not trusted). */
function sniff(b: Uint8Array): Ext | null {
  if (b.length > 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'jpg';
  if (b.length > 8 && [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a].every((x, i) => b[i] === x)) return 'png';
  const tag = (at: number, s: string) => [...s].every((c, i) => b[at + i] === c.charCodeAt(0));
  if (b.length > 12 && tag(0, 'RIFF') && tag(8, 'WEBP')) return 'webp';
  return null;
}

/** Stores one picture and returns its public address. Throws 'size' or 'type' for a file that is not accepted. */
export async function saveStoreImage(file: File): Promise<string> {
  if (!file.size || file.size > STORE_IMAGE_RULES.maxBytes) throw new Error('size');
  const bytes = new Uint8Array(await file.arrayBuffer());
  const ext = sniff(bytes);
  if (!ext) throw new Error('type');
  const id = `${randomUUID()}.${ext}`;
  await getStorage().put(PREFIX + id, bytes, MIME[ext]);
  return STORE_IMAGE_BASE + id;
}

/** The bytes and type of an uploaded store picture, or null. `id` is checked here, so a caller cannot reach another key. */
export async function readStoreImage(id: string): Promise<{ bytes: Uint8Array; mime: string } | null> {
  if (!STORE_IMAGE_ID.test(id)) return null;
  const bytes = await getStorage().get(PREFIX + id);
  return bytes ? { bytes, mime: MIME[id.slice(id.lastIndexOf('.') + 1) as Ext] } : null;
}

/** Removes uploaded pictures a product no longer uses. Pictures shipped with the app ("/brand/store/…") are left alone. */
export async function removeStoreImages(urls: string[]) {
  for (const u of urls) {
    const id = u.startsWith(STORE_IMAGE_BASE) ? u.slice(STORE_IMAGE_BASE.length) : '';
    if (STORE_IMAGE_ID.test(id)) await getStorage().remove(PREFIX + id).catch(() => {});
  }
}
