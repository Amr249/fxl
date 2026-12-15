import 'server-only';
import { randomUUID } from 'node:crypto';
import { getStorage } from '@/modules/files/storage';

// Task files live in the files bucket under "tasks/<task id>/", apart from customer documents. They are private:
// only /api/staff/tasks/attachment/[id] reads this prefix, after checking that the employee may see the task.
export const TASK_FILE_RULES = { maxBytes: 10 * 1024 * 1024, maxPerTask: 10 };
const PREFIX = 'tasks/';
const MIME: Record<string, string> = {
  jpg: 'image/jpeg', png: 'image/png', webp: 'image/webp', gif: 'image/gif', pdf: 'application/pdf',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation', doc: 'application/msword', xls: 'application/vnd.ms-excel', ppt: 'application/vnd.ms-powerpoint',
};

/**
 * The real type, read from the file's first bytes (the browser's type is not trusted). Office files are containers:
 * the bytes say "zip" (docx, xlsx, pptx) or "OLE" (doc, xls, ppt), and the name's extension picks which one of that family.
 */
function sniff(b: Uint8Array, name: string): string | null {
  const at = (i: number, ...x: number[]) => x.every((v, k) => b[i + k] === v);
  const ext = name.slice(name.lastIndexOf('.') + 1).toLowerCase();
  if (b.length > 3 && at(0, 0xff, 0xd8, 0xff)) return 'jpg';
  if (b.length > 8 && at(0, 0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a)) return 'png';
  if (b.length > 12 && at(0, 0x52, 0x49, 0x46, 0x46) && at(8, 0x57, 0x45, 0x42, 0x50)) return 'webp';
  if (b.length > 6 && at(0, 0x47, 0x49, 0x46, 0x38)) return 'gif';
  if (b.length > 5 && at(0, 0x25, 0x50, 0x44, 0x46, 0x2d)) return 'pdf';
  if (b.length > 4 && at(0, 0x50, 0x4b, 0x03, 0x04)) return ['docx', 'xlsx', 'pptx'].includes(ext) ? ext : null;
  if (b.length > 8 && at(0, 0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1)) return ['doc', 'xls', 'ppt'].includes(ext) ? ext : null;
  return null;
}

/** Stores one file of a task. Throws 'size' or 'type' for a file that is not accepted. */
export async function saveTaskFile(taskId: string, file: File) {
  if (!file.size || file.size > TASK_FILE_RULES.maxBytes) throw new Error('size');
  const bytes = new Uint8Array(await file.arrayBuffer());
  const ext = sniff(bytes, file.name);
  if (!ext) throw new Error('type');
  const key = `${PREFIX}${taskId}/${randomUUID()}.${ext}`;
  await getStorage().put(key, bytes, MIME[ext]);
  return { key, mime: MIME[ext], size: bytes.byteLength, name: file.name.replace(/[\u0000-\u001f\\/]/g, ' ').trim().slice(0, 200) || `file.${ext}` };
}

/** The bytes of a stored task file. Only keys under "tasks/" are read, whatever the row says. */
export async function readTaskFile(key: string) {
  if (!/^tasks\/[0-9a-f-]{36}\/[0-9a-f-]{36}\.[a-z]{3,4}$/.test(key)) return null;
  return getStorage().get(key);
}

export async function removeTaskFiles(keys: string[]) {
  for (const k of keys) if (k.startsWith(PREFIX)) await getStorage().remove(k).catch(() => {});
}
